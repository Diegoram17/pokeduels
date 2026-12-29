import Icon from './Icon'

// Shared inline error banner + manual retry (role=alert; no automatic
// redirects, no countdown — decision #3, obs #188/#192).

export interface ErrorBannerProps {
  message: string
  onRetry: () => void
  retryLabel?: string
}

export default function ErrorBanner({ message, onRetry, retryLabel = 'REINTENTAR' }: ErrorBannerProps) {
  return (
    <div role="alert" className="pd-alert">
      <Icon name="error" />
      <span className="pd-alert__text">{message}</span>
      <button type="button" className="pd-btn pd-btn--secondary pd-btn--sm" onClick={onRetry}>
        {retryLabel}
      </button>
    </div>
  )
}
