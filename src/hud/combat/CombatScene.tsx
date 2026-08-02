/**
 * CombatScene — the ONE combat `<Canvas>` (doc 03 §6).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.3** owns this file, `CombatCameraRig.tsx`,
 * `combatPan.ts` and `CombatPanRail.tsx`.
 *
 * ## A COMPOSITION POINT (doc 03 §7, doc 08 §3)
 *
 * It renders exactly these five children and owns no content itself:
 *
 * ```tsx
 * <Canvas dpr={[1, 2]} camera={{ fov: COMBAT_CAMERA_FOV, near: 0.01, far: 100 }}>
 *   <color attach="background" args={[COMBAT_SKY]} />
 *   <CombatCameraRig distance={distance} />   // imperative camera            (B.3)
 *   <PieceLights />                           // hud/common/staging — VERBATIM reuse
 *   <CombatBackdrop textureUrl={null} table={table} />                        (B.4)
 *   <CombatSkirmishRows table={table} />                                      (B.5)
 *   <CombatDragGhost distance={distance} />                                   (D.3)
 * </Canvas>
 * ```
 *
 * **B.3 lands this once and never edits those children; whoever fills a child never edits this.**
 *
 * ## Full-bleed, not band-3-shaped (doc 02 §2)
 *
 * The canvas is `position: absolute; inset: 0`, spanning all five bands; the ground/backdrop
 * horizon is *positioned* so the visible battlefield falls inside band 3's window
 * (`COMBAT_AIM_Z`). Two reasons: the Figma shows the background continuing up behind the staging
 * panels, and a canvas that resized when a band's height changed would re-derive its projection
 * mid-drag — and the drag's hit test is the exact inverse of that projection.
 *
 * ## Aspect
 *
 * Every screen↔world function takes the **live canvas aspect** as a parameter, read off R3F's own
 * `size` via a `useCombatAspect()` hook that is a verbatim copy of `StagingCanvas.tsx`'s
 * `useStagingAspect`. `stagingLayout.ts`'s header records what happens when a mapping ignores the
 * aspect: a systematic drop offset that grows toward the edges. Do not repeat it.
 */
import type { CombatSlotTable } from './combatTypes'

export interface CombatSceneProps {
  /** The whole battlefield's geometry, derived ONCE per battle by `<CombatViewport>` and passed
   *  down — so the renderer, the drag hit test and the tests all read the same table, and nothing
   *  re-derives it on the `getSnapshot` path (H3). */
  table: CombatSlotTable
  /** `combatCameraDistance(table.rowCount)`, computed once at open and never changed for that
   *  battle (doc 03 §2.3). Needed by the camera rig AND by the drag ghost's inverse projection. */
  distance: number
}

export function CombatScene(_props: CombatSceneProps) {
  return null
}
