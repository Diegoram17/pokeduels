import type { ReactNode } from 'react'
import NicknameBadge from './NicknameBadge'
import SoundToggle from './SoundToggle'

export interface ScreenTopbarProps {
  nickname: string
  children?: ReactNode
}

/**
 * Shared sticky topbar: logo, the player's nickname in `.pd-topbar__start`, and
 * the screen's own actions plus the sound switch in `.pd-topbar__end`. Wrap an
 * action's text in `.pd-btn__label` to collapse it to its icon on phones.
 */
export default function ScreenTopbar({ nickname, children }: ScreenTopbarProps) {
  return (
    <header className="pd-topbar">
      <span className="pd-logo pd-logo--sm pd-topbar__logo">Poke-duels</span>
      <div className="pd-topbar__start">
        <NicknameBadge nickname={nickname} />
      </div>
      <div className="pd-topbar__end">
        {children}
        <SoundToggle />
      </div>
    </header>
  )
}
