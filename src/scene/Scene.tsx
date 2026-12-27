/**
 * Scene graph inside the single <Canvas>: fixed-angle camera rig, soft lighting, the map root
 * (planets + drag layer + optional debug/boundary), and the invisible ground plane used for
 * pan/drop raycasts.
 */
import { Suspense } from 'react'
import { CameraRig } from './camera/CameraRig'
import { GroundPlane } from './GroundPlane'
import { PlanetsLayer } from './map/PlanetsLayer'
import { RouteMarkers } from './map/RouteMarkers'
import { DragLayer } from './map/DragLayer'
import { BuildPlacementLayer } from './map/BuildPlacementLayer'
import { SetupPlacementLayer } from './map/SetupPlacementLayer'
// The in-progress starting-forces composition's provisional board tokens. Renders nothing unless
// a Setup PlaceStartingForces draft is active.
import { StartingForcesLayer } from './map/StartingForcesLayer'
import { EffectsLayer } from './fx/EffectsLayer'
import { ConnectionsLayer } from './map/ConnectionsLayer'
import { PlayBoundary } from './PlayBoundary'
import { DEBUG_CONNECTIONS, SHOW_IN_SCENE_PLAY_BOUNDARY } from './sceneConstants'

export function Scene() {
  return (
    <>
      <CameraRig />
      {/*
       * Soft, mostly-ambient so the planet art reads at full color; one directional light gives
       * the extruded block sides a shading cue.
       */}
      <ambientLight intensity={1.1} />
      <directionalLight position={[6, 12, 4]} intensity={1.1} />
      <directionalLight position={[-8, 6, -6]} intensity={0.35} />

      {/* Ground plane is OUTSIDE Suspense so pan works even before models resolve. */}
      <GroundPlane />

      <Suspense fallback={null}>
        <group name="map-root">
          <PlanetsLayer />
          <RouteMarkers />
          <EffectsLayer />
          <DragLayer />
          {/*
           * The in-flight parking→map placement's real unit model. Renders nothing unless a
           * placement drag is running.
           */}
          <BuildPlacementLayer />
          {/*
           * The Setup planet-placement ghosts, their drop targets, and the in-flight
           * provisional planet. Renders nothing (and registers nothing) unless a Setup staging
           * drag is running — which in mock mode is never.
           */}
          <SetupPlacementLayer />
          <StartingForcesLayer />
          {DEBUG_CONNECTIONS && <ConnectionsLayer />}
          {SHOW_IN_SCENE_PLAY_BOUNDARY && <PlayBoundary />}
        </group>
      </Suspense>
    </>
  )
}
