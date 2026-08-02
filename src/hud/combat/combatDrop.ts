/**
 * combatDrop — PURE: which slots are candidates, and what a release does (doc 04 §4, §6).
 *
 * Implemented by milestone **D.2**. Owns this file and `combatDrop.test.ts` beside it — *"where a
 * reviewer should look first."*
 *
 * `nearestSlot` and `COMBAT_SNAP_RADIUS` deliberately live in `combatSceneLayout.ts` beside the
 * table they search, not here: one module owns the geometry (doc 04 §7). This file imports that
 * module's geometry constants/helpers rather than re-deriving them, for the same reason.
 *
 * ## No legality, only layout (README D4)
 *
 * `candidateSlotsFor` is the prototype's entire "legality" model, and it is a layout filter, not a
 * rulebook: it returns the viewer's own prospective support slots and nothing else. There is no
 * check anywhere in this file for "is this drop allowed" beyond "is there a slot here at all."
 */
import {
  FRONTLINE_X,
  rowZ,
  sideSign,
  SUPPORT_PITCH,
  UNIT_SLOT_HALF,
} from './combatSceneLayout'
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
  payload: CombatDragPayload,
  table: CombatSlotTable,
): CombatSlot[] {
  // The only kind today. Written as a guard rather than a bare body so a future second `kind`
  // (doc 04 §1's named extension point) fails closed here instead of silently matching this rule.
  if (payload.kind !== 'combatUnit') return []

  const candidates: CombatSlot[] = []
  const sign = sideSign('viewer')
  for (let row = 0; row < table.rowCount; row++) {
    // How many viewer supporters row `row` ALREADY has, read off the table itself (never
    // re-derived from a separate count) — one prospective slot per row, appended after whatever is
    // already there, exactly as `combatStore.assignSupport` appends (doc 04 §4).
    const existing = table.slots.filter(
      (s) => s.row === row && s.side === 'viewer' && s.kind === 'support',
    ).length
    const z = rowZ(row, table.rowCount)
    candidates.push({
      id: `sk${row}-viewer-support-${existing}`,
      row,
      side: 'viewer',
      kind: 'support',
      index: existing,
      position: [sign * (FRONTLINE_X + SUPPORT_PITCH * (existing + 1)), 0, z],
      half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF],
    })
  }
  return candidates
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
  payload: CombatDragPayload,
  slot: CombatSlot | null,
): CombatRelease {
  // [Wave 2, W2.0 skeleton] `CombatDragPayload` is now a discriminated union, so every `unitId` read
  // below must narrow on `kind` first. Written as a fail-closed guard for the same reason
  // `candidateSlotsFor` above already has one: a `'combatCard'` release resolves to nothing until
  // **F.4** — which owns this file — lands doc 10 §2.1's widened `CombatRelease`
  // (`placeCard`/`returnCard`/`pair`/`unpair`). Until then a card drag is a silent miss, never a
  // mis-typed unit assignment.
  if (payload.kind !== 'combatUnit') return { kind: 'none' }

  // A hit: assign to that row, whatever `from` was. If the unit was already a supporter elsewhere
  // (including the SAME row), `combatStore.assignSupport` is what performs the one-update
  // remove-then-add — or, for the same row, the referentially-unchanged no-op. Nothing here needs
  // to special-case "same row": the store already does, and doing it twice would be two sources of
  // truth for one rule.
  if (slot !== null) return { kind: 'assign', unitId: payload.unitId, row: slot.row }

  // A miss. Where the drag STARTED decides the fallback — the opponent's half is folded in here for
  // free, because there are never candidate slots there, so `slot` is always `null` over it.
  if (payload.from.kind === 'support') return { kind: 'unassign', unitId: payload.unitId }
  return { kind: 'none' }
}
