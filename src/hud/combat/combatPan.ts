/**
 * combatPan — the x-axis pan's module-level ref (doc 03 §5.2).
 *
 * ⚠ **Wave-0 SKELETON.** Both bodies are `throw new Error('not implemented: B.3')`. Milestone
 * **B.3** owns this file and `combatPan.test.ts` beside it.
 *
 * The ask: *"The camera is fixed and can only be moved on the x-axis in the RARE event that there
 * are too many support units in a skirmish and the row gets too long."*
 *
 * `panX` is a **continuous value written on every pointer move**, so per the repo's standing rule
 * (hookup guide §1.8, `placementStore.ts`'s header) it lives in a module-level ref — not in
 * zustand, not in React state. `CombatCameraRig` reads it in `useFrame`.
 *
 * The gesture is a thin horizontal rail in band 3's bottom gutter (`CombatPanRail`, DOM) plus
 * `←`/`→` while the viewport has focus. **Not** a drag on the ground itself: the ground is the drop
 * surface, and one surface cannot own two conflicting drags — exactly the collision `usePanZoom.ts`
 * had to solve on the map by moving orbit onto the right button, and here there is no second button
 * to spend.
 */

/** Set the pan, **clamped to ±`combatPanLimit(...)`**. The clamp lives here so no caller can push
 *  the camera past the battlefield; the limit itself comes from the slot table's `halfExtentX`, so
 *  the pan bound and the thing being panned over are derived from one source. */
export function setCombatPanX(_x: number): void {
  throw new Error('not implemented: B.3')
}

/** The current pan. Read every frame by `CombatCameraRig` and by the drag's inverse projection. */
export function getCombatPanX(): number {
  throw new Error('not implemented: B.3')
}
