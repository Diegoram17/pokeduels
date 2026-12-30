import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { AttackEvent, DuelPokemonState, DuelState } from '../schema'
import { isBasicAttack } from '../../lib/duelBoard'
import { fromWireMoveIndex } from '../../lib/moveIndex'
import { playHit } from '../../lib/sound'

/** A strike being replayed: the damage pop-up and impact over the defender. */
export interface Strike {
  key: string
  target: 'human' | 'rival'
  damage: number
  effectiveness: number
  /** The attack's type, or null for the typeless basic attack. */
  type: string | null
}

/** The two pokemon that fought a round, kept on the field while it replays. */
export interface Fighters {
  human: DuelPokemonState | undefined
  rival: DuelPokemonState | undefined
}

interface Round {
  key: string
  duelId: string
  sequence: AttackEvent[]
  humanId: number
  fighters: Fighters
}

// Seconds into the lunge at which the blow lands (matches the CSS delays).
const IMPACT_DELAY = 0.18

// Safety release: the replay advances on `animationend`. If that event never
// fires (a broken sprite, a detached node), the control lock would stick
// forever, so it is forced off well past any real round (~2 s).
const REPLAY_MAX_MS = 8000

const roundKey = (duel: DuelState) => `${duel.duelId}:${duel.turnNumber}`

/**
 * Who fought the round. The snapshot that reports a KO has already taken the
 * loser off the field, so that side is found by who fainted since the last one.
 */
function fightersOf(
  pokemon: DuelPokemonState[],
  before: DuelPokemonState[],
  humanId: number,
): Fighters {
  const alreadyOut = new Set(
    before.filter((p) => p.fainted).map((p) => `${p.ownerId}:${p.pokemonId}`),
  )
  const pick = (mine: boolean) => {
    const side = pokemon.filter((p) => (p.ownerId === humanId) === mine)
    return (
      side.find((p) => p.fainted && !alreadyOut.has(`${p.ownerId}:${p.pokemonId}`)) ??
      side.find((p) => p.isActive)
    )
  }
  return { human: pick(true), rival: pick(false) }
}

/**
 * Replays a resolved round over the arena sprites, in server order: the
 * attacker lunges, the defender shakes and, on a KO, drops. The CSS classes own
 * the timing and each step advances on `animationend`; `skipped`/`rejected`
 * events are stepped over.
 *
 * `replaying` is true from the very render that brings the round, so the screen
 * can lock its controls and hold any navigation until the KO has been seen.
 * `fighters` is who to draw meanwhile.
 *
 * A round plays once: the one present on mount counts as played, so a refresh
 * or a trip to the swap screen never repeats it. `prefers-reduced-motion`
 * collapses the keyframes and the sequence completes at once.
 */
export function useAttackReplay(
  duel: DuelState | null,
  pokemon: DuelPokemonState[],
  playerId: string | null,
  humanSpriteRef: RefObject<HTMLImageElement | null>,
  rivalSpriteRef: RefObject<HTMLImageElement | null>,
): { replaying: boolean; strikes: Strike[]; fighters: Fighters | null } {
  const [seenKey, setSeenKey] = useState(duel ? roundKey(duel) : null)
  const [lastPokemon, setLastPokemon] = useState(pokemon)
  const [round, setRound] = useState<Round | null>(null)
  const [strikes, setStrikes] = useState<Strike[]>([])

  // State derived from the incoming snapshot, adjusted during render so that no
  // effect ever runs with a finished round that has not been replayed.
  if (pokemon !== lastPokemon) setLastPokemon(pokemon)
  const sequence = duel?.attackSequence
  if (duel && sequence?.length && roundKey(duel) !== seenKey) {
    const humanId = Number(playerId)
    setSeenKey(roundKey(duel))
    setStrikes([])
    setRound({
      key: roundKey(duel),
      duelId: duel.duelId,
      sequence,
      humanId,
      fighters: fightersOf(pokemon, lastPokemon, humanId),
    })
  }

  useEffect(() => {
    if (!round) return
    const { sequence, humanId, fighters } = round
    const cleanups: (() => void)[] = []
    const finish = () => setRound(null)

    /** Adds a class for the length of the element's next animation. */
    const animate = (el: HTMLElement, className: string, then: () => void) => {
      el.classList.add(className)
      el.addEventListener('animationend', then, { once: true })
      cleanups.push(() => {
        el.classList.remove(className)
        el.removeEventListener('animationend', then)
      })
    }

    const play = (index: number) => {
      const event = sequence[index]
      if (!event) return finish()
      if (event.type !== 'resolved') return play(index + 1)

      const byHuman = event.playerId === humanId
      const attackerEl = byHuman ? humanSpriteRef.current : rivalSpriteRef.current
      const defenderEl = byHuman ? rivalSpriteRef.current : humanSpriteRef.current
      const attacker = byHuman ? fighters.human : fighters.rival
      const typed =
        event.moveIndex != null && !isBasicAttack(fromWireMoveIndex(event.moveIndex))
      const effectiveness = Number(event.effectiveness ?? 1)
      const strike: Strike = {
        key: `${round.key}:${index}`,
        target: byHuman ? 'rival' : 'human',
        damage: Number(event.damage ?? 0),
        effectiveness,
        type: typed ? (attacker?.type ?? null) : null,
      }
      setStrikes((shown) => [...shown.filter((s) => s.key !== strike.key), strike])
      playHit(effectiveness, IMPACT_DELAY)
      if (!attackerEl || !defenderEl) return finish()

      const arena = effectiveness > 1 ? defenderEl.closest('.duel-arena') : null
      arena?.classList.add('pd-quake')
      defenderEl.classList.add('pd-shake')
      const settle = () => {
        arena?.classList.remove('pd-quake')
        defenderEl.classList.remove('pd-shake')
      }
      cleanups.push(settle)

      const lunge = byHuman ? 'pd-lunge--human' : 'pd-lunge--rival'
      animate(attackerEl, lunge, () => {
        attackerEl.classList.remove(lunge)
        settle()
        const next = () => play(index + 1)
        if (event.fainted) animate(defenderEl, 'pd-faint', next)
        else next()
      })
    }

    play(0)
    const timeout = setTimeout(finish, REPLAY_MAX_MS)
    return () => {
      clearTimeout(timeout)
      cleanups.forEach((cleanup) => cleanup())
    }
  }, [round, humanSpriteRef, rivalSpriteRef])

  // A tournament can open the next duel mid-replay: the old round is dropped.
  const live = round != null && round.duelId === duel?.duelId ? round : null
  return {
    replaying: live != null,
    strikes: strikes.filter((s) => s.key.startsWith(`${duel?.duelId}:`)),
    fighters: live?.fighters ?? null,
  }
}
