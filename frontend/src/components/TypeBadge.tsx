import { typeLabel } from '../lib/pokemonTypes'

export default function TypeBadge({ type }: { type: string }) {
  return <span className={`pd-badge pd-badge--${type}`}>{typeLabel(type)}</span>
}
