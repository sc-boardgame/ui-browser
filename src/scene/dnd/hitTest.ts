/**
 * Pure drop-target hit-testing (three-independent, unit-tested). Given the dragged
 * token's ground position and the registered targets' anchors, find the nearest target
 * that (a) accepts the payload and (b) is within `maxDist`. Returns the target id or null.
 */
import type { Ground } from '../lib/ground'
import type { DragPayload, DropTargetId } from './types'

export interface HitTestTarget {
  id: DropTargetId
  anchor: Ground
  accepts(payload: DragPayload): boolean
}

export function nearestValidTarget(
  point: Ground,
  targets: HitTestTarget[],
  payload: DragPayload,
  maxDist: number,
): DropTargetId | null {
  const maxSq = maxDist * maxDist
  let bestId: DropTargetId | null = null
  let bestSq = Infinity
  for (const t of targets) {
    // A token never drops back onto the exact source (still allowed to snap-back, but
    // that path is "no valid target"). Skip the origin so an in-place drop snaps back.
    if (payload.from !== undefined && t.id === payload.from) continue
    if (!t.accepts(payload)) continue
    const dx = point.x - t.anchor.x
    const dz = point.z - t.anchor.z
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      bestId = t.id
    }
  }
  return bestId
}

/** [Iter. 6, A2 — docs .../iteration6/02-mobilize-drag.md §3.2(a)] The nearest target within
 *  `maxDist`, IGNORING `accepts` — so a release that no target would accept can still be
 *  reported to the player (where they AIMED) instead of failing silently. Never used to commit
 *  a drop; only to name a destination for an honest illegal-drop toast. Unlike
 *  `nearestValidTarget`, this has no origin-skip either: a drop back on the drag's own start is
 *  a separate, richer check the caller makes with the full `DropTarget` (planet + area), since a
 *  bare target id can't express that here (see `useDragToken.ts`'s `resolveUnitDropMiss`). */
export function nearestTarget(
  point: Ground,
  targets: HitTestTarget[],
  maxDist: number,
): DropTargetId | null {
  const maxSq = maxDist * maxDist
  let bestId: DropTargetId | null = null
  let bestSq = Infinity
  for (const t of targets) {
    const dx = point.x - t.anchor.x
    const dz = point.z - t.anchor.z
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      bestId = t.id
    }
  }
  return bestId
}
