import type { Conversation } from '@proj-airi/core-agent'

/**
 * Public, read-only weather lookup before a weather question is sent to the LLM.
 * This avoids depending on the model deciding to call get_weather itself.
 * No location services are used: only cities explicitly mentioned by the user.
 */
const supportedCities = [
  { name: 'Hà Nội', names: /(?:hà\s*nội|ha\s*noi|hanoi)/iu },
  { name: 'Hồ Chí Minh', names: /(?:hồ\s*chí\s*minh|ho\s*chi\s*minh|sài\s*gòn|sai\s*gon|tp\.?\s*hcm|tphcm)/iu },
  { name: 'Đà Nẵng', names: /(?:đà\s*nẵng|da\s*nang)/iu },
  { name: 'Hải Phòng', names: /(?:hải\s*phòng|hai\s*phong)/iu },
  { name: 'Huế', names: /(?:huế|hue)/iu },
  { name: 'Cần Thơ', names: /(?:cần\s*thơ|can\s*tho)/iu },
  { name: 'Đà Lạt', names: /(?:đà\s*lạt|da\s*lat)/iu },
  { name: 'Nha Trang', names: /nha\s*trang/iu },
  { name: 'Vinh', names: /vinh/iu },
  { name: 'Thái Nguyên', names: /(?:thái\s*nguyên|thai\s*nguyen)/iu },
  { name: 'Hạ Long', names: /(?:hạ\s*long|ha\s*long)/iu },
] as const

function userText(turn: Conversation['turns'][number]) {
  if (turn.type !== 'user')
    return ''
  return turn.content.filter(part => part.type === 'text').map(part => part.text).join(' ')
}

function namedCity(input: string) {
  for (const candidate of supportedCities) {
    // Avoid matching city names inside longer words.
    const result = candidate.names.exec(input)
    if (!result)
      continue
    const start = result.index
    const end = start + result[0].length
    if (start > 0 && /[\p{L}]/u.test(input[start - 1]))
      continue
    if (end < input.length && /[\p{L}]/u.test(input[end]))
      continue
    return candidate.name
  }
}

export function weatherCityForConversation(context: Conversation): string | undefined {
  const recentUsers = context.turns.filter(turn => turn.type === 'user').slice(-24)
  const latestText = recentUsers.length ? userText(recentUsers[recentUsers.length - 1]) : ''
  if (!/(thời\s*tiết|nhiệt\s*độ|dự\s*báo\s*thời\s*tiết|trời\s*(?:hôm\s*nay|ngày\s*mai|hiện\s*tại)|(?:có|sắp)\s*mưa|weather|forecast)/iu.test(latestText))
    return

  for (const turn of [...recentUsers].reverse()) {
    const city = namedCity(userText(turn))
    if (city)
      return city
  }
}

/** The returned conversation is a copy; never persist fetched data as the user's words. */
export async function withCurrentWeatherContext(
  context: Conversation,
  lookup: (city: string) => Promise<string>,
  abortSignal?: AbortSignal,
): Promise<Conversation> {
  const city = weatherCityForConversation(context)
  if (!city)
    return context
  abortSignal?.throwIfAborted()
  let detail: string
  try {
    const summary = await lookup(city)
    abortSignal?.throwIfAborted()
    if (!summary.trim())
      throw new Error('empty weather result')
    detail = `Open-Meteo real-time weather for ${city}: ${summary}. Use these actual measurements to directly answer the user's question in Vietnamese. Do not say you are still checking.`
  }
  catch (error) {
    abortSignal?.throwIfAborted()
    console.warn('[BONG Weather] Live lookup unavailable:', error instanceof Error ? error.message : 'unknown')
    detail = `Weather lookup for ${city} failed. No current measurements are available. Do not invent weather details or say you are still checking. Briefly explain that live weather could not be retrieved.`
  }

  const lastUserIndex = context.turns.findLastIndex(turn => turn.type === 'user')
  if (lastUserIndex < 0)
    return context
  const turns = [...context.turns]
  const latestUser = turns[lastUserIndex]
  if (latestUser.type !== 'user')
    return context
  turns[lastUserIndex] = {
    ...latestUser,
    content: [
      ...latestUser.content,
      { type: 'runtime-context', entries: [{ source: 'Open-Meteo weather lookup', text: detail }] },
    ],
  }
  return { turns }
}
