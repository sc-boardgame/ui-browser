/**
 * setupPlacementCycle — grouping and wheel-stepping for the Setup planet drag's mousewheel-rotate
 * feature (iteration 7 follow-up, requested after a live playtest: "let the wheel rotate the
 * dragged planet in 90-degree steps, and stop the map from zooming while it's held").
 *
 * ── Why this is a SELECTION, never a rotation ───────────────────────────────────────────────
 * `setupPlacementGhosts.ts`'s own header records that two candidates can legitimately resolve to
 * the SAME `{grid, quarterTurns}` — but the far more common case, and the one this module exists
 * for, is the mirror image: two (or three, or four) candidates resolve to the SAME `grid` cell at
 * DIFFERENT `quarterTurns`, because the server enumerated one `PlacePlanet` per printed side the
 * dragged tile could present at that attachment (doc 03 §1's "existing planet x 4 existing sides x
 * 4 new sides" cross product, filtered through `decide`). "Rotate the planet" therefore does not
 * mean computing a new angle — it means walking to the NEXT candidate that shares the hovered
 * ghost's cell. This module is exactly that walk, kept pure and separate from the DOM/store glue in
 * `live/liveGestures.ts` so the walk itself is unit-testable without a camera, a store, or a
 * `Command[]`.
 *
 * PURE and deterministic: same `ghosts` + `currentIndex` + `direction` ⇒ same result. No React, no
 * store access, no I/O — the same discipline `setupPlacementGhosts.ts` follows.
 */
import type { PlacementGhost } from '../state/setupPlacementStore'

/** The grid cell a ghost occupies, as a stable string key. Two ghosts sharing a key are two
 *  printed-side alternatives at the SAME attachment point (or, per `setupPlacementGhosts.ts`'s own
 *  note, the same alternative offered from two different existing planets — indistinguishable on
 *  screen either way, and both belong in the same wheel group). */
export function candidateGridKey(grid: { x: number; z: number }): string {
  return `${grid.x},${grid.z}`
}

/** One attachment point's alternatives: the indices into `ghosts`, in the SAME order they appear
 *  in `ghosts` (i.e. candidate/`commandIndex` order) — the order the wheel cycles through. */
export interface CandidateGroup {
  key: string
  indices: number[]
}

/**
 * Group `ghosts` by grid cell — "the alternatives at this spot" as a first-class list. Order-
 * preserving (a group's `indices` lists members in the order they appear in `ghosts`) and total
 * (every index in `ghosts` appears in exactly one group), so `cycleCandidateIndex` below can be
 * expressed entirely in terms of this grouping.
 */
export function groupPlacementCandidates(ghosts: readonly PlacementGhost[]): CandidateGroup[] {
  const order: string[] = []
  const byKey = new Map<string, number[]>()
  ghosts.forEach((ghost, i) => {
    const key = candidateGridKey(ghost.grid)
    const indices = byKey.get(key)
    if (indices) {
      indices.push(i)
    } else {
      byKey.set(key, [i])
      order.push(key)
    }
  })
  return order.map((key) => ({ key, indices: byKey.get(key)! }))
}

/**
 * Step from `currentIndex` to the next (`direction === 1`) or previous (`direction === -1`)
 * candidate sharing its grid cell, wrapping around the group. A NO-OP — returns `currentIndex`
 * unchanged — when `currentIndex` is out of range, or its group has a single member: a lone
 * candidate has nothing to cycle to, and the empty-map first-planet case (zero ghosts at all) never
 * reaches this function in the first place (its caller checks `hoveredIndex !== null` first).
 *
 * Every returned index names an ELEMENT OF `ghosts` — i.e. an already-offered candidate. This
 * function only ever selects among what `ghosts` already contains; it has no way to invent an
 * orientation `ghosts` doesn't list, by construction (it does no rotation arithmetic of its own).
 */
export function cycleCandidateIndex(
  ghosts: readonly PlacementGhost[],
  currentIndex: number,
  direction: 1 | -1,
): number {
  if (!ghosts[currentIndex]) return currentIndex
  const group = groupPlacementCandidates(ghosts).find((g) => g.indices.includes(currentIndex))
  if (!group || group.indices.length <= 1) return currentIndex
  const pos = group.indices.indexOf(currentIndex)
  const next = (pos + direction + group.indices.length) % group.indices.length
  return group.indices[next]!
}
