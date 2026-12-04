import type { GenerationProvider } from '@proj-airi/provider-inference'

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useLLM } from './llm'

const mocks = vi.hoisted(() => ({
  upstream: vi.fn(async () => {}),
  reserve: vi.fn(),
  report: vi.fn(),
}))

vi.mock('@proj-airi/core-agent', () => ({
  streamFrom: mocks.upstream,
  modelKey: (model: string) => model,
  isContentArrayRelatedError: () => false,
  isToolRelatedError: () => false,
}))

vi.mock('@xsai/model', () => ({
  listModels: vi.fn(),
}))

vi.mock('./tool-resolver', () => ({
  resolveLlmTools: vi.fn(async () => []),
}))

vi.mock('./bong-gemini-budget', async (importOriginal) => {
  const original = await importOriginal<typeof import('./bong-gemini-budget')>()
  return {
    ...original,
    bongGeminiQuotaGuard: {
      reserve: mocks.reserve,
      recordProviderFailure: mocks.report,
    },
  }
})

function provider(baseURL: string): GenerationProvider {
  return {
    generation: model => ({
      protocol: 'chat-completions',
      config: { model, baseURL },
    }),
  }
}

describe('bông guarded provider integration', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mocks.upstream.mockReset()
    mocks.upstream.mockResolvedValue(undefined)
    mocks.reserve.mockReset()
    mocks.report.mockReset()
  })

  it('reserves exactly once for a normal Free Tier Gemini stream', async () => {
    await useLLM().stream('gemini-3.5-flash-lite', provider('https://generativelanguage.googleapis.com/v1beta/openai/'), { turns: [] })
    expect(mocks.reserve).toHaveBeenCalledTimes(1)
    expect(mocks.upstream).toHaveBeenCalledTimes(1)
  })

  it('does not apply the Free Tier limit to another model or provider', async () => {
    const llm = useLLM()
    await llm.stream('gemini-2.5-flash', provider('https://generativelanguage.googleapis.com/v1beta/openai/'), { turns: [] })
    await llm.stream('gemini-3.5-flash-lite', provider('https://example.invalid/'), { turns: [] })
    expect(mocks.reserve).not.toHaveBeenCalled()
    expect(mocks.upstream).toHaveBeenCalledTimes(2)
  })

  it('passes upstream 429 failures to the guard without retrying the request', async () => {
    const error = new Error('429 RESOURCE_EXHAUSTED')
    mocks.upstream.mockRejectedValueOnce(error)
    await expect(useLLM().stream('gemini-3.5-flash-lite', provider('https://generativelanguage.googleapis.com/v1beta/openai/'), { turns: [] }))
      .rejects
      .toThrow('429')
    expect(mocks.reserve).toHaveBeenCalledTimes(1)
    expect(mocks.report).toHaveBeenCalledWith(error)
    expect(mocks.upstream).toHaveBeenCalledTimes(1)
  })

  it('never sends upstream when a local budget blocks reservation', async () => {
    mocks.reserve.mockImplementationOnce(() => {
      throw new Error('local quota reached')
    })
    await expect(useLLM().stream('gemini-3.5-flash-lite', provider('https://generativelanguage.googleapis.com/v1beta/openai/'), { turns: [] }))
      .rejects
      .toThrow('local quota reached')
    expect(mocks.upstream).not.toHaveBeenCalled()
  })
})
