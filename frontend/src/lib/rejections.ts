// Player-facing copy for the reason codes the server sends with a rejection.
const REASONS: Record<string, string> = {
  insufficient_pp: 'ese movimiento no tiene PP',
  no_active_pokemon: 'no tienes un Pokémon en combate',
  not_participant: 'no participas en este duelo',
  fainted: 'ese Pokémon está debilitado',
}

export function rejectionLabel(reason: string): string {
  return REASONS[reason] ?? 'inténtalo otra vez'
}
