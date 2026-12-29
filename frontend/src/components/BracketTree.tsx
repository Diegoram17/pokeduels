import type { BracketPairing, RoomState, TournamentSlot, TournamentState } from '../state/schema'
import { slotLabel } from '../lib/waitRoom'

export interface BracketTreeProps {
  bracket: TournamentState['bracket']
  room: RoomState
}

/** Semi slot → pid chip mapping (P1 top semi, P2 bottom semi). */
const SEMI_SLOTS: { slot: TournamentSlot; pid: string }[] = [
  { slot: 'semiA', pid: 'P1' },
  { slot: 'semiB', pid: 'P2' },
]

const UNDECIDED = 'Por definir'

function Pairing({
  pairing,
  nameOf,
}: {
  pairing: BracketPairing | null | undefined
  nameOf: (id: string) => string
}) {
  return (
    <div className="bracket-pairing">
      <span>{pairing ? nameOf(pairing.playerA) : UNDECIDED}</span>
      <span>{pairing ? nameOf(pairing.playerB) : UNDECIDED}</span>
    </div>
  )
}

/**
 * 4-player tournament bracket: both semifinals, an SVG connector and the final,
 * with the third-place match underneath. An unfilled slot reads "Por definir"
 * and is dimmed. 1v1 rooms render nothing.
 */
export default function BracketTree({ bracket, room }: BracketTreeProps) {
  if (room.maxPlayers !== 4) return null

  const nameOf = (id: string): string =>
    room.players.find((p) => p.playerId === String(id))?.nickname ?? String(id)

  const { final, thirdPlace } = bracket

  // A semi's connector lights up once one of its players reaches the final.
  const reachedFinal = (slot: TournamentSlot): boolean => {
    const semi = bracket[slot]
    if (!final || !semi) return false
    const finalists = [final.playerA, final.playerB]
    return finalists.includes(semi.playerA) || finalists.includes(semi.playerB)
  }
  const connector = (slot: TournamentSlot) =>
    `bracket-line${reachedFinal(slot) ? ' bracket-line--won' : ''}`

  return (
    <section className="bracket-section" aria-label="CUADRO / LLAVES">
      <h2 className="pd-title">Cuadro del torneo</h2>

      <div className="bracket-wrap">
        <div className="bracket-row">
          <div className="semis">
            {SEMI_SLOTS.map(({ slot, pid }) => (
              <div key={slot} className="bracket-slot" style={bracket[slot] ? undefined : { opacity: 0.6 }}>
                <div className="bracket-slot__head">
                  <span className="pid">{pid}</span>
                  <span>{slotLabel(slot)}</span>
                </div>
                <Pairing pairing={bracket[slot]} nameOf={nameOf} />
              </div>
            ))}
          </div>

          <div className="connections" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <path className={connector('semiA')} d="M 0 25 L 50 25 L 50 50 L 100 50" />
              <path className={connector('semiB')} d="M 0 75 L 50 75 L 50 50 L 100 50" />
            </svg>
          </div>

          <div className="final-slot">
            <div className="pd-card bracket-slot" style={final ? undefined : { opacity: 0.6 }}>
              <div className="bracket-slot__head">
                <span>Gran Final</span>
              </div>
              <Pairing pairing={final} nameOf={nameOf} />
            </div>
          </div>
        </div>

        <div className="bracket-third" style={thirdPlace ? undefined : { opacity: 0.6 }}>
          <span className="bracket-slot__head">{slotLabel('thirdPlace')}</span>
          <Pairing pairing={thirdPlace} nameOf={nameOf} />
        </div>
      </div>
    </section>
  )
}
