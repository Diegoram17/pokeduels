import { useSyncExternalStore } from 'react'
import { crySrc, dexIdFromUrl } from './pokemonArt'

// Pokémon cries, played only in response to a player action. The mute
// preference is remembered across sessions.

const MUTED_KEY = 'pd:muted'
// The cry files are recorded about twice as loud as the music: this levels them.
const CRY_VOLUME = 0.18

const subscribers = new Set<() => void>()
let current: HTMLAudioElement | null = null
let muted = readMuted()

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(next: boolean): void {
  muted = next
  if (next) current?.pause()
  try {
    localStorage.setItem(MUTED_KEY, next ? '1' : '0')
  } catch {
    // Storage unavailable: the preference lasts until the tab closes.
  }
  subscribers.forEach((notify) => notify())
}

export function useMuted(): boolean {
  return useSyncExternalStore(
    (notify) => {
      subscribers.add(notify)
      return () => subscribers.delete(notify)
    },
    () => muted,
  )
}

export function playCryById(dexId: number): void {
  if (muted) return
  current?.pause()
  current = new Audio(crySrc(dexId))
  current.volume = CRY_VOLUME
  // Autoplay policies or an unsupported codec only cost us the sound.
  current.play()?.catch(() => {})
}

/** Plays the cry of the Pokémon a sprite URL belongs to; no-op for unknown URLs. */
export function playCry(spriteUrl: string | undefined): void {
  const id = dexIdFromUrl(spriteUrl)
  if (id != null) playCryById(id)
}
