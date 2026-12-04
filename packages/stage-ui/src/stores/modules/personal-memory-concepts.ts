// Offline concept matching, not neural embeddings. Keep phrase boundaries to
// avoid unrelated partial-word matches; no memory text leaves this function.
const concepts: string[][] = [
  ['ôn thi', 'ôn tập', 'luyện thi', 'chuẩn bị kỳ thi', 'học cho kỳ thi'],
  ['lịch học', 'thời khóa biểu', 'giờ học', 'buổi học'],
  ['nhắc việc', 'lời nhắc', 'nhắc lịch', 'hẹn giờ'],
  ['tiết kiệm tiền', 'dành dụm', 'để dành tiền', 'tích góp'],
  ['đi du lịch', 'chuyến đi', 'đi chơi xa', 'đi nghỉ'],
  ['sửa lỗi', 'gỡ lỗi', 'debug', 'khắc phục lỗi'],
  ['lập trình', 'viết code', 'viết mã', 'phát triển phần mềm'],
  ['ngủ', 'đi ngủ', 'giấc ngủ', 'nghỉ ngơi'],
  ['tập thể dục', 'tập luyện', 'vận động', 'thể thao'],
  ['người yêu', 'bạn gái', 'bạn trai'],
  ['mua xe', 'tậu xe', 'sắm xe'],
  ['bệnh viện', 'cơ sở khám chữa bệnh', 'cơ sở y tế'],
]
function normalizedPhrase(value: string) {
  return ' ' + value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim() + ' '
}
const groups = concepts.map(group => group.map(normalizedPhrase))
export function memoryConcepts(text: string): Set<number> {
  const value = normalizedPhrase(text)
  return new Set(groups.flatMap((group, id) => group.some(p => value.includes(p)) ? [id] : []))
}
