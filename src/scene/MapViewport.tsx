/**
 * STUB — owned by the Scene agent from here on. This file intentionally renders only
 * an empty, full-screen, dark <Canvas> so Phase 0 acceptance (empty dark canvas, no
 * console errors) is met. Do not add scene content here; see docs .../02-tech-
 * architecture.md §5 and .../04-main-viewport.md for the target scene graph
 * (<CameraRig>, <MapRoot>, <PlanetsLayer>, <DragLayer>, <PlayBoundary>, <GroundPlane>).
 */
import { Canvas } from '@react-three/fiber'
import { SPACE_BACKGROUND } from './constants'

export function MapViewport() {
  return (
    <Canvas dpr={[1, 2]} className="map-viewport">
      <color attach="background" args={[SPACE_BACKGROUND]} />
      {/* Scene agent fills this: <CameraRig/>, lights, <MapRoot> (<PlanetsLayer/>,
          <DragLayer/>, <PlayBoundary/>), <GroundPlane/>. See constants.ts for the
          shared world-scale/camera/color constants to build against. */}
    </Canvas>
  )
}
