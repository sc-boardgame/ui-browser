/**
 * CombatCameraRig — the imperative combat camera (doc 03 §2, §5.2).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.3** owns this file.
 *
 * Reads `getCombatPanX()` in `useFrame` and writes `camera.position` / `camera.lookAt`
 * imperatively — the same shape `scene/camera/cameraController.ts` uses for the map (*"imperative
 * pan/zoom/focus/rotate, refs not state"*).
 *
 * **No `setState` in `useFrame`.** `panX` is a continuous value written on every pointer move, so
 * per the repo's standing rule (hookup guide §1.8, `placementStore.ts`'s header) it lives in a
 * module-level ref in `combatPan.ts`, not in zustand and not in React state.
 *
 * Position and target both come from `combatSceneLayout.ts` (`combatCameraPosition` /
 * `combatCameraTarget`) and are never hand-written here — that module owns the camera constants AND
 * the screen↔world mapping precisely so the two can never disagree.
 */
export interface CombatCameraRigProps {
  /** `combatCameraDistance(rowCount)` — fixed for the life of one battle. */
  distance: number
}

export function CombatCameraRig(_props: CombatCameraRigProps) {
  return null
}
