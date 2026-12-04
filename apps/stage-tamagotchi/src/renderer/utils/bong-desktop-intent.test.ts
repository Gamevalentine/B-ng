import {describe,expect,it} from 'vitest'
import {isBongDesktopRequest} from './bong-desktop-intent'
describe('BONG explicit desktop intent',()=>{
  it.each(['Bông ơi, xem màn hình giúp anh','Em mở Notepad đi','Liệt kê các cửa sổ đang mở','Anh đang làm gì trên màn hình?','Em chụp màn hình','Giúp anh mở máy tính','Bấm vào nút đó','Đọc tài liệu giúp anh','Phân tích mã nguồn'])('routes direct command: %s',text=>expect(isBongDesktopRequest(text)).toBe(true))
  it.each(['Hôm nay anh đi học','Máy tính hoạt động thế nào?','Anh không cần mở Notepad','Đừng chụp màn hình','Em có biết Notepad không?','Mở lòng với người khác','Cách mở Notepad là gì?','Nhắc anh đi học','Anh muốn nghiên cứu màn hình'])('does not expose desktop tools: %s',text=>expect(isBongDesktopRequest(text)).toBe(false))
})
