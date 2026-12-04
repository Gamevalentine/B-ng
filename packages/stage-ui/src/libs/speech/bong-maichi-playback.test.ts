import { describe, expect, it } from 'vitest'
import { playScheduledMaiChiStream } from './bong-maichi-playback'

function harness() {
  const starts: number[] = []
  let now = 0
  const context = {
    get currentTime() { return now },
    createBufferSource() {
      const source = {
        buffer: null as AudioBuffer | null,
        onended: null as (() => void) | null,
        disconnect() {},
        start(at: number) { starts.push(at); queueMicrotask(() => source.onended?.()) },
        stop() { source.onended?.() },
      }
      return source
    },
  } as unknown as AudioContext
  return { context, starts, advance: (value: number) => { now = value } }
}
const audio = (duration: number) => ({ duration }) as AudioBuffer

describe('Mai Chi audio-clock scheduling', () => {
  it('schedules successive chunks at contiguous sample times', async () => {
    const h = harness()
    async function* stream() { yield audio(0.4); yield audio(0.6) }
    const stats = await playScheduledMaiChiStream(h.context, audio(0.4), stream(), new AbortController().signal, () => {})
    expect(h.starts).toHaveLength(3)
    expect(h.starts[1]).toBeCloseTo(h.starts[0]! + 0.4)
    expect(h.starts[2]).toBeCloseTo(h.starts[1]! + 0.4)
    expect(stats.underruns).toBe(0)
    expect(stats.scheduledSeconds).toBeCloseTo(1.4)
  })
  it('reports producer underruns instead of hiding them', async () => {
    const h = harness()
    async function* stream() { h.advance(1.5); yield audio(0.4) }
    const stats = await playScheduledMaiChiStream(h.context, audio(0.8), stream(), new AbortController().signal, () => {})
    expect(stats.underruns).toBe(1)
    expect(stats.gapSeconds).toBeGreaterThan(0)
  })
  it('does not schedule when already cancelled', async () => {
    const h = harness()
    const c = new AbortController(); c.abort()
    async function* stream() { yield audio(0.4) }
    await expect(playScheduledMaiChiStream(h.context, audio(0.8), stream(), c.signal, () => {})).rejects.toThrow()
    expect(h.starts).toHaveLength(0)
  })
})
