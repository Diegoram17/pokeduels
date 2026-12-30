/**
 * The trainers a bot can play as, with the six pokemon each one uses, by
 * catalog name (`seed-data.json`: first generation only). They bring their own
 * team, so the one-starter rule does not apply to them.
 */
export const BOT_TRAINERS = {
  Ash: ['Pikachu', 'Charizard', 'Bulbasaur', 'Squirtle', 'Pidgeot', 'Snorlax'],
  Misty: ['Starmie', 'Staryu', 'Psyduck', 'Goldeen', 'Horsea', 'Gyarados'],
  Brock: ['Onix', 'Geodude', 'Vulpix', 'Zubat', 'Omastar', 'Kabutops'],
  Gary: ['Blastoise', 'Arcanine', 'Nidoking', 'Alakazam', 'Electabuzz', 'Dodrio'],
  'Lt. Surge': ['Raichu', 'Pikachu', 'Voltorb', 'Electrode', 'Magneton', 'Electabuzz'],
  Erika: ['Vileplume', 'Victreebel', 'Tangela', 'Gloom', 'Weepinbell', 'Exeggutor'],
  Sabrina: ['Alakazam', 'Kadabra', 'Mr-mime', 'Hypno', 'Slowbro', 'Jynx'],
  Koga: ['Weezing', 'Koffing', 'Muk', 'Venomoth', 'Golbat', 'Arbok'],
  Blaine: ['Arcanine', 'Magmar', 'Rapidash', 'Ninetales', 'Growlithe', 'Flareon'],
  Giovanni: ['Persian', 'Nidoking', 'Nidoqueen', 'Rhydon', 'Dugtrio', 'Rhyhorn'],
};

// The client recognises a bot by this prefix (frontend/src/lib/waitRoom.ts).
const PREFIX = '🤖 ';

export const botNickname = (trainer) => PREFIX + trainer;

/** Picks a random trainer whose nickname is not already taken in the room. */
export function pickTrainer(takenNicknames = []) {
  const free = Object.keys(BOT_TRAINERS).filter((t) => !takenNicknames.includes(botNickname(t)));
  return free[Math.floor(Math.random() * free.length)];
}

/** The team of the trainer behind a bot nickname; a random one for any other name. */
export function teamForNickname(nickname) {
  return BOT_TRAINERS[nickname?.slice(PREFIX.length)] ?? BOT_TRAINERS[pickTrainer()];
}
