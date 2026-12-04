/** Conservative fallback for explicit emotional wording in BÔNG's spoken reply.
 * Not a classifier of the user's mood; explicit model expression signals take priority.
 */
export function inferBongSpokenEmotion(text: string): 'happy' | 'sad' | 'surprised' | 'awkward' | 'neutral' {
  const value = text.normalize('NFC').trim().toLocaleLowerCase('vi')
  if (!value || /(?:không|chưa|đừng)\s+(?:thể\s+)?(?:chúc mừng|vui|tự hào)/u.test(value))
    return 'neutral'
  if (/(?:chúc mừng anh|em (?:rất )?tự hào về anh|em (?:rất )?mừng cho anh|tuyệt quá anh ơi|anh giỏi quá|giỏi quá đi)/u.test(value))
    return 'happy'
  if (/(?:em rất tiếc|em thật sự rất tiếc|em chia buồn cùng anh|em rất buồn khi nghe)/u.test(value))
    return 'sad'
  if (/^(?:ôi|ồ|wow)[,!\s]+(?:thật sao|bất ngờ quá|không ngờ)/u.test(value))
    return 'surprised'
  if (/(?:em hơi ngượng|em ngại quá)/u.test(value))
    return 'awkward'
  return 'neutral'
}
