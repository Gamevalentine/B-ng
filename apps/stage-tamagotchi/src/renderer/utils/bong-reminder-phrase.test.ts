import { describe, expect, it } from 'vitest'
import { parseBongReminder } from './bong-reminder-phrase'
describe('Vietnamese reminders', () => {
  const now = new Date(2026,11,5,12,0,0)
  it('parses a relative reminder', () => expect(parseBongReminder('Bông ơi, nhắc anh sau 15 phút uống nước',now)).toEqual({title:'uống nước',dueAt:now.getTime()+900000}))
  it('parses tomorrow', () => expect(parseBongReminder('Nhắc anh ôn bài ngày mai lúc 7 giờ sáng',now)).toEqual({title:'ôn bài',dueAt:new Date(2026,11,6,7).getTime()}))
  it('parses evening', () => expect(parseBongReminder('Nhắc tôi gọi điện hôm nay lúc 7 giờ 30 tối',now)?.dueAt).toBe(new Date(2026,11,5,19,30).getTime()))
  it.each(['Nhắc anh học bài','Nhắc anh sau 0 phút học bài','Nhắc anh học hôm nay lúc 7 giờ sáng','Nhắc anh học mai 25 giờ','Nhắc anh học mai 7 giờ 80','Đừng nhắc anh sau 15 phút học bài'])('rejects %s',s=>expect(parseBongReminder(s,now)).toBeUndefined())
})
