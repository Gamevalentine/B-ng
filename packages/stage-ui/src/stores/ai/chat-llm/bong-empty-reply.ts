/** A successful upstream completion with no usable assistant text. */
export class BongEmptyChatReplyError extends Error {
  constructor() {
    super('Gemini đã kết thúc lượt xử lý nhưng không trả về câu trả lời. Anh hãy thử lại câu hỏi; nếu lặp lại, hãy kiểm tra mô hình AI trong Cài đặt.')
    this.name = 'BongEmptyChatReplyError'
  }
}

/** Only protect BÔNG's selected Gemini model. No automatic retries or extra API calls. */
export function shouldReportBongEmptyGeminiReply(options: {
  providerId: string | undefined
  model: string
  visibleTextLength: number
  toolEventCount: number
}) {
  return options.providerId === 'google-generative-ai'
    && options.model.replace(/^models\//, '') === 'gemini-3.5-flash-lite'
    && options.visibleTextLength === 0
    && options.toolEventCount === 0
}
