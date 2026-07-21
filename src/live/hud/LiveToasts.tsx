/**
 * LiveToasts — the transient top-center toast layer for map-initiated submit outcomes (hookup
 * Phase 3, Stream D §4.2). Thin: all formatting/queue logic lives in `liveToasts.ts`; this only
 * renders the queue and owns the auto-dismiss timers (~6s). `pointer-events: none` so it never
 * eats a map/HUD click. Nothing renders on success — the board moving IS the feedback.
 */
import { useEffect } from 'react'
import { useLiveToastStore, type LiveToast } from './liveToasts'
import './LiveHud.css'

const DISMISS_MS = 6000

function ToastItem({ toast, onDismiss }: { toast: LiveToast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const id = window.setTimeout(() => onDismiss(toast.id), DISMISS_MS)
    return () => window.clearTimeout(id)
  }, [toast.id, onDismiss])

  return (
    <div className="live-toast" role="status">
      {toast.lines.map((line, i) => (
        <div key={i}>{line}</div>
      ))}
    </div>
  )
}

export function LiveToasts() {
  const toasts = useLiveToastStore((s) => s.toasts)
  const dismiss = useLiveToastStore((s) => s.dismiss)

  if (toasts.length === 0) return null

  return (
    <div className="live-toasts">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
      ))}
    </div>
  )
}
