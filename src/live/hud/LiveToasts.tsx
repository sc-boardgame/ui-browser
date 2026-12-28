/** Boxes for things that went wrong: a move the server refused, and a lost connection. */
import { useEffect, useState } from 'react'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveToastStore, type LiveToast } from './liveToasts'
import { namePlayers } from '../../state/playerNames'
import './LiveHud.css'

const DISMISS_MS = 6000
/** Reconnecting usually takes less than this; saying so would only flicker. */
const CONNECTION_GRACE_MS = 2500

function AlertIcon() {
  return (
    <svg className="live-toast__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4l9 16H3zM12 10v5M12 17.6v.1" />
    </svg>
  )
}

function ToastItem({ toast, onDismiss }: { toast: LiveToast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const id = window.setTimeout(() => onDismiss(toast.id), DISMISS_MS)
    return () => window.clearTimeout(id)
  }, [toast.id, onDismiss])

  return (
    <div className="live-toast" role="alert">
      <AlertIcon />
      <div>
        {toast.lines.map((line, i) => (
          <div key={i}>{namePlayers(line)}</div>
        ))}
      </div>
      <button
        type="button"
        className="live-toast__button live-toast__button--dismiss"
        aria-label="Dismiss"
        onClick={() => onDismiss(toast.id)}
      >
        ×
      </button>
    </div>
  )
}

function ConnectionNotice() {
  const state = useConsoleStore((s) => s.connectionState)
  const lost = state === 'reconnecting' || state === 'stopped'
  const [show, setShow] = useState(false)
  useEffect(() => {
    setShow(false)
    if (!lost) return
    const id = window.setTimeout(() => setShow(true), CONNECTION_GRACE_MS)
    return () => window.clearTimeout(id)
  }, [lost])
  if (!show || !lost) return null
  return (
    <div className="live-toast" role="alert">
      <AlertIcon />
      <div>{state === 'stopped' ? 'Connection lost.' : 'Connection lost. Trying again.'}</div>
      <button type="button" className="live-toast__button" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  )
}

export function LiveToasts() {
  const toasts = useLiveToastStore((s) => s.toasts)
  const dismiss = useLiveToastStore((s) => s.dismiss)
  return (
    <div className="live-toasts">
      <ConnectionNotice />
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
      ))}
    </div>
  )
}
