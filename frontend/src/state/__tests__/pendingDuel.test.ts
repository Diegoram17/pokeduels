import { describe, expect, it } from 'vitest'
import type { MockState } from '../schema'
import { createInitialState, reduceMockState } from '../store'

const semis = {
  semiA: { duelId: '16', playerA: '25', playerB: '26' },
  semiB: { duelId: '17', playerA: '27', playerB: '28' },
}

function announceSemis(playerId: string) {
  const initial = createInitialState()
  let state: MockState = { ...initial, player: { ...initial.player, playerId } }
  state = reduceMockState(state, { type: 'tournamentBracket', bracket: semis })
  state = reduceMockState(state, { type: 'pendingDuelSet', duelId: '16' })
  return reduceMockState(state, { type: 'pendingDuelSet', duelId: '17' })
}

describe('pendingDuelSet', () => {
  it('keeps the own semifinal when the other one is announced afterwards', () => {
    expect(announceSemis('25').pendingDuelId).toBe('16')
    expect(announceSemis('28').pendingDuelId).toBe('17')
  })

  it('accepts any duel in a 1v1 room, which has no bracket', () => {
    const state = reduceMockState(createInitialState(), { type: 'pendingDuelSet', duelId: '9' })
    expect(state.pendingDuelId).toBe('9')
  })
})
