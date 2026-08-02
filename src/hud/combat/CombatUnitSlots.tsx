/**
 * CombatUnitSlots — front-line and support unit models at their slot positions (doc 03 §6.2).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.5** owns this file.
 *
 * Each `frontline`/`support` slot renders a real `<UnitModel>` (`scene/map/tokens/UnitModel.tsx`)
 * whose `modelUrl`/`scale` come from `unitModelFor(unit.unitDefId, unit.race)` — the documented
 * helper for resolving a **wire** unit id to a model, and this is exactly the case its header
 * names. Colour comes from `state/palette.ts`'s `playerColor()`.
 *
 * **Model scale.** `unitModelFor`'s own per-type `scale`, multiplied by the one combat-wide
 * `COMBAT_UNIT_SCALE`, applied as a **wrapping `<group scale>`** so `UnitModel` itself is untouched
 * — the identical technique `StagingCanvas` uses for `STAGING_MODEL_SCALE`, for the identical
 * reason (a model authored for the map's world scale is far too small in a differently-framed
 * canvas).
 *
 * A front-line slot is **never empty** (`CBT-BG-040` pairs one unit per side per skirmish). A
 * support slot list is simply as long as that side's supporter count in that row — there are no
 * reserved empty support slots, which would be meaningless since support count is unbounded.
 *
 * ⚠ **The dragged unit must disappear from the scene for the duration of its drag** and reappear on
 * a miss — `StagingCanvas.ParkedItem`'s `if (draggedId === item.id) return null` pattern (doc 04 §6).
 *
 * ⚠ Different races per side is a deliberate fixture choice (doc 06 §3.1): it exercises
 * `unitModelFor`'s race-keyed resolution and would catch the class of bug that made a dragged unit
 * render its race's *default* model — a real defect recorded post-Iteration-4.
 */
import type { CombatSlotTable } from './combatTypes'

export interface CombatUnitSlotsProps {
  table: CombatSlotTable
}

export function CombatUnitSlots(_props: CombatUnitSlotsProps) {
  return null
}
