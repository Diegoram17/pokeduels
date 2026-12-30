// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import type { DuelState } from '../../state/schema'
import { trackFor, type Track } from '../music'

function duel(over: Partial<DuelState> = {}): DuelState {
  return {
    duelId: '1',
    slot: '1v1',
    phase: 'awaiting_actions',
    turnNumber: 1,
    winnerId: null,
    endReason: null,
    opponentDisconnected: false,
    lastRejection: null,
    ...over,
  }
}

describe('trackFor', () => {
  it.each([
    ['/', 'selection'],
    ['/lobby', 'selection'],
    ['/wait-room', 'selection'],
    ['/team-select', 'selection'],
    ['/duel', 'battle'],
    ['/swap', 'battle'],
    ['/ranking', 'victory'],
    ['/unknown', null],
  ])('maps %s to %s', (path, track) => {
    expect(trackFor(path, null, '10')).toBe(track)
  })

  it('celebrates a won duel and keeps the battle theme after a lost one', () => {
    const finished = duel({ phase: 'finished', winnerId: '10' })
    expect(trackFor('/duel', finished, '10')).toBe('victory')
    expect(trackFor('/duel', finished, '20')).toBe('battle')
  })

  it('keeps celebrating a won 1v1 in the wait room, until the duel is cleared', () => {
    const finished = duel({ phase: 'finished', winnerId: '10' })
    expect(trackFor('/wait-room', finished, '10')).toBe('victory')
    expect(trackFor('/wait-room', finished, '20')).toBe('selection')
    expect(trackFor('/wait-room', null, '10')).toBe('selection')
    expect(trackFor('/lobby', finished, '10')).toBe('selection')
  })

  it('keeps the battle theme while the duel is running', () => {
    expect(trackFor('/duel', duel(), '10')).toBe('battle')
  })
})

describe('useBackgroundMusic', () => {
  class FakeSource {
    buffer: { url: string } | null = null
    loop = false
    loopStart = 0
    loopEnd = 0
    start = vi.fn()
    stop = vi.fn()
    connect = (node: unknown) => node
  }
  let sources: FakeSource[]
  let state: 'suspended' | 'running'
  let blocked: boolean
  let fetchMock: ReturnType<typeof vi.fn>
  let setMuted: (next: boolean) => void
  let useBackgroundMusic: (track: Track | null) => void

  class FakeContext {
    currentTime = 0
    destination = {}
    get state() {
      return state
    }
    resume = async () => {
      if (!blocked) state = 'running'
    }
    suspend = async () => {
      state = 'suspended'
    }
    decodeAudioData = async (url: string) => ({ url })
    createBufferSource = () => {
      const source = new FakeSource()
      sources.push(source)
      return source
    }
    createGain = () => ({
      gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: (node: unknown) => node,
    })
  }

  beforeEach(async () => {
    sources = []
    state = 'suspended'
    blocked = false
    fetchMock = vi.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => url }))
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', fetchMock)
    // The player is a module singleton: each test gets a fresh one.
    vi.resetModules()
    ;({ useBackgroundMusic } = await import('../music'))
    ;({ setMuted } = await import('../sound'))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve)) })
  const begin = async (track: Track | null) => {
    const view = renderHook(({ track }) => useBackgroundMusic(track), { initialProps: { track } })
    await flush()
    return view
  }

  it('loops between the points of the track and does not restart it', async () => {
    const { rerender } = await begin('battle')
    rerender({ track: 'battle' })
    await flush()
    expect(sources).toHaveLength(1)
    expect(sources[0].start).toHaveBeenCalledTimes(1)
    expect(sources[0].loop).toBe(true)
    expect(sources[0].loopStart).toBeGreaterThan(0)
    expect(sources[0].loopEnd).toBeGreaterThan(sources[0].loopStart)
  })

  it('keeps the old track playing until the next one is ready, then fades it out', async () => {
    const { rerender } = await begin('battle')
    rerender({ track: 'victory' })
    expect(sources[0].stop).not.toHaveBeenCalled()
    await flush()
    expect(sources).toHaveLength(2)
    expect(sources[1].start).toHaveBeenCalled()
    expect(sources[0].stop).toHaveBeenCalledWith(0.8)
  })

  it('keeps the old track when the next one fails to load', async () => {
    const { rerender } = await begin('battle')
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    rerender({ track: 'victory' })
    await flush()
    expect(sources).toHaveLength(1)
    expect(sources[0].stop).not.toHaveBeenCalled()
  })

  it('only starts the last track when screens change quickly', async () => {
    const { rerender } = await begin(null)
    rerender({ track: 'selection' })
    rerender({ track: 'battle' })
    await flush()
    expect(sources).toHaveLength(1)
    expect(sources[0].buffer?.url).toContain('battle')
  })

  const urls = () => sources.map((source) => source.buffer?.url)

  it('plays the intro once and starts the menu loop when it ends', async () => {
    const { rerender } = await begin('selection')
    const [menu, intro] = sources
    expect(intro.buffer?.url).toContain('opening')
    expect(intro.loop).toBe(false)
    expect(intro.start).toHaveBeenCalledWith(0, 0.5)
    expect(menu.buffer?.url).toContain('selection')
    expect(menu.loop).toBe(true)
    expect(menu.start.mock.calls[0][0]).toBeCloseTo(11.2)

    rerender({ track: 'battle' })
    await flush()
    // A duel during the intro also cancels the menu loop waiting behind it.
    expect(menu.stop).toHaveBeenCalled()
    expect(intro.stop).toHaveBeenCalled()

    rerender({ track: 'selection' })
    await flush()
    expect(urls().filter((url) => url?.includes('opening'))).toHaveLength(1)
    expect(sources).toHaveLength(4)
  })

  it('skips the intro when the visit starts in a duel', async () => {
    const { rerender } = await begin('battle')
    rerender({ track: 'selection' })
    await flush()
    expect(urls().some((url) => url?.includes('opening'))).toBe(false)
  })

  it('starts the menu loop right away when the intro fails to load', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('opening')) throw new Error('offline')
      return { ok: true, arrayBuffer: async () => url }
    })
    await begin('selection')
    expect(sources).toHaveLength(1)
    expect(sources[0].start).toHaveBeenCalledWith(0)
  })

  it('retries on the first interaction when autoplay is blocked', async () => {
    blocked = true
    await begin('selection')
    expect(state).toBe('suspended')
    blocked = false
    fireEvent.click(document.body)
    expect(state).toBe('running')
  })

  it('follows the mute switch and downloads nothing while muted', async () => {
    act(() => setMuted(true))
    await begin('battle')
    expect(fetchMock).not.toHaveBeenCalled()
    act(() => setMuted(false))
    await flush()
    expect(sources).toHaveLength(1)
    expect(state).toBe('running')
    act(() => setMuted(true))
    expect(state).toBe('suspended')
    fireEvent.click(document.body)
    expect(state).toBe('suspended')
  })

  it('pauses while the tab is hidden', async () => {
    await begin('battle')
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    expect(state).toBe('suspended')
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(state).toBe('running')
  })
})
