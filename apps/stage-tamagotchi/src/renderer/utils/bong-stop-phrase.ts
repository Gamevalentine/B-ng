export function isBongStopPhrase(text: string) {
  const normalized = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim()
  return /^(?:bong(?: oi)?\s+)(?:dung lai|dung noi|ngung noi|im lang)(?:\s+(?:di|nhe|em))?$/.test(normalized)
}
