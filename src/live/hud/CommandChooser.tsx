/**
 * CommandChooser — the one shared anchored popover for "this gesture means one of N commands"
 * (hookup Phase 3, Stream C, doc 03 §3.7). Renders the `chooserStore` request as a small
 * screen-anchored list: one `labelCommand` row per candidate + any extra rows (e.g. PlaceOrder's
 * "Focus planet"). There is no "open in console" row any more: every row is answered here.
 *
 * Deviation from doc 03 §3.7 (documented): it does NOT reuse `hud/common/Modal.tsx`/the pop layer,
 * because the `live → *` import boundary forbids `live/**` importing `hud/**`. Instead it
 * re-implements the minimal anchored-popover behavior locally (fixed position, clamped to the
 * viewport, closes on outside-click/Escape) — smaller than Modal and self-contained under
 * `src/live/`.
 *
 * Row click → `submitChosen`, which submits the chosen candidate directly (a payment/editable
 * candidate carries the server's canonical value). The "open in console ▸" row that used to close
 * this list was removed with the rest of the console fallbacks.
 *
 * ⚠️ EVERY row activates through `<ChooserRow/>`, never a bare `<button onClick={…}>`. This popover
 * is anchored at the coordinates of the gesture that opened it, so on a touchscreen its first row
 * appears directly under the finger that has not finished lifting — and on Blink the tap's
 * compatibility `click` is hit-tested *after* that, finding the row rather than the map, which made
 * one tap on a planet both open this menu and pick its first entry. `tapActivation.ts`'s header
 * holds the full account and the rule.
 */
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { labelCommand } from 'sc-console/core'
import { useChooserStore } from './chooserStore'
import { liveLabelCtx, submitChosen } from '../liveGestures'
import { useTapSafeActivation } from './tapActivation'
import './LiveHud.css'

/** Approx popover size, for viewport clamping so it never spills off-screen. */
const POP_W = 320
const POP_H = 280

/**
 * One activatable row. A component rather than an inline `<button>` because `useTapSafeActivation`
 * is a hook and each row needs its OWN arming state — arming is per element, which is the whole
 * content of the rule (see `tapActivation.ts`). Everything else about the row is unchanged: same
 * markup, same classes, same `role="menuitem"`.
 */
function ChooserRow({
  className,
  onActivate,
  children,
}: {
  className: string
  onActivate: () => void
  children: ReactNode
}) {
  const activation = useTapSafeActivation(onActivate)
  return (
    <button
      type="button"
      className={className}
      role="menuitem"
      onPointerDown={activation.onPointerDown}
      onClick={activation.onClick}
    >
      {children}
    </button>
  )
}

export function CommandChooser() {
  const request = useChooserStore((s) => s.request)
  const close = useChooserStore((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!request) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    document.addEventListener('keydown', onKey)
    // Defer the outside-click listener one tick so the opening gesture doesn't self-close it.
    const id = window.setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.clearTimeout(id)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [request, close])

  if (!request) return null

  // Built fresh from the live snapshot on each render (only rendered while the popover is open).
  const labelCtx = liveLabelCtx()

  const left = Math.max(8, Math.min(request.screenX, window.innerWidth - POP_W - 8))
  const top = Math.max(8, Math.min(request.screenY, window.innerHeight - POP_H - 8))

  return (
    <div className="live-chooser" ref={ref} style={{ left, top }} role="menu">
      {request.note && <div className="live-chooser__note">{request.note}</div>}
      {request.candidates.map((cmd, i) => (
        <ChooserRow
          key={`cmd-${i}`}
          className="live-chooser__row"
          onActivate={() => submitChosen(cmd)}
        >
          {labelCommand(cmd, labelCtx)}
        </ChooserRow>
      ))}
      {request.extraRows?.map((row, i) => (
        <ChooserRow
          key={`extra-${i}`}
          className="live-chooser__row"
          onActivate={() => {
            close()
            row.onPick()
          }}
        >
          {row.label}
        </ChooserRow>
      ))}
    </div>
  )
}
