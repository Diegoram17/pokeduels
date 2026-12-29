import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import { fetchCatalog, filterCatalog, pokemonById, typeOptions, ALL_TYPES, type Pokemon } from '../lib/catalog'
import { describeApiError } from '../lib/api'
import { onSocketEvent } from '../lib/socket'
import { isTeamComplete, toggleRoster, toggleStarter, ROSTER_SIZE } from '../lib/teamSelection'
import ErrorBanner from '../components/ErrorBanner'
import ScreenTopbar from '../components/ScreenTopbar'
import Icon from '../components/Icon'
import Sprite from '../components/Sprite'
import { typeLabel } from '../lib/pokemonTypes'
import { playCry } from '../lib/sound'
import HowToPlayModal from '../components/HowToPlayModal'

/**
 * Screen 3: Team Select. Exclusive starter picker (deselect-first), a
 * searchable/type-filtered catalog for the 5 roster picks, and a live team
 * panel backed by mock state (RF-3.1). The catalog is fetched from the
 * backend (GET /api/pokemons) on mount; numeric backend ids are the stored
 * identity while names are resolved for display via catalog lookup.
 */

function StarterPicker({
  catalog,
  takenIds,
}: {
  catalog: Pokemon[] | null
  takenIds: number[]
}) {
  const [state, actions] = useMockState()
  const [blockedHint, setBlockedHint] = useState(false)

  const starters = catalog?.filter((pokemon) => pokemon.is_starter) ?? []
  const current = state.teamSelection.starterId

  function handlePick(pokemon: Pokemon) {
    const { id } = pokemon
    const next = toggleStarter(current, id)
    if (next === current && current !== id) {
      setBlockedHint(true)
      return
    }
    setBlockedHint(false)
    actions.updateTeamSelection({ starterId: next })
    // The backend owns starter exclusivity — mirror every accepted pick over WS.
    if (next !== null) {
      actions.selectStarter(next)
      playCry(pokemon.sprite_url)
    }
  }

  return (
    <section aria-label="ELEGIR INICIAL">
      <div className="section-heading">
        <h2 className="pd-title">Tu inicial</h2>
        <p className="pd-meta">Solo uno por sala: el primero que lo elige se lo queda.</p>
      </div>
      <div className="starter-grid">
        {starters.map((pokemon) => {
          const selected = current === pokemon.id
          const taken = takenIds.includes(pokemon.id)
          return (
            <button
              type="button"
              key={pokemon.id}
              data-type={pokemon.type}
              className={`mon-tile mon-card${selected ? ' mon-card--selected' : ''}${taken ? ' mon-card--taken' : ''}`}
              onClick={() => handlePick(pokemon)}
              aria-pressed={selected}
              disabled={catalog === null || taken}
            >
              <span className="art">
                <Sprite url={pokemon.sprite_url} alt="" variant="artwork" />
              </span>
              {selected && <SelectedMark />}
              {taken && <span className="taken-flag">SELECCIONADO POR RIVAL</span>}
              <span className="meta">
                <span className="mon-tile__name">{pokemon.name}</span>
                <span className="mon-tile__type">{typeLabel(pokemon.type)}</span>
              </span>
            </button>
          )
        })}
      </div>
      {blockedHint && (
        <p role="alert" className="pd-hint">
          Deselecciona tu inicial actual primero para elegir otro
        </p>
      )}
    </section>
  )
}

function SelectedMark() {
  return (
    <span className="check">
      <Icon name="check" />
    </span>
  )
}

function CatalogFilters({
  search,
  onSearch,
  type,
  onType,
  types,
}: {
  search: string
  onSearch: (value: string) => void
  type: string
  onType: (value: string) => void
  types: string[]
}) {
  return (
    <div className="catalog-filters">
      <div className="pd-input-wrap">
        <Icon name="search" />
        <input
          type="search"
          aria-label="Buscar Pokémon por nombre"
          className="pd-input pd-input--icon"
          placeholder="Buscar Pokémon"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <div className="catalog-filters__type">
        <label htmlFor="type-filter" className="pd-label">
          Tipo
        </label>
        <select
          id="type-filter"
          className="pd-input"
          value={type}
          onChange={(event) => onType(event.target.value)}
        >
          <option value={ALL_TYPES}>TODOS</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

function PokemonCatalogGrid({
  pokemon,
  selectedIds,
  onToggle,
}: {
  pokemon: Pokemon[]
  selectedIds: number[]
  onToggle: (pokemon: Pokemon) => void
}) {
  if (pokemon.length === 0) {
    return <p className="pd-body catalog-empty">Ningún Pokémon coincide. Prueba con otro nombre o tipo.</p>
  }
  const full = selectedIds.length >= ROSTER_SIZE
  return (
    <div className={`catalog-grid${full ? ' catalog-grid--full' : ''}`}>
      {pokemon.map((mon) => {
        const selected = selectedIds.includes(mon.id)
        return (
          <button
            type="button"
            key={mon.id}
            data-type={mon.type}
            className={`mon-tile catalog-card${selected ? ' mon-card--selected' : ''}`}
            onClick={() => onToggle(mon)}
            aria-pressed={selected}
          >
            <span className="art">
              <Sprite url={mon.sprite_url} alt="" lazy />
            </span>
            {selected && <SelectedMark />}
            <span className="meta">
              <span className="mon-tile__name">{mon.name}</span>
              <span className="mon-tile__type">{typeLabel(mon.type)}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function RosterPicker({
  catalog,
}: {
  catalog: Pokemon[] | null
}) {
  const [state, actions] = useMockState()
  const [search, setSearch] = useState('')
  const [type, setType] = useState(ALL_TYPES)
  const [fullHint, setFullHint] = useState(false)

  // Starters are chosen exclusively in StarterPicker — the catalog grid only
  // offers the remaining roster options.
  const roster = useMemo(() => catalog?.filter((pokemon) => !pokemon.is_starter) ?? [], [catalog])
  const types = useMemo(() => typeOptions(roster), [roster])
  const visible = useMemo(
    () => filterCatalog(roster, search, type),
    [roster, search, type],
  )
  const rosterIds = state.teamSelection.rosterIds

  return (
    <section aria-label="CATÁLOGO">
      <div className="section-heading">
        <h2 className="pd-title">Tus 5 compañeros</h2>
        {fullHint && (
          <p role="status" className="pd-hint">
            Ya tienes 5. Quita uno para cambiarlo.
          </p>
        )}
      </div>
      <CatalogFilters
        search={search}
        onSearch={setSearch}
        type={type}
        onType={setType}
        types={types}
      />
      <PokemonCatalogGrid
        pokemon={visible}
        selectedIds={rosterIds}
        onToggle={(mon) => {
          const next = toggleRoster(rosterIds, mon.id)
          setFullHint(rosterIds.length === ROSTER_SIZE && !rosterIds.includes(mon.id))
          if (next.length > rosterIds.length) playCry(mon.sprite_url)
          actions.updateTeamSelection({ rosterIds: next })
          // Send the full roster over WS once complete (backend validates
          // count=5 and duplicates; rejections surface as an error banner).
          if (next.length === ROSTER_SIZE) {
            actions.selectRoster(next)
          }
        }}
      />
    </section>
  )
}

function SquadSlot({
  pokemon,
  label,
  onRemove,
}: {
  pokemon: { name: string; type?: string; sprite_url?: string } | null
  label: string
  onRemove: () => void
}) {
  if (!pokemon) {
    return (
      <div className="squad-slot squad-slot--empty">
        <span className="squad-slot__art" />
        <span className="squad-slot__text">{label}</span>
      </div>
    )
  }
  return (
    <button
      type="button"
      className="squad-slot"
      data-type={pokemon.type}
      onClick={onRemove}
      aria-label={`Quitar a ${pokemon.name}`}
    >
      <span className="squad-slot__art">
        {pokemon.sprite_url && <Sprite url={pokemon.sprite_url} alt="" />}
      </span>
      <span className="squad-slot__text">{pokemon.name}</span>
      <Icon name="close" />
    </button>
  )
}

function TeamPanel({ catalog }: { catalog: Pokemon[] | null }) {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const { starterId, rosterIds } = state.teamSelection
  const complete = isTeamComplete(starterId, rosterIds)
  const total = (starterId ? 1 : 0) + rosterIds.length
  const missing = [
    starterId ? null : 'tu inicial',
    rosterIds.length < ROSTER_SIZE
      ? `${ROSTER_SIZE - rosterIds.length} ${ROSTER_SIZE - rosterIds.length === 1 ? 'compañero' : 'compañeros'}`
      : null,
  ].filter(Boolean)
  const resolve = (id: number) => pokemonById(catalog, id) ?? { name: String(id) }

  return (
    <aside className="draft-side" aria-label="TU EQUIPO">
      <div className="draft-side-head">
        <h2 className="pd-title">Tu equipo</h2>
        <span className="draft-side__count">{total}/6</span>
      </div>

      <div className="squad-list">
        <SquadSlot
          pokemon={starterId ? resolve(starterId) : null}
          label="Inicial"
          onRemove={() => actions.updateTeamSelection({ starterId: null })}
        />
        {Array.from({ length: ROSTER_SIZE }, (_, index) => {
          const id = rosterIds[index]
          return (
            <SquadSlot
              key={index}
              pokemon={id ? resolve(id) : null}
              label="Libre"
              onRemove={() => actions.updateTeamSelection({ rosterIds: toggleRoster(rosterIds, id) })}
            />
          )
        })}
      </div>

      <div className="draft-side-foot">
        <p className="pd-meta">
          {complete ? 'Equipo completo. ¡A la arena!' : `Te falta elegir ${missing.join(' y ')}.`}
        </p>
        <button
          type="button"
          className="pd-btn pd-btn--primary pd-btn--block"
          disabled={!complete}
          onClick={() => navigate('/wait-room')}
        >
          ¡LISTO PARA COMBATIR!
        </button>
      </div>
    </aside>
  )
}

const HOWTO_SEEN_KEY = 'pd:howto-seen'

/** True only on the first call of the browser session. */
function claimFirstHowTo(): boolean {
  try {
    if (sessionStorage.getItem(HOWTO_SEEN_KEY)) return false
    sessionStorage.setItem(HOWTO_SEEN_KEY, '1')
    return true
  } catch {
    return false
  }
}

function TeamSelectScreen() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<Pokemon[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [wsError, setWsError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  // Starters the backend reported as taken by a rival (team:starter_rejected
  // with reason 'taken') — rendered as .mon-card--taken per Prototipos/3.
  const [takenStarterIds, setTakenStarterIds] = useState<number[]>([])
  // Opens by itself the first time in the session, like the lobby rules; the
  // topbar button reopens it on demand.
  const [howToPlayOpen, setHowToPlayOpen] = useState(false)
  useEffect(() => {
    if (claimFirstHowTo()) setHowToPlayOpen(true)
  }, [])

  const loadCatalog = useCallback(() => {
    setError(null)
    setIsLoading(true)
    fetchCatalog()
      .then(setCatalog)
      .catch((err: unknown) => setError(describeApiError(err)))
      .finally(() => setIsLoading(false))
  }, [])

  useEffect(() => {
    loadCatalog()
  }, [loadCatalog])

  // WS rejection events for team selection route through the same inline
  // error banner + manual retry pattern (decision #3, obs #188/#192). A
  // 'taken' rejection also flags the starter locally so the grid reflects
  // rival picks (re-skin PR4) while keeping the existing banner behavior.
  useEffect(() => {
    const offStarter = onSocketEvent('team:starter_rejected', (payload) => {
      const { pokemonId, reason } = (payload ?? {}) as { pokemonId?: number; reason?: string }
      if (reason === 'taken' && pokemonId != null) {
        setTakenStarterIds((ids) => (ids.includes(pokemonId) ? ids : [...ids, pokemonId]))
      }
      // The pick never landed server-side — roll back the optimistic starterId.
      // Otherwise toggleStarter blocks every other pick while starterId still
      // points at the rejected mon (which is itself disabled as "taken"),
      // deadlocking the picker so the player enters the duel with only 5 mons.
      actions.updateTeamSelection({ starterId: null })
      setWsError('Tu Pokémon inicial fue rechazado. Elige otro.')
    })
    const offRoster = onSocketEvent('team:roster_rejected', () => {
      setWsError('Tu equipo fue rechazado. Revisa que no haya duplicados.')
    })
    return () => {
      offStarter()
      offRoster()
    }
  }, [actions])

  return (
    <div className="pd-page draft-shell">
      <ScreenTopbar nickname={state.player.nickname}>
        <button type="button" className="pd-btn pd-btn--ghost pd-btn--sm" onClick={() => setHowToPlayOpen(true)}>
          <Icon name="help" />
          <span className="pd-btn__label">¿CÓMO JUGAR?</span>
        </button>
        <button type="button" className="pd-btn pd-btn--ghost pd-btn--sm" onClick={() => navigate('/lobby')}>
          <Icon name="arrow_back" />
          <span className="pd-btn__label">VOLVER</span>
        </button>
      </ScreenTopbar>

      {howToPlayOpen && <HowToPlayModal onClose={() => setHowToPlayOpen(false)} />}

      <main id="main-content" className="draft-main">
        <div className="draft-left">
          <h1 className="pd-title pd-title--lg draft-heading">ELIGE TU EQUIPO</h1>

          {wsError && <ErrorBanner message={wsError} onRetry={() => setWsError(null)} />}
          {error && <ErrorBanner message={error} onRetry={loadCatalog} />}

          {isLoading && !error ? (
            <>
              <div role="status" aria-label="Cargando iniciales" aria-busy="true" className="starter-grid">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="pd-sprite-slot" aria-hidden="true" />
                ))}
              </div>
              <div role="status" aria-label="Cargando catálogo" aria-busy="true" className="catalog-grid">
                {Array.from({ length: 12 }, (_, index) => (
                  <div key={index} className="pd-sprite-slot" aria-hidden="true" />
                ))}
              </div>
            </>
          ) : !error ? (
            <>
              <StarterPicker catalog={catalog} takenIds={takenStarterIds} />
              <RosterPicker catalog={catalog} />
            </>
          ) : null}
        </div>

        <TeamPanel catalog={catalog} />
      </main>
    </div>
  )
}

export default TeamSelectScreen
export { StarterPicker, RosterPicker, PokemonCatalogGrid, CatalogFilters, TeamPanel }