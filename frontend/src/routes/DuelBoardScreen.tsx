import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import type { AttackEvent, DuelPokemonState, DuelState } from '../state/schema'
import type { MoveIndex } from '../lib/moveIndex'
import Modal from '../components/Modal'
import ScreenTopbar from '../components/ScreenTopbar'
import LeaveRoomButton from '../components/LeaveRoomButton'
import { HudCard } from '../components/PokemonCard'
import { humanActivePokemon, rivalActivePokemon, computePostDuelRoute } from '../lib/duelFlow'
import Icon from '../components/Icon'
import Sprite from '../components/Sprite'
import TurnTimer from '../components/TurnTimer'
import { impactShape, typeLabel } from '../lib/pokemonTypes'
import { rejectionLabel } from '../lib/rejections'
import { playCry } from '../lib/sound'
import { secondsLeft, startClock, type TurnClock } from '../lib/turnClock'
import { useAttackReplay, type Strike } from '../state/hooks/useAttackReplay'
import {
  BASIC_ATTACK_INDEX,
  LEAD_SELECTION_TIMEOUT_SECONDS,
  MOVE_SLOTS,
  isBasicAttack,
  moveDamageLabel,
  moveNameForType,
} from '../lib/duelBoard'

/**
 * Screen 5: Duel Board (#10 PR 2). Server-authoritative gameplay: lead
 * selection submits via WS, moves/switch/surrender emit WS actions, and every
 * outcome renders from server-pushed state. The countdown is cosmetic only
 * (never auto-submits), and finish routing follows the design data flow:
 * 1v1 -> wait-room rematch, bracket+finalRanking -> ranking,
 * bracket+noFinalRanking -> wait/go-now choice.
 */

function MoveButton({
  index,
  disabled,
  pp,
  type,
  chosen,
  onAttack,
}: {
  index: MoveIndex
  disabled: boolean
  pp: number
  type: string | undefined
  chosen: boolean
  onAttack: (index: MoveIndex) => void
}) {
  const basic = isBasicAttack(index)
  return (
    <button
      type="button"
      className={`move-btn${chosen ? ' move-btn--chosen' : ''}`}
      disabled={disabled}
      onClick={() => onAttack(index)}
    >
      <kbd aria-hidden="true">{index + 1}</kbd>
      <span className="move-name">{moveNameForType(type, index)}</span>
      <span className="move-dmg">{moveDamageLabel(index)}</span>
      <span className="move-pp">{basic ? 'PP ∞' : `PP ${pp}/4`}</span>
    </button>
  )
}

function MoveButtonGrid({
  disabled,
  active,
  chosen,
  onAttack,
}: {
  disabled: boolean
  active: DuelPokemonState | undefined
  chosen: MoveIndex | null
  onAttack: (index: MoveIndex) => void
}) {
  // Insufficient-PP prevention: a move with 0 remaining PP is shown disabled
  // and non-selectable (basic attack has infinite PP).
  const ppOf = (index: MoveIndex): number => {
    if (index === BASIC_ATTACK_INDEX) return Infinity
    if (!active) return 0
    if (index === 0) return active.ppMove1
    if (index === 1) return active.ppMove2
    return active.ppMove3
  }

  // Keys 1-4 pick a move: turns last ten seconds.
  useEffect(() => {
    if (disabled) return
    function handleKey(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (document.querySelector('[role="dialog"]')) return
      const index = Number(event.key) - 1
      if (index in MOVE_SLOTS && ppOf(index as MoveIndex) > 0) onAttack(index as MoveIndex)
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  })

  return (
    <div className="move-grid">
      {MOVE_SLOTS.map((_, i) => (
        <MoveButton
          key={i}
          index={i as MoveIndex}
          disabled={disabled || ppOf(i as MoveIndex) <= 0}
          pp={ppOf(i as MoveIndex)}
          type={active?.type}
          chosen={chosen === i}
          onAttack={onAttack}
        />
      ))}
    </div>
  )
}

/** "¡Es supereficaz!" and friends, from the server's multiplier. */
function effectivenessLabel(multiplier: number): string | null {
  if (multiplier > 1) return '¡Supereficaz!'
  if (multiplier < 1) return 'Poco eficaz'
  return null
}

function describeAttack(event: AttackEvent, humanId: number): string | null {
  if (event.type !== 'resolved') return null
  const mine = event.playerId === humanId
  const label = effectivenessLabel(Number(event.effectiveness ?? 1))
  return [
    mine ? `Quitaste ${event.damage} PS.` : `El rival te quitó ${event.damage} PS.`,
    label && (label.endsWith('!') ? label : `${label}.`),
    event.fainted && (mine ? '¡Rival debilitado!' : 'Tu Pokémon se debilitó.'),
  ]
    .filter(Boolean)
    .join(' ')
}

/** Battle text box: the most urgent thing first, then the last round, then the prompt. */
function battleMessage(
  duel: DuelState,
  { humanId, active, chosen }: { humanId: number; active?: DuelPokemonState; chosen: MoveIndex | null },
): string | null {
  if (duel.opponentDisconnected) return 'Tu rival se desconectó. Si no vuelve, ganas el duelo.'
  if (duel.lastRejection) return `Movimiento rechazado: ${rejectionLabel(duel.lastRejection.reason)}.`
  if (duel.phase === 'lead_selection' || duel.phase === 'finished') return null
  if (chosen != null) return `${moveNameForType(active?.type, chosen)} preparado. Esperando al rival…`
  const round = (duel.attackSequence ?? [])
    .map((event) => describeAttack(event, humanId))
    .filter(Boolean)
    .join(' ')
  if (round) return round
  return active ? `¿Qué hará ${active.name}?` : null
}

/** Particles over the defender, shaped and coloured by the attack's type. */
function Impact({ strikes, side }: { strikes: Strike[]; side: Strike['target'] }) {
  return strikes
    .filter((strike) => strike.target === side)
    .map((strike) => (
      <span
        key={strike.key}
        className={`impact impact--${impactShape(strike.type)}${strike.effectiveness > 1 ? ' impact--super' : ''}`}
        data-type={strike.type ?? undefined}
        data-testid="impact"
        aria-hidden="true"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    ))
}

function DamagePop({ strikes, side }: { strikes: Strike[]; side: Strike['target'] }) {
  return strikes
    .filter((strike) => strike.target === side)
    .map((strike) => {
      const label = effectivenessLabel(strike.effectiveness)
      return (
        <span
          key={strike.key}
          className={`damage-pop${strike.effectiveness > 1 ? ' damage-pop--super' : ''}`}
          aria-hidden="true"
        >
          -{strike.damage}
          {label && <small>{label}</small>}
        </span>
      )
    })
}

function LeadPicker({
  roster,
  onPick,
}: {
  roster: DuelPokemonState[]
  onPick: (pokemonId: number) => void
}) {
  // Cosmetic-only countdown (spec: "MUST be cosmetic and MUST NOT auto-submit
  // on expiry") — the server owns lead selection; when the timer hits zero the
  // pick buttons simply remain available.
  const [remaining, setRemaining] = useState(LEAD_SELECTION_TIMEOUT_SECONDS)
  useEffect(() => {
    const id = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000)
    return () => clearInterval(id)
  }, [])
  const picked = roster.find((p) => p.isActive)

  return (
    <div className="lead-picker" data-testid="lead-picker">
      <div className="lead-picker__head">
        <span
          data-testid="lead-countdown"
          className="lead-picker__count"
          role="timer"
          aria-label="Segundos restantes"
        >
          {String(remaining).padStart(2, '0')}
        </span>
        <div>
          <h1 className="pd-title pd-title--lg">ELIGE TU PRIMER POKÉMON</h1>
          <p className="pd-body">
            {picked ? `${picked.name} abrirá el combate. Esperando al rival…` : 'Será el que abra el combate.'}
          </p>
        </div>
      </div>
      <div className="lead-grid">
        {roster.map((p) => (
          <button
            key={p.pokemonId}
            type="button"
            className={`mon-tile lead-card${p.isActive ? ' mon-card--selected' : ''}`}
            data-type={p.type}
            aria-label={p.name}
            aria-pressed={p.isActive}
            onClick={() => {
              playCry(p.spriteUrl)
              onPick(p.pokemonId)
            }}
          >
            <span className="art">
              {p.spriteUrl ? <Sprite url={p.spriteUrl} alt="" variant="animated" /> : <Icon name="pets" />}
            </span>
            <span className="meta">
              <span className="mon-tile__name">{p.name}</span>
              <span className="mon-tile__type">{typeLabel(p.type)}</span>
              <span className="lead-card__cta">{p.isActive ? 'ELEGIDO' : 'ELEGIR'}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Wait-vs-go-now choice shown after a bracket duel while the room is still open. */
function PostDuelChoice({
  waiting,
  onWait,
  onGoNow,
}: {
  waiting: boolean
  onWait: () => void
  onGoNow: () => void
}) {
  if (waiting) {
    return (
      <div data-testid="post-duel-choice" className="post-duel">
        <p role="status" className="pd-title">
          Esperando los resultados finales…
        </p>
      </div>
    )
  }
  return (
    <div data-testid="post-duel-choice" className="post-duel">
      <h2 className="pd-title pd-title--lg">
        ¿ESPERAR O VER RESULTADOS?
      </h2>
      <p className="pd-body">
        Tu duelo terminó y la sala sigue abierta. Puedes esperar el resultado
        final o ver una clasificación provisional ahora.
      </p>
      <div className="pd-modal__actions">
        <button type="button" className="pd-btn pd-btn--secondary" onClick={onWait}>
          ESPERAR
        </button>
        <button type="button" className="pd-btn pd-btn--primary" onClick={onGoNow}>
          IR YA
        </button>
      </div>
    </div>
  )
}

/**
 * Between bracket rounds (Fase 7.1): after winning a versus, the next duel
 * opens in lead_selection. Instead of dropping the player straight onto the
 * picker, this modal asks whether to keep the pokemon they won with or pick a
 * fresh one — CONTINUAR auto-submits that lead, CAMBIAR POKÉMON reveals the
 * normal LeadPicker.
 */
function PostVictoryLeadModal({
  onContinue,
  onChange,
}: {
  onContinue: () => void
  onChange: () => void
}) {
  const continueRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal ariaLabel="Ganaste el versus" onClose={onChange} initialFocusRef={continueRef}>
      <h2 className="pd-title">
        ¡GANASTE ESTE VERSUS!
      </h2>
      <p className="pd-body">
        ¿Quieres seguir con este Pokémon o elegir uno nuevo?
      </p>
      <div className="pd-modal__actions">
        <button type="button" ref={continueRef} className="pd-btn pd-btn--primary" onClick={onContinue}>
          CONTINUAR
        </button>
        <button type="button" className="pd-btn pd-btn--secondary" onClick={onChange}>
          CAMBIAR POKÉMON
        </button>
      </div>
    </Modal>
  )
}

/**
 * QA-round-3: after winning a round exchange (the opponent's active was KO'd
 * and they are switching), the human is NOT forced to swap. This in-combat
 * modal lets them keep the current pokemon (CONTINUAR) or go to a voluntary
 * swap (CAMBIAR POKÉMON) — no redirect is imposed.
 */
function PostRoundSwitchModal({
  onContinue,
  onChange,
}: {
  onContinue: () => void
  onChange: () => void
}) {
  const continueRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal ariaLabel="Ganaste el versus" onClose={onContinue} initialFocusRef={continueRef}>
      <div data-testid="post-round-switch">
        <h2 className="pd-title">
          ¡GANASTE ESTE VERSUS!
        </h2>
        <p className="pd-body">
          ¿Deseas mantener tu Pokémon actual o cambiarlo?
        </p>
        <div className="pd-modal__actions">
          <button type="button" ref={continueRef} className="pd-btn pd-btn--primary" onClick={onContinue}>
            CONTINUAR
          </button>
          <button type="button" className="pd-btn pd-btn--secondary" onClick={onChange}>
            CAMBIAR POKÉMON
          </button>
        </div>
      </div>
    </Modal>
  )
}

/**
 * Custom surrender confirmation (RF-7.7): a Tailwind/design-system modal
 * instead of the native window.confirm. Confirming emits duel:surrender,
 * canceling resumes it.
 */
function SurrenderConfirmModal({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void
  onCancel: () => void
}) {
  // Thin <Modal> consumer (design A4): the generic overlay + pd-card dialog
  // shell + focus trap live in components/Modal. This screen-specific wrapper
  // stays in-file so DuelBoardScreen.test.tsx keeps importing it from here
  // (zero test edits). Initial focus lands on the safe action (SEGUIR
  // LUCHANDO); Tab/Shift+Tab cycle between the two buttons and Escape acts as
  // cancel.
  const cancelBtnRef = useRef<HTMLButtonElement>(null)
  const confirmBtnRef = useRef<HTMLButtonElement>(null)

  return (
    <Modal ariaLabel="Confirmar rendirse" onClose={onCancel} initialFocusRef={cancelBtnRef}>
      <h2 className="pd-title">
        ¿RENDIRSE?
      </h2>
      <p className="pd-body">
        Si te rindes, el duelo termina y pierdes el combate.
      </p>
      <div className="pd-modal__actions">
        <button type="button" ref={confirmBtnRef} className="pd-btn pd-btn--danger" onClick={onConfirm}>
          <Icon name="logout" />
          RENDIRSE
        </button>
        <button type="button" ref={cancelBtnRef} className="pd-btn pd-btn--secondary" onClick={onCancel}>
          SEGUIR LUCHANDO
        </button>
      </div>
    </Modal>
  )
}

function SurrenderButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="pd-btn pd-btn--danger pd-btn--sm" onClick={onClick}>
      <Icon name="flag" />
      <span className="pd-btn__label">RENDIRSE</span>
    </button>
  )
}

function DuelBoardScreen() {
  const [state, actions] = useMockState()
  const [showSurrender, setShowSurrender] = useState(false)
  const [waitingForFinal, setWaitingForFinal] = useState(false)
  const { duel } = state
  const navigate = useNavigate()
  const handledDuelId = useRef<string | null>(null)

  // Fase 7.1 — between bracket rounds: remember the pokemon a win ended with
  // and, when the next round opens in lead_selection, prompt "keep it or pick
  // fresh" before the picker (PostVictoryLeadModal) instead of forcing a
  // from-scratch selection.
  const wonBracketDuelIdRef = useRef<string | null>(null)
  const keepLeadPokemonIdRef = useRef<number | null>(null)
  const postVictoryPromptedDuelIdRef = useRef<string | null>(null)
  const [showPostVictoryLead, setShowPostVictoryLead] = useState(false)

  // Post-round KO (QA-round-3): when the OPPONENT'S active is KO'd but the
  // human still has a healthy active, offer a keep-or-change modal instead of
  // forcing them onto /swap. Keyed by turn so it prompts once per KO round.
  // It is triggered by the rival's fainted-count rising — NOT by the
  // transient `awaiting_switch` phase, which a bot's instant auto-switch
  // clears within ~1s — and it stays open until the player answers.
  const postRoundSwitchKeyRef = useRef<string | null>(null)
  const rivalFaintedSeenRef = useRef<number | null>(null)
  const [showPostRoundSwitch, setShowPostRoundSwitch] = useState(false)

  // Bot actions are server-controlled (backend/ws/botManager.js + duelHandlers
  // auto-fill lead/turn/switch for bot players) — the client never impersonates
  // a bot on the human's socket.

  // Replays each resolved round. Declared before the `!duel` redirect and before
  // the effects below, which wait for it so a KO is seen before leaving the board.
  const humanSpriteRef = useRef<HTMLImageElement>(null)
  const rivalSpriteRef = useRef<HTMLImageElement>(null)
  const { replaying, strikes, fighters } = useAttackReplay(
    duel,
    state.duelPokemonState,
    state.player.playerId,
    humanSpriteRef,
    rivalSpriteRef,
  )

  // KO detection.
  useEffect(() => {
    if (!duel || replaying) return
    if (duel.phase === 'finished' || duel.winnerId != null) {
      setShowPostRoundSwitch(false)
      return
    }
    // The HUMAN lost their active -> a genuine forced switch, no choice. This
    // runs regardless of the KO-tracking baseline so a fresh mount straight
    // into `awaiting_switch` still routes correctly.
    if (duel.phase === 'awaiting_switch' && !humanActivePokemon(state)) {
      navigate('/swap?mode=forced', { replace: true })
      return
    }
    const ownerId = Number(state.player.playerId)
    const rivalFainted = state.duelPokemonState.filter(
      (p) => p.ownerId !== ownerId && p.fainted,
    ).length
    // Baseline on the first snapshot / a fresh mount — never prompt for KOs
    // that already happened before this render.
    if (rivalFaintedSeenRef.current == null) {
      rivalFaintedSeenRef.current = rivalFainted
      return
    }
    // A rival pokemon just fainted and the human still has an active -> raise
    // the keep-or-change modal ONCE for this turn. It stays open until the
    // player clicks (the bot's own instant auto-switch must not dismiss it).
    if (rivalFainted > rivalFaintedSeenRef.current && humanActivePokemon(state)) {
      const key = `${duel.duelId}:${duel.turnNumber}`
      if (postRoundSwitchKeyRef.current !== key) {
        postRoundSwitchKeyRef.current = key
        setShowPostRoundSwitch(true)
      }
    }
    rivalFaintedSeenRef.current = rivalFainted
  }, [duel, state, navigate, replaying])

  // QA-round-5: after CONTINUAR, the human stays in combat while the opponent
  // picks a replacement (phase awaiting_switch, no rival active). If the
  // opponent's new-active broadcast is dropped/late, the rival slot stays
  // blank and the board is stuck. Re-pull the snapshot once after a short
  // wait so play resumes.
  const opponentPickResyncRef = useRef<string | null>(null)
  useEffect(() => {
    if (!duel) return
    const opponentChoosing =
      duel.phase === 'awaiting_switch' &&
      Boolean(humanActivePokemon(state)) &&
      !rivalActivePokemon(state)
    if (!opponentChoosing) return
    const key = `${duel.duelId}:${duel.turnNumber}`
    if (opponentPickResyncRef.current === key) return
    const id = setTimeout(() => {
      opponentPickResyncRef.current = key
      actions.joinDuel(duel.duelId)
    }, 4000)
    return () => clearTimeout(id)
  }, [duel, state, actions])

  // Duel finish routing (server-driven): 1v1 -> wait-room rematch panel;
  // bracket + final ranking -> ranking screen; bracket + no final ranking ->
  // stay and render the wait/go-now choice (the effect re-runs and navigates
  // once room:final_ranking lands — the handledDuelId guard is only set when a
  // navigation actually happens).
  useEffect(() => {
    if (!duel || duel.phase !== 'finished' || replaying) return
    if (handledDuelId.current === duel.duelId) return
    const route = computePostDuelRoute(state)
    if (!route) return
    handledDuelId.current = duel.duelId
    navigate(route.path, { replace: true })
  }, [duel, state, navigate, replaying])

  // Next bracket round: the server has announced this player's next duel while
  // they were still on the finished one, so enter it.
  const { pendingDuelId } = state
  useEffect(() => {
    if (duel?.phase !== 'finished' || replaying) return
    if (pendingDuelId == null || pendingDuelId === duel.duelId) return
    setWaitingForFinal(false)
    actions.joinDuel(pendingDuelId)
  }, [duel?.phase, duel?.duelId, pendingDuelId, replaying, actions])

  // Fase 7.1 — post-victory lead prompt (bracket only):
  //  1. on a bracket win, capture the pokemon that was still standing;
  //  2. when a *different* duel then enters lead_selection, raise the
  //     keep-or-change modal once for that duel.
  useEffect(() => {
    if (!duel || state.tournament == null) return

    if (duel.phase === 'finished') {
      if (
        duel.winnerId === state.player.playerId &&
        wonBracketDuelIdRef.current !== duel.duelId
      ) {
        wonBracketDuelIdRef.current = duel.duelId
        keepLeadPokemonIdRef.current = humanActivePokemon(state)?.pokemonId ?? null
      }
      return
    }

    if (
      duel.phase === 'lead_selection' &&
      keepLeadPokemonIdRef.current != null &&
      duel.duelId !== wonBracketDuelIdRef.current &&
      postVictoryPromptedDuelIdRef.current !== duel.duelId
    ) {
      postVictoryPromptedDuelIdRef.current = duel.duelId
      setShowPostVictoryLead(true)
    }
  }, [duel, state])

  // Mid-duel reconnection (spec: Mid-Duel Reconnection): a fresh mount with an
  // in-progress duel re-emits duel:join so the server resyncs duel:state —
  // a page refresh mid-duel must not keep rendering stale localStorage state.
  // Mount-scoped on purpose: re-emitting on every duel change would spam the
  // server. The ref guard makes it emit exactly once per mount (StrictMode-safe)
  // while a remount gets a fresh ref and re-syncs against the current duel.
  const resyncedDuelId = useRef<string | null>(null)
  useEffect(() => {
    if (!duel || duel.phase === 'finished') return
    if (resyncedDuelId.current === duel.duelId) return
    resyncedDuelId.current = duel.duelId
    actions.joinDuel(duel.duelId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The move sent this turn, so the player sees it registered while the rival
  // decides. It stops applying on the next turn or if the server rejects it.
  const [submitted, setSubmitted] = useState<{
    turn: number
    index: MoveIndex
    rejection: DuelState['lastRejection']
  } | null>(null)

  // The countdown keeps its deadline across a visit to the swap screen.
  const location = useLocation()
  const turnNumber = duel?.turnNumber ?? 0
  const [resumed] = useState(() => ({
    turn: turnNumber,
    seconds: secondsLeft(location.state, turnNumber),
  }))
  const turnSeconds = secondsLeft(null, turnNumber)
  const timerSeconds = resumed.turn === turnNumber ? resumed.seconds : turnSeconds
  const awaitingActions = duel?.phase === 'awaiting_actions'
  const clockRef = useRef<TurnClock | null>(null)
  useEffect(() => {
    clockRef.current = awaitingActions ? startClock(turnNumber, timerSeconds) : null
  }, [awaitingActions, turnNumber, timerSeconds])

  // The `!duel` redirect happens AFTER every hook above has been declared —
  // moving it earlier would make hook calls conditional (see Rules of Hooks).
  if (!duel) {
    return <Navigate to="/wait-room" replace />
  }

  const humanActive = fighters ? fighters.human : humanActivePokemon(state)
  const rivalActive = fighters ? fighters.rival : rivalActivePokemon(state)
  // The human won the exchange and is holding position while the opponent
  // picks a replacement — render a placeholder in the rival slot instead of
  // a blank arena.
  const opponentChoosing =
    duel.phase === 'awaiting_switch' && Boolean(humanActive) && !rivalActive
  // Round-1 gate: the rival lead is not broadcast until the first
  // duel:turn_resolved, so the move grid must not wait on rivalActive.
  const canAct =
    duel.phase === 'awaiting_actions' &&
    Boolean(humanActive) &&
    !replaying &&
    !showPostRoundSwitch

  const handleAttack = (index: MoveIndex) => {
    actions.submitAction(index)
    setSubmitted({ turn: duel.turnNumber, index, rejection: duel.lastRejection })
  }
  const chosen =
    submitted?.turn === duel.turnNumber && submitted.rejection === duel.lastRejection
      ? submitted.index
      : null
  const openSwap = () => navigate('/swap?mode=voluntary', { state: clockRef.current })

  const isTournament = state.tournament != null
  const showPostDuelChoice =
    !replaying && duel.phase === 'finished' && isTournament && state.finalRanking == null
  const humanId = Number(state.player.playerId)
  const myRoster = state.duelPokemonState.filter((p) => p.ownerId === humanId)
  const rivalRoster = state.duelPokemonState.filter((p) => p.ownerId !== humanId)
  const rivalId = rivalRoster[0]?.ownerId
  const rivalName = state.room?.players?.find((p) => Number(p.playerId) === rivalId)?.nickname
  const message = battleMessage(duel, { humanId, active: humanActive, chosen })

  return (
    <div
      className={`pd-page duel-shell${duel.phase === 'lead_selection' ? ' duel-shell--lead' : ''}${
        showPostDuelChoice ? ' duel-shell--done' : ''
      }`}
    >
      <ScreenTopbar nickname={state.player.nickname}>
        {/* There is nothing left to surrender once the duel is over. */}
        {duel.phase === 'finished' ? (
          <LeaveRoomButton />
        ) : (
          <SurrenderButton onClick={() => setShowSurrender(true)} />
        )}
      </ScreenTopbar>

      {showSurrender && (
        <SurrenderConfirmModal
          onConfirm={() => {
            actions.surrenderDuel()
            setShowSurrender(false)
          }}
          onCancel={() => setShowSurrender(false)}
        />
      )}

      {showPostRoundSwitch && (
        <PostRoundSwitchModal
          onContinue={() => setShowPostRoundSwitch(false)}
          onChange={() => {
            setShowPostRoundSwitch(false)
            openSwap()
          }}
        />
      )}

      <main id="main-content" className="duel-main">
        {/* Two type colours meeting on a diagonal; classic staging: rival at the
            back right, own Pokémon in front on the left. */}
        <div className="duel-arena">
          <div className="arena-side arena-side--rival" data-type={rivalActive?.type} />
          <div className="arena-side arena-side--human" data-type={humanActive?.type} />
          <div className="arena-court" aria-hidden="true" />

          <div className="arena-spot arena-spot--human" data-type={humanActive?.type}>
            {humanActive && (
              <div className="sprite-wrap" key={humanActive.pokemonId}>
                <Sprite ref={humanSpriteRef} url={humanActive.backSpriteUrl} alt={humanActive.name} variant="animated" />
              </div>
            )}
            <Impact strikes={strikes} side="human" />
            <DamagePop strikes={strikes} side="human" />
          </div>
          <div className="arena-spot arena-spot--rival" data-type={rivalActive?.type}>
            {rivalActive ? (
              <div className="sprite-wrap sprite-wrap--rival" key={rivalActive.pokemonId}>
                <Sprite ref={rivalSpriteRef} url={rivalActive.spriteUrl} alt={rivalActive.name} variant="animated" />
              </div>
            ) : opponentChoosing ? (
              <div className="sprite-wrap sprite-wrap--rival sprite-wrap--empty" aria-hidden="true">
                <span className="pd-pokeball" />
              </div>
            ) : null}
            <Impact strikes={strikes} side="rival" />
            <DamagePop strikes={strikes} side="rival" />
          </div>

          {strikes
            .filter((strike) => strike.effectiveness > 1)
            .map((strike) => (
              <span key={strike.key} className="arena-flash" aria-hidden="true" />
            ))}

          <div className="duel-hud">
            {rivalActive ? (
              <HudCard pokemon={rivalActive} side="rival" team={rivalRoster} trainer={rivalName} />
            ) : opponentChoosing ? (
              <div className="hud-card hud-card--rival hud-card--waiting" data-testid="rival-choosing">
                El rival está eligiendo su Pokémon…
              </div>
            ) : null}
            {humanActive && <HudCard pokemon={humanActive} side="human" team={myRoster} trainer={state.player.nickname} />}
          </div>

          <TurnTimer seconds={timerSeconds} active={awaitingActions && canAct} turnKey={duel.turnNumber} />
        </div>

        <div className="duel-command">
          {message && (
            <p role="status" className="battle-text">
              {message}
            </p>
          )}
          {duel.phase === 'lead_selection' ? (
            <>
              <LeadPicker roster={myRoster} onPick={(pokemonId) => actions.selectLead(pokemonId)} />
              {showPostVictoryLead && (
                <PostVictoryLeadModal
                  onContinue={() => {
                    const keepId = keepLeadPokemonIdRef.current
                    if (keepId != null && myRoster.some((p) => p.pokemonId === keepId)) {
                      actions.selectLead(keepId)
                    }
                    keepLeadPokemonIdRef.current = null
                    setShowPostVictoryLead(false)
                  }}
                  onChange={() => {
                    keepLeadPokemonIdRef.current = null
                    setShowPostVictoryLead(false)
                  }}
                />
              )}
            </>
          ) : showPostDuelChoice ? (
            <PostDuelChoice
              waiting={waitingForFinal}
              onWait={() => setWaitingForFinal(true)}
              onGoNow={() => navigate('/ranking')}
            />
          ) : (
            <>
              <MoveButtonGrid
                disabled={!canAct}
                active={humanActive}
                chosen={chosen}
                onAttack={handleAttack}
              />
              <button type="button" className="pd-btn pd-btn--secondary swap-btn" disabled={!canAct} onClick={openSwap}>
                <Icon name="swap_horiz" />
                CAMBIAR POKÉMON
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

export default DuelBoardScreen
export { MoveButton, MoveButtonGrid, SurrenderButton, SurrenderConfirmModal }