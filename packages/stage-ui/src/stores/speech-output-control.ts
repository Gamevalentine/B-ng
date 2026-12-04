import { useBroadcastChannel, useLocalStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export type SpeechOutputStopReason = 'manual-chat' | 'manual-all' | 'muted'

/**
 * Represents a user-requested stop-speaking command for the stage output host.
 */
export interface SpeechOutputStopRequest {
  /** Monotonic sequence number so repeated requests with the same reason still notify watchers. */
  id: number
  /** Source of the stop-speaking request. */
  reason: SpeechOutputStopReason
}

export const useSpeechOutputControlStore = defineStore('speech-output-control', () => {
  const speechMuted = useLocalStorage('settings/speech/output-muted', false, {
    window: typeof window === 'undefined' ? undefined : window,
  })
  const latestStopRequest = ref<SpeechOutputStopRequest>()
  // Ephemeral reference for echo filtering; never persisted or sent to the AI.
  const recentSpokenText = ref<string[]>([])
  function noteSpokenText(text: string) {
    if (text?.trim()) recentSpokenText.value = [...recentSpokenText.value.slice(-2), text.slice(0, 1200)]
  }
  function clearSpokenText() { recentSpokenText.value = [] }
  // Session-only timings, no transcript, no raw audio, no network.
  const voiceTiming = ref<{ vadEnd: number, submitted: number, firstToken?: number, playbackDispatch?: number }>()
  function beginVoiceTiming(vadEnd: number) {
    const now = Date.now()
    voiceTiming.value = { vadEnd: vadEnd > 0 && now - vadEnd < 8000 ? vadEnd : now, submitted: now }
  }
  function noteVoiceToken() {
    const t = voiceTiming.value
    if (t && !t.firstToken && Date.now() - t.submitted < 60000) t.firstToken = Date.now()
  }
  function noteVoicePlayback() {
    const t = voiceTiming.value
    if (t && t.firstToken && !t.playbackDispatch && Date.now() - t.submitted < 60000) t.playbackDispatch = Date.now()
  }
  function clearVoiceTiming() { voiceTiming.value = undefined }
  const { data: incomingStopRequest, post: broadcastStopRequest } = useBroadcastChannel<SpeechOutputStopRequest, SpeechOutputStopRequest>({
    name: 'airi-speech-output-control',
  })
  let nextRequestId = 1

  watch(incomingStopRequest, (request) => {
    if (request)
      latestStopRequest.value = request
  })

  /**
   * Requests that the active speech output host stops assistant audio playback.
   *
   * Use when:
   * - A UI control should stop TTS playback without cancelling chat text generation.
   *
   * Expects:
   * - A mounted Stage host is watching {@link latestStopRequest}.
   *
   * Returns:
   * - Nothing. The latest request is published for the Stage host to consume.
   */
  function requestStopSpeaking(reason: SpeechOutputStopReason) {
    const request = {
      id: nextRequestId++,
      reason,
    }
    latestStopRequest.value = request
    broadcastStopRequest(request)
  }

  /**
   * Enables or disables automatic assistant speech output.
   *
   * Enabling mute also publishes a stop request so an active Stage host can
   * cancel synthesis, streaming transport, queued audio, and current playback.
   */
  function setSpeechMuted(muted: boolean) {
    if (speechMuted.value === muted)
      return

    speechMuted.value = muted
    if (muted)
      requestStopSpeaking('muted')
  }

  function toggleSpeechMuted() {
    setSpeechMuted(!speechMuted.value)
  }

  return {
    latestStopRequest,
    recentSpokenText,
    noteSpokenText,
    clearSpokenText,
    voiceTiming,
    beginVoiceTiming,
    noteVoiceToken,
    noteVoicePlayback,
    clearVoiceTiming,
    speechMuted,
    requestStopSpeaking,
    setSpeechMuted,
    toggleSpeechMuted,
  }
})
