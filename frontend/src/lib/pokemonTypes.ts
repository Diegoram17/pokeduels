// Spanish type names and the type chart shown to players. STRONG_AGAINST mirrors
// the x2 rows of the seed's type_effectiveness data — keep them in sync.

export const TYPE_LABELS: Record<string, string> = {
  normal: 'NORMAL',
  fire: 'FUEGO',
  water: 'AGUA',
  electric: 'ELÉCTRICO',
  grass: 'PLANTA',
  ice: 'HIELO',
  fighting: 'LUCHA',
  poison: 'VENENO',
  ground: 'TIERRA',
  flying: 'VOLADOR',
  psychic: 'PSÍQUICO',
  bug: 'BICHO',
  rock: 'ROCA',
  ghost: 'FANTASMA',
  dragon: 'DRAGÓN',
  dark: 'SINIESTRO',
  steel: 'ACERO',
  fairy: 'HADA',
}

export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type.toUpperCase()
}

export const STRONG_AGAINST: Record<string, string[]> = {
  normal: [],
  fire: ['grass', 'ice', 'bug', 'steel'],
  water: ['fire', 'ground', 'rock'],
  electric: ['water', 'flying'],
  grass: ['water', 'ground', 'rock'],
  ice: ['grass', 'ground', 'flying', 'dragon'],
  fighting: ['normal', 'ice', 'rock', 'dark', 'steel'],
  poison: ['grass', 'fairy'],
  ground: ['fire', 'electric', 'poison', 'rock', 'steel'],
  flying: ['grass', 'fighting', 'bug'],
  psychic: ['fighting', 'poison'],
  bug: ['grass', 'psychic', 'dark'],
  rock: ['fire', 'ice', 'flying', 'bug'],
  ghost: ['psychic', 'ghost'],
  dragon: ['dragon'],
  dark: ['psychic', 'ghost'],
  steel: ['ice', 'rock', 'fairy'],
  fairy: ['fighting', 'dragon', 'dark'],
}

/** Types whose attacks hit `type` for double damage. */
export function weakTo(type: string): string[] {
  return Object.keys(STRONG_AGAINST).filter((attacker) => STRONG_AGAINST[attacker].includes(type))
}

export type ImpactShape = 'hit' | 'flame' | 'bubble' | 'bolt' | 'leaf' | 'shard' | 'ring'

const IMPACT_SHAPES: Record<string, ImpactShape> = {
  fire: 'flame',
  dragon: 'flame',
  water: 'bubble',
  poison: 'bubble',
  electric: 'bolt',
  grass: 'leaf',
  bug: 'leaf',
  flying: 'leaf',
  ice: 'shard',
  rock: 'shard',
  ground: 'shard',
  steel: 'shard',
  psychic: 'ring',
  ghost: 'ring',
  dark: 'ring',
  fairy: 'ring',
}

/** Particle shape of an attack's impact; plain hits (normal, fighting, basic) share one. */
export function impactShape(type: string | null): ImpactShape {
  return (type && IMPACT_SHAPES[type]) || 'hit'
}
