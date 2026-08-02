/**
 * CombatBackdrop — the ground plane and the backdrop wall (doc 03 §6.1; README D5).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.4** owns this file.
 *
 * Two meshes, no textures, both tinted from `combatLayout.ts`'s `COMBAT_GROUND` / `COMBAT_BACKDROP`:
 *
 *  - **Ground** — a `planeGeometry` on `y = 0`, rotated flat, sized `2 * (halfExtentX + margin)`
 *    across X and generously deep in Z so it runs off both the near and far edges of frame at any
 *    row count.
 *  - **Backdrop wall** — a vertical `planeGeometry` at `z = rowZ(0, rowCount) - BACKDROP_SETBACK`,
 *    tall enough to reach the top of frame at maximum camera distance. This is the ask's *"stone
 *    wall / hill / mountain behind the units"*, and it is what makes the horizon irrelevant to the
 *    framing — the true horizon sits off-screen above the wall.
 *
 * ## The placeholder is a decision, not an omission (README D5)
 *
 * The ask defers the per-planet pre-generated backdrop image. `textureUrl={null}` is the **only**
 * value the prototype ever passes, and the component renders flat colour for it. **No stock image
 * is sourced, generated, or committed.** This one prop is the entire seam a later image drops into,
 * so "wire up the real background" becomes a one-line change plus an art manifest, not a rewrite of
 * the scene. The same `null` drives the `[PLACEHOLDER]` badge in the header.
 *
 * ⚠ **Materials:** doc 08 §5.3 — `transparent` combined with a hard `alphaTest` **discards every
 * fragment** once opacity drops below the threshold (opacity is multiplied into alpha before the
 * comparison). In Iteration 7 that made a preview marker *fully invisible*, not faint.
 */
import type { CombatSlotTable } from './combatTypes'

export interface CombatBackdropProps {
  /**
   * `null` for the prototype's flat-colour placeholder; a URL once a per-planet image exists.
   *
   * > **CORRECTION (W0).** Doc 03 §6.1 gives this component's signature as
   * > `({ textureUrl }: { textureUrl: string | null })`, but the same section requires the ground to
   * > be sized from `halfExtentX` and the wall to stand at `rowZ(0) - BACKDROP_SETBACK` — neither of
   * > which that signature can express. The skeleton therefore also passes the slot table, which
   * > already carries both. `textureUrl` remains the one seam README D5 names.
   */
  textureUrl: string | null
  /** The battlefield geometry the two meshes are sized against (`halfExtentX`, `rowCount`). */
  table: CombatSlotTable
}

export function CombatBackdrop(_props: CombatBackdropProps) {
  return null
}
