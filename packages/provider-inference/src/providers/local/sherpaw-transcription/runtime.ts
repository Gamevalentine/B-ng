import type { SherpawSpeechTransport } from '@sherpaw/xsai-transcription'
import type { StreamTranscriptionResult } from '@xsai/stream-transcription'

import type { StreamTranscriptionSnapshot } from '../../../types'
import type { SherpawTranscriptionHost } from './index'
import type { SherpawModelId } from './models'

import { toFloat32FromPCM16 } from '@proj-airi/audio/encoding'
import { OnlineRecognizerTypes } from '@sherpaw/asr'
import { asRemoteUrl, createSherpawProvider, streamTranscription } from '@sherpaw/xsai-transcription'

import { joinTranscriptSegments } from './transcript'

export interface SherpawStreamOptions {
  abortSignal?: AbortSignal
  inputAudioStream?: ReadableStream<ArrayBuffer | ArrayBufferView>
  startSherpaw?: (options: SherpawStreamOptions) => SherpawStreamResult
}

export interface SherpawStreamResult extends Omit<StreamTranscriptionResult, 'fullStream'> {
  fullStream: ReadableStream<StreamTranscriptionSnapshot>
}

type SherpawEvent = NonNullable<SherpawSpeechTransport['events']> extends ReadableStream<infer E> ? E : never

/**
 * Keep one loaded Sherpaw Worker/recognizer for the lifetime of a configured provider.
 * VAD sends one utterance per transcription request; finishing resets the underlying
 * recognizer without reloading the 339 MB model on every sentence.
 *
 * One speech turn is active at a time (the VAD lifecycle serializes them).
 * A cancelled/error turn drops the Worker to prevent reuse of an invalid stream.
 */
export function createProvider(config: { model: SherpawModelId }, host: SherpawTranscriptionHost) {
  let transport: SherpawSpeechTransport | undefined
  let eventReader: ReadableStreamDefaultReader<SherpawEvent> | undefined
  let activeEventController: ReadableStreamDefaultController<SherpawEvent> | undefined
  let modelLoaded = false
  let loading: Promise<void> | undefined
  let turnActive = false
  let providerDisposed = false

  function closeTurnEvents() {
    const controller = activeEventController
    activeEventController = undefined
    if (controller) {
      try {
        controller.close()
      }
      catch {
        // The consumer may already have cancelled this stream.
      }
    }
  }

  function dropTransport() {
    const old = transport
    transport = undefined
    modelLoaded = false
    loading = undefined
    closeTurnEvents()
    const reader = eventReader
    eventReader = undefined
    if (reader)
      void reader.cancel().catch(() => {})
    old?.terminateSpeech()
  }

  function sharedTransport() {
    if (providerDisposed)
      throw new Error('Sherpaw provider has been disposed.')
    if (transport)
      return transport

    const resource = host.models.find(({ model }) => model.id === config.model)
    if (!resource)
      throw new Error(`Sherpaw model "${config.model}" is not exposed by this application.`)
    const { model, files } = resource
    const provider = createSherpawProvider(files.source === 'remote'
      ? { workerURL: host.workerURL, fetch: host.fetchModel }
      : { workerURL: host.workerURL })
    const created = provider.speech({
      metadata: asRemoteUrl(new URL(files.metadata, document.baseURI)),
      data: asRemoteUrl(new URL(files.data, document.baseURI)),
      sampleRate: 16000,
      recognizerConfig: {
        type: model.recognizer === 'paraformer' ? OnlineRecognizerTypes.Paraformer : OnlineRecognizerTypes.Transducer,
        modelConfig: { modelingUnit: model.modelingUnit },
      },
    })
    if (!created.events)
      throw new Error('Sherpaw did not provide transcription events.')

    transport = created
    const reader = created.events.getReader()
    eventReader = reader
    void (async () => {
      try {
        while (transport === created) {
          const { done, value } = await reader.read()
          if (done || transport !== created)
            break
          const controller = activeEventController
          if (!controller)
            continue
          try {
            controller.enqueue(value)
          }
          catch {
            activeEventController = undefined
            continue
          }
          if (value.type === 'transcription.completed')
            closeTurnEvents()
        }
      }
      catch (error) {
        if (transport === created && activeEventController) {
          try {
            activeEventController.error(error)
          }
          catch {}
          activeEventController = undefined
        }
      }
    })()
    return created
  }

  /** Starts loading as soon as microphone listening is enabled; no audio is captured here. */
  async function warmup() {
    if (modelLoaded)
      return
    if (loading)
      return await loading
    const shared = sharedTransport()
    const start = performance.now()
    const pending = shared.load().then(() => {
      if (transport !== shared || providerDisposed)
        throw new Error('Sherpaw model loading was cancelled.')
      modelLoaded = true
      console.info('[BONG STT] Sherpaw model ready', { durationMs: Math.round(performance.now() - start) })
    }).catch((error) => {
      if (transport === shared)
        dropTransport()
      throw error
    })
    loading = pending
    try {
      await pending
    }
    finally {
      if (loading === pending)
        loading = undefined
    }
  }

  function startSherpaw(options: SherpawStreamOptions): SherpawStreamResult {
    if (!options.inputAudioStream)
      throw new TypeError('Sherpaw requires a mono PCM16 audio stream at 16000 Hz.')
    options.abortSignal?.throwIfAborted()
    if (turnActive)
      throw new Error('Sherpaw received overlapping speech turns.')
    const shared = sharedTransport()
    turnActive = true

    let turnController: ReadableStreamDefaultController<SherpawEvent> | undefined
    let finished = false
    let resolveCompleted: () => void = () => {}
    const completed = new Promise<void>((resolve) => {
      resolveCompleted = resolve
    })
    const events = new ReadableStream<SherpawEvent>({
      start(controller) {
        turnController = controller
      },
      cancel() {
        if (activeEventController === turnController)
          activeEventController = undefined
      },
    })
    function closeLocalTurn() {
      if (activeEventController === turnController)
        activeEventController = undefined
      if (turnController) {
        try {
          turnController.close()
        }
        catch {
          // The event reader can finish before the owner disposes it.
        }
        turnController = undefined
      }
    }
    const scopedTransport = {
      ...shared,
      events,
      async load() {
        await warmup()
        activeEventController = turnController
      },
      async finish() {
        const result = await shared.finish()
        finished = true
        // Worker events and command responses can arrive in separate microtasks.
        // Wait briefly for the completed event so final words are not lost.
        await Promise.race([
          completed,
          new Promise<void>(resolve => setTimeout(resolve, 150)),
        ])
        closeLocalTurn()
        return result
      },
      async dispose() {
        closeLocalTurn()
        turnActive = false
        if (!finished)
          dropTransport()
      },
    }

    // Report the final-event signal without consuming the shared Worker stream.
    const [executorEvents, snapshotEvents] = events.tee()
    const completionObservedEvents = executorEvents.pipeThrough(new TransformStream<SherpawEvent, SherpawEvent>({
      transform(event, controller) {
        controller.enqueue(event)
        if (event.type === 'transcription.completed')
          resolveCompleted()
      },
    }))
    const live = streamTranscription({ ...scopedTransport, events: completionObservedEvents })
    void live.fullStream.cancel()
    void live.textStream.cancel()

    const sentences = new Map<number, string>()
    const fullStream = snapshotEvents.pipeThrough(new TransformStream({
      transform(event, controller: TransformStreamDefaultController<StreamTranscriptionSnapshot>) {
        if (event.type === 'transcription.partial')
          sentences.set(event.index, event.text)
        else if (event.type !== 'transcription.completed')
          return

        controller.enqueue({
          type: 'transcript.text.snapshot',
          text: joinTranscriptSegments(sentences.values()),
          isFinal: event.type === 'transcription.completed',
          locale: 'und',
          startMilliseconds: 0,
          durationMilliseconds: 0,
        })
      },
    }))
    const begin = performance.now()
    const pump = options.inputAudioStream.pipeThrough(new TransformStream({
      transform(chunk: ArrayBuffer | ArrayBufferView, controller) {
        const bytes = ArrayBuffer.isView(chunk)
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
          : new Uint8Array(chunk)
        controller.enqueue(toFloat32FromPCM16(bytes))
      },
    })).pipeTo(live.input, { signal: options.abortSignal })

    const text = Promise.all([pump, live.done]).then(([, result]) => {
      console.info('[BONG STT] Sherpaw utterance processed', { durationMs: Math.round(performance.now() - begin), reusedModel: true })
      return joinTranscriptSegments(sentences.values()) || result.text
    }).catch((error) => {
      if (options.abortSignal?.aborted)
        throw options.abortSignal.reason
      throw error
    }).finally(() => {
      if (turnActive) {
        turnActive = false
        if (!finished)
          dropTransport()
      }
    })
    return {
      fullStream,
      text,
      textStream: new ReadableStream<string>({ start: controller => controller.close() }),
    }
  }

  return {
    transcription(model: string, options: { abortSignal?: AbortSignal } = {}) {
      return {
        baseURL: 'sherpaw://transcription',
        model,
        ...options,
        startSherpaw,
      }
    },
    warmup,
    dispose() {
      providerDisposed = true
      dropTransport()
    },
  }
}
