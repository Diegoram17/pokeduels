import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMockState } from '../state/useMockState'
import Modal from './Modal'

/** Leaves the room for the lobby, asking first when it forfeits a tournament match. */
export default function LeaveRoomButton() {
  const [state, actions] = useMockState()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const stayRef = useRef<HTMLButtonElement>(null)
  // Leaving a running tournament forfeits the player's next match server-side.
  const forfeits = state.room?.maxPlayers === 4 && state.room.status === 'in_progress'

  function leave() {
    actions.leaveRoomWs()
    navigate('/lobby')
  }

  return (
    <>
      <button
        type="button"
        className="pd-btn pd-btn--ghost"
        onClick={() => (forfeits ? setConfirming(true) : leave())}
      >
        SALIR DE LA SALA
      </button>
      {confirming && (
        <Modal ariaLabel="Abandonar torneo" onClose={() => setConfirming(false)} initialFocusRef={stayRef}>
          <h2 className="pd-title">¿Abandonar el torneo?</h2>
          <p className="pd-body">Si sales ahora, pierdes tu próximo combate.</p>
          <div className="pd-modal__actions">
            <button type="button" className="pd-btn pd-btn--danger" onClick={leave}>
              ABANDONAR
            </button>
            <button type="button" ref={stayRef} className="pd-btn pd-btn--secondary" onClick={() => setConfirming(false)}>
              QUEDARME
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
