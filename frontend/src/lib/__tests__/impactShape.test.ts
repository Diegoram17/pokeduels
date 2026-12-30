import { describe, expect, it } from 'vitest'
import { TYPE_LABELS, impactShape } from '../pokemonTypes'

describe('impactShape', () => {
  it('gives every type but normal and fighting its own kind of impact', () => {
    const plain = Object.keys(TYPE_LABELS).filter((type) => impactShape(type) === 'hit')
    expect(plain).toEqual(['normal', 'fighting'])
  })

  it('uses the plain hit for the basic attack', () => {
    expect(impactShape(null)).toBe('hit')
  })
})
