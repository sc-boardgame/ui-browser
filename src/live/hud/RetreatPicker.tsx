/**
 * RetreatPicker — the in-HUD "which units retreat?" panel (Iteration 6, Stream B, docs
 * .../iteration6/03-retreat-drag.md §1.1). Mounted by `LiveHud` beside `CommandChooser`, opened by
 * `liveGestures.submitAndReport` whenever a gesture resolves to a `Retreat`, and closed by
 * Confirm / Cancel / Escape.
 *
 * A checkbox list plus a tally — a React driver over `sc-console/core`'s PURE `retreatUnitChoices`
 * / `withRetreatUnits`, the exact two functions the console's own `RetreatEditor` drives. See
 * `retreatPickerStore.ts`'s header for why this exists (README §5, decision 5: no console
 * redirects) and why it is a second SURFACE rather than a second implementation of the rules.
 *
 * Deviations from `hud/common/Modal.tsx`, both forced and both already precedented by
 * `CommandChooser` in this same folder: `live/**` may not import `hud/**`
 * (`live/importBoundary.test.ts` rule 2), so this renders its own centred panel and its own
 * Escape handling rather than reusing `Modal`/`ConfirmModal`. It is pop-layer-free and sits inside
 * `live-hud-root`, above the HUD.
 *
 * THE OVERFLOW CAUTION (doc 03 §5) is a static line, always shown, never a computed number. The
 * engine does NOT reject an over-capacity retreat destination — it accepts it and silently
 * destroys the excess, in the client-supplied `units` order (`Command.java:783-786`,
 * `BattleDecider.java:2427-2436`). Computing how many would die was considered and REJECTED: what
 * counts against a destination's limit is not a static number (`MOB-BG-090`'s `+2` enemy-area
 * allowance is order-scoped and derived from board state, doc 01 §4.4), so any client count would
 * be a rulebook re-implementation — and a wrong one would be worse than silence, because it would
 * be a confident wrong number. The honest fix is a server-provided field; it is recorded as an
 * upstream ask in `docs/design/ui-design/10-known-limitations.md`. The list's ORDER is therefore
 * surfaced as a priority, which it genuinely is.
 *
 * No selection-count validation anywhere here: `Retreat` requires exactly `requiredCount` units
 * and the engine enforces it (`Rejection` on submit, surfaced by the usual toast). Re-deriving
 * that count client-side would be a client-side rulebook (hookup guide §3.1), so Confirm is always
 * enabled and an under/over-selection is answered by the server.
 */
import { useEffect, useMemo, useState } from 'react'
import { idKey, retreatUnitChoices } from 'sc-console/core'
import { useLiveStore } from '../liveStore'
import { getLiveSession } from '../sessionRegistry'
import { submitRetreatFromPicker } from '../liveGestures'
import {
  initialRetreatSelection,
  retreatForSelection,
  useRetreatPickerStore,
} from './retreatPickerStore'
import { namePlayers } from '../../state/playerNames'
import './LiveHud.css'
import './CommandsArea.css'

export function RetreatPicker() {
  const pending = useRetreatPickerStore((s) => s.pending)
  const close = useRetreatPickerStore((s) => s.close)
  const wireView = useLiveStore((s) => s.wireView)

  // `retreatUnitChoices` reads the open `BattleFrame` off the view and lists the viewer's own
  // units in the contested area, preselecting the server's canonical `cmd.units`. Recomputed when
  // the pending command or the view changes; the selection below is re-seeded from it.
  const choices = useMemo(() => {
    if (!pending || !wireView) return []
    return retreatUnitChoices(wireView, pending.units, getLiveSession()?.catalog)
  }, [pending, wireView])

  const [selected, setSelected] = useState<Set<string>>(() => initialRetreatSelection(choices))

  // Re-seed the selection whenever a NEW retreat opens, or the choices change underneath it (a
  // re-seed landing mid-decision). `choices` is memoized on `(pending, wireView)` above, so this
  // does NOT re-run — and therefore cannot discard the player's ticks — on an ordinary toggle
  // re-render.
  useEffect(() => {
    setSelected(initialRetreatSelection(choices))
  }, [choices])

  useEffect(() => {
    if (!pending) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [pending, close])

  if (!pending) return null

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const confirm = () => {
    // The command leaves here as the server's own candidate with ONE field substituted by core's
    // `withRetreatUnits` — never hand-built (see `retreatForSelection`).
    const cmd = retreatForSelection(pending, choices, selected)
    close()
    void submitRetreatFromPicker(cmd)
  }

  return (
    <div className="live-retreat" role="dialog" aria-label="Choose units to retreat">
      <p className="live-retreat__title">Choose units to retreat</p>
      {choices.length === 0 ? (
        <p className="live-retreat__empty">None of your units can retreat.</p>
      ) : (
        <div className="live-retreat__list">
          {choices.map((c) => {
            const key = idKey(c.value)
            return (
              <label className="live-retreat__row" key={key}>
                <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />
                <span>{namePlayers(c.label)}</span>
              </label>
            )
          })}
        </div>
      )}
      <p className="live-retreat__tally">{selected.size} {selected.size === 1 ? 'unit' : 'units'} will retreat</p>
      <p className="live-retreat__caution">
        If the destination is too small, the units at the top of the list go first and the rest are
        destroyed.
      </p>
      <div className="live-retreat__actions">
        <button type="button" className="live-commands__row" onClick={close}>
          Cancel
        </button>
        <button type="button" className="live-commands__row live-commands__row--primary" onClick={confirm}>
          Confirm
        </button>
      </div>
    </div>
  )
}
