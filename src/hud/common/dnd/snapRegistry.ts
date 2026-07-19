/**
 * Reusable DOM drag-and-drop snap-target registry (Iteration 3, 03 §4.3). The DOM sibling
 * of `src/scene/dnd/*` (which is THREE/world-space and can't be reused for DOM): it mirrors
 * that system's SHAPE — register snap targets by id, then resolve the nearest one within a
 * radius on drop. The pure, unit-tested core is `nearestSnap`; the `SnapRegistry` class is a
 * thin live-rect wrapper around it (targets report a `getBoundingClientRect`, so centers are
 * always current — no stale coordinates while the layout moves).
 *
 * Kept generic (ids + screen-space centers only, no resource/worker knowledge) so a future
 * DOM drag (e.g. a hand card onto a play-area DOM target) can reuse it unchanged.
 */

export interface ScreenPoint {
  x: number
  y: number
}

export interface SnapTarget {
  id: string
  center: ScreenPoint // screen-space center (getBoundingClientRect-derived)
}

/**
 * Pure nearest-center-within-radius hit test. Returns the id of the target whose center is
 * closest to `point` and within `radius`, or `null` when none is in range. Ties (exactly
 * equal distances) are broken DETERMINISTICALLY in favor of the earlier target in `targets`
 * (the strict `<` keeps the first-seen winner), so the result never depends on iteration
 * quirks. Mirrors `scene/dnd/hitTest.ts`'s `nearestValidTarget` for the DOM.
 */
export function nearestSnap(
  point: ScreenPoint,
  targets: SnapTarget[],
  radius: number,
): string | null {
  const maxSq = radius * radius
  let bestId: string | null = null
  let bestSq = Infinity
  for (const t of targets) {
    const dx = point.x - t.center.x
    const dy = point.y - t.center.y
    const sq = dx * dx + dy * dy
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      bestId = t.id
    }
  }
  return bestId
}

/** A snap target that reports its live bounding rect (or null if it isn't mounted). */
type RectSource = () => DOMRect | null

export class SnapRegistry {
  private sources = new Map<string, RectSource>()

  /** Register a target id with a live-rect source. Returns an unregister fn (safe to call
   *  in a React effect cleanup); it only removes the entry if it's still the same source,
   *  so a re-register/unregister race can't drop a newer registration. */
  register(id: string, getRect: RectSource): () => void {
    this.sources.set(id, getRect)
    return () => {
      if (this.sources.get(id) === getRect) this.sources.delete(id)
    }
  }

  /** Current screen-space centers of every mounted target (skips ones reporting null). */
  targets(): SnapTarget[] {
    const out: SnapTarget[] = []
    for (const [id, getRect] of this.sources) {
      const r = getRect()
      if (!r) continue
      out.push({ id, center: { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
    }
    return out
  }

  /** Nearest registered target to `point` within `radius`, or null. */
  resolve(point: ScreenPoint, radius: number): string | null {
    return nearestSnap(point, this.targets(), radius)
  }
}
