import type { TextSegment } from '@proj-airi/pipelines-audio'
import { describe, expect, it } from 'vitest'
import { bufferMaiChiPhrases } from './maichi-segmenter'

function sample(text: string, id: string, special: string | null = null): TextSegment {
  return { streamId: 'stream', intentId: 'intent', segmentId: id, text, special,
    reason: special ? 'special' : 'hard', createdAt: Date.now() }
}
function makeStream(items: TextSegment[]) {
  return new ReadableStream<TextSegment>({ start(controller) {
    for (const item of items) controller.enqueue(item)
    controller.close()
  } })
}
async function collect(items: TextSegment[], words = 18) {
  const reader = bufferMaiChiPhrases(makeStream(items), words).getReader()
  const out: TextSegment[] = []
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    out.push(value)
  }
  return out
}

describe('BÔNG B3 Mai Chi sentence context', () => {
  it('combines short consecutive sentences into a natural utterance', async () => {
    const output = await collect([
      sample('Chào anh!', 'a'),
      sample('Em là BÔNG đây.', 'b'),
      sample('Hôm nay anh có vui không?', 'c'),
    ])
    expect(output).toHaveLength(1)
    expect(output[0].text).toBe('Chào anh! Em là BÔNG đây. Hôm nay anh có vui không?')
  })
  it('keeps special actions between speech fragments', async () => {
    const output = await collect([
      sample('Em nghe anh đây.', 'a'), sample('', 'b', 'emotion:happy'),
      sample('Anh khỏe không?', 'c'),
    ])
    expect(output.map(x => x.special)).toEqual([null, 'emotion:happy', null])
  })
  it('flushes when phrases reach the target length', async () => {
    const output = await collect([
      sample('một hai ba bốn năm sáu', 'a'),
      sample('bảy tám chín mười mười một mười hai', 'b'),
      sample('mười ba mười bốn', 'c'),
    ], 12)
    expect(output).toHaveLength(2)
    expect(output[0].text.split(/\s+/u).length).toBeGreaterThanOrEqual(12)
    expect(output[1].text).toBe('mười ba mười bốn')
  })
})
