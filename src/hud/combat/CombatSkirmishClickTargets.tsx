/**
 * CombatSkirmishClickTargets — the resolve gesture (doc 09 §3.5, doc 10 §2.1's F.5). The fourth
 * child of `<CombatSkirmishRows>`.
 *
 * ⚠ **W2.0 SKELETON — renders `null`.** Milestone **F.5** owns this file and the colocated test.
 *
 * One invisible ground-plane hit mesh per row, spanning the row's own footprint (derived from
 * `table.slots`, never a literal), rendered **only** when `step === 'RESOLVE_SKIRMISHES' &&
 * canAct(state, actingSide(state))` and the row is unresolved. Clicking calls `resolveSkirmish(row)`.
 *
 * Doc 09 §3.5 is the scope boundary and it is a hard one: **no dice, no reveal animation, no
 * comparison, no winner, no destruction, no outcome banner, no `ResolveSkirmish` command.**
 */
import type { CombatSlotTable } from './combatTypes'

export interface CombatSkirmishClickTargetsProps {
  table: CombatSlotTable
}

export function CombatSkirmishClickTargets(_props: CombatSkirmishClickTargetsProps) {
  return null
}
