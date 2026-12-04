export function parseBongReminder(input: string, now = new Date()): { title: string, dueAt: number } | undefined {
  const text = input.trim().replace(/[.!?]+$/, '')
  const match = text.match(/^(?:bông(?: ơi)?[, ]+)?nhắc (?:anh|tôi|mình) (?:sau (\d{1,3}) phút (.+)|(.+?) (?:vào |lúc )?(hôm nay|ngày mai|mai) (?:lúc )?(\d{1,2})(?: giờ|h)(?:\s*(\d{1,2})(?: phút)?)?(?:\s*(sáng|chiều|tối))?)$/iu)
  if (!match) return
  if (match[1]) {
    const minutes = Number(match[1]), title = match[2]!.trim()
    if (minutes < 1 || minutes > 720 || !title || title.length > 160) return
    return { title, dueAt: now.getTime() + minutes * 60000 }
  }
  const title = match[3]!.trim(), day = match[4]!.toLowerCase(), minute = Number(match[6] ?? 0)
  let hour = Number(match[5]), part = match[7]?.toLowerCase()
  if (part && (hour < 1 || hour > 12)) return
  if (part === 'chiều' || part === 'tối') hour = hour === 12 ? 12 : hour + 12
  if (part === 'sáng' && hour === 12) hour = 0
  if (hour > 23 || minute > 59 || !title || title.length > 160) return
  const date = new Date(now)
  if (day !== 'hôm nay') date.setDate(date.getDate()+1)
  date.setHours(hour, minute, 0, 0)
  if (date.getTime() <= now.getTime()) return
  return { title, dueAt: date.getTime() }
}
