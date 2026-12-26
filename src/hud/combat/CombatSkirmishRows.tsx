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
 * <CombatChoiceOverlay table={table} />          // step-7/8 unit choosers   (iteration 10, C.1)
 * ```
 *
 * **B.5 lands this once and never edits those children; whoever fills a child never edits this.**
 * `CombatSkirmishClickTargets` was added as a fourth child in Wave 2 (**W2.0**, doc 10 §1) — same
 * discipline, same rule: the child that fills it in (F.5) never edits this file.
 *
 * > **CORRECTION (iteration 10, C.1/C.6 — `docs/agents/tasks/iteration10/02-milestones.md` §F.2).**
 * > That table assigns the chooser overlay's mount to **C.6, in `CombatScene.tsx`**. It is mounted
 * > **here** instead, as a fifth child, for one concrete reason: `CombatChoiceOverlay` positions its
 * > highlights and click targets off the `CombatSlotTable`, and this composition point is where the
 * > table already is — `CombatScene.tsx` would have had to thread it a prop it does not otherwise
 * > hold, i.e. change a signature, which doc 02 §F.5's own *"no wave in this plan has a deliberate
 * > breakage"* rule exists to avoid. The overlay is a per-row, per-slot scene element exactly like
 * > the other four children, so this is also where it belongs by kind. Same discipline either way:
 * > **one line here, and the child never edits this file.**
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
import { CombatChoiceOverlay } from './CombatChoiceOverlay'
import { CombatRowNumbers } from './CombatRowNumbers'
import { useCombatStore } from '../../state/combatStore'

export interface CombatSkirmishRowsProps {
  table: CombatSlotTable
}

export function CombatSkirmishRows({ table }: CombatSkirmishRowsProps) {
  const resolvedRows = useCombatStore((s) => s.resolvedRows)
  return (
    <>
      <CombatUnitSlots table={table} />
      <CombatCardSlots table={table} />
      <CombatSlotHighlights table={table} />
      <CombatSkirmishClickTargets table={table} />
      <CombatChoiceOverlay table={table} />
      {!table.focus && (
        <CombatRowNumbers
          rowCount={table.rowCount}
          rowPitch={table.rowPitch}
          resolved={resolvedRows}
        />
      )}
    </>
  )
}
