// Artwork resolution. The catalog stores raw.githubusercontent.com URLs, which
// GitHub rate-limits (HTTP 429) once a screen asks for ~150 sprites at a time.
// Everything is rewritten to the jsDelivr mirror of the same repository; URLs
// that do not match the PokeAPI layout are returned untouched.

const RAW_SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'
const CDN_SPRITES = 'https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/'
const CDN_CRIES = 'https://cdn.jsdelivr.net/gh/PokeAPI/cries@main/cries/pokemon/latest/'

/** National dex id encoded in a PokeAPI sprite URL, or null for any other URL. */
export function dexIdFromUrl(url: string | undefined): number | null {
  const match = url?.match(/\/sprites\/pokemon\/(?:back\/)?(\d+)\.png$/)
  return match ? Number(match[1]) : null
}

export function spriteSrc(url: string): string {
  return url.startsWith(RAW_SPRITES) ? CDN_SPRITES + url.slice(RAW_SPRITES.length) : url
}

/** Large official illustration (475px). */
export function artworkSrc(dexId: number): string {
  return `${CDN_SPRITES}other/official-artwork/${dexId}.png`
}

/** Idle-animated version of a static sprite URL, keeping its front/back side. */
export function animatedSrc(url: string): string | null {
  const id = dexIdFromUrl(url)
  if (id == null) return null
  return `${CDN_SPRITES}other/showdown/${url.includes('/back/') ? 'back/' : ''}${id}.gif`
}

export function crySrc(dexId: number): string {
  return `${CDN_CRIES}${dexId}.ogg`
}
