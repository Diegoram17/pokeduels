import { useEffect, useState } from 'react'
import { TURN_TIMEOUT_SECONDS } from '../lib/duelBoard'

const RADIUS = 26
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const URGENT_SECONDS = 3

export interface TurnTimerProps {
  /** Seconds the countdown starts from when `turnKey` changes. */
  seconds: number
  active: boolean
  turnKey: number
}

/**
 * Presentation-only turn countdown (#10): it ticks and resets per turn but
 * NEVER submits an action on expiry — the server owns turn resolution.
 */
export default function TurnTimer({ seconds, active, turnKey }: TurnTimerProps) {
  const [remaining, setRemaining] = useState(seconds)

  // Reset the countdown whenever a new turn starts.
  useEffect(() => {
    setRemaining(seconds)
  }, [seconds, turnKey])

  // One 1-second tick per remaining unit while the timer is armed.
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000)
    return () => clearInterval(id)
  }, [active, turnKey, seconds])

  const left = remaining / TURN_TIMEOUT_SECONDS
  return (
    <div
      className={`duel-timer${active && remaining <= URGENT_SECONDS ? ' duel-timer--urgent' : ''}`}
      data-testid="timer-ring"
      role="timer"
      aria-label="Segundos para elegir"
    >
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r={RADIUS} className="duel-timer__track" />
        <circle
          cx="30"
          cy="30"
          r={RADIUS}
          className="duel-timer__left"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - left)}
        />
      </svg>
      <span>{String(remaining).padStart(2, '0')}</span>
    </div>
  )
}
