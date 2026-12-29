import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import {
  listRooms,
  createRoom,
  joinRoomByCode,
  describeApiError,
  type RoomSummary,
} from '../lib/api'
import {
  normalizeRoomCode,
  roomMode,
  roomModeLabel,
  roomStatusLabel,
} from '../lib/rooms'
import { onSocketEvent, reconnectSocket } from '../lib/socket'
import { validateNickname } from '../lib/validation'
import ErrorBanner from '../components/ErrorBanner'
import ScreenTopbar from '../components/ScreenTopbar'
import RulesModal from '../components/RulesModal'
import Icon from '../components/Icon'
import { artworkSrc } from '../lib/pokemonArt'

/**
 * Screen 2: Lobby. Waiting rooms listed from GET /api/rooms, create room
 * (mode + maxPlayers) and join-by-code via REST, and a "Cambiar apodo"
 * control. After a successful create/join the room shell is stored and the
 * app proceeds to team select; errors render an inline banner with manual
 * retry (no automatic redirects).
 */

function WaitingRoomCard({
  room,
  onJoin,
}: {
  room: RoomSummary
  onJoin: (code: string) => Promise<void>
}) {
  const [joining, setJoining] = useState(false)
  const mode = roomMode(room.max_players)
  const full = room.player_count >= room.max_players
  const joinable = room.status === 'waiting' && !full

  async function join() {
    setJoining(true)
    try {
      await onJoin(room.code)
    } finally {
      setJoining(false)
    }
  }

  return (
    <li
      className={`room-card room-card--${mode}${full ? ' room-card--full' : ''}`}
      data-testid="room-card"
    >
      <span className="room-card__mode">{roomModeLabel(mode)}</span>
      <span className="room-code" data-testid="room-code">
        #{room.code}
      </span>
      <span className="room-card__seats">
        <span className="seat-pips" aria-hidden="true">
          {Array.from({ length: room.max_players }, (_, i) => (
            <span key={i} className={`seat-pip${i < room.player_count ? ' seat-pip--taken' : ''}`} />
          ))}
        </span>
        <span className="pd-stat">
          {room.player_count}/{room.max_players}
        </span>
        <span className="pd-sr-only">jugadores</span>
      </span>
      {room.status !== 'waiting' && (
        <span className={`pd-badge pd-badge--${room.status}`}>{roomStatusLabel(room.status)}</span>
      )}
      <button
        type="button"
        className="pd-btn pd-btn--secondary"
        disabled={!joinable || joining}
        onClick={() => void join()}
      >
        {full ? 'SALA LLENA' : joining ? 'ENTRANDO…' : 'UNIRSE A LA SALA'}
      </button>
    </li>
  )
}

function RoomList({
  rooms,
  onJoin,
}: {
  rooms: RoomSummary[]
  onJoin: (code: string) => Promise<void>
}) {
  if (rooms.length === 0) {
    return (
      <div className="room-empty">
        <Icon name="stadium" />
        <p className="pd-title">No hay salas esperando entrenadores</p>
        <p className="pd-body">Crea una y comparte el código, o juega contra un bot.</p>
      </div>
    )
  }
  return (
    <ul className="room-grid">
      {rooms.map((room) => (
        <WaitingRoomCard key={room.id} room={room} onJoin={onJoin} />
      ))}
    </ul>
  )
}

const MODES: { maxPlayers: 2 | 4; title: string; desc: string; dexId: number; tone: string }[] = [
  {
    maxPlayers: 2,
    title: 'Duelo individual',
    desc: 'Dos entrenadores, un combate',
    dexId: 150,
    tone: 'duel',
  },
  {
    maxPlayers: 4,
    title: 'Torneo de entrenadores',
    desc: 'Cuatro entrenadores: semifinales y final',
    dexId: 149,
    tone: 'cup',
  },
]

function CreateRoomForm({ onCreated }: { onCreated: (maxPlayers: 2 | 4) => Promise<void> }) {
  const [pending, setPending] = useState(false)

  async function create(maxPlayers: 2 | 4) {
    setPending(true)
    try {
      await onCreated(maxPlayers)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mode-tiles">
      {MODES.map((mode) => (
        <button
          key={mode.maxPlayers}
          type="button"
          className={`mode-tile mode-tile--${mode.tone}`}
          onClick={() => create(mode.maxPlayers)}
          disabled={pending}
        >
          <span className="mode-tile__text">
            <span className="mode-tile__title">{mode.title}</span>
            <span className="mode-tile__desc">{mode.desc}</span>
          </span>
          <img src={artworkSrc(mode.dexId)} alt="" draggable={false} />
        </button>
      ))}
    </div>
  )
}

function JoinByCodeForm({ onJoin }: { onJoin: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    try {
      await onJoin(normalizeRoomCode(code))
      setCode('')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="quick-join-wrap">
        <input
          type="text"
          className="pd-input"
          placeholder="Código de sala"
          aria-label="Código de sala"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <button type="submit" className="quick-join-submit" aria-label="Unirse" disabled={pending}>
          <Icon name="arrow_forward" />
        </button>
      </div>
    </form>
  )
}

function ChangeNicknameControl() {
  const [, actions] = useMockState()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = validateNickname(value)
    if (message) {
      setError(message)
      return
    }
    actions.setNickname(value.trim())
    setEditing(false)
    setValue('')
    setError(null)
  }

  if (!editing) {
    return (
      <button type="button" className="pd-btn pd-btn--ghost pd-btn--sm" onClick={() => setEditing(true)}>
        <Icon name="edit" />
        <span className="pd-btn__label">CAMBIAR APODO</span>
      </button>
    )
  }

  return (
    <form onSubmit={save} className="nickname-form">
      <input
        type="text"
        className="pd-input"
        placeholder="Nuevo apodo"
        aria-label="Nuevo apodo"
        maxLength={20}
        value={value}
        autoFocus
        onKeyDown={(event) => {
          if (event.key === 'Escape') setEditing(false)
        }}
        onChange={(event) => {
          setValue(event.target.value)
          setError(null)
        }}
      />
      <button type="submit" className="pd-btn pd-btn--secondary pd-btn--sm">
        Guardar
      </button>
      {error && (
        <span role="alert" className="pd-field__error nickname-form__error">
          {error}
        </span>
      )}
    </form>
  )
}

function LobbyScreen() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [wsError, setWsError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)

  // Foreground load: first visit and manual retry. Shows the skeleton.
  const loadRooms = useCallback(() => {
    setError(null)
    setIsLoading(true)
    listRooms()
      .then(setRooms)
      .catch((err: unknown) => setError(describeApiError(err)))
      .finally(() => setIsLoading(false))
  }, [])

  useEffect(() => {
    loadRooms()
  }, [loadRooms])

  // Background refresh: swaps the list in place, so the polling never flashes
  // the skeleton nor drops the player's focus. A failed poll keeps the last
  // known list; the next one recovers it.
  const refreshRooms = useCallback(() => {
    listRooms()
      .then((next) => {
        setRooms(next)
        setError(null)
      })
      .catch(() => {})
  }, [])

  // Poll the room list while the lobby is mounted so abandoned/finished rooms
  // drop off the view without a manual refresh (QA-round-2: "salas fantasma").
  // GET /api/rooms already returns only rooms with a connected player.
  useEffect(() => {
    const id = window.setInterval(refreshRooms, 7000)
    return () => window.clearInterval(id)
  }, [refreshRooms])

  // First lobby visit of the session: pop the rules modal automatically. The
  // "Reglas del juego" button (below) still reopens it on demand.
  useEffect(() => {
    try {
      if (!sessionStorage.getItem('pd:rules-seen')) {
        setRulesOpen(true)
        sessionStorage.setItem('pd:rules-seen', '1')
      }
    } catch {
      // sessionStorage unavailable (private mode / blocked) — skip the auto-open.
    }
  }, [])

  // Generic WS disconnect/reconnect banner (decision #1, obs #192): no
  // countdown of the backend grace window, manual retry only — the roster
  // restores from the next room:state automatically on reconnect.
  // connect_error (session rejected or handshake failure, spec "Expired/
  // Invalid Session Handling") routes through the same inline banner, no
  // exceptions — same behavior as disconnect, no auto-redirect.
  useEffect(() => {
    const offDisconnect = onSocketEvent('disconnect', () => {
      setWsError('Se perdió la conexión con el servidor')
    })
    const offConnectError = onSocketEvent('connect_error', () => {
      setWsError('No se pudo conectar con el servidor')
    })
    const offConnect = onSocketEvent('connect', () => {
      setWsError(null)
    })
    return () => {
      offDisconnect()
      offConnectError()
      offConnect()
    }
  }, [])

  async function handleCreated(maxPlayers: 2 | 4) {
    setError(null)
    try {
      const room = await createRoom(maxPlayers)
      actions.receiveRoomShell({
        code: room.code,
        maxPlayers,
        status: room.status,
      })
      // Establish the WS room subscription so the live roster arrives via
      // room:state (design data flow: roomShellReceived → room:join).
      actions.joinRoomWs(room.code)
      navigate('/team-select')
    } catch (err) {
      setError(describeApiError(err))
    }
  }

  async function handleJoin(code: string) {
    setError(null)
    try {
      const room = await joinRoomByCode(code, state.player.nickname)
      actions.receiveRoomShell({
        code: room.code,
        maxPlayers: room.max_players,
        status: room.status,
      })
      actions.joinRoomWs(room.code)
      navigate('/team-select')
    } catch (err) {
      setError(describeApiError(err))
    }
  }

  return (
    <div className="pd-page lobby-shell">
      <ScreenTopbar nickname={state.player.nickname}>
        <ChangeNicknameControl />
        <button type="button" className="pd-btn pd-btn--ghost pd-btn--sm" onClick={() => setRulesOpen(true)}>
          <Icon name="menu_book" />
          <span className="pd-btn__label">Reglas del juego</span>
        </button>
        <button type="button" className="pd-btn pd-btn--ghost pd-btn--sm" onClick={() => navigate('/')}>
          <Icon name="logout" />
          <span className="pd-btn__label">Volver al inicio</span>
        </button>
      </ScreenTopbar>

      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}

      <div className="lobby-body">
        <aside className="lobby-side" aria-label="Crear o unirse">
          <h2 className="pd-title">Crear sala</h2>
          <CreateRoomForm onCreated={handleCreated} />
          <h2 className="pd-title">¿Tienes un código?</h2>
          <JoinByCodeForm onJoin={handleJoin} />
        </aside>

        <main id="main-content" className="lobby-main">
          <h1 className="pd-title pd-title--lg">SALAS DE BATALLA</h1>

          {wsError && (
            <ErrorBanner
              message={wsError}
              onRetry={() => {
                reconnectSocket()
                loadRooms()
              }}
            />
          )}
          {error && <ErrorBanner message={error} onRetry={loadRooms} />}
          {isLoading && !error ? (
            <div role="status" aria-label="Cargando salas" aria-busy="true" className="room-grid">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="pd-sprite-slot" aria-hidden="true" />
              ))}
            </div>
          ) : !error ? (
            <RoomList rooms={rooms} onJoin={handleJoin} />
          ) : null}
        </main>
      </div>
    </div>
  )
}

export default LobbyScreen
export { WaitingRoomCard, RoomList, CreateRoomForm, JoinByCodeForm, ChangeNicknameControl }