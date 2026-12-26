/**
 * The parked-item drag/legality DECISION — pure, extracted so the reversal below is pinned by a
 * test rather than living only as inline boolean algebra inside `StagingCanvas.tsx`.
 * - `draggable` is `live`, full stop — no `kind`/`buildableNow` in the gate.
 * - `legalNow` still reports the presence-check exactly as before, so a CONSUMER (here,
 *   `StagingCanvas`'s inert/warning tint) can show the player the drag will not succeed, without
 *   the affordance itself being withheld.
 */
import type { PlacedItemKind } from './buildComposition'

export interface StagingItemLegality {
  /** Whether a press on this parked item may become a placement drag at all. */
  draggable: boolean
  /** Whether a legal command currently exists for this item SOMEWHERE (any area/order/route) —
   *  drives the inert/warning visual only. Always `false` when `draggable` is `false` (nothing to
   *  warn about on an item that was never a drag source to begin with). */
  legalNow: boolean
}

/** The pure decision `StagingCanvas` reads per parked item. */
export function stagingUnitDraggability(args: {
  live: boolean
  kind: PlacedItemKind
  buildableNow: boolean
}): StagingItemLegality {
  const draggable = args.live
  return { draggable, legalNow: draggable && args.buildableNow }
}
