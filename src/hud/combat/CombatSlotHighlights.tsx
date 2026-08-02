/**
 * CombatSlotHighlights — candidate outlines, hover ring and drop preview (doc 04 §5). One of the
 * three children of `<CombatSkirmishRows>`.
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **D.3** owns this file.
 *
 * Two highlights, both driven off `combatDragStore`:
 *
 *  1. **Candidate outlines** — the moment a drag begins, every candidate slot
 *     (`candidateSlotsFor`) draws a dashed ground outline. This is the map's own "legal
 *     destinations highlight on pickup" behaviour (Iteration 6, Stream A2), which is what taught
 *     this repo that **a drag with no visible destinations reads as broken**.
 *  2. **Hover ring** — the currently-`hoveredSlotId` slot draws a solid ring in the viewer's faction
 *     accent, plus a **ghost preview** of the unit at the exact position it would take.
 *
 * The preview matters more than it sounds: `cardColumnX` is a **battle-wide** max, so adding a
 * supporter to the widest row pushes both card columns outward for **every** row. Showing the
 * resulting position before release is what stops that from reading as a glitch.
 *
 * Both are `<mesh>`es positioned from the same slot table the drop hit test searches, so a highlight
 * can never appear anywhere a drop wouldn't land.
 *
 * ⚠ These are **low-opacity materials** — see `CombatDragGhost.tsx`'s header for the `transparent` +
 * `alphaTest` trap that made an Iteration 7 preview marker fully invisible (doc 08 §5.3).
 */
import type { CombatSlotTable } from './combatTypes'

export interface CombatSlotHighlightsProps {
  table: CombatSlotTable
}

export function CombatSlotHighlights(_props: CombatSlotHighlightsProps) {
  return null
}
