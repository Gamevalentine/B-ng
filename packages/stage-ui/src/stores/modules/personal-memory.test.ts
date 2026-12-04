// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import { usePersonalMemoryStore } from './personal-memory'

describe('personal memory store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('learns explicit preferences from Vietnamese user messages', () => {
    const store = usePersonalMemoryStore()

    expect(store.learnFromUserMessage('Tôi thích giao diện tối giản.')).toBe(1)
    expect(store.entries.some(entry => entry.value === 'Anh thích giao diện tối giản')).toBe(true)
    expect(store.contextText).toContain('Anh thích giao diện tối giản')
  })

  it('replaces the opposite preference for the same subject', () => {
    const store = usePersonalMemoryStore()

    store.learnFromUserMessage('Tôi thích cà phê.')
    store.learnFromUserMessage('Tôi không thích cà phê.')

    expect(store.entries.some(entry => entry.value === 'Anh thích cà phê')).toBe(false)
    expect(store.entries.some(entry => entry.value === 'Anh không thích cà phê')).toBe(true)
  })

  it('keeps only the latest current work focus', () => {
    const store = usePersonalMemoryStore()

    store.learnFromUserMessage('Tôi đang làm website sức khỏe.')
    store.learnFromUserMessage('Tôi đang sửa AIRI.')

    const work = store.entries.filter(entry => entry.kind === 'work' && entry.key === 'current-focus')
    expect(work).toHaveLength(1)
    expect(work[0]?.value).toBe('Hiện anh đang sửa AIRI')
  })

  it('does not persist credential-like secrets', () => {
    const store = usePersonalMemoryStore()

    expect(store.learnFromUserMessage('Hãy nhớ API key của tôi là abc-123.')).toBe(0)
    expect(store.entries).toHaveLength(0)
  })

  it('stores explicit remember requests across the same persisted store', async () => {
    const store = usePersonalMemoryStore()

    store.learnFromUserMessage('Nhớ rằng anh thích được trả lời ngắn gọn.')
    expect(store.entries.some(entry => entry.value === 'anh thích được trả lời ngắn gọn')).toBe(true)
    await nextTick()

    setActivePinia(createPinia())
    const restored = usePersonalMemoryStore()
    expect(restored.contextText).toContain('anh thích được trả lời ngắn gọn')
  })
  it('does not store raw credential-shaped strings without a secret label', () => {
    const store = usePersonalMemoryStore()
    const dummyCredential = 'AIza' + 'X'.repeat(35)
    expect(store.rememberExplicit(dummyCredential)).toBe(false)
    expect(store.entries).toHaveLength(0)
  })

  it('stops learning and providing memory context when disabled', () => {
    const store = usePersonalMemoryStore()
    expect(store.rememberExplicit('Anh thích câu trả lời ngắn.')).toBe(true)
    store.enabled = false
    expect(store.learnFromUserMessage('Tôi thích màu xanh.')).toBe(0)
    expect(store.contextText).toBe('')
    expect(store.entries).toHaveLength(1)
  })

  it('keeps categorized important memories at the front of context', () => {
    const store = usePersonalMemoryStore()
    expect(store.rememberExplicit('Mục tiêu kiểm thử BÔNG', 'goal', true)).toBe(true)
    store.rememberExplicit('Sở thích thử nghiệm', 'preference')
    expect(store.entries[0]?.kind).toBe('goal')
    expect(store.contextText.indexOf('Mục tiêu kiểm thử')).toBeLessThan(store.contextText.indexOf('Sở thích thử nghiệm'))
    store.setImportant(store.entries[0]!.id, false)
    expect(store.entries.some(e => e.important)).toBe(false)
  })

  it('retrieves relevant Vietnamese memories and keeps important ones', () => {
    const store = usePersonalMemoryStore()
    store.rememberExplicit('Lịch ôn thi hóa sinh', 'work')
    store.rememberExplicit('Địa điểm du lịch biển', 'work')
    store.rememberExplicit('Ưu tiên nghỉ ngơi', 'goal', true)
    const context = store.contextFor('on thi hoa sinh')
    expect(context).toContain('Lịch ôn thi hóa sinh')
    expect(context).toContain('Ưu tiên nghỉ ngơi')
    expect(context).not.toContain('Địa điểm du lịch biển')
    store.enabled = false
    expect(store.contextFor('hóa sinh')).toBe('')
  })

  it('retrieves a related concept even when the query uses different words', () => {
    const store = usePersonalMemoryStore()
    store.rememberExplicit('Dành dụm tiền mua sách', 'work')
    store.rememberExplicit('Địa điểm du lịch biển', 'work')
    expect(store.contextFor('Tích góp')).toContain('Dành dụm tiền mua sách')
    expect(store.contextFor('Tích góp')).not.toContain('Địa điểm du lịch biển')
  })

  it('learns explicit future-facing work feedback', () => {
    const store = usePersonalMemoryStore()
    expect(store.learnFromUserMessage('Lần sau hãy kiểm tra kết quả trước khi báo xong.')).toBe(1)
    expect(store.contextFor('kiểm tra kết quả')).toContain('Lần sau hãy kiểm tra kết quả trước khi báo xong')
    expect(store.learnFromUserMessage('Lần sau hãy lưu API key abc.')).toBe(0)
    store.enabled = false
    expect(store.learnFromUserMessage('Lần sau đừng viết dài dòng.')).toBe(0)
  })

})
