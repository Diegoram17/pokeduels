import type { DuelPokemonState } from '../state/schema'
import { MAX_HP } from '../lib/duelBoard'
import HpBar from './HpBar'
import TypeBadge from './TypeBadge'

export interface HudCardProps {
  pokemon: DuelPokemonState
  side: 'human' | 'rival'
  /** Every Pokémon of that side; draws one ball per member, spent when K.O. */
  team?: DuelPokemonState[]
}

/**
 * Duel status plate: name, type, HP and remaining team for one side of the
 * arena, emitting `data-testid="hud-{side}"`. The sprite itself lives on the
 * arena floor.
 */
export function HudCard({ pokemon, side, team = [] }: HudCardProps) {
  const standing = team.filter((p) => !p.fainted).length
  return (
    <div className={`hud-card hud-card--${side}`} data-testid={`hud-${side}`}>
      <div className="hud-top">
        <span className="hud-name">{pokemon.name.toUpperCase()}</span>
        <TypeBadge type={pokemon.type} />
      </div>
      <HpBar hp={pokemon.currentHp} />
      <div className="hud-foot">
        {team.length > 1 && (
          <span className="team-balls" role="img" aria-label={`Quedan ${standing} de ${team.length}`}>
            {team.map((p) => (
              <span key={p.pokemonId} className={`team-ball${p.fainted ? ' team-ball--out' : ''}`} />
            ))}
          </span>
        )}
        <span className="pd-stat">
          {pokemon.currentHp}/{MAX_HP}
        </span>
      </div>
    </div>
  )
}

export default HudCard
