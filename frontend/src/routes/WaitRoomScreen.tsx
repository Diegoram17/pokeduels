import { Navigate, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { useMockState } from '../state/useMockState'
import Modal from '../components/Modal'
import ScreenTopbar from '../components/ScreenTopbar'
import ErrorBanner from '../components/ErrorBanner'
import Icon from '../components/Icon'
import Sprite from '../components/Sprite'
import BracketTree from '../components/BracketTree'
import type { DuelSlot, RoomState } from '../state/schema'
import { deriveDuelSlot } from '../state/store'
import { buildPlayerList, slotLabel } from '../lib/waitRoom'
import { roomMode, roomModeLabel } from '../lib/rooms'
import { createBot, removeBot, describeApiError } from '../lib/api'
import { fetchCatalog, getCachedCatalog, pokemonById, type Pokemon } from '../lib/catalog'
import { reconnectSocket } from '../lib/socket'
import { useConnectionStatus } from '../hooks/useConnectionStatus'

/**
 * Screen 4: Wait Room (#10 PR 2). Renders the player list, the real bracket
 * tree from tournament:bracket broadcasts (BracketTree), the pending-duel
 * entry button (keyed on pendingDuelId), and the 1v1 PostDuelRematchPanel
 * when a 1v1 duel finished without the room closing (both seats reset to
 * not-ready; each player re-readies via the existing room:ready pipeline or
 * leaves).
 */

function SlotLabel({ slot }: { slot: DuelSlot }) {
  return (
    <>{slot === '1v1' ? 'DUELO 1V1' : slotLabel(slot)}</>
  )
}

/** The six sprites the player drafted, shown on their own seat. */
function OwnTeam() {
  const [state] = useMockState()
  const [catalog, setCatalog] = useState<Pokemon[] | null>(getCachedCatalog)
  const { starterId, rosterIds } = state.teamSelection
  const ids = [starterId, ...rosterIds].filter((id): id is number => id != null)

  // After a reload the catalog cache is cold; the strip is a nicety, so a
  // failed fetch just leaves it out.
  useEffect(() => {
    if (catalog || ids.length === 0) return
    fetchCatalog().then(setCatalog).catch(() => {})
  }, [catalog, ids.length])

  const team = ids.map((id) => pokemonById(catalog, id)).filter((p): p is Pokemon => p != null)
  if (team.length === 0) return null
  return (
    <div className="own-team">
      {team.map((pokemon) => (
        <Sprite key={pokemon.id} url={pokemon.sprite_url} alt={pokemon.name} />
      ))}
    </div>
  )
}

function PlayerRow({
  name,
  isBot,
  ready,
  isSelf = false,
  playerId,
  roomCode,
  onBotRemoved,
}: {
  name: string
  isBot: boolean
  ready: boolean
  isSelf?: boolean
  playerId?: string
  roomCode?: string
  onBotRemoved?: () => void
}) {
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRemoveBot() {
    if (!roomCode || !playerId || !onBotRemoved) return
    setRemoving(true)
    setError(null)
    try {
      await removeBot(roomCode, playerId)
      onBotRemoved()
    } catch (err) {
      setError(describeApiError(err))
    } finally {
      setRemoving(false)
    }
  }

  // The backend marks bots with an emoji prefix; the icon already says it.
  const displayName = isBot ? name.replace(/^🤖\s*/u, '') : name

  return (
    <div className={`player-row${ready ? ' player-row--ready' : ' player-row--pending'}`}>
      <span className="player-row__avatar">
        <Icon name={isBot ? 'smart_toy' : 'person'} fill />
      </span>
      <div className="info">
        <div className="name" style={{ '--len': displayName.length } as CSSProperties}>
          {displayName}
        </div>
        <div className="player-row__state">
          {ready && <Icon name="check_circle" fill />}
          <span>{ready ? 'Preparado' : 'Preparándose'}</span>
        </div>
        {error && (
          <p role="alert" className="pd-field__error">
            {error}
          </p>
        )}
      </div>
      {isSelf && <OwnTeam />}
      {isBot && roomCode && playerId && (
        <button
          type="button"
          className="pd-icon-btn player-row__remove"
          onClick={handleRemoveBot}
          disabled={removing}
          aria-label={`Quitar a ${displayName}`}
        >
          <Icon name={removing ? 'hourglass_top' : 'close'} />
        </button>
      )}
    </div>
  )
}

function PlayerList({
  players,
  maxPlayers = players.length,
  selfId,
  roomCode,
  onBotRemoved,
  emptyAction,
}: {
  players: ReturnType<typeof buildPlayerList>
  maxPlayers?: number
  selfId?: string | null
  roomCode?: string
  onBotRemoved?: () => void
  /** Control rendered inside the first free seat. */
  emptyAction?: ReactNode
}) {
  return (
    <div className={`player-list player-list--${maxPlayers}`} data-testid="player-list">
      {players.map((entry) => (
        <PlayerRow
          key={entry.playerId || entry.name}
          name={entry.name}
          isBot={entry.isBot}
          ready={entry.ready}
          isSelf={selfId != null && entry.playerId === selfId}
          playerId={entry.playerId}
          roomCode={roomCode}
          onBotRemoved={onBotRemoved}
        />
      ))}
      {Array.from({ length: Math.max(0, maxPlayers - players.length) }, (_, index) => (
        <div key={`empty-${index}`} className="player-row player-row--empty">
          <p>Esperando entrenador</p>
          {index === 0 && emptyAction}
        </div>
      ))}
    </div>
  )
}

/**
 * Enter button for a server-announced duel. Visible from the moment the player
 * enters the room but `disabled` (opaque) until the server announces a duel —
 * which the backend does once every seat has readied — then it lights up red
 * and joins via duel:join (design decision: explicit-click gate).
 */
function EnterDuelButton() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const pendingDuelId = state.pendingDuelId
  const duel = state.duel
  // Navigate to /duel only once the join the player explicitly requested has
  // actually resolved (duel:state). Without the guard, any duel:state landing
  // while on the wait-room would yank the user off it — breaking the
  // explicit-click gate and the tournament wait/round view (which shows the
  // live slot label from a duel already in state).
  const requestedDuelIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (requestedDuelIdRef.current && duel?.duelId === requestedDuelIdRef.current) {
      navigate('/duel')
    }
  }, [duel, navigate])

  return (
    <button
      type="button"
      className="pd-btn pd-btn--primary pd-btn--lg enter-combat-btn"
      disabled={pendingDuelId == null}
      onClick={() => {
        if (pendingDuelId == null) return
        requestedDuelIdRef.current = pendingDuelId
        actions.joinDuel(pendingDuelId)
      }}
    >
      ENTRAR AL COMBATE
    </button>
  )
}

function LeaveRoomButton() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const stayRef = useRef<HTMLButtonElement>(null)
  // Leaving a running tournament forfeits the player's next match server-side.
  const forfeits = state.room?.maxPlayers === 4 && state.room.status === 'in_progress'

  function leave() {
    actions.leaveRoomWs()
    navigate('/lobby')
  }

  return (
    <>
      <button
        type="button"
        className="pd-btn pd-btn--ghost"
        onClick={() => (forfeits ? setConfirming(true) : leave())}
      >
        SALIR DE LA SALA
      </button>
      {confirming && (
        <Modal ariaLabel="Abandonar torneo" onClose={() => setConfirming(false)} initialFocusRef={stayRef}>
          <h2 className="pd-title">¿Abandonar el torneo?</h2>
          <p className="pd-body">Si sales ahora, pierdes tu próximo combate.</p>
          <div className="pd-modal__actions">
            <button type="button" className="pd-btn pd-btn--danger" onClick={leave}>
              ABANDONAR
            </button>
            <button type="button" ref={stayRef} className="pd-btn pd-btn--secondary" onClick={() => setConfirming(false)}>
              QUEDARME
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

/** Room code with one-tap copy, so it can be shared with the rival. */
function RoomCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(id)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // Clipboard blocked: the code stays on screen to be typed by hand.
    }
  }

  return (
    <button type="button" className="room-share" onClick={() => void copy()} aria-label={`Copiar código ${code}`}>
      <span className="room-share__code">{code}</span>
      <Icon name={copied ? 'check' : 'content_copy'} />
      <span role="status" className="room-share__hint">
        {copied ? 'Copiado' : 'Copiar código'}
      </span>
    </button>
  )
}

const CONNECTION_LABEL = { online: 'Conectado', connecting: 'Conectando…', offline: 'Sin conexión' }

/** One line telling the player what the room is waiting for. */
function waitingFor(room: RoomState, canEnter: boolean): string {
  if (canEnter) return '¡Todo listo! El combate te espera.'
  const free = room.maxPlayers - room.players.length
  if (free > 0) return free === 1 ? 'Falta un entrenador.' : `Faltan ${free} entrenadores.`
  const pending = room.players.filter((p) => !p.ready)
  if (pending.length === 0) return 'Preparando el combate…'
  return `Falta que se prepare: ${pending.map((p) => p.nickname).join(', ')}.`
}

/**
 * Bot management controls: add a bot to the room (one per click).
 */
function BotManager({ 
  room,
  onBotAdded 
}: { 
  room: RoomState
  onBotAdded: () => void 
}) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const currentPlayers = room.players.length
  const emptySlots = room.maxPlayers - currentPlayers
  const hasEmptySlots = emptySlots > 0

  async function handleAddBots() {
    if (!hasEmptySlots) return
    setAdding(true)
    setError(null)
    try {
      await createBot(room.code)
    } catch (err) {
      setError(describeApiError(err))
    } finally {
      // Refresh even on failure — the request may have partially succeeded.
      onBotAdded()
      setAdding(false)
    }
  }

  if (!hasEmptySlots) return null

  return (
    <>
      <button type="button" className="pd-btn pd-btn--secondary" onClick={handleAddBots} disabled={adding}>
        <Icon name="smart_toy" />
        {adding ? 'AGREGANDO…' : 'AGREGAR BOT'}
      </button>
      {error && (
        <p role="alert" className="pd-field__error">
          {error}
        </p>
      )}
    </>
  )
}

/** Escape must not dismiss the rematch decision — REVANCHA or SALIR only. */
function noop() {}

/**
 * 1v1 post-duel re-ready (#10, re-skinned Fase 7.1): an overlaid modal dialog
 * (not an in-flow card) shown when a 1v1 duel finished and the room stayed
 * in_progress (pendingDuelId null means no rematch has bootstrapped yet).
 * REVANCHA re-readies through the existing room:ready pipeline; SALIR reuses
 * the shared LeaveRoomButton (design: "'SALIR' (existing LeaveRoomButton)").
 */
function PostDuelRematchPanel({
  won,
  onRematch,
}: {
  won: boolean
  onRematch: () => void
}) {
  const rematchRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal ariaLabel="Duelo terminado" onClose={noop} initialFocusRef={rematchRef}>
      <div data-testid="rematch-panel" className={`rematch rematch--${won ? 'won' : 'lost'}`}>
        <h2 className="pd-title pd-title--lg">{won ? '¡GANASTE EL DUELO!' : 'PERDISTE EL DUELO'}</h2>
        <p className="pd-body">La sala sigue abierta. La revancha arranca eligiendo un equipo nuevo.</p>
        <div className="pd-modal__actions pd-modal__actions--stack">
          <button ref={rematchRef} type="button" className="pd-btn pd-btn--primary pd-btn--block" onClick={onRematch}>
            REVANCHA
          </button>
          <LeaveRoomButton />
        </div>
      </div>
    </Modal>
  )
}

function WaitRoomScreen() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const room = state.room
  const [, forceUpdate] = useState(0)
  const connection = useConnectionStatus()

  // Each match starts from a fresh team pick (the backend wipes team_selections
  // on a 1v1 finish). REVANCHA therefore clears the stale client selection and
  // routes to /team-select instead of re-readying in place; rematchDismissed
  // hides the overlay so a browser-back to the wait-room isn't re-trapped.
  const [rematchDismissed, setRematchDismissed] = useState(false)
  const finishedDuelId = state.duel?.phase === 'finished' ? state.duel.duelId : null
  useEffect(() => {
    setRematchDismissed(false)
  }, [finishedDuelId])

  if (!room) {
    return <Navigate to="/lobby" replace />
  }

  const isTournament = roomMode(room.maxPlayers) === 'tournament'
  const liveSlot = state.duel ? deriveDuelSlot(state.duel.duelId, state.tournament) : null
  const players = buildPlayerList(room)

  const showRematch =
    !isTournament &&
    state.duel?.phase === 'finished' &&
    state.pendingDuelId === null &&
    !rematchDismissed
  const won = state.duel?.winnerId === state.player.playerId

  // Find current player's ready state from the room roster
  const currentPlayer = room.players.find((p) => p.playerId === state.player.playerId)
  const isReady = currentPlayer?.ready ?? false

  // Force re-render when bots are added/removed (room state updates via WS)
  const handleBotChange = () => {
    forceUpdate(n => n + 1)
  }

  return (
    <div className="pd-page wait-shell">
      <ScreenTopbar nickname={state.player.nickname}>
        <span className={`connection connection--${connection}`} role="status">
          {CONNECTION_LABEL[connection]}
        </span>
      </ScreenTopbar>

      <main id="main-content" className="wait-main">
        <div className="wait-head">
          <div>
            <h1 className="pd-title pd-title--lg">SALA DE ESPERA</h1>
            <p className="wait-head__meta">
              <span data-testid="slot-label">
                {liveSlot ? <SlotLabel slot={liveSlot} /> : roomModeLabel(roomMode(room.maxPlayers))}
              </span>
              <span>
                <span className="pd-stat">{`${players.length} / ${room.maxPlayers}`}</span> entrenadores
              </span>
            </p>
          </div>
          <RoomCode code={room.code} />
        </div>

        {connection === 'offline' && (
          <ErrorBanner message="Se perdió la conexión con el servidor" onRetry={reconnectSocket} />
        )}

        <PlayerList
          players={players}
          maxPlayers={room.maxPlayers}
          selfId={state.player.playerId}
          roomCode={room.code}
          onBotRemoved={handleBotChange}
          emptyAction={<BotManager room={room} onBotAdded={handleBotChange} />}
        />

        {isTournament && state.tournament && (
          <BracketTree bracket={state.tournament.bracket} room={room} />
        )}

        <div className="wait-side">
          <p className="wait-side__status" aria-live="polite">
            {waitingFor(room, state.pendingDuelId != null)}
          </p>
          <div className="wait-side__main">
            <button
              type="button"
              className={`pd-btn pd-btn--lg ready-toggle${isReady ? ' ready-toggle--on' : ''}`}
              aria-pressed={isReady}
              onClick={() => actions.setReady(!isReady)}
            >
              <Icon name={isReady ? 'check_circle' : 'radio_button_unchecked'} fill={isReady} />
              {isReady ? 'ESTOY LISTO' : 'LISTO'}
            </button>
            <EnterDuelButton />
          </div>
          <div className="wait-side__more">
            <button type="button" className="pd-btn pd-btn--ghost" onClick={() => navigate('/team-select')}>
              CAMBIAR EQUIPO
            </button>
            <LeaveRoomButton />
          </div>
        </div>

        {showRematch && (
          <PostDuelRematchPanel
            won={won}
            onRematch={() => {
              // Drop the finished duel + stale roster so nothing from the last
              // match survives into the rematch (the finish modal keys off
              // duel.phase === 'finished' and would otherwise re-fire after
              // team-select).
              actions.clearDuel()
              actions.updateTeamSelection({ starterId: null, rosterIds: [] })
              setRematchDismissed(true)
              navigate('/team-select')
            }}
          />
        )}
      </main>
    </div>
  )
}

export default WaitRoomScreen
export {
  SlotLabel,
  PlayerList,
  PlayerRow,
  BracketTree,
  EnterDuelButton,
  LeaveRoomButton,
  BotManager,
  PostDuelRematchPanel,
}