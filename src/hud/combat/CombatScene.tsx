/**
 * CombatScene — the ONE combat `<Canvas>` (doc 03 §6).
 *
 * Milestone **B.3**. Owns this file, `CombatCameraRig.tsx`, `combatPan.ts` and `CombatPanRail.tsx`.
 *
 * ## ⚠⚠ README D2 — this canvas registers with NEITHER singleton
 *
 * `live/cameraRegistry.ts` holds exactly ONE `LiveCameraController` (written by the map's own
 * `CameraControlProvider`, read by every DOM→scene drop in `live/buildDrop.ts`/`sceneDrop.ts`), and
 * `state/uiStore.ts`'s `dropTargets` is one flat map the map's nearest-target search scans. This
 * canvas's camera is FIXED (no orbit, no user zoom — doc 03 §2) and its slots are DETERMINISTIC
 * (`combatSceneLayout.ts`'s pure `combatSlots`/`combatGroundPoint`, no raycast needed at all), so it
 * needs neither. Registering `CombatCameraRig` in `cameraRegistry` would silently redirect every
 * build/setup ground-raycast drop on the MAP to this camera instead; registering a combat slot in
 * `uiStore.dropTargets` would pull it into the map's own nearest-target search. Do not add either
 * call here or in any child this file composes.
 *
 * ## A COMPOSITION POINT (doc 03 §7, doc 08 §3)
 *
 * It renders exactly the five children below and owns no content itself, so B.4 (`CombatBackdrop`),
 * B.5 (`CombatSkirmishRows`) and D.3 (`CombatDragGhost`) can each fill their own without colliding.
 * **B.3 lands this once and never edits those children; whoever fills a child never edits this.**
 *
 * ## Full-bleed, not band-3-shaped (doc 02 §2)
 *
 * The canvas is `position: absolute; inset: 0` (`CombatViewport.css`, B.1), spanning all five bands;
 * the ground/backdrop horizon is *positioned* so the visible battlefield falls inside band 3's
 * window (`COMBAT_AIM_Z`). Two reasons: the Figma shows the background continuing up behind the
 * staging panels, and a canvas that resized when a band's height changed would re-derive its
 * projection mid-drag — and the drag's hit test is the exact inverse of that projection.
 *
 * ## The real backdrop image (Iteration 8, real-backdrop-art task)
 *
 * `<CombatBackdrop textureUrl={null}>` used to be a literal — README D5's placeholder. This file is
 * "whatever renders `CombatBackdrop`" per that task's own file-ownership list, so the resolved url
 * is computed HERE, right beside the render call, from two plain `useCombatStore` field reads
 * (`planetId`/`areaIndex` — the same pair `CombatHeader.tsx` already subscribes to for its own
 * title, so this adds no new subscription SHAPE to the store, only a second reader of two fields
 * already read elsewhere) through `combatBackdropArt.ts`'s pure `(uiPlanetId, areaIndex) -> url |
 * null` lookup. `combatBackdropArt` is total — an unmapped planet/area returns `null`, which
 * `CombatBackdrop` already degrades to flat colour with no texture load, so this wiring cannot
 * newly crash or newly leave the canvas blank in a way `textureUrl={null}` didn't already handle.
 *
 * > **CORRECTION (Iteration 8, single-plane-backdrop task).** `CombatBackdrop` is now ONE
 * > camera-facing image plane, not a ground mesh + a wall mesh, so it needs to know where the camera
 * > is: `distance` — the exact same value already passed to `CombatCameraRig` and `CombatDragGhost`
 * > — is now passed to it too, rather than re-derived inside it from `table.rowCount`. That is the
 * > whole prop change; the `textureUrl` wiring above is untouched. Passing the camera's own number
 * > (instead of recomputing `combatCameraDistance(table.rowCount)` in a third place) is what makes
 * > "the backdrop is behind everything" provable: the plane is placed relative to the camera, and
 * > this file hands both the camera and the backdrop the same scalar. See `CombatBackdrop.tsx`'s
 * > header for the full rationale, including what the backdrop images actually contain.
 */
import { Canvas } from '@react-three/fiber'
import { PieceLights } from '../common/staging/PieceLights'
import { CombatCameraRig } from './CombatCameraRig'
import { CombatBackdrop } from './CombatBackdrop'
import { combatBackdropArt } from './combatBackdropArt'
import { CombatSkirmishRows } from './CombatSkirmishRows'
import { CombatDragGhost } from './CombatDragGhost'
import { COMBAT_CAMERA_FOV } from './combatSceneLayout'
import { COMBAT_SKY } from './combatLayout'
import { useCombatStore } from '../../state/combatStore'
import type { CombatSlotTable } from './combatTypes'
import { ErrorBoundary, SceneCrashed } from '../../shell/ErrorBoundary'

export interface CombatSceneProps {
  /** The whole battlefield's geometry, derived ONCE per battle by `<CombatViewport>` and passed
   *  down — so the renderer, the drag hit test and the tests all read the same table, and nothing
   *  re-derives it on the `getSnapshot` path (H3). */
  table: CombatSlotTable
  /** `combatCameraDistance(table.rowCount)`, computed once at open and never changed for that
   *  battle (doc 03 §2.3). Needed by the camera rig AND by the drag ghost's inverse projection. */
  distance: number
}

export function CombatScene({ table, distance }: CombatSceneProps) {
  // Plain field reads, not allocating selectors — the H3 discipline (doc 08 §5.1), same shape
  // `CombatHeader.tsx` already uses for this exact pair.
  const planetId = useCombatStore((s) => s.planetId)
  const areaIndex = useCombatStore((s) => s.areaIndex)
  const backdropTextureUrl = combatBackdropArt(planetId, areaIndex)

  // `far: 100` below is the depth budget `CombatBackdrop.tsx`'s `BACKDROP_FAR_BUDGET` mirrors by
  // hand (that constant's own comment explains why it is mirrored rather than imported, and its
  // test asserts the single backdrop plane's farthest corner stays inside it, at the worst
  // reachable row count and aspect). Change one, change both.
  return (
    <ErrorBoundary fallback={<SceneCrashed what="battle view" />}>
      <Canvas dpr={[1, 2]} camera={{ fov: COMBAT_CAMERA_FOV, near: 0.01, far: 100 }}>
        {/* Still the clear colour, and now purely a safety net: the single backdrop plane is sized to
            the live frame, so nothing should ever see through to it. */}
        <color attach="background" args={[COMBAT_SKY]} />
        {/* Imperative camera only — no scene-registry side effect (README D2 above). */}
        <CombatCameraRig distance={distance} />
        <PieceLights />
        <CombatBackdrop textureUrl={backdropTextureUrl} table={table} distance={distance} />
        <CombatSkirmishRows table={table} />
        <CombatDragGhost distance={distance} />
      </Canvas>
    </ErrorBoundary>
  )
}
