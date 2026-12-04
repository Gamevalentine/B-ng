import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const stats = vi.hoisted(() => ({
  creates: 0,
  loads: 0,
  finishes: 0,
  terminates: 0,
}))

vi.mock('@sherpaw/xsai-transcription', async (importOriginal) => {
  const original = await importOriginal<typeof import('@sherpaw/xsai-transcription')>()
  return {
    ...original,
    createSherpawProvider: () => ({
      speech: () => {
        stats.creates++
        let controller!: ReadableStreamDefaultController<
          { type: 'transcription.partial', index: number, text: string }
          | { type: 'transcription.completed' }
        >
        const events = new ReadableStream({
          start(c) {
            controller = c
          },
        })
        return {
          events,
          inputSampleRate: 16000,
          async load() {
            stats.loads++
          },
          async push() {
            controller.enqueue({ type: 'transcription.partial', index: 1, text: 'BÔNG ơi' })
          },
          async finish() {
            stats.finishes++
            controller.enqueue({ type: 'transcription.completed' })
            return { text: 'BÔNG ơi', sentenceCount: 1 }
          },
          async dispose() {},
          async reset() {},
          terminateSpeech() {
            stats.terminates++
          },
        }
      },
    }),
  }
})

import { createProvider } from './runtime'

beforeEach(() => {
  stats.creates = 0
  stats.loads = 0
  stats.finishes = 0
  stats.terminates = 0
  vi.stubGlobal('document', { baseURI: 'https://localhost/' })
})
afterEach(() => vi.unstubAllGlobals())

it('reuses one model and Worker for two separate utterances', async () => {
  const provider = createProvider({ model: 'zipformer-multilingual' }, {
    models: [{
      model: {
        id: 'zipformer-multilingual',
        name: 'Zipformer',
        repository: 'test',
        revision: 'test',
        supportedLanguages: ['vi'],
        recognizer: 'transducer',
        modelingUnit: 'cjkchar',
        directory: 'test',
      },
      files: { data: 'data.bin', metadata: 'metadata.json', source: 'bundled' },
    }],
    workerURL: 'https://localhost/worker.js',
    fetchModel: fetch,
    getInterfaceLanguage: () => 'vi',
    isMobile: () => false,
  })

  await provider.warmup()

  for (let i = 0; i < 2; i++) {
    const inputAudioStream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array([0, 0, 0, 0]))
        c.close()
      },
    })
    const utterance = provider.transcription('sherpaw').startSherpaw({ inputAudioStream })
    await expect(utterance.text).resolves.toBe('BÔNG ơi')
  }

  expect(stats.creates).toBe(1)
  expect(stats.loads).toBe(1)
  expect(stats.finishes).toBe(2)
  expect(stats.terminates).toBe(0)
  provider.dispose()
  expect(stats.terminates).toBe(1)
})
