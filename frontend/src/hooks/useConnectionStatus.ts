import { useEffect, useState } from 'react'
import { getSocket, onSocketEvent } from '../lib/socket'

export type ConnectionStatus = 'connecting' | 'online' | 'offline'

/** Live state of the game socket, for connection indicators. */
export function useConnectionStatus(): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    getSocket()?.connected ? 'online' : 'connecting',
  )

  useEffect(() => {
    const offs = [
      onSocketEvent('connect', () => setStatus('online')),
      onSocketEvent('disconnect', () => setStatus('offline')),
      onSocketEvent('connect_error', () => setStatus('offline')),
    ]
    return () => offs.forEach((off) => off())
  }, [])

  return status
}
