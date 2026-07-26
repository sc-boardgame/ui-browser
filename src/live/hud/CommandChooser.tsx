/**
 * CommandChooser — the one shared anchored popover for "this gesture means one of N commands"
 * (hookup Phase 3, Stream C, doc 03 §3.7). Renders the `chooserStore` request as a small
 * screen-anchored list: one `labelCommand` row per candidate + any extra rows (e.g. PlaceOrder's
 * "Focus planet") + a persistent last row "open in console ▸".
 *
 * Deviation from doc 03 §3.7 (documented): it does NOT reuse `hud/common/Modal.tsx`/the pop layer,
 * because the `live → *` import boundary forbids `live/**` importing `hud/**`. Instead it
 * re-implements the minimal anchored-popover behavior locally (fixed position, clamped to the
 * viewport, closes on outside-click/Escape) — smaller than Modal and self-contained under
 * `src/live/`.
 *
 * An optional `title`/`explanation` (doc .../iteration5/07 §B2) renders above the rows when the
 * request carries one — currently only the `RevealOrder` chooser does, to say plainly that the
 * list is NOT planet-scoped (the engine withholds which planet a face-down order sits on from
 * every viewer, `PLAN-BG-060`) rather than let a plain row list read as though it were.
 *
 * Row click → `submitChosen` (direct-submit types go straight to the wire; a payment/editable
 * candidate — e.g. `BuildUnit` — routes through `openConfirmFor` inside `submitAndReport` itself,
 * so this component doesn't need to know which). "open in console ▸" (doc 04 §4.1): when the
 * candidates this gesture offered are down to exactly ONE command, pre-navigate the console
 * straight to its confirm/editor screen (`openConfirmFor`) — the same one click either row would
 * have reached anyway; otherwise (0 or >1 candidates already shown as separate rows above — "open
 * in console" is really "I want the FULL menu, not one of these") just open the panel, landing on
 * whatever the panel was last showing. Documented choice, not a TODO.
 */
import { useEffect, useRef } from 'react'
import { labelCommand } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useChooserStore } from './chooserStore'
import { liveLabelCtx, submitChosen } from '../liveGestures'
import { openConfirmFor } from '../confirmHandoff'
import './LiveHud.css'

/** Approx popover size, for viewport clamping so it never spills off-screen. */
const POP_W = 320
const POP_H = 280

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

  const openConsole = () => {
    if (request.candidates.length === 1) {
      openConfirmFor(request.candidates[0]!)
    } else {
      useConsoleStore.setState({ open: true })
    }
    close()
  }

  return (
    <div className="live-chooser" ref={ref} style={{ left, top }} role="menu">
      {request.title && <div className="live-chooser__title">{request.title}</div>}
      {request.explanation && <div className="live-chooser__explanation">{request.explanation}</div>}
      {request.candidates.map((cmd, i) => (
        <button
          key={`cmd-${i}`}
          type="button"
          className="live-chooser__row"
          role="menuitem"
          onClick={() => submitChosen(cmd)}
        >
          {labelCommand(cmd, labelCtx)}
        </button>
      ))}
      {request.extraRows?.map((row, i) => (
        <button
          key={`extra-${i}`}
          type="button"
          className="live-chooser__row"
          role="menuitem"
          onClick={() => {
            close()
            row.onPick()
          }}
        >
          {row.label}
        </button>
      ))}
      <div className="live-chooser__sep" />
      <button
        type="button"
        className="live-chooser__row live-chooser__row--console"
        role="menuitem"
        onClick={openConsole}
      >
        open in console ▸
      </button>
    </div>
  )
}
