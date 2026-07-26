/**
 * The parked-unit drag/legality DECISION — pure, extracted so the reversal below is pinned by a
 * test rather than living only as inline boolean algebra inside `ParkingCanvas.tsx`.
 *
 * Iteration 4 shipped this gate as all-or-nothing (doc .../iteration4/04 §7): a parked `kind:
 * 'unit'` item was draggable to the map ONLY while `useBuildableNow` found a legal `BuildUnit` for
 * it somewhere. Live use surfaced a defect from that: with no active Build order (e.g. it isn't
 * your turn), nothing is ever draggable, and a press instead falls through to the click-to-remove
 * path — which reads, from the outside, exactly like "left click is bound to remove unit" (the
 * reported symptom), even though the real cause is the gate, not the click binding.
 *
 * MAINTAINER DECISION (see `docs/design/ui-design/08-deviations.md`'s Iteration 4 follow-up entry):
 * "always allow, but show it's illegal" — chosen over a dev-only toggle and over silently
 * ungating. So:
 *  - `draggable` is now `live && kind === 'unit'`, full stop — no `buildableNow` in the gate. This
 *    lets the whole flow be exercised (and the composed `BuildUnit` submitted, and rejected by the
 *    server) without an active Build order, which is exactly what this fix is for.
 *  - `legalNow` still reports the presence-check exactly as before, so a CONSUMER (here,
 *    `ParkingCanvas`'s inert/warning tint) can show the player the drag will not succeed, without
 *    the affordance itself being withheld. This is a presentational fact, never a rule: legality
 *    is still decided SOLELY by whether the server currently offers a matching `BuildUnit`
 *    (hookup guide §3.1) — nothing here evaluates why it's missing.
 *  - `worker`/`transport` items are UNCHANGED and out of scope (doc 04 §8): they were never
 *    map-draggable and still aren't, regardless of `live`/`buildableNow`, since neither maps onto a
 *    planet-area drop.
 *
 * The server remains the sole legality authority either way — a drop with no matching legal
 * command still fails cleanly through `submitBuildPlacement` (`{kind:'error', message: ...}`,
 * `src/live/liveGestures.ts`) and the parking cart rolls back
 * (`src/hud/build/placementDrag.ts`'s `releasePlacementDrag`), exactly as it already did for the
 * pre-existing "dropped in the wrong area" case.
 */
import type { PlacedItemKind } from './buildComposition'

export interface ParkingItemLegality {
  /** Whether a press on this parked item may become a placement drag at all. */
  draggable: boolean
  /** Whether a legal `BuildUnit` currently exists for this item SOMEWHERE (any area) — drives the
   *  inert/warning visual only. Always `false` when `draggable` is `false` (nothing to warn about
   *  on an item that was never a drag source to begin with). */
  legalNow: boolean
}

/** The pure decision `ParkingCanvas` reads per parked item. See this module's header for the
 *  Iteration 4 follow-up this reverses and why. */
export function parkingUnitDraggability(args: {
  live: boolean
  kind: PlacedItemKind
  buildableNow: boolean
}): ParkingItemLegality {
  const draggable = args.live && args.kind === 'unit'
  return { draggable, legalNow: draggable && args.buildableNow }
}
