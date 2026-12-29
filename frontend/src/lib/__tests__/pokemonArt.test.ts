import { describe, expect, it } from 'vitest'
import { animatedSrc, dexIdFromUrl, spriteSrc } from '../pokemonArt'

const RAW = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'

describe('pokemonArt', () => {
  it('serves catalog sprites from the CDN mirror', () => {
    expect(spriteSrc(`${RAW}25.png`)).toBe(
      'https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/25.png',
    )
    expect(spriteSrc('front.png')).toBe('front.png')
  })

  it('keeps the side when resolving the animated version', () => {
    expect(animatedSrc(`${RAW}back/6.png`)).toMatch(/showdown\/back\/6\.gif$/)
    expect(animatedSrc(`${RAW}6.png`)).toMatch(/showdown\/6\.gif$/)
    expect(animatedSrc('front.png')).toBeNull()
    expect(dexIdFromUrl(`${RAW}back/6.png`)).toBe(6)
  })
})
