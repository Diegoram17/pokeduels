// @vitest-environment jsdom
// Fase 7 (PR8): the useAttackReplay hook walks the server-authoritative
// attackSequence on each new resolved turn, toggling the CSS-keyframe classes
// (pd-lunge--human / pd-lunge--rival on the attacker sprite, pd-shake on the
// defender) and exposing a `replaying` lock. The resync guard makes a
// duelStateReceived with the same turnNumber a no-op.

import { describe, it, expect, vi } from 'vitest'
import { useRef } from 'react'
import { act, render, fireEvent } from '@testing-library/react'
import { useAttackReplay } from '../useAttackReplay'
import type { AttackEvent, DuelPokemonState, DuelState } from '../../schema'

function makeDuel(turnNumber: number, attackSequence: AttackEvent[] | null): DuelState {
  return {
    duelId: '42',
    slot: '1v1',
    phase: 'awaiting_actions',
    turnNumber,
    winnerId: null,
    endReason: null,
    opponentDisconnected: false,
    lastRejection: null,
    attackSequence,
  }
}

const twoEvents: AttackEvent[] = [
  // Rival (playerId 11) strikes first, then the human (playerId 10).
  { type: 'resolved', playerId: 11, moveIndex: 2, damage: 25, effectiveness: 1, fainted: false },
  { type: 'resolved', playerId: 10, moveIndex: 4, damage: 10, effectiveness: 1, fainted: true },
]

function mon(ownerId: number, over: Partial<DuelPokemonState> = {}): DuelPokemonState {
  return {
    duelId: '42',
    ownerId,
    pokemonId: 1,
    name: 'Mon',
    type: 'fire',
    spriteUrl: '',
    backSpriteUrl: '',
    currentHp: 100,
    ppMove1: 4,
    ppMove2: 4,
    ppMove3: 4,
    isActive: true,
    fainted: false,
    ...over,
  }
}
const NO_POKEMON: DuelPokemonState[] = []

function ReplayHarness({
  duel,
  playerId,
  pokemon = NO_POKEMON,
}: {
  duel: DuelState | null
  playerId: string | null
  pokemon?: DuelPokemonState[]
}) {
  const humanRef = useRef<HTMLImageElement>(null)
  const rivalRef = useRef<HTMLImageElement>(null)
  const { replaying, strikes, fighters } = useAttackReplay(duel, pokemon, playerId, humanRef, rivalRef)
  return (
    <div className="duel-arena" data-testid="arena">
      <output data-testid="fighters">{`${fighters?.human?.name}/${fighters?.rival?.name}`}</output>
      <output data-testid="strikes">{strikes.map((s) => `${s.target}:${s.type}`).join(',')}</output>
      <img ref={humanRef} data-testid="human-sprite" alt="human" src="back-pikachu" />
      <img ref={rivalRef} data-testid="rival-sprite" alt="rival" src="front-snorlax" />
      <button type="button" disabled={replaying}>
        MOVERSE
      </button>
    </div>
  )
}

describe('useAttackReplay', () => {
  it('walks a 2-event resolved sequence, toggling lunge/shake on the right sprites and locking controls until done', () => {
    // Mount with no duel (lastPlayedTurn = 0), then a turn-2 resolution with a
    // sequence arrives — the replay kicks off.
    const { rerender, getByTestId, getByRole } = render(
      <ReplayHarness duel={null} playerId="10" />,
    )
    const humanSprite = getByTestId('human-sprite')
    const rivalSprite = getByTestId('rival-sprite')
    const moveBtn = getByRole('button', { name: /movers/i })

    rerender(<ReplayHarness duel={makeDuel(2, twoEvents)} playerId="10" />)

    // Step 1: the rival (11) attacks — rival lunges, human shakes, controls lock.
    expect(rivalSprite.classList.contains('pd-lunge--rival')).toBe(true)
    expect(humanSprite.classList.contains('pd-shake')).toBe(true)
    expect(humanSprite.classList.contains('pd-lunge--human')).toBe(false)
    expect(moveBtn).toBeDisabled()

    // animationend on the attacker advances to step 2.
    fireEvent.animationEnd(rivalSprite)
    expect(rivalSprite.classList.contains('pd-lunge--rival')).toBe(false)
    expect(humanSprite.classList.contains('pd-shake')).toBe(false)

    // Step 2: the human (10) attacks — human lunges, rival shakes.
    expect(humanSprite.classList.contains('pd-lunge--human')).toBe(true)
    expect(rivalSprite.classList.contains('pd-shake')).toBe(true)

    fireEvent.animationEnd(humanSprite)

    // That blow was a KO: the rival drops before the controls come back.
    expect(rivalSprite.classList.contains('pd-faint')).toBe(true)
    expect(moveBtn).toBeDisabled()
    fireEvent.animationEnd(rivalSprite)

    // Sequence complete — classes cleared, controls released.
    expect(humanSprite.classList.contains('pd-lunge--human')).toBe(false)
    expect(rivalSprite.classList.contains('pd-shake')).toBe(false)
    expect(moveBtn).toBeEnabled()
  })

  it('does not replay on a resync with the same turnNumber (mount guard + duelStateReceived)', () => {
    // Mount directly at turn 2 WITH a sequence — the mount guard treats the
    // current turn as already played (a fresh mount must not replay old turns).
    const { rerender, getByTestId, getByRole } = render(
      <ReplayHarness duel={makeDuel(2, twoEvents)} playerId="10" />,
    )
    const humanSprite = getByTestId('human-sprite')
    const rivalSprite = getByTestId('rival-sprite')
    const moveBtn = getByRole('button', { name: /movers/i })

    expect(rivalSprite.classList.contains('pd-lunge--rival')).toBe(false)
    expect(humanSprite.classList.contains('pd-shake')).toBe(false)
    expect(moveBtn).toBeEnabled()

    // duelStateReceived resync: same turnNumber, attackSequence null → nothing.
    rerender(<ReplayHarness duel={makeDuel(2, null)} playerId="10" />)
    expect(rivalSprite.classList.contains('pd-lunge--rival')).toBe(false)
    expect(humanSprite.classList.contains('pd-shake')).toBe(false)
    expect(moveBtn).toBeEnabled()

    // Even a same-turn sequence arriving later (e.g. StrictMode double-fire)
    // must not replay — the turn was already marked as played.
    rerender(<ReplayHarness duel={makeDuel(2, twoEvents)} playerId="10" />)
    expect(rivalSprite.classList.contains('pd-lunge--rival')).toBe(false)
    expect(humanSprite.classList.contains('pd-shake')).toBe(false)
    expect(moveBtn).toBeEnabled()
  })

  it('keeps the fainted pokemon on the field until the round has been replayed', () => {
    const before = [mon(10, { name: 'Mine' }), mon(11, { name: 'Loser' }), mon(11, { name: 'Next', pokemonId: 2, isActive: false })]
    const { rerender, getByTestId } = render(
      <ReplayHarness duel={makeDuel(1, null)} playerId="10" pokemon={before} />,
    )
    const ko: AttackEvent[] = [
      { type: 'resolved', playerId: 10, moveIndex: 1, damage: 50, effectiveness: 2, fainted: true },
    ]
    // The snapshot after a KO has already swapped the loser out.
    const after = [before[0], { ...before[1], isActive: false, fainted: true }, { ...before[2], isActive: true }]
    rerender(<ReplayHarness duel={makeDuel(2, ko)} playerId="10" pokemon={after} />)
    expect(getByTestId('fighters')).toHaveTextContent('Mine/Loser')
    expect(getByTestId('arena')).toHaveClass('pd-quake')

    // A resync arriving meanwhile changes nothing.
    rerender(<ReplayHarness duel={makeDuel(2, null)} playerId="10" pokemon={[...after]} />)
    expect(getByTestId('fighters')).toHaveTextContent('Mine/Loser')

    fireEvent.animationEnd(getByTestId('human-sprite'))
    expect(getByTestId('arena')).not.toHaveClass('pd-quake')
    fireEvent.animationEnd(getByTestId('rival-sprite'))
    expect(getByTestId('fighters')).toHaveTextContent('undefined/undefined')
  })

  it("gives each strike the attacker's type, and none to the basic attack", () => {
    const pokemon = [mon(10, { type: 'water' }), mon(11, { type: 'grass' })]
    const { rerender, getByTestId } = render(<ReplayHarness duel={null} playerId="10" />)
    const events = twoEvents.map((event) => ({ ...event, fainted: false }))
    rerender(<ReplayHarness duel={makeDuel(2, events)} playerId="10" pokemon={pokemon} />)
    fireEvent.animationEnd(getByTestId('rival-sprite'))
    expect(getByTestId('strikes')).toHaveTextContent('human:grass,rival:null')
  })

  it('releases the control lock after a hard ceiling even if animationend never fires (QA-round-2 freeze guard)', () => {
    vi.useFakeTimers()
    try {
      const { rerender, getByRole } = render(
        <ReplayHarness duel={null} playerId="10" />,
      )
      const moveBtn = getByRole('button', { name: /movers/i })

      // A new turn with a sequence starts the replay and locks controls.
      act(() => {
        rerender(<ReplayHarness duel={makeDuel(2, twoEvents)} playerId="10" />)
      })
      expect(moveBtn).toBeDisabled()

      // jsdom never fires `animationend`, so without the guard the lock sticks
      // forever. Advancing past the ceiling must release it.
      act(() => {
        vi.advanceTimersByTime(8100)
      })
      expect(moveBtn).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })
})