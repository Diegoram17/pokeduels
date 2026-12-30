import type { CSSProperties } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import ScreenTopbar from '../components/ScreenTopbar'
import Icon from '../components/Icon'
import { buildProvisionalRanking, type RankingEntry } from '../lib/ranking'

/**
 * Screen 7: Final Ranking (#10 PR 2). Server-driven podium: the authoritative
 * rows arrive via room:final_ranking and render verbatim; while a bracket room
 * is still open (finalRanking null), a provisional podium from the bracket +
 * finished duel renders instead — visually identical, so the swap to the
 * authoritative data on room:final_ranking is silent. "Jugar de nuevo" clears
 * the room/duel/tournament while keeping the nickname (ADR-0002).
 */

const PLACE_TITLES: Record<number, string> = { 1: 'CAMPEÓN', 2: 'FINALISTA', 3: 'TERCER PUESTO', 4: 'CUARTO PUESTO' }

function PodiumRow({ entry }: { entry: RankingEntry }) {
  const isFirst = entry.rank === 1
  const title = entry.champion ? PLACE_TITLES[1] : (PLACE_TITLES[entry.rank] ?? `PUESTO ${entry.rank}`)
  return (
    <div
      className={`podium-col podium-col--${entry.rank}${isFirst ? ' podium-col--first' : ''}`}
      data-testid="podium-row"
    >
      <div className="podium-card">
        {isFirst && <Icon name="trophy" fill />}
        <h2 className="podium-name" style={{ '--len': entry.name.length } as CSSProperties}>{entry.name.toUpperCase()}</h2>
        <p className={`stat-row${isFirst ? ' champion-badge' : ''}`}>{title}</p>
      </div>
      <div className={`podium-base podium-base--${Math.min(entry.rank, 4)}`}>#{entry.rank}</div>
    </div>
  )
}

function Podium({ entries }: { entries: RankingEntry[] }) {
  return (
    <div
      className="podium"
      data-testid="podium"
    >
      {entries.map((entry) => (
        <PodiumRow key={entry.rank} entry={entry} />
      ))}
    </div>
  )
}

function PlayAgainButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="pd-btn pd-btn--primary pd-btn--lg" onClick={onClick}>
      JUGAR DE NUEVO
    </button>
  )
}

function RankingScreen() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const room = state.room

  if (!room) {
    return <Navigate to="/lobby" replace />
  }

  const entries = state.finalRanking ?? buildProvisionalRanking(state)

  return (
    <div className="pd-page rank-shell">
      <ScreenTopbar nickname={state.player.nickname} />

      <main id="main-content" className="rank-main">
        <div className="rank-intro">
          <h1 className="pd-title pd-title--xl">HALL DE LA FAMA</h1>
          <p className="pd-body">Así queda la clasificación de la sala {room.code}.</p>
        </div>

        <Podium entries={entries} />

        <div className="rank-foot">
          {/* Provisional podium: the player's next match may open meanwhile. */}
          {!state.finalRanking && state.pendingDuelId != null && (
            <button type="button" className="pd-btn pd-btn--primary pd-btn--lg" onClick={() => navigate('/duel')}>
              JUGAR MI PRÓXIMO COMBATE
            </button>
          )}
          <PlayAgainButton
            onClick={() => {
              actions.resetSession()
              navigate('/lobby')
            }}
          />
        </div>
      </main>
    </div>
  )
}

export default RankingScreen
export { Podium, PodiumRow, PlayAgainButton }