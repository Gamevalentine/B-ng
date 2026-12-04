import { describe, expect, it } from 'vitest'
import { joinVoiceFragments, shouldCommitVoiceFragment, voiceTurnHoldMs } from './bong-turn-end'
describe('Vietnamese turn ending', () => {
  it.each(['Anh muốn hỏi nhưng', 'Anh nghĩ là', 'Nếu', 'ừm', 'Ví dụ…'])('holds unfinished %s', text => expect(voiceTurnHoldMs(text)).toBe(1350))
  it.each(['Hôm nay thế nào?', 'Anh đồng ý.', 'Không', 'Em nghe anh không?'])('does not add delay to %s', text => expect(voiceTurnHoldMs(text)).toBe(0))
  it('joins clauses', () => expect(joinVoiceFragments('Anh muốn hỏi nhưng...', 'chưa biết bắt đầu từ đâu.')).toBe('Anh muốn hỏi nhưng chưa biết bắt đầu từ đâu.'))
  it('does not duplicate a fragment', () => expect(joinVoiceFragments('Anh muốn hỏi', 'Anh muốn hỏi')).toBe('Anh muốn hỏi'))
  const base = { enabled:true, sameSession:true, listening:false, transcribing:false, elapsedMs:1400 }
  it('commits only after listening and transcription stop', () => {
    expect(shouldCommitVoiceFragment(base)).toBe('commit')
    expect(shouldCommitVoiceFragment({...base,listening:true})).toBe('wait')
    expect(shouldCommitVoiceFragment({...base,transcribing:true})).toBe('wait')
  })
  it('discards on mic off, changed session or expiry', () => {
    expect(shouldCommitVoiceFragment({...base,enabled:false})).toBe('discard')
    expect(shouldCommitVoiceFragment({...base,sameSession:false})).toBe('discard')
    expect(shouldCommitVoiceFragment({...base,elapsedMs:8000})).toBe('discard')
  })
})
