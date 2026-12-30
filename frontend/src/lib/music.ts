import { useEffect } from 'react'
import battle from '../assets/music/battle.mp3'
import opening from '../assets/music/opening.mp3'
import selection from '../assets/music/selection.mp3'
import victory from '../assets/music/victory.mp3'
import type { DuelState } from '../state/schema'
import { useMuted } from './sound'

// Looping background music, one track per stage of the game. It shares the
// mute switch with the cries.
//
// Web Audio rather than <audio loop>: it jumps between two exact points, so the
// loop has no gap. The files are cut for it: the audio around `loopStart` is
// repeated around `loopEnd`, which hides the jump even if a browser decodes the
// mp3 a few milliseconds off. Replacing a file means finding its points again.

const TRACKS = {
  selection: { url: selection, loopStart: 28.6397, loopEnd: 69.9413 },
  battle: { url: battle, loopStart: 31.358, loopEnd: 114.0282 },
  victory: { url: victory, loopStart: 6.2487, loopEnd: 48.1528 },
}
// Played once per visit, before the first track. `from` skips the silence at the
// start of the file; the next track enters at `to`, under the last note's decay.
const INTRO = { url: opening, from: 0.5, to: 11.7 }
const MUSIC_VOLUME = 0.4
const FADE_SECONDS = 0.8

export type Track = keyof typeof TRACKS

const ROUTE_TRACKS: Record<string, Track> = {
  '/': 'selection',
  '/lobby': 'selection',
  '/wait-room': 'selection',
  '/team-select': 'selection',
  '/duel': 'battle',
  '/swap': 'battle',
  '/ranking': 'victory',
}

/** The track for a screen; winning a duel switches to the victory theme right away. */
export function trackFor(
  pathname: string,
  duel: DuelState | null,
  playerId: string | null,
): Track | null {
  const won = duel?.phase === 'finished' && duel.winnerId != null && duel.winnerId === playerId
  if (pathname === '/duel' && won) return 'victory'
  return ROUTE_TRACKS[pathname] ?? null
}

interface Voice {
  track: Track
  sources: AudioBufferSourceNode[]
  gain: GainNode
}

let context: AudioContext | null = null
let playing: Voice | null = null
let introPending = true

function getContext(): AudioContext | null {
  if (!context && typeof AudioContext !== 'undefined') context = new AudioContext()
  return context
}

async function load(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Music request failed: ${response.status}`)
  return ctx.decodeAudioData(await response.arrayBuffer())
}

function fadeOut(ctx: AudioContext): void {
  if (!playing) return
  const { sources, gain } = playing
  const end = ctx.currentTime + FADE_SECONDS
  gain.gain.setValueAtTime(MUSIC_VOLUME, ctx.currentTime)
  gain.gain.linearRampToValueAtTime(0, end)
  // Also cancels a track still waiting for the intro to end.
  sources.forEach((source) => source.stop(end))
  playing = null
}

function start(ctx: AudioContext, track: Track, buffer: AudioBuffer, intro: AudioBuffer | null): void {
  const gain = ctx.createGain()
  gain.gain.value = MUSIC_VOLUME
  gain.connect(ctx.destination)

  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.loopStart = TRACKS[track].loopStart
  source.loopEnd = TRACKS[track].loopEnd
  source.connect(gain)
  const sources = [source]

  let startAt = ctx.currentTime
  if (intro) {
    const introSource = ctx.createBufferSource()
    introSource.buffer = intro
    introSource.connect(gain)
    introSource.start(startAt, INTRO.from)
    sources.push(introSource)
    startAt += INTRO.to - INTRO.from
  }
  source.start(startAt)

  introPending = false
  playing = { track, sources, gain }
}

export function useBackgroundMusic(track: Track | null): void {
  const muted = useMuted()

  // Nothing is downloaded while muted.
  useEffect(() => {
    if (muted || playing?.track === track) return
    const ctx = getContext()
    if (!ctx) return
    if (!track) {
      fadeOut(ctx)
      return
    }
    let cancelled = false
    // The previous track keeps playing until the next one is ready.
    const withIntro = introPending && track === 'selection'
    Promise.all([
      load(ctx, TRACKS[track].url),
      // Without the intro the track simply starts right away.
      withIntro ? load(ctx, INTRO.url).catch(() => null) : null,
    ])
      .then(([buffer, intro]) => {
        if (cancelled) return
        fadeOut(ctx)
        start(ctx, track, buffer, intro)
      })
      .catch(() => {
        // Offline or an unsupported codec only costs us the music.
      })
    return () => {
      cancelled = true
    }
  }, [track, muted])

  // Suspending the context keeps the position, so the music resumes where it was.
  useEffect(() => {
    const sync = () => {
      if (!context) return
      if (muted || document.hidden) context.suspend().catch(() => {})
      // Autoplay is blocked until the player interacts: the listeners below retry.
      else if (context.state !== 'running') context.resume().catch(() => {})
    }
    sync()
    const events = ['click', 'keydown', 'visibilitychange']
    events.forEach((name) => document.addEventListener(name, sync))
    return () => events.forEach((name) => document.removeEventListener(name, sync))
  }, [muted])
}
