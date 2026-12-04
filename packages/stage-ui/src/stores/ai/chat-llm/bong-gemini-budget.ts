import { errorMessageFrom } from '@moeru/std'

/**
 * Conservative BÔNG on-device request guard for a specific Gemini Free Tier model.
 * NOT Google's quota: other devices, keys and applications are invisible here.
 */
export const BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS = {
  requestsPerRollingMinute: 12,
  requestsPerPacificDay: 400,
} as const

const STORAGE_KEY = 'bong/ai/local-gemini-flash-lite-budget/v1'
const MINUTE_MS = 60_000
const COOLDOWN_429_MS = MINUTE_MS
const COOLDOWN_402_MS = 15 * MINUTE_MS

interface BudgetStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}
interface BudgetState {
  pacificDay: string
  dayCount: number
  recentRequests: number[]
  cooldownUntil: number
}

type BudgetBlockReason = 'minute' | 'day' | 'provider-cooldown'
export class BongLocalQuotaError extends Error {
  constructor(public readonly reason: BudgetBlockReason, public readonly retryAfterMs: number) {
    const messages: Record<BudgetBlockReason, string> = {
      'minute': 'BÔNG đã chạm giới hạn an toàn yêu cầu Gemini trong một phút. Hãy đợi ít phút rồi thử lại.',
      'day': 'BÔNG đã chạm giới hạn an toàn Gemini trong ngày. Hãy đợi lượt mới vào ngày sau (giờ Thái Bình Dương).',
      'provider-cooldown': 'Gemini vừa báo lỗi hạn mức. BÔNG đã tạm dừng yêu cầu mới để tránh thử lại liên tục.',
    }
    super(messages[reason])
    this.name = 'BongLocalQuotaError'
  }
}

function pacificDay(timestamp: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp))
  const value = (part: string) => parts.find(p => p.type === part)?.value ?? ''
  return [value('year'), value('month'), value('day')].join('-')
}

export function isGuardedGeminiModel(model: string, baseURL: string) {
  if (model.replace(/^models\//, '') !== 'gemini-3.5-flash-lite')
    return false
  try {
    const url = new URL(baseURL)
    return url.protocol === 'https:' && url.hostname === 'generativelanguage.googleapis.com'
  }
  catch {
    return false
  }
}

export function createLocalGeminiQuotaGuard(options: {
  now?: () => number
  storage?: () => BudgetStorage | null
} = {}) {
  const now = options.now ?? Date.now
  const storage = options.storage ?? (() => {
    try {
      return globalThis.localStorage
    }
    catch {
      return null
    }
  })
  let fallback: BudgetState | undefined

  function current(): { state: BudgetState, store: BudgetStorage | null } {
    const timestamp = now()
    const day = pacificDay(timestamp)
    let store: BudgetStorage | null = null
    let parsed: Partial<BudgetState> | undefined
    try {
      store = storage()
      const raw = store?.getItem(STORAGE_KEY)
      if (raw)
        parsed = JSON.parse(raw) as Partial<BudgetState>
    }
    catch {
      store = null
    }
    const prior = parsed ?? fallback
    const dayCount = prior?.pacificDay === day && Number.isSafeInteger(prior.dayCount) && prior.dayCount! >= 0
      ? prior.dayCount!
      : 0
    const recentRequests = Array.isArray(prior?.recentRequests)
      ? prior.recentRequests.filter(time => Number.isFinite(time) && time <= timestamp && timestamp - time < MINUTE_MS).slice(-12)
      : []
    const cooldownUntil = typeof prior?.cooldownUntil === 'number' && Number.isFinite(prior.cooldownUntil)
      ? Math.max(0, prior.cooldownUntil)
      : 0
    return { state: { pacificDay: day, dayCount, recentRequests, cooldownUntil }, store }
  }

  function save(state: BudgetState, store: BudgetStorage | null) {
    fallback = state
    try {
      store?.setItem(STORAGE_KEY, JSON.stringify(state))
    }
    catch {
      // Storage may fail; retain an in-memory device guard.
    }
  }

  /** Reserve BEFORE each upstream call, including automatic retries. */
  function reserve() {
    const { state, store } = current()
    const timestamp = now()
    if (state.cooldownUntil > timestamp)
      throw new BongLocalQuotaError('provider-cooldown', state.cooldownUntil - timestamp)
    if (state.dayCount >= BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS.requestsPerPacificDay)
      throw new BongLocalQuotaError('day', 0)
    if (state.recentRequests.length >= BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS.requestsPerRollingMinute)
      throw new BongLocalQuotaError('minute', MINUTE_MS - (timestamp - state.recentRequests[0]))
    state.dayCount++
    state.recentRequests.push(timestamp)
    save(state, store)
  }

  function recordProviderFailure(error: unknown) {
    const message = (errorMessageFrom(error) ?? '').toLowerCase()
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number(error.status)
      : undefined
    const throttled = status === 429 || /\b429\b|resource_exhausted|rate.limit|too many requests/.test(message)
    const payment = status === 402 || /\b402\b|payment_required|insufficient flux/.test(message)
    if (!throttled && !payment)
      return
    const { state, store } = current()
    state.cooldownUntil = Math.max(state.cooldownUntil, now() + (payment ? COOLDOWN_402_MS : COOLDOWN_429_MS))
    save(state, store)
  }

  /** Local usage estimate only; not the provider's remaining quota. */
  function snapshot() {
    const { state } = current()
    return {
      localDayCount: state.dayCount,
      localMinuteCount: state.recentRequests.length,
      pacificDay: state.pacificDay,
      coolingDown: state.cooldownUntil > now(),
    }
  }
  return { reserve, recordProviderFailure, snapshot }
}

export const bongGeminiQuotaGuard = createLocalGeminiQuotaGuard()
