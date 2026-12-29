import { useState } from 'react'
import type { Ref } from 'react'
import { animatedSrc, artworkSrc, dexIdFromUrl, spriteSrc } from '../lib/pokemonArt'

export interface SpriteProps {
  /** Static sprite URL as stored in the catalog. */
  url: string
  alt: string
  variant?: 'pixel' | 'animated' | 'artwork'
  /** Defer loading until the image is close to the viewport. */
  lazy?: boolean
  ref?: Ref<HTMLImageElement>
}

function preferredSrc(url: string, variant: SpriteProps['variant']): string | null {
  if (variant === 'animated') {
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    return still ? null : animatedSrc(url)
  }
  if (variant === 'artwork') {
    const id = dexIdFromUrl(url)
    return id == null ? null : artworkSrc(id)
  }
  return null
}

/**
 * Pokémon image. `animated` and `artwork` fall back to the static pixel sprite
 * when the richer asset does not exist or fails to load.
 */
export default function Sprite({ url, alt, variant = 'pixel', lazy = false, ref }: SpriteProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const rich = failedUrl === url ? null : preferredSrc(url, variant)
  return (
    <img
      ref={ref}
      className={rich ? 'sprite' : 'sprite sprite--pixel'}
      src={rich ?? spriteSrc(url)}
      alt={alt}
      loading={lazy ? 'lazy' : undefined}
      draggable={false}
      onError={rich ? () => setFailedUrl(url) : undefined}
    />
  )
}
