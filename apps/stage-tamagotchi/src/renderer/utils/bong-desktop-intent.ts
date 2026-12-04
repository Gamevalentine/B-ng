// Voice control is opt-in. Only direct desktop requests expose desktop tools.
export function isBongDesktopRequest(text: string) {
  const s = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (!s || /\b(?:khong|dung|chua) (?:can |duoc |nen )?(?:mo|xem|chup|kiem tra|dieu khien|nhap|bam)\b/.test(s)) return false
  const request = s.replace(/^(?:(?:bong|em)(?: oi)?\s+|(?:hay|giup anh|cho anh)\s+)+/, '')
  return /^(?:(?:xem|chup|doc|kiem tra|phan tich) (?:giup anh )?(?:man hinh|cua so|desktop|tep|file|tai lieu|ma nguon|code)|(?:liet ke|xem|kiem tra) (?:cac )?(?:cua so|ung dung) (?:dang mo|dang chay)|(?:mo|khoi dong) (?:giup anh )?(?:notepad|calculator|may tinh|file explorer|explorer|trinh quan ly tep)\b|(?:anh dang lam gi|anh dang mo gi) tren (?:man hinh|may tinh)\b|(?:bam|nhap|go|click) (?:giup anh )?(?:vao|chuot|phim|van ban)\b)/.test(request)
}
