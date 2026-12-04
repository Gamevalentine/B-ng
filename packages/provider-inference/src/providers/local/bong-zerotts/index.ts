import { z } from 'zod'
import { defineProvider } from '../../registry'

export const BONG_MAI_CHI_PROVIDER = 'bong-zerotts-local'
export const BONG_MAI_CHI_MODEL = 'zerotts-maichi'
export const BONG_MAI_CHI_VOICE = 'vi-VN-maichi'

export const providerBongZeroTts = defineProvider({
  id: BONG_MAI_CHI_PROVIDER,
  name: 'BÔNG – Mai Chi (offline)',
  nameLocalize: () => 'BÔNG – Mai Chi (offline)',
  description: 'Giọng nữ trẻ Mai Chi từ ZeroTTS, chạy offline trên CPU.',
  descriptionLocalize: () => 'Giọng nữ trẻ Mai Chi từ ZeroTTS, chạy offline trên CPU.',
  tasks: ['text-to-speech', 'tts'],
  icon: 'i-solar:volume-loud-bold-duotone',
  requiresCredentials: false,
  createProviderConfig: () => z.object({}),
  createProvider() {
    return {
      speech(model: string) {
        return {
          model,
          baseURL: 'https://bong-tts.invalid/v1/',
          apiKey: 'local-offline-voice',
          fetch: async (_input: RequestInfo | URL, init?: RequestInit) =>
            await globalThis.fetch('airi-bong-tts://local/v1/audio/speech', init),
        }
      },
    }
  },
  validationRequiredWhen: () => false,
  extraMethods: {
    listModels: async () => [{
      id: BONG_MAI_CHI_MODEL,
      name: 'ZeroTTS – Mai Chi (CPU)',
      provider: BONG_MAI_CHI_PROVIDER,
      description: 'TTS tiếng Việt offline, giọng nữ trẻ tự nhiên.',
      contextLength: 0,
      deprecated: false,
    }],
    voiceCatalogConfig: () => ({}),
    listVoices: async () => [{
      id: BONG_MAI_CHI_VOICE,
      name: 'Mai Chi – Nữ trẻ',
      provider: BONG_MAI_CHI_PROVIDER,
      languages: [{ code: 'vi-VN', title: 'Tiếng Việt' }],
      gender: 'female' as const,
    }],
  },
})
