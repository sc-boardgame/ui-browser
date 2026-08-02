/**
 * CombatSkirmishRows — maps the slot table to scene content (doc 03 §6.2).
 *
 * Milestone **B.5** landed this composition point.
 *
 * ## A COMPOSITION POINT (doc 03 §7, doc 08 §3)
 *
 * It renders exactly **three** children and owns no content itself, so three different milestones
 * can fill it without colliding:
 *
 * ```tsx
 * <CombatUnitSlots table={table} />              // front-line + support unit models   (B.5)
 * <CombatCardSlots table={table} />              // placed standard/reinforcement cards (C.2)
 * <CombatSlotHighlights table={table} />         // candidate outlines + hover ring     (D.3)
 * <CombatSkirmishClickTargets table={table} />   // step-7 resolve hit targets          (F.5)
 * ```
 *
 * **B.5 lands this once and never edits those children; whoever fills a child never edits this.**
 * `CombatSkirmishClickTargets` was added as a fourth child in Wave 2 (**W2.0**, doc 10 §1) — same
 * discipline, same rule: the child that fills it in (F.5) never edits this file.
 *
 * | Slot kind | Renders | Reuses (H4 — these are NOT optional) |
 * |---|---|---|
 * | `frontline`, `support` | `<UnitModel>` at the slot position, in the owner's `playerColor()` | `scene/map/tokens/UnitModel.tsx`, `unitModelFor.ts`, `state/palette.ts` |
 * | `standardCard`, `reinforcementCard` | a flat card quad, or a card **back** when hidden | the extracted `<CardMarker>` (C.1) |
 * | any, while a compatible drag hovers | a highlight ring on the slot footprint | doc 04 §5 |
 *
 * ⚠ **H4 is the failure mode that survives a fully green suite.** Iteration 7's staging area was
 * *reimplemented* — text labels where real 3D renderers already existed — and the repo owner found
 * it in live play, not the team. A placeholder, a text label, or a hand-rolled equivalent where one
 * of the components above was specified is a **failed milestone**, however green the tests are.
 */
import type { CombatSlotTable } from './combatTypes'
import { CombatUnitSlots } from './CombatUnitSlots'
import { CombatCardSlots } from './CombatCardSlots'
import { CombatSlotHighlights } from './CombatSlotHighlights'
import { CombatSkirmishClickTargets } from './CombatSkirmishClickTargets'

export interface CombatSkirmishRowsProps {
  table: CombatSlotTable
}

export function CombatSkirmishRows({ table }: CombatSkirmishRowsProps) {
  return (
    <>
      <CombatUnitSlots table={table} />
      <CombatCardSlots table={table} />
      <CombatSlotHighlights table={table} />
      <CombatSkirmishClickTargets table={table} />
    </>
  )
}
