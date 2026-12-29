import Icon from './Icon'
import { setMuted, useMuted } from '../lib/sound'

export default function SoundToggle() {
  const muted = useMuted()
  return (
    <button
      type="button"
      className="pd-icon-btn"
      aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
      onClick={() => setMuted(!muted)}
    >
      <Icon name={muted ? 'volume_off' : 'volume_up'} />
    </button>
  )
}
