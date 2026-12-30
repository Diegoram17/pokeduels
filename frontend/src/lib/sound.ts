import { useSyncExternalStore } from 'react'
import { crySrc, dexIdFromUrl } from './pokemonArt'

// Sound effects: Pokémon cries, played only in response to a player action, and
// the blows of a duel. The mute preference is remembered across sessions.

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

let context: AudioContext | null = null

/** The Web Audio context shared by music and effects; null where unsupported. */
export function audioContext(): AudioContext | null {
  if (!context && typeof AudioContext !== 'undefined') context = new AudioContext()
  return context
}

const HITS = {
  weak: { volume: 0.18, cutoff: 500, seconds: 0.12 },
  normal: { volume: 0.32, cutoff: 1400, seconds: 0.18 },
  super: { volume: 0.5, cutoff: 2600, seconds: 0.3 },
}

/** A blow, synthesized as a burst of noise over a low thump; heavier when super effective. */
export function playHit(effectiveness: number, delay = 0): void {
  const ctx = muted ? null : audioContext()
  if (!ctx) return
  const { volume, cutoff, seconds } =
    HITS[effectiveness > 1 ? 'super' : effectiveness < 1 ? 'weak' : 'normal']
  const start = ctx.currentTime + delay
  const end = start + seconds

  const gain = ctx.createGain()
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.001, end)
  gain.connect(ctx.destination)

  const noise = ctx.createBufferSource()
  noise.buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const samples = noise.buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  noise.connect(filter).connect(gain)
  noise.start(start)

  const thump = ctx.createOscillator()
  thump.frequency.setValueAtTime(170, start)
  thump.frequency.exponentialRampToValueAtTime(45, end)
  thump.connect(gain)
  thump.start(start)
  thump.stop(end)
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
