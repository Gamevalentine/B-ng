import { z } from 'zod'

import { defineProvider } from '../../registry'

/**
 * BÔNG private offline voice: Electron resolves the custom scheme to
 * the locally installed Piper engine. No subscription or cloud TTS.
 */
export const BONG_PIPER_PROVIDER_ID = 'bong-piper-local'
export const BONG_PIPER_MODEL = 'piper-vais1000-medium'
export const BONG_PIPER_VOICE = 'vi-VN-vais1000-medium'

export const providerBongPiper = defineProvider({
  id: BONG_PIPER_PROVIDER_ID,
  name: 'BÔNG – Giọng nữ tiếng Việt (offline)',
  nameLocalize: () => 'BÔNG – Giọng nữ tiếng Việt (offline)',
  description: 'Giọng nữ Piper tiếng Việt chạy trên máy; không gửi lời thoại lên máy chủ.',
  descriptionLocalize: () => 'Giọng nữ Piper tiếng Việt chạy trên máy; không gửi lời thoại lên máy chủ.',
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
          fetch: async (_input: RequestInfo | URL, init?: RequestInit) => {
            return await globalThis.fetch('airi-bong-tts://local/v1/audio/speech', init)
          },
        }
      },
    }
  },
  validationRequiredWhen: () => false,
  extraMethods: {
    listModels: async () => [{
      id: BONG_PIPER_MODEL,
      name: 'Piper – Tiếng Việt (vais1000, CPU)',
      provider: BONG_PIPER_PROVIDER_ID,
      description: 'Không cần mạng, 22.05 kHz, giọng nữ.',
      contextLength: 0,
      deprecated: false,
    }],
    voiceCatalogConfig: () => ({}),
    listVoices: async () => [{
      id: BONG_PIPER_VOICE,
      name: 'BÔNG – Nữ tiếng Việt',
      provider: BONG_PIPER_PROVIDER_ID,
      languages: [{ code: 'vi-VN', title: 'Tiếng Việt' }],
      gender: 'female' as const,
    }],
  },
})
