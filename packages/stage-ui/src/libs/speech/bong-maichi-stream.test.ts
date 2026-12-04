import { afterEach, describe, expect, it, vi } from 'vitest'
import { readMaiChiAudio } from './bong-maichi-stream'

function mockResponse(lines: string[]) {
  return new Response(new ReadableStream({
    start(c) {
      for (const line of lines) c.enqueue(new TextEncoder().encode(line))
      c.close()
    },
  }))
}
const chunk = JSON.stringify({ type: 'chunk', audioBase64: 'AQIDBA==' }) + '\n'
const done = JSON.stringify({ type: 'done' }) + '\n'
const context = { decodeAudioData: vi.fn(async () => ({ duration: 0.4 })) } as unknown as BaseAudioContext

afterEach(() => vi.unstubAllGlobals())

describe('Mai Chi local audio stream', () => {
  it('decodes chunks split across network reads and finishes normally', async () => {
    const fetchMock = vi.fn(async () => mockResponse([chunk.slice(0, 8), chunk.slice(8) + chunk, done]))
    vi.stubGlobal('fetch', fetchMock)
    const result = []
    for await (const audio of readMaiChiAudio('test', context, new AbortController().signal)) result.push(audio.duration)
    expect(result).toEqual([0.4, 0.4])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('rejects a truncated stream instead of treating it as success', async () => {
    const fetchMock = vi.fn(async () => mockResponse([chunk]))
    vi.stubGlobal('fetch', fetchMock)
    const stream = readMaiChiAudio('test', context, new AbortController().signal)
    expect((await stream.next()).done).toBe(false)
    await expect(stream.next()).rejects.toThrow('ended early')
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
  })
  it('stops yielding audio and requests backend cancellation', async () => {
    const fetchMock = vi.fn(async () => mockResponse([chunk, chunk, done]))
    vi.stubGlobal('fetch', fetchMock)
    const c = new AbortController()
    const stream = readMaiChiAudio('test', context, c.signal)
    expect((await stream.next()).done).toBe(false)
    c.abort()
    await expect(stream.next()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('cancel-stream'), expect.objectContaining({ method: 'POST' }))
  })
})
