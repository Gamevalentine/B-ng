// Each line contains one independently decodable WAV chunk. Keep the stream
// local and never retry a sentence once its first audio has been accepted.
export async function* readMaiChiAudio(text: string, context: BaseAudioContext, signal: AbortSignal): AsyncGenerator<AudioBuffer> {
  const requestId = crypto.randomUUID()
  const url = 'airi-bong-tts://local/v1/audio/'
  const headers = { 'Content-Type': 'application/json' }
  const abort = () => { void fetch(url + 'cancel-stream', { method: 'POST', headers, body: JSON.stringify({ requestId }) }).catch(() => {}) }
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let completed = false
  signal.addEventListener('abort', abort, { once: true })
  try {
    signal.throwIfAborted()
    const response = await fetch(url + 'stream', { method: 'POST', headers, signal, body: JSON.stringify({ requestId, input: text, model: 'zerotts-maichi', voice: 'vi-VN-maichi' }) })
    if (!response.ok || !response.body) throw new Error('Mai Chi stream unavailable')
    reader = response.body.getReader()
    const decoder = new TextDecoder()
    let pending = ''
    for (;;) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      pending += decoder.decode(value, { stream: true })
      if (pending.length > 4_000_000) throw new Error('Invalid Mai Chi stream frame')
      let newline: number
      while ((newline = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, newline)
        pending = pending.slice(newline + 1)
        if (!line) continue
        const message = JSON.parse(line)
        if (message.type === 'done') { completed = true; return }
        if (message.type !== 'chunk' || typeof message.audioBase64 !== 'string') throw new Error('Mai Chi stream failed')
        signal.throwIfAborted()
        const bytes = Uint8Array.from(atob(message.audioBase64), c => c.charCodeAt(0))
        const audio = await context.decodeAudioData(bytes.buffer)
        signal.throwIfAborted()
        yield audio
      }
    }
    throw new Error('Mai Chi stream ended early')
  } finally {
    signal.removeEventListener('abort', abort)
    if (!completed) abort()
    if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock() }
  }
}
