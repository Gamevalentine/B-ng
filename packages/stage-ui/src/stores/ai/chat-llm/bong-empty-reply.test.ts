import { describe, expect, it } from 'vitest'
import { BongEmptyChatReplyError, shouldReportBongEmptyGeminiReply } from './bong-empty-reply'

describe('BÔNG empty Gemini answer guard', () => {
  const base = { providerId: 'google-generative-ai', model: 'gemini-3.5-flash-lite', visibleTextLength: 0, toolEventCount: 0 }

  it('detects an empty reply with no tool calls', () => {
    expect(shouldReportBongEmptyGeminiReply(base)).toBe(true)
    expect(new BongEmptyChatReplyError().message).toContain('không trả về câu trả lời')
  })

  it('allows successful text replies', () => {
    expect(shouldReportBongEmptyGeminiReply({ ...base, visibleTextLength: 1 })).toBe(false)
  })

  it('allows tool-only replies', () => {
    expect(shouldReportBongEmptyGeminiReply({ ...base, toolEventCount: 1 })).toBe(false)
  })

  it('does not interfere with other models or providers', () => {
    expect(shouldReportBongEmptyGeminiReply({ ...base, model: 'gemini-2.5-flash' })).toBe(false)
    expect(shouldReportBongEmptyGeminiReply({ ...base, providerId: 'openai' })).toBe(false)
  })

  it('supports models/ prefixed model names', () => {
    expect(shouldReportBongEmptyGeminiReply({ ...base, model: 'models/gemini-3.5-flash-lite' })).toBe(true)
  })
})
