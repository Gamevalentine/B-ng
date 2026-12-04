import { describe, expect, it } from 'vitest'
import { inferBongSpokenEmotion } from './bong-spoken-emotion'

describe('BÔNG spoken emotion fallback', () => {
  it.each([
    ['Ôi, anh đỗ rồi sao! Chúc mừng anh nhé, em tự hào về anh lắm!', 'happy'],
    ['Em rất tiếc khi nghe chuyện này.', 'sad'],
    ['Ồ, thật sao!', 'surprised'],
    ['Em hơi ngượng khi nói vậy.', 'awkward'],
    ['Em sẽ kiểm tra mã nguồn cho anh.', 'neutral'],
    ['Em không chúc mừng anh lúc này.', 'neutral'],
    ['Ôi tuyệt quá anh ơi! Em biết thế nào anh cũng đỗ mà, giỏi quá đi!', 'happy'],
    ['', 'neutral'],
  ])('classifies %s conservatively', (text, expected) => {
    expect(inferBongSpokenEmotion(text)).toBe(expected)
  })
})
