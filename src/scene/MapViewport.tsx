/**
 * The ONE and only <Canvas> (doc 04 §1). Fills the screen; the HUD overlay sits on top.
 * Owns the map scene: fixed-angle camera, planets, pan/zoom, drag-and-drop.
 *
 * The CameraControlProvider lives INSIDE the Canvas so the controller context reaches the
 * scene subtree across the R3F reconciler boundary. Planet world positions feed the pan
 * bounds; they update once the store is seeded at bootstrap.
 *
 * [Iteration 13, M4] `<TouchGestureLayer/>` mounts the two-finger pinch/twist/tap gesture layer
 * (`scene/controls/useTouchGestures.ts`) as a sibling of `<Scene/>`, both inside
 * `CameraControlProvider` — it needs the SAME `useCameraControl()`/`useThree()` context `Scene`'s
 * own `usePanZoom` (called from `GroundPlane.tsx`, not owned by this milestone) reads, and this is
 * the one place in the tree that is both inside the Canvas and outside `Scene.tsx` (not an owned
 * file for this milestone). Renders nothing — the hook only binds DOM listeners on the canvas
 * element via an effect.
 *
 * [Android context-loss fix] `useMapContextRecovery()` keeps this canvas alive. It is the OLDEST
 * WebGL context on the page — created at boot, never unmounted — and a browser enforces its context
 * ceiling by killing the oldest, so every mini-tile an overlay mounts is a threat to the board
 * itself. The `key` below is how the recovery remounts this canvas when the browser's own restore
 * does not arrive; `onCreated` hands it the real canvas element to listen on. Read
 * `scene/mapContextRecovery.ts`'s header for the policy, and `state/webglContextBudget.ts`'s for
 * the other half — the cap that stops the app over-committing in the first place.
 */
import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { SPACE_BACKGROUND, gridToWorld } from './constants'
import { CameraControlProvider } from './camera/CameraControlProvider'
import { Scene } from './Scene'
import { useTouchGestures } from './controls/useTouchGestures'
import { useGameStore } from '../state/gameStore'
import { useCombatStore } from '../state/combatStore'
import { useMapContextRecovery } from './mapContextRecovery'
import type { Ground } from './lib/ground'

function TouchGestureLayer() {
  useTouchGestures()
  return null
}

export function MapViewport() {
  const planets = useGameStore((s) => s.planets)
  const planetPositions = useMemo<Ground[]>(
    () => planets.map((p) => gridToWorld(p.pos.x, p.pos.z)),
    [planets],
  )

  const { canvasKey, attach } = useMapContextRecovery()
  const inBattle = useCombatStore((s) => s.open)

  return (
    <Canvas
      key={canvasKey}
      dpr={[1, 2]}
      className="map-viewport"
      // The battle view covers the map completely, so stop drawing it meanwhile.
      frameloop={inBattle ? 'never' : 'always'}
      onCreated={({ gl }) => attach(gl.domElement)}
    >
      <color attach="background" args={[SPACE_BACKGROUND]} />
      <CameraControlProvider planetPositions={planetPositions}>
        <Scene />
        <TouchGestureLayer />
      </CameraControlProvider>
    </Canvas>
  )
}
