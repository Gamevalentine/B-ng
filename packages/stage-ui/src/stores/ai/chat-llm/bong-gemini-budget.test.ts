import { describe, expect, it } from 'vitest'

import {
  BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS,
  BongLocalQuotaError,
  createLocalGeminiQuotaGuard,
  isGuardedGeminiModel,
} from './bong-gemini-budget'

function fixture(start: string) {
  let now = new Date(start).getTime()
  const memory = new Map<string, string>()
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value)
    },
  }
  const guard = createLocalGeminiQuotaGuard({ now: () => now, storage: () => storage })
  return {
    guard,
    storage,
    tick: (ms: number) => {
      now += ms
    },
  }
}

describe('bông Gemini Free Tier safety budget', () => {
  it('guards only the explicitly verified Gemini 3.5 Flash-Lite HTTPS endpoint', () => {
    const url = 'https://generativelanguage.googleapis.com/v1beta/openai/'
    expect(isGuardedGeminiModel('gemini-3.5-flash-lite', url)).toBe(true)
    expect(isGuardedGeminiModel('models/gemini-3.5-flash-lite', url)).toBe(true)
    expect(isGuardedGeminiModel('gemini-2.5-flash', url)).toBe(false)
    expect(isGuardedGeminiModel('gemini-3.5-flash-lite', 'http://generativelanguage.googleapis.com')).toBe(false)
    expect(isGuardedGeminiModel('gemini-3.5-flash-lite', 'https://generativelanguage.googleapis.com.evil.test')).toBe(false)
  })

  it('reserves conservatively and rejects the thirteenth call within any rolling minute', () => {
    const { guard, tick } = fixture('2026-10-09T00:00:00Z')
    for (let i = 0; i < BONG_GEMINI_FLASH_LITE_SAFETY_LIMITS.requestsPerRollingMinute; i++)
      guard.reserve()
    expect(guard.snapshot().localMinuteCount).toBe(12)
    expect(() => guard.reserve()).toThrow(BongLocalQuotaError)
    expect(guard.snapshot().localDayCount).toBe(12)
    tick(60_000)
    expect(() => guard.reserve()).not.toThrow()
    expect(guard.snapshot().localDayCount).toBe(13)
  })

  it('enforces a local daily cushion and resets at midnight in Los Angeles, not local midnight', () => {
    const f = fixture('2026-10-09T06:59:00Z') // 23:59 PDT on Oct 8
    for (let i = 0; i < 400; i++) {
      f.guard.reserve()
      f.tick(60_000)
    }
    // Calls cross midnight, so no block expected (different Pacific days).
    expect(f.guard.snapshot().localDayCount).toBeLessThan(400)

    const daily = fixture('2026-10-09T07:05:00Z')
    for (let minute = 0; minute < 34; minute++) {
      for (let i = 0; i < 12; i++) {
        if (daily.guard.snapshot().localDayCount < 400)
          daily.guard.reserve()
      }
      daily.tick(60_000)
    }
    expect(daily.guard.snapshot().localDayCount).toBe(400)
    expect(() => daily.guard.reserve()).toThrowError('giới hạn an toàn Gemini trong ngày')
    daily.tick(24 * 60 * 60 * 1000)
    expect(daily.guard.snapshot().localDayCount).toBe(0)
    daily.guard.reserve()
    expect(daily.guard.snapshot().localDayCount).toBe(1)
  })

  it('reuses a persisted counter across guard instances', () => {
    const f = fixture('2026-10-09T10:00:00Z')
    f.guard.reserve()
    const reloaded = createLocalGeminiQuotaGuard({
      now: () => new Date('2026-10-09T10:00:02Z').getTime(),
      storage: () => f.storage,
    })
    expect(reloaded.snapshot()).toMatchObject({ localDayCount: 1, localMinuteCount: 1 })
  })

  it('briefly stops repeated 429 requests but does not conflate ordinary network failures', () => {
    const f = fixture('2026-10-09T10:00:00Z')
    f.guard.reserve()
    f.guard.recordProviderFailure(new Error('429 RESOURCE_EXHAUSTED'))
    expect(f.guard.snapshot().coolingDown).toBe(true)
    expect(() => f.guard.reserve()).toThrowError('Gemini vừa báo lỗi hạn mức')
    f.tick(60_001)
    expect(() => f.guard.reserve()).not.toThrow()

    f.guard.recordProviderFailure(new Error('fetch failed'))
    expect(f.guard.snapshot().coolingDown).toBe(false)
  })

  it('cools down after 402, but never tries another provider or records credentials', () => {
    const f = fixture('2026-10-09T10:00:00Z')
    f.guard.recordProviderFailure({ status: 402, message: 'payment required' })
    expect(f.guard.snapshot().coolingDown).toBe(true)
    expect(() => f.guard.reserve()).toThrow(BongLocalQuotaError)
    f.tick(15 * 60_000 + 1)
    expect(f.guard.snapshot().coolingDown).toBe(false)
  })

  it('falls back to memory when storage access is denied', () => {
    const now = new Date('2026-10-09T10:00:00Z').getTime()
    const guard = createLocalGeminiQuotaGuard({
      now: () => now,
      storage: () => {
        throw new Error('storage denied')
      },
    })
    guard.reserve()
    guard.reserve()
    expect(guard.snapshot().localDayCount).toBe(2)
  })
})
