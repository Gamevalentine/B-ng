import type { Conversation } from '@proj-airi/core-agent'

import { conversationToChatMessages } from '@proj-airi/core-agent'
import { describe, expect, it, vi } from 'vitest'

import { weatherCityForConversation, withCurrentWeatherContext } from './bong-weather-context'

function chat(...messages: string[]): Conversation {
  return {
    turns: messages.map((text, i) => ({ type: 'user' as const, id: String(i), content: [{ type: 'text' as const, text }] })),
  }
}

describe('BÔNG weather grounding', () => {
  it('uses the last known city from user turns when the new voice question has no city', () => {
    expect(weatherCityForConversation(chat('Anh đang ở Hà Nội', 'BÔNG ơi kiểm tra thời tiết cho anh nào'))).toBe('Hà Nội')
  })

  it('prefers a newly specified city', () => {
    expect(weatherCityForConversation(chat('Anh ở Hà Nội', 'Xem thời tiết Đà Nẵng hôm nay'))).toBe('Đà Nẵng')
  })

  it('does not infer location from an unrelated request', () => {
    expect(weatherCityForConversation(chat('Anh đang ở Hà Nội', 'BÔNG ơi, kể chuyện cho anh đi'))).toBeUndefined()
  })

  it('does not invent a location if the user never named a city', () => {
    expect(weatherCityForConversation(chat('Cho anh xem thời tiết hiện tại'))).toBeUndefined()
  })

  it('fetches once, shows current data in prompt, and leaves original conversation unchanged', async () => {
    const original = chat('Anh đang ở Hà Nội', 'Kiểm tra thời tiết cho anh nào')
    const lookup = vi.fn(async () => 'Weather in Hanoi, Vietnam: 29°C, Partly cloudy.')
    const augmented = await withCurrentWeatherContext(original, lookup)
    expect(lookup).toHaveBeenCalledExactlyOnceWith('Hà Nội')
    expect(original.turns[1].content).toHaveLength(1)
    const input = augmented.turns[1]
    expect(input.type).toBe('user')
    if (input.type !== 'user')
      return
    expect(input.content.at(-1)).toEqual({
      type: 'runtime-context',
      entries: [expect.objectContaining({ source: 'Open-Meteo weather lookup', text: expect.stringContaining('29°C') })],
    })
    expect(JSON.stringify(augmented)).toContain('Do not say you are still checking')
    expect(JSON.stringify(conversationToChatMessages(augmented))).toContain('29°C')
  })

  it('uses a transparent failure context instead of making up results', async () => {
    const augmented = await withCurrentWeatherContext(chat('Thời tiết Hà Nội hôm nay thế nào?'), async () => {
      throw new Error('503')
    })
    expect(JSON.stringify(augmented)).toContain('lookup for Hà Nội failed')
    expect(JSON.stringify(augmented)).toContain('Do not invent')
  })

  it('does not call the weather service for ordinary conversation', async () => {
    const original = chat('Hôm nay anh ở Hà Nội', 'Em còn nhớ tên anh không?')
    const lookup = vi.fn(async () => 'unused')
    expect(await withCurrentWeatherContext(original, lookup)).toBe(original)
    expect(lookup).not.toHaveBeenCalled()
  })
})
