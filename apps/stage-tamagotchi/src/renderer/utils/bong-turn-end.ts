/** Conservative Vietnamese end-of-turn heuristic; no model or network. */
export function voiceTurnHoldMs(text: string): number {
  const t = text.trim()
  const n = t.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!n) return 0
  // ASR punctuation is not reliable. A trailing conjunction or filler suggests more speech.
  if (/(?:^| )(?:va|nhung|vi|boi vi|neu|mac du|vi du|chang han|tuc la|nghia la|thi|la|u|um|a um|kieu nhu|hinh nhu)$/.test(n) || /(?:…|\.{3})$/.test(t))
    return 1350
  if (/^(?:u|um|a|a um|de anh nghi)$/.test(n)) return 1350
  return 0
}

export function joinVoiceFragments(previous: string, next: string): string {
  const a = previous.trim().replace(/[.…]+$/, '')
  const b = next.trim()
  if (!a) return b
  if (!b || a === b) return a
  return a + ' ' + b
}

/** A pending partial turn is never committed while VAD or ASR is still active. */
export function shouldCommitVoiceFragment(input: { listening: boolean, transcribing: boolean, enabled: boolean, sameSession: boolean, elapsedMs: number }) {
  if (!input.enabled || !input.sameSession) return 'discard'
  if (input.elapsedMs >= 8000) return 'discard'
  return input.listening || input.transcribing ? 'wait' : 'commit'
}
