// Trainer portraits for the wait room, one file per trainer (`lt-surge.webp`).
const FILES = import.meta.glob<string>('../assets/trainers/*.webp', {
  eager: true,
  import: 'default',
})

/** Every human plays as Red. */
const HUMAN_TRAINER = 'Red'

/**
 * Portrait of a seat: the trainer a bot plays as, by its name without the bot
 * prefix, or Red for a human. Undefined for a bot with no portrait.
 */
export function trainerPortrait(displayName: string, isBot: boolean): string | undefined {
  const slug = (isBot ? displayName : HUMAN_TRAINER).toLowerCase().replace(/[^a-z]+/g, '-')
  return FILES[`../assets/trainers/${slug}.webp`]
}
