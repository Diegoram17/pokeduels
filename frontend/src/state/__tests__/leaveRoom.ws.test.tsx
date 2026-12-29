// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { io } from 'socket.io-client'
import { MockStateProvider } from '../MockStateProvider'
import { useMockState } from '../useMockState'
import { disconnectSocket } from '../../lib/socket'

vi.mock('socket.io-client', () => ({ io: vi.fn() }))

const handlers = new Map<string, (payload?: unknown) => void>()
const socket = {
  on: vi.fn((event: string, handler: (payload?: unknown) => void) => handlers.set(event, handler)),
  off: vi.fn((event: string) => handlers.delete(event)),
  emit: vi.fn(),
  disconnect: vi.fn(),
}

const roomState = (code: string) => ({
  roomId: 1,
  code,
  status: 'waiting',
  maxPlayers: 2,
  players: [{ playerId: 10, nickname: 'Ash', ready: false, connected: true }],
})

function Harness() {
  const [state, actions] = useMockState()
  return (
    <>
      <span data-testid="room">{state.room?.code ?? 'none'}</span>
      <button onClick={() => actions.sessionEstablished({
            playerId: '10',
            sessionToken: 'token-1',
            nickname: 'Ash',
          })}>
        establish
      </button>
      <button onClick={() => actions.leaveRoomWs()}>leave</button>
      <button onClick={() => actions.resetSession()}>reset</button>
    </>
  )
}

const click = (name: string) => act(() => screen.getByRole('button', { name }).click())
const fire = (event: string, payload: unknown) => act(() => handlers.get(event)?.(payload))

beforeEach(() => {
  localStorage.clear()
  disconnectSocket()
  handlers.clear()
  vi.clearAllMocks()
  vi.mocked(io).mockReturnValue(socket as never)
  render(
    <MockStateProvider>
      <Harness />
    </MockStateProvider>,
  )
  click('establish')
})

describe('leaving a room', () => {
  it('tells the server and ignores a late room:state of the room just left', () => {
    fire('room:state', roomState('AB12'))
    expect(screen.getByTestId('room')).toHaveTextContent('AB12')

    click('leave')
    expect(socket.emit).toHaveBeenCalledWith('room:leave')
    fire('room:state', roomState('AB12'))
    expect(screen.getByTestId('room')).toHaveTextContent('none')

    fire('room:state', roomState('CD34'))
    expect(screen.getByTestId('room')).toHaveTextContent('CD34')
  })
})

describe('play again', () => {
  it('opens a fresh connection for the same player', () => {
    expect(io).toHaveBeenCalledTimes(1)
    click('reset')
    expect(io).toHaveBeenCalledTimes(2)
  })
})
