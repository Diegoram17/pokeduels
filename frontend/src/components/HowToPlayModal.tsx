import { useRef, useState } from 'react'
import Modal from './Modal'
import TypeBadge from './TypeBadge'
import { STRONG_AGAINST, TYPE_LABELS, typeLabel, weakTo } from '../lib/pokemonTypes'

export interface HowToPlayModalProps {
  onClose: () => void
}

function TypeList({ types, empty }: { types: string[]; empty: string }) {
  if (types.length === 0) return <p>{empty}</p>
  return (
    <div className="type-chart__list">
      {types.map((type) => (
        <TypeBadge key={type} type={type} />
      ))}
    </div>
  )
}

/**
 * Team Select "¿CÓMO JUGAR?" modal: an explorable type chart. Picking a type
 * shows what it beats and what beats it.
 */
export default function HowToPlayModal({ onClose }: HowToPlayModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const [type, setType] = useState('fire')

  return (
    <Modal ariaLabel="Cómo jugar" onClose={onClose} initialFocusRef={closeBtnRef} size="lg">
      <h2 className="pd-title">Ventaja de tipos</h2>
      <p className="pd-body">
        El tipo de tu Pokémon multiplica su daño. Toca un tipo para ver sus duelos buenos y malos.
      </p>

      <div className="type-chart">
        <div className="type-chart__picker" role="group" aria-label="Tipos">
          {Object.keys(TYPE_LABELS).map((key) => (
            <button
              key={key}
              type="button"
              className="type-chip"
              data-type={key}
              aria-pressed={key === type}
              onClick={() => setType(key)}
            >
              {typeLabel(key)}
            </button>
          ))}
        </div>
        <div className="type-chart__result" data-type={type} aria-live="polite">
          <div>
            <h3>{typeLabel(type)} pega doble a</h3>
            <TypeList types={STRONG_AGAINST[type]} empty="Ningún tipo: siempre hace daño neutro o menor." />
          </div>
          <div>
            <h3>Recibe doble de</h3>
            <TypeList types={weakTo(type)} empty="Ningún tipo." />
          </div>
        </div>
      </div>

      <div className="pd-modal__actions">
        <p className="pd-meta">Un equipo variado siempre tiene respuesta.</p>
        <button type="button" ref={closeBtnRef} className="pd-btn pd-btn--primary" onClick={onClose}>
          CERRAR
        </button>
      </div>
    </Modal>
  )
}
