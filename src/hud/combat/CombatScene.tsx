/** CombatScene — the ONE combat `<Canvas>`. */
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
  /**
   * The whole battlefield's geometry, derived ONCE per battle by `<CombatViewport>` and passed
   * down — so the renderer, the drag hit test and the tests all read the same table, and nothing
   * re-derives it on the `getSnapshot` path.
   */
  table: CombatSlotTable
  /** `table.distance`. Needed by the camera rig AND by the drag ghost's inverse projection. */
  distance: number
}

export function CombatScene({ table, distance }: CombatSceneProps) {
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
        {/* Imperative camera only — no scene-registry side effect. */}
        <CombatCameraRig distance={distance} focus={table.focus} />
        <PieceLights />
        <CombatBackdrop textureUrl={backdropTextureUrl} table={table} distance={distance} />
        <CombatSkirmishRows table={table} />
        <CombatDragGhost table={table} />
      </Canvas>
    </ErrorBoundary>
  )
}
