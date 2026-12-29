import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import ScreenTopbar from '../components/ScreenTopbar'
import HpBar from '../components/HpBar'
import Icon from '../components/Icon'
import Sprite from '../components/Sprite'
import TurnTimer from '../components/TurnTimer'
import { typeLabel } from '../lib/pokemonTypes'
import { rejectionLabel } from '../lib/rejections'
import { playCry } from '../lib/sound'
import { secondsLeft } from '../lib/turnClock'
import type { DuelPokemonState, DuelState } from '../state/schema'
import { LOW_HP_THRESHOLD, MAX_HP } from '../lib/duelBoard'

/**
 * Screen 6: Pokémon Swap. In forced mode (after a KO) the player MUST pick a
 * bench pokemon and no cancel exists; in voluntary mode "volver al combate"
 * cancels with no swap. Confirming records the new active pokemon before
 * returning to the duel board.
 */

type SwapMode = 'forced' | 'voluntary'

function BenchPokemonCard({
  pokemon,
  selected,
  onSelect,
}: {
  pokemon: DuelPokemonState
  selected: boolean
  onSelect: (pokemonId: number) => void
}) {
  // Coerce: the server snapshot may deliver numeric fields as strings on some
  // paths — `hp === 0` / `hp <= X` would then misfire.
  const hp = Number(pokemon.currentHp) || 0
  const isActive = pokemon.isActive === true
  const isKo = pokemon.fainted === true || hp <= 0
  const isLowHp = !isKo && hp <= LOW_HP_THRESHOLD
  const selectable = !isActive && !isKo
  const name = pokemon.name ?? String(pokemon.pokemonId)
  const type = pokemon.type ?? '—'
  const pick = () => {
    if (!selectable) return
    if (!selected) playCry(pokemon.spriteUrl)
    onSelect(pokemon.pokemonId)
  }

  const status = isActive
    ? 'YA EN COMBATE'
    : isKo
      ? 'FUERA DE COMBATE'
      : selected
        ? 'SELECCIONADO'
        : 'ELEGIR'

  return (
    <div
      className={`mon-tile unit-card${selectable ? ' unit-card--selectable' : ''}${isActive ? ' unit-card--active' : ''}${isKo ? ' unit-card--ko' : ''}${selectable && selected ? ' unit-card--selected' : ''}`}
      data-type={type}
      data-testid={`bench-card-${pokemon.pokemonId}`}
      onClick={selectable ? pick : undefined}
    >
      <div className="art">
        {pokemon.spriteUrl ? <Sprite url={pokemon.spriteUrl} alt="" variant="animated" /> : <Icon name="pets" />}
        {isActive && <span className="flag flag--active">EN CAMPO</span>}
        {isLowHp && <span className="flag flag--danger">EN PELIGRO</span>}
        {isKo && <span className="ko-flag">K.O.</span>}
      </div>
      <div className="meta">
        <div className="unit-card__top">
          <h2 className="mon-tile__name">{name}</h2>
          <span className="mon-tile__type">{typeLabel(type)}</span>
        </div>
        <div className="unit-card__hp">
          <HpBar hp={hp} ariaLabel={`HP de ${name}`} />
          <span className="pd-stat">
            {hp}/{MAX_HP}
          </span>
        </div>
        <button
          type="button"
          className="unit-card__pick"
          disabled={!selectable}
          aria-pressed={selectable ? selected : undefined}
          aria-label={`${name}${isActive ? ' — ya en combate' : isKo ? ' — fuera de combate' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            pick()
          }}
        >
          {status}
        </button>
      </div>
    </div>
  )
}

function BenchList({
  pokemon,
  selectedId,
  onSelect,
}: {
  pokemon: DuelPokemonState[]
  selectedId: number | null
  onSelect: (pokemonId: number) => void
}) {
  return (
    <div
      className="bench-grid"
      data-testid="bench-list"
    >
      {pokemon.map((p) => (
        <BenchPokemonCard
          key={p.pokemonId}
          pokemon={p}
          selected={selectedId === p.pokemonId}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

function ConfirmSwapButton({
  disabled,
  pending,
  onClick,
}: {
  disabled: boolean
  pending: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className="pd-btn pd-btn--primary pd-btn--lg" disabled={disabled} onClick={onClick}>
      <Icon name="swap_horiz" />
      {pending ? 'CAMBIANDO…' : 'CONFIRMAR CAMBIO'}
    </button>
  )
}

function CancelSwapButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="pd-btn pd-btn--ghost pd-btn--sm" onClick={onClick}>
      <Icon name="arrow_back" />
      <span className="pd-btn__label">VOLVER AL COMBATE</span>
    </button>
  )
}

function SwapScreen() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [pendingSwap, setPendingSwap] = useState<number | null>(null)
  const [switchError, setSwitchError] = useState<string | null>(null)
  const { duel, duelPokemonState, player } = state
  const duelId = duel?.duelId ?? null
  // Snapshot of lastRejection at submit time — a rejection left over from a
  // PREVIOUS attempt keeps the same object reference until a new snapshot or
  // rejection replaces it, so comparing by reference (not just moveIndex)
  // stops a stale rejection from instantly failing the next retry.
  const submittedRejectionRef = useRef<DuelState['lastRejection']>(null)

  // Bug 6: navigate only once the server confirms — the duel:state broadcast
  // emitted after a successful applySwitchDecision flips the target to
  // isActive. Emit-and-navigate would race the server write and show stale
  // state on the board.
  useEffect(() => {
    if (pendingSwap == null) return
    const target = duelPokemonState.find((p) => p.pokemonId === pendingSwap)
    if (target?.isActive) {
      setPendingSwap(null)
      navigate('/duel')
    }
  }, [pendingSwap, duelPokemonState, navigate])

  // The confirm above waits for the server's duel:state. If it never lands, the
  // usual cause is a WS reconnect that dropped this client's duel-room
  // subscription, so the server's post-switch broadcast reached nobody. Instead
  // of just freezing then erroring, self-heal: at the mid-point force a fresh
  // snapshot + re-subscribe (duel:join). If the switch actually landed, that
  // snapshot flips the target to isActive and the confirm effect above
  // navigates. Only if the retry also yields nothing do we surface the error.
  useEffect(() => {
    if (pendingSwap == null || duelId == null) return
    const resyncId = setTimeout(() => {
      actions.joinDuel(duelId)
    }, 4000)
    const failId = setTimeout(() => {
      setPendingSwap(null)
      setSwitchError('sin_respuesta_del_servidor')
    }, 10000)
    return () => {
      clearTimeout(resyncId)
      clearTimeout(failId)
    }
  }, [pendingSwap, duelId, actions])

  // If the server rejects the switch (duel:switch_rejected -> lastRejection
  // with moveIndex null), stay put and surface the reason so the player can
  // retry instead of bouncing back to the board with the old active pokemon.
  useEffect(() => {
    if (pendingSwap == null) return
    const rejection = duel?.lastRejection
    if (
      rejection &&
      rejection.moveIndex == null &&
      rejection !== submittedRejectionRef.current
    ) {
      setSwitchError(rejection.reason)
      setPendingSwap(null)
    }
  }, [pendingSwap, duel])

  // QA-round-3: forced mode with no selectable bench pokemon means the client
  // is holding a stale/empty roster snapshot (a dropped duel:state) — the
  // player would be trapped with nothing to click. Re-request the duel state
  // once so the roster repopulates.
  const resyncedRef = useRef(false)
  useEffect(() => {
    if (!duel || resyncedRef.current) return
    if (searchParams.get('mode') !== 'forced') return
    const mine = duelPokemonState.filter((p) => p.ownerId === Number(player.playerId))
    const anySelectable = mine.some((p) => !p.isActive && !p.fainted && p.currentHp > 0)
    if (!anySelectable) {
      resyncedRef.current = true
      actions.joinDuel(duel.duelId)
    }
  }, [duel, duelPokemonState, player.playerId, searchParams, actions])

  // The turn keeps running while the player is here: resume the board's clock.
  const location = useLocation()
  const turnNumber = duel?.turnNumber ?? 0
  const [resumed] = useState(() => ({
    turn: turnNumber,
    seconds: secondsLeft(location.state, turnNumber),
  }))
  const timerSeconds =
    resumed.turn === turnNumber ? resumed.seconds : secondsLeft(null, turnNumber)

  if (!duel) {
    return <Navigate to="/duel" replace />
  }

  const mode: SwapMode = searchParams.get('mode') === 'forced' ? 'forced' : 'voluntary'
  // Numeric server-issued identity: the player side matches Number(playerId).
  const myPokemon = duelPokemonState.filter((p) => p.ownerId === Number(player.playerId))
  const hasSelectable = myPokemon.some((p) => !p.isActive && !p.fainted && p.currentHp > 0)

  const handleSelect = (pokemonId: number) => {
    setSelectedId((current) => (current === pokemonId ? null : pokemonId))
  }

  const handleConfirm = () => {
    if (selectedId == null) return
    setSwitchError(null)
    submittedRejectionRef.current = duel.lastRejection
    setPendingSwap(selectedId)
    // Submits duel:switch_decision via WS — the server owns the new active.
    actions.confirmSwap(selectedId)
  }

  return (
    <div className="pd-page switch-shell">
      <ScreenTopbar nickname={player.nickname}>
        {mode === 'voluntary' && (
          <CancelSwapButton onClick={() => navigate('/duel', { state: location.state })} />
        )}
      </ScreenTopbar>

      <main id="main-content" className="switch-main">
        <div className="switch-head">
          <div>
            <h1 className="pd-title pd-title--lg">
              {mode === 'forced' ? 'SELECCIÓN OBLIGATORIA' : 'CAMBIAR POKÉMON'}
            </h1>
            <p className="pd-body">
              {mode === 'forced'
                ? 'Tu Pokémon se debilitó. Elige quién toma el relevo.'
                : 'Elige a quién enviar. Podrás atacar en esta misma ronda.'}
            </p>
          </div>
          {duel.phase === 'awaiting_actions' && (
            <TurnTimer seconds={timerSeconds} active turnKey={turnNumber} />
          )}
        </div>
        {switchError && (
          <p role="status" className="pd-alert">
            {switchError === 'sin_respuesta_del_servidor'
              ? 'Sin respuesta del servidor. Vuelve a intentarlo.'
              : `Cambio rechazado: ${rejectionLabel(switchError)}.`}
          </p>
        )}

        {mode === 'forced' && !hasSelectable ? (
          <div className="bench-empty" role="status" data-testid="bench-empty">
            <p className="pd-title">Sincronizando el equipo…</p>
            <p className="pd-body">No llegó la lista de Pokémon. Reintentando con el servidor.</p>
            <button type="button" className="pd-btn pd-btn--secondary" onClick={() => navigate('/duel')}>
              VOLVER AL COMBATE
            </button>
          </div>
        ) : (
          <BenchList pokemon={myPokemon} selectedId={selectedId} onSelect={handleSelect} />
        )}

        <div className="switch-foot">
          <ConfirmSwapButton
            disabled={!selectedId || pendingSwap != null}
            pending={pendingSwap != null}
            onClick={handleConfirm} />
        </div>
      </main>
    </div>
  )
}

export default SwapScreen
export { BenchList, BenchPokemonCard, CancelSwapButton, ConfirmSwapButton }