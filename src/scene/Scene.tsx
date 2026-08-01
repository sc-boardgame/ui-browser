/**
 * Scene graph inside the single <Canvas> (doc 04 §1): fixed-angle camera rig, soft
 * lighting, the map root (planets + drag layer + optional debug/boundary), and the
 * invisible ground plane used for pan/drop raycasts.
 */
import { Suspense } from 'react'
import { CameraRig } from './camera/CameraRig'
import { GroundPlane } from './GroundPlane'
import { PlanetsLayer } from './map/PlanetsLayer'
import { RouteMarkers } from './map/RouteMarkers'
import { DragLayer } from './map/DragLayer'
import { BuildPlacementLayer } from './map/BuildPlacementLayer'
import { SetupPlacementLayer } from './map/SetupPlacementLayer'
// [Iteration 7, Stream C, doc 05 §3] The in-progress starting-forces composition's provisional
// board tokens. Renders nothing unless a Setup PlaceStartingForces draft is active.
import { StartingForcesLayer } from './map/StartingForcesLayer'
import { ConnectionsLayer } from './map/ConnectionsLayer'
import { PlayBoundary } from './PlayBoundary'
import { DEBUG_CONNECTIONS, SHOW_IN_SCENE_PLAY_BOUNDARY } from './sceneConstants'

export function Scene() {
  return (
    <>
      <CameraRig />
      {/* Soft, mostly-ambient so the planet art reads at full color; one directional
          light gives the extruded block sides a shading cue (doc 04 §3). */}
      <ambientLight intensity={1.1} />
      <directionalLight position={[6, 12, 4]} intensity={1.1} />
      <directionalLight position={[-8, 6, -6]} intensity={0.35} />

      {/* Ground plane is OUTSIDE Suspense so pan works even before models resolve. */}
      <GroundPlane />

      <Suspense fallback={null}>
        <group name="map-root">
          <PlanetsLayer />
          <RouteMarkers />
          <DragLayer />
          {/* [Iteration 4, item 5] The in-flight parking→map placement's real unit model. Renders
              nothing unless a placement drag is running. */}
          <BuildPlacementLayer />
          {/* [Iteration 7, Stream B, doc 03 §4/§5] The Setup planet-placement ghosts, their drop
              targets, and the in-flight provisional planet. Renders nothing (and registers
              nothing) unless a Setup staging drag is running — which in mock mode is never. */}
          <SetupPlacementLayer />
          <StartingForcesLayer />
          {DEBUG_CONNECTIONS && <ConnectionsLayer />}
          {SHOW_IN_SCENE_PLAY_BOUNDARY && <PlayBoundary />}
        </group>
      </Suspense>
    </>
  )
}
