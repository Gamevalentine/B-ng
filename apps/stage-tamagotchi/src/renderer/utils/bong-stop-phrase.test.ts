import { describe, expect, it } from 'vitest'
import { isBongStopPhrase } from './bong-stop-phrase'
describe('BÔNG stop phrase', () => {
  it.each(['Bông ơi, dừng lại!', 'Bông dừng nói nhé', 'Bông ơi ngừng nói'])('accepts %s', text => expect(isBongStopPhrase(text)).toBe(true))
  it.each(['Bông ơi hôm nay thế nào', 'dừng lại', 'Anh nói Bông ơi dừng lại nhé', 'Bông ơi đừng dừng lại'])('rejects %s', text => expect(isBongStopPhrase(text)).toBe(false))
})
