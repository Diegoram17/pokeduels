import { TURN_TIMEOUT_SECONDS } from './duelBoard'

/**
 * Deadline of the running turn, handed over in the router state when moving
 * between the board and the swap screen so the countdown does not restart.
 */
export interface TurnClock {
  turn: number
  endsAt: number
}

export function startClock(turn: number, seconds = TURN_TIMEOUT_SECONDS): TurnClock {
  return { turn, endsAt: Date.now() + seconds * 1000 }
}

/** Seconds left for `turn` in a handed-over clock; a full turn when it is another turn's. */
export function secondsLeft(clock: unknown, turn: number): number {
  const { turn: clockTurn, endsAt } = (clock ?? {}) as Partial<TurnClock>
  if (clockTurn !== turn || typeof endsAt !== 'number') return TURN_TIMEOUT_SECONDS
  return Math.min(TURN_TIMEOUT_SECONDS, Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
}
