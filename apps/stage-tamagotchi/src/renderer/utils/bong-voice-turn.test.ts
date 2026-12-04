import { describe, expect, it } from 'vitest'
import { canEarlyInterrupt, decideVoiceTurn, isLikelyBongEcho } from './bong-voice-turn'

const defaults = { enabled: true, speaking: true, thinking: false, suppressed: false, natural: true, canStop: true, explicitStop: false, recentSpeech: ['Em đang giải thích về lịch học ngày mai.'] }
describe('BÔNG conversational turn gate', () => {
  it('keeps listening without a wake word in a quiet turn', () => expect(decideVoiceTurn('Hôm nay thế nào?', { ...defaults, speaking: false })).toEqual({ action: 'send', text: 'Hôm nay thế nào?' }))
  it('allows an interruption with a follow-up', () => expect(decideVoiceTurn('Khoan đã, anh muốn hỏi chuyện khác', defaults)).toEqual({ action: 'interrupt', text: 'Khoan đã, anh muốn hỏi chuyện khác' }))
  it('stops without sending a standalone cue', () => expect(decideVoiceTurn('Từ từ đã', defaults)).toEqual({ action: 'stop' }))
  it('rejects an echo with different accents', () => expect(isLikelyBongEcho('giai thich ve lich hoc ngay mai', defaults.recentSpeech)).toBe(true))
  it('rejects echo even if it contains a stop cue', () => expect(decideVoiceTurn('Bông ơi dừng lại', { ...defaults, explicitStop: true, recentSpeech: ['Anh có thể nói Bông ơi dừng lại'] })).toEqual({ action: 'ignore' }))
  it('rejects ambient speech during output', () => expect(decideVoiceTurn('Trời hôm nay đẹp quá', defaults)).toEqual({ action: 'ignore' }))
  it('does not guess when playback reference is unavailable', () => expect(decideVoiceTurn('Khoan đã anh hỏi tiếp', { ...defaults, recentSpeech: [] })).toEqual({ action: 'ignore' }))
  it('preserves the existing explicit stop command', () => expect(decideVoiceTurn('Bông ơi dừng lại', { ...defaults, natural: false, explicitStop: true })).toEqual({ action: 'stop' }))
  it('allows a follow-up while Gemini is thinking', () => expect(decideVoiceTurn('Anh muốn hỏi thêm', { ...defaults, speaking: false, thinking: true })).toEqual({ action: 'interrupt', text: 'Anh muốn hỏi thêm' }))
  it('blocks if echo cancellation is unavailable', () => expect(decideVoiceTurn('Khoan đã anh hỏi thêm', { ...defaults, canStop: false })).toEqual({ action: 'ignore' }))
  it('blocks if microphone is disabled', () => expect(decideVoiceTurn('Khoan đã anh hỏi thêm', { ...defaults, enabled: false })).toEqual({ action: 'ignore' }))
  it('blocks during speaker cooldown', () => expect(decideVoiceTurn('Khoan đã anh hỏi thêm', { ...defaults, suppressed: true })).toEqual({ action: 'ignore' }))
  it('preserves queued quiet turns outside opt-in mode', () => expect(decideVoiceTurn('Anh hỏi thêm', { ...defaults, speaking: false, thinking: true, natural: false })).toEqual({ action: 'send', text: 'Anh hỏi thêm' }))
  it('does not mistake reordered vocabulary for an echo', () => expect(isLikelyBongEcho('Ngày mai em giải thích lịch học', defaults.recentSpeech)).toBe(false))
})

describe('early interruption gate', () => {
  const options = { enabled: true, speaking: true, natural: true, canStop: true, suppressed: false, explicitStop: false, recentSpeech: ['Em đang giải thích bài học cho anh.'] }
  it('accepts a clear interim cue', () => expect(canEarlyInterrupt('Khoan đã', options)).toBe(true))
  it('rejects unstable single-word input', () => expect(canEarlyInterrupt('Khoan', options)).toBe(false))
  it('rejects background speech', () => expect(canEarlyInterrupt('Anh đi học', options)).toBe(false))
  it('rejects an echo', () => expect(canEarlyInterrupt('Khoan đã', { ...options, recentSpeech: ['Anh có thể nói khoan đã'] })).toBe(false))
  it('requires opt-in and echo cancellation', () => {
    expect(canEarlyInterrupt('Khoan đã', { ...options, canStop: false })).toBe(false)
    expect(canEarlyInterrupt('Khoan đã', { ...options, natural: false })).toBe(false)
  })
})
