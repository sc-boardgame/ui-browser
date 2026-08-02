/**
 * CombatDragGhost — the in-flight dragged unit, as a real 3D model in the scene (doc 04 §2, §4).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **D.3** owns this file and
 * `CombatSlotHighlights.tsx`.
 *
 * **This is the ghost. There is no floating DOM chip.** The repo's convention for a drag heading
 * into a 3D scene is that the real model in the scene IS the ghost — `buildDragApi.ts`'s
 * `target: 'toMap'` branch states it, and Iteration 7's `SetupCarriedPiece.tsx` deleted a
 * hand-copied DOM chip for exactly this reason.
 *
 * Reads `getCombatPointer()` in `useFrame`, normalizes against the canvas rect, and feeds
 * `combatGroundPoint(x, y, aspect, panX, distance)` — **no `setState` in `useFrame`**. The model
 * comes from `unitModelFor(payload.unitDefId, race)` and the colour from `payload.color`, both
 * captured at drag start so the frame loop resolves nothing.
 *
 * ⚠ **Low-opacity material trap (doc 08 §5.3, measured in Iteration 7):** `transparent` combined
 * with a hard `alphaTest` **discards every fragment** once `opacity` drops below the threshold —
 * opacity is multiplied into alpha before the comparison. That made a preview marker *fully
 * invisible*, not faint. Also: a pulsing token whose floor sits below the established provisional
 * band reads as "barely visible" even when its base value looks fine.
 */
export interface CombatDragGhostProps {
  /** `combatCameraDistance(rowCount)` — the inverse projection's second camera parameter. */
  distance: number
}

export function CombatDragGhost(_props: CombatDragGhostProps) {
  return null
}
