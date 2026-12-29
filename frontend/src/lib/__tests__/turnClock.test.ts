import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { secondsLeft, startClock } from '../turnClock'
import { TURN_TIMEOUT_SECONDS } from '../duelBoard'

describe('turnClock', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('keeps counting across a screen change within the same turn', () => {
    const clock = startClock(3)
    vi.advanceTimersByTime(4000)
    expect(secondsLeft(clock, 3)).toBe(TURN_TIMEOUT_SECONDS - 4)
    vi.advanceTimersByTime(60_000)
    expect(secondsLeft(clock, 3)).toBe(0)
  })

  it('gives a full turn for another turn or a missing clock', () => {
    const clock = startClock(3)
    vi.advanceTimersByTime(4000)
    expect(secondsLeft(clock, 4)).toBe(TURN_TIMEOUT_SECONDS)
    expect(secondsLeft(null, 1)).toBe(TURN_TIMEOUT_SECONDS)
  })
})
