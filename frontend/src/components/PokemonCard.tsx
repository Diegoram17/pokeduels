import type { DuelPokemonState } from '../state/schema'
import { MAX_HP } from '../lib/duelBoard'
import { trainerPortrait } from '../lib/trainers'
import { displayName } from '../lib/waitRoom'
import HpBar from './HpBar'
import TypeBadge from './TypeBadge'

export interface HudCardProps {
  pokemon: DuelPokemonState
  side: 'human' | 'rival'
  /** Every Pokémon of that side; draws one ball per member, spent when K.O. */
  team?: DuelPokemonState[]
  /** Trainer behind the Pokémon, by its room nickname. */
  trainer?: string
}

/**
 * Duel status plate: name, type, HP and remaining team for one side of the
 * arena, emitting `data-testid="hud-{side}"`. The sprite itself lives on the
 * arena floor.
 */
export function HudCard({ pokemon, side, team = [], trainer }: HudCardProps) {
  const isBot = trainer?.startsWith('🤖') ?? false
  const name = trainer && displayName(trainer)
  const portrait = name && trainerPortrait(name, isBot)
  const standing = team.filter((p) => !p.fainted).length
  return (
    <div className={`hud-card hud-card--${side}`} data-testid={`hud-${side}`}>
      {name && (
        <div className="hud-trainer">
          {portrait && (
            <span className="hud-trainer__face">
              <img src={portrait} alt="" />
            </span>
          )}
          <span className="hud-trainer__name">{name}</span>
        </div>
      )}
      <div className="hud-top">
        <span className="hud-name">{pokemon.name.toUpperCase()}</span>
        <TypeBadge type={pokemon.type} />
      </div>
      <div className="hud-hp">
        <span aria-hidden="true">PS</span>
        <HpBar hp={pokemon.currentHp} />
      </div>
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
