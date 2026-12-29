/**
 * The ONE and only <Canvas>. Fills the screen; the HUD overlay sits on top.
 *
 * Renders nothing — the hook only binds DOM listeners on the canvas element via an effect.
 *
 * It is the OLDEST WebGL context on the page — created at boot, never unmounted — and a browser
 * enforces its context ceiling by killing the oldest, so every mini-tile an overlay mounts is a
 * threat to the board itself.
 */
import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { SPACE_BACKGROUND, gridToWorld } from './constants'
import { CameraControlProvider } from './camera/CameraControlProvider'
import { Scene } from './Scene'
import { useTouchGestures } from './controls/useTouchGestures'
import { useGameStore } from '../state/gameStore'
import { useCombatStore } from '../state/combatStore'
import { useCloakWithdrawalPick } from '../live/liveReact'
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
  const pickingOnMap = useCloakWithdrawalPick()

  return (
    <Canvas
      key={canvasKey}
      dpr={[1, 2]}
      className="map-viewport"
      // The battle view covers the map completely, so stop drawing it meanwhile. It steps aside
      // while a cloaked unit's destination is picked here.
      frameloop={inBattle && !pickingOnMap ? 'never' : 'always'}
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
