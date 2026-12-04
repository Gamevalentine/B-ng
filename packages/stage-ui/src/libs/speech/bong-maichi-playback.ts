export interface MaiChiPlaybackStats {
  chunks: number
  scheduledSeconds: number
  underruns: number
  gapSeconds: number
  firstScheduledDelayMs: number
}

/** Use the audio clock, not JS onended callbacks, to join consecutive chunks. */
export async function playScheduledMaiChiStream(
  context: AudioContext,
  first: AudioBuffer,
  stream: AsyncGenerator<AudioBuffer>,
  signal: AbortSignal,
  connect: (source: AudioBufferSourceNode) => void,
  options: { initialLeadSeconds?: number, maxQueuedSeconds?: number } = {},
): Promise<MaiChiPlaybackStats> {
  const stats: MaiChiPlaybackStats = { chunks: 0, scheduledSeconds: 0, underruns: 0, gapSeconds: 0, firstScheduledDelayMs: 0 }
  const startedAt = performance.now()
  const nodes = new Map<AudioBufferSourceNode, Promise<void>>()
  let nextTime = 0
  let finished = false
  const cancel = () => {
    for (const source of [...nodes.keys()]) {
      try { source.stop() } catch {}
    }
  }
  signal.addEventListener('abort', cancel, { once: true })
  const queue = (audio: AudioBuffer) => {
    signal.throwIfAborted()
    const now = context.currentTime
    if (!stats.chunks) {
      nextTime = now + 0.025
      stats.firstScheduledDelayMs = performance.now() - startedAt + 25
    } else if (nextTime < now) {
      const gap = now + 0.025 - nextTime
      stats.underruns++
      stats.gapSeconds += gap
      nextTime = now + 0.025
    }
    const source = context.createBufferSource()
    source.buffer = audio
    connect(source)
    let resolveEnd!: () => void
    const end = new Promise<void>(resolve => { resolveEnd = resolve })
    nodes.set(source, end)
    source.onended = () => {
      nodes.delete(source)
      try { source.disconnect() } catch {}
      resolveEnd()
    }
    try { source.start(nextTime) }
    catch (error) {
      nodes.delete(source)
      try { source.disconnect() } catch {}
      resolveEnd()
      throw error
    }
    nextTime += audio.duration
    stats.chunks++
    stats.scheduledSeconds += audio.duration
  }
  try {
    signal.throwIfAborted()
    const lead = options.initialLeadSeconds ?? 0.8
    const horizon = options.maxQueuedSeconds ?? 3
    const pending = [first]
    let seconds = first.duration
    while (seconds < lead && !finished) {
      const result = await stream.next()
      signal.throwIfAborted()
      if (result.done) { finished = true; break }
      pending.push(result.value)
      seconds += result.value.duration
    }
    for (const audio of pending) queue(audio)
    while (!finished && !signal.aborted) {
      while (nextTime - context.currentTime > horizon && nodes.size && !signal.aborted)
        await Promise.race(nodes.values())
      if (signal.aborted) break
      const result = await stream.next()
      signal.throwIfAborted()
      if (result.done) { finished = true; break }
      queue(result.value)
    }
    if (!signal.aborted) await Promise.all(nodes.values())
    return stats
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}
