export type VoiceTurnDecision = { action: 'ignore' | 'stop' } | { action: 'send' | 'interrupt', text: string }

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function isLikelyBongEcho(text: string, recent: readonly string[]) {
  const input = normalize(text)
  if (!input) return true
  const words = input.split(' ')
  return recent.some((line) => {
    const spoken = normalize(line)
    if (!spoken) return false
    if ((' ' + spoken + ' ').includes(' ' + input + ' ')) return true
    // Preserve word order; shared vocabulary alone is not enough to call it echo.
    if (words.length < 4) return false
    const ref = spoken.split(' ')
    const pairs = new Set(ref.slice(1).map((word, i) => ref[i] + ' ' + word))
    const matches = words.slice(1).filter((word, i) => pairs.has(words[i] + ' ' + word)).length
    return matches / (words.length - 1) >= 0.75
  })
}

export function decideVoiceTurn(text: string, options: {
  enabled: boolean
  speaking: boolean
  thinking: boolean
  suppressed: boolean
  natural: boolean
  canStop: boolean
  explicitStop: boolean
  recentSpeech: readonly string[]
}): VoiceTurnDecision {
  const clean = text.trim()
  const normalized = normalize(clean)
  if (!options.enabled || !normalized || options.suppressed) return { action: 'ignore' }
  // A stop command must not be triggered by the assistant reading its own words.
  if (options.speaking && isLikelyBongEcho(clean, options.recentSpeech)) return { action: 'ignore' }
  if (options.canStop && options.explicitStop) return { action: 'stop' }
  if (!options.speaking && (!options.thinking || !options.natural || !options.canStop)) return { action: 'send', text: clean }
  if (!options.natural || !options.canStop) return { action: 'ignore' }
  if (!options.speaking) return { action: 'interrupt', text: clean }
  // Only conventional interruption phrases in this experimental mode.
  // Arbitrary ambient speech is not automatically treated as the user's voice.
  const cue = /^(?:(?:bong|em)\s+oi\s+)?(?:khoan(?: da| nao)?|cho(?: anh)? mot chut|tu tu(?: da)?|dung(?: lai| noi)?|ngung noi|de anh noi)(?:\s|$)/
  if (!cue.test(normalized) || !options.recentSpeech.length) return { action: 'ignore' }
  const remainder = normalized.replace(cue, '').trim()
  if (!remainder || /^(di|nhe|em|nha|thoi)$/.test(remainder)) return { action: 'stop' }
  return { action: 'interrupt', text: clean }
}

// Early stop only from a clear, non-echo interim cue. Never submit interim text.
export function canEarlyInterrupt(text: string, options: Omit<Parameters<typeof decideVoiceTurn>[1], 'thinking'>) {
  if (!options.speaking || !options.natural || !options.recentSpeech.length) return false
  const result = decideVoiceTurn(text, { ...options, thinking: false })
  return normalize(text).split(' ').length >= 2 && (result.action === 'stop' || result.action === 'interrupt')
}
