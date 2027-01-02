/** Boxes for things that went wrong: a move the server refused, and a lost connection. */
import { useEffect, useState } from 'react'
import { useConsoleStore, useSpectating } from '../../console/consoleStore'
import { useLiveToastStore, type LiveToast } from './liveToasts'
import { useGameStore } from '../../state/gameStore'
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
  const waking = useConsoleStore((s) => s.waking)
  const spectating = useSpectating()
  const lost = state === 'reconnecting' || state === 'stopped'
  const over = useGameStore((s) => s.phase === 'GAME_OVER')
  const [show, setShow] = useState(false)
  useEffect(() => {
    setShow(false)
    if (!lost) return
    const id = window.setTimeout(() => setShow(true), CONNECTION_GRACE_MS)
    return () => window.clearTimeout(id)
  }, [lost])
  if (waking) {
    return (
      <div className="live-toast live-toast--info" role="status">
        <div>Waking up the game. It goes on in a few seconds.</div>
      </div>
    )
  }
  if (!show || !lost) return null
  // The manager removes the server of a finished game. The final board stays until it is reloaded.
  if (over) {
    return (
      <div className="live-toast live-toast--info" role="status">
        <div>This game is over. You can watch it again in the archive.</div>
      </div>
    )
  }
  // Only coming from the manager wakes a paused game for a spectator.
  if (spectating) {
    return (
      <div className="live-toast" role="alert">
        <AlertIcon />
        <div>Connection lost. If the game is paused, exit and press Watch again.</div>
      </div>
    )
  }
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
