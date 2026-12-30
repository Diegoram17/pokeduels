import { describe, it, expect } from 'vitest'
import { trainerPortrait } from '../trainers'

describe('trainerPortrait', () => {
  // Mirrors BOT_TRAINERS in backend/ws/botTrainers.js.
  it.each([
    ['Ash', 'ash'],
    ['Misty', 'misty'],
    ['Brock', 'brock'],
    ['Gary', 'gary'],
    ['Lt. Surge', 'lt-surge'],
    ['Erika', 'erika'],
    ['Sabrina', 'sabrina'],
    ['Koga', 'koga'],
    ['Blaine', 'blaine'],
    ['Giovanni', 'giovanni'],
  ])('gives %s their own portrait', (name, file) => {
    expect(trainerPortrait(name, true)).toContain(`${file}.webp`)
  })

  it('shows every human as Red, even one named after a trainer', () => {
    expect(trainerPortrait('Misty', false)).toContain('red.webp')
  })

  it('has no portrait for an unknown bot', () => {
    expect(trainerPortrait('Serena352', true)).toBeUndefined()
  })
})
