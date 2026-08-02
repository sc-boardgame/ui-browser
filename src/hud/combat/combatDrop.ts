/**
 * combatDrop — PURE: which slots are candidates, and what a release does (doc 04 §4, §6).
 *
 * ⚠ **Wave-0 SKELETON.** Every body is `throw new Error('not implemented: D.2')`. Milestone **D.2**
 * owns this file and `combatDrop.test.ts` beside it — *"where a reviewer should look first."*
 *
 * `nearestSlot` and `COMBAT_SNAP_RADIUS` deliberately live in `combatSceneLayout.ts` beside the
 * table they search, not here: one module owns the geometry (doc 04 §7).
 */
import type { CombatDragPayload, CombatSlot, CombatSlotTable } from './combatTypes'

/**
 * What a release resolves to. Nothing here is a legality check — **the prototype permits every drag
 * and enforces nothing** (README D4). Dropping a third support unit into a skirmish works. What
 * this filter expresses is a *layout* constraint, not a rules one: there simply is no slot on the
 * opponent's half, because *"only the right staging area is actually controllable."*
 */
export type CombatRelease =
  /** Over a candidate slot, within `COMBAT_SNAP_RADIUS`. If `from.kind === 'support'` the unit
   *  leaves its old row in the SAME store update — never remove-then-add as two. */
  | { kind: 'assign'; unitId: string; row: number }
  /** Released anywhere else having started from a support slot → back to the staging area. */
  | { kind: 'unassign'; unitId: string }
  /** Released anywhere else having started from staging → snap back. **Silent, no toast**: a miss
   *  here means "you released over empty ground", which is not information — the candidate outlines
   *  already showed where the drops were. (Contrast the map, where a miss usually means "that move
   *  was illegal", which Iteration 6's A2 made an honest toast. `liveToasts` is a `live/**` module
   *  anyway, and the prototype touches no `live/**` code.) Also the result of re-dropping onto the
   *  row a unit is already in — a **no-op**, not a remove-and-re-add. */
  | { kind: 'none' }

/**
 * The slots a given payload may be dropped on — the search space for `nearestSlot`, filtered
 * *before* the distance test.
 *
 * For `kind: 'combatUnit'` (the only kind in the prototype, from staging or from a support slot):
 * **the prospective support slot of each row, on the VIEWER's side only.** One slot per row, not
 * one per existing supporter — dropping into a row appends to that row's support list, and which
 * position within the row a supporter takes is layout's business, not the player's. That is faithful
 * to `CBT-BG-090` (*"the controller chooses which **skirmish**"*) and keeps the hit test to
 * `rowCount` candidates.
 */
export function candidateSlotsFor(
  _payload: CombatDragPayload,
  _table: CombatSlotTable,
): CombatSlot[] {
  throw new Error('not implemented: D.2')
}

/**
 * Doc 04 §6's release table, as one pure decision. `slot` is `nearestSlot`'s answer (`null` = a
 * miss).
 *
 * Tests worth naming now (doc 04 §8), beyond every row of the table:
 *  - **A drop that changes `halfExtentX`.** Assign a third supporter to a row that had two; assert
 *    `cardColumnX` moved, that the card slots moved with it, and that `combatPanLimit` grew. This is
 *    the one cross-module interaction in the whole feature and the one a refactor is most likely to
 *    break — and it is why the hover preview matters: adding a supporter to the widest row pushes
 *    BOTH card columns outward for EVERY row, which without a preview reads as a glitch.
 *  - **A drop while `rowCount === 0`.** No candidates, so every release is a miss. Must not throw.
 *  - **Re-drop onto the same row** is a no-op — `combatStore` state referentially unchanged.
 */
export function resolveCombatRelease(
  _payload: CombatDragPayload,
  _slot: CombatSlot | null,
): CombatRelease {
  throw new Error('not implemented: D.2')
}
