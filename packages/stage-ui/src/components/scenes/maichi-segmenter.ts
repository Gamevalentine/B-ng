import type { TextSegment, TextToken } from '@proj-airi/pipelines-audio'
import { createTtsSegmentStream } from '@proj-airi/pipelines-audio'

/**
 * ZeroTTS Mai Chi's Vietnamese prosody degrades on very short phrases.
 * Buffer short pieces (including sentence endings) into speakable clauses;
 * preserve special-action boundaries and keep other TTS providers unchanged.
 */
export function bufferMaiChiPhrases(
  source: ReadableStream<TextSegment>,
  minimumWords = 18,
): ReadableStream<TextSegment> {
  return new ReadableStream<TextSegment>({
    async start(controller) {
      const reader = source.getReader()
      let pending: TextSegment | undefined
      function flush() {
        if (!pending)
          return
        controller.enqueue(pending)
        pending = undefined
      }
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done)
            break
          if (value.special) {
            flush()
            controller.enqueue(value)
            continue
          }
          if (!value.text?.trim())
            continue
          if (pending) {
            pending = {
              ...pending,
              text: `${pending.text.trim()} ${value.text.trim()}`,
              reason: value.reason,
            }
          }
          else {
            pending = value
          }
          const words = pending.text.trim().split(/\s+/u).length
          if (words >= minimumWords || pending.text.length >= 270)
            flush()
        }
        flush()
        controller.close()
      }
      catch (error) {
        controller.error(error)
      }
      finally {
        reader.releaseLock()
      }
    },
  })
}

export function createMaiChiSegmentStream(
  tokens: ReadableStream<TextToken>,
  meta: { streamId: string, intentId: string, turnId?: string },
): ReadableStream<TextSegment> {
  return bufferMaiChiPhrases(
    createTtsSegmentStream(tokens, meta, { boost: 0, minimumWords: 12, maximumWords: 36 }),
  )
}
