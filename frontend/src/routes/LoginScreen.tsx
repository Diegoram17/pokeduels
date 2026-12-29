import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import { validateNickname } from '../lib/validation'
import { createSession, setSessionToken, describeApiError } from '../lib/api'
import ErrorBanner from '../components/ErrorBanner'
import Icon from '../components/Icon'
import SoundToggle from '../components/SoundToggle'
import { artworkSrc } from '../lib/pokemonArt'
import { playCryById } from '../lib/sound'

/**
 * Screen 1: Login. A versus backdrop plus a nickname form
 * that validates 3–20 characters (trimmed) before POSTing a real backend
 * session (POST /api/session). The returned playerId/sessionToken are stored
 * in app state before navigating to the lobby; failures render an inline
 * error banner with a manual retry (no automatic redirects).
 */

interface Fighter {
  id: number
  name: string
  type: string
}

const MATCHUPS: [Fighter, Fighter][] = [
  [{ id: 25, name: 'Pikachu', type: 'electric' }, { id: 6, name: 'Charizard', type: 'fire' }],
  [{ id: 9, name: 'Blastoise', type: 'water' }, { id: 3, name: 'Venusaur', type: 'grass' }],
  [{ id: 94, name: 'Gengar', type: 'ghost' }, { id: 65, name: 'Alakazam', type: 'psychic' }],
  [{ id: 131, name: 'Lapras', type: 'ice' }, { id: 149, name: 'Dragonite', type: 'dragon' }],
  [{ id: 68, name: 'Machamp', type: 'fighting' }, { id: 143, name: 'Snorlax', type: 'normal' }],
]

/**
 * Versus backdrop: two Pokémon on their type colours, split by the same
 * diagonal the duel arena uses. Tapping one plays its cry.
 */
function VersusBackdrop({ matchup }: { matchup: [Fighter, Fighter] }) {
  return (
    <div className="versus">
      {matchup.map((fighter, side) => (
        <div
          key={fighter.id}
          className={`versus__side versus__side--${side === 0 ? 'a' : 'b'}`}
          data-type={fighter.type}
        >
          <button
            type="button"
            className="versus__fighter"
            aria-label={`Oír a ${fighter.name}`}
            onClick={() => playCryById(fighter.id)}
          >
            <img src={artworkSrc(fighter.id)} alt="" draggable={false} />
          </button>
        </div>
      ))}
    </div>
  )
}

function NicknameForm() {
  const [, actions] = useMockState()
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function establishSession() {
    if (pending) return
    setSessionError(null)
    setPending(true)
    try {
      const session = await createSession(value)
      setSessionToken(session.sessionToken)
      actions.sessionEstablished({
        playerId: session.playerId,
        sessionToken: session.sessionToken,
        nickname: value.trim(),
      })
      navigate('/lobby')
    } catch (err) {
      setSessionError(describeApiError(err))
      setPending(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = validateNickname(value)
    if (message) {
      setValidationError(message)
      return
    }
    void establishSession()
  }

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <div className="pd-field">
        <label htmlFor="nickname" className="pd-label">
          Tu apodo de entrenador
        </label>
        <input
          id="nickname"
          type="text"
          required
          autoComplete="nickname"
          maxLength={20}
          placeholder="Escribe tu apodo"
          className="pd-input pd-input--lg"
          value={value}
          aria-invalid={validationError ? true : undefined}
          aria-describedby={validationError ? 'nickname-error' : undefined}
          onChange={(event) => {
            setValue(event.target.value)
            setValidationError(null)
            setSessionError(null)
          }}
        />
        {validationError && (
          <p role="alert" id="nickname-error" className="pd-field__error">
            {validationError}
          </p>
        )}
        {sessionError && <ErrorBanner message={sessionError} onRetry={() => void establishSession()} />}
      </div>

      <button type="submit" className="pd-btn pd-btn--primary pd-btn--block pd-btn--lg" disabled={pending}>
        {pending ? 'ENTRANDO…' : 'ENTRAR A JUGAR'}
      </button>
    </form>
  )
}

function LoginScreen() {
  const [matchupIndex, setMatchupIndex] = useState(() => Math.floor(Math.random() * MATCHUPS.length))

  return (
    <div className="pd-page login">
      <VersusBackdrop key={matchupIndex} matchup={MATCHUPS[matchupIndex]} />

      <div className="login__tools">
        <button
          type="button"
          className="pd-icon-btn"
          aria-label="Cambiar de duelo"
          onClick={() => setMatchupIndex((index) => (index + 1) % MATCHUPS.length)}
        >
          <Icon name="shuffle" />
        </button>
        <SoundToggle />
      </div>

      <main id="main-content" className="login__main">
        <h1 className="pd-logo pd-logo--hero">Poke-duels</h1>
        <div className="login__panel">
          <p className="login__lead">Arma tu equipo de 6 Pokémon y demuestra quién manda en la arena.</p>
          <NicknameForm />
        </div>
      </main>
    </div>
  )
}

export default LoginScreen
export { VersusBackdrop, NicknameForm }
