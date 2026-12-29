export interface IconProps {
  name: string
  fill?: boolean
}

/**
 * Decorative Material Symbol. The font is subset in index.html (`icon_names`):
 * a name missing from that list renders as plain text, so add it there too.
 */
export default function Icon({ name, fill = false }: IconProps) {
  return (
    <span className={`material-symbols-outlined${fill ? ' pd-icon--fill' : ''}`} aria-hidden="true">
      {name}
    </span>
  )
}
