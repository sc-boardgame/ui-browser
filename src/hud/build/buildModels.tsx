/**
 * Shared R3F building blocks for BOTH build modals' 3D content — the single place that maps a
 * "thing to build" (worker / transport / a specific unit) onto a rendered mesh, so the free-placed
 * parking pieces render the right thing for each kind (the building modal's own draggable source
 * tiles are now flat `<ImageTile>`s for worker/transport — see that file's header — and `ModelTile`
 * for units; this module is still shared by both surfaces for `ModelTile`'s unit path and every
 * parking-space representation).
 *
 * Models/art resolved from REAL committed assets (iteration 4, Stream A corrected two stale
 * "git-lfs placeholder" workarounds here — both `marker/special/{worker,transport}.jpg` decode
 * fine and are real, full-quality progressive JPEGs, verified 1024x1024 / 672x280 per leader):
 *  - units: the per-unit `.obj` via `unitModelUrl`, painted in the faction color by `<UnitModel>`
 *    exactly as on the map.
 *  - worker: a flat, alpha-keyed textured quad (`WorkerMarker`, below) using the SAME processed
 *    icon (`factionWorkerIconArt`) the building modal's flat tile shows — lying on the ground like
 *    the real marker disc it represents. Replaces the previous "race builder `.obj` (scv/probe/
 *    drone) with its UVs stripped and painted solid, then `WORKER_MODEL_SCALE = 0.074` to undo
 *    `useUnitModel`'s height normalization inflating a flat marker disc ~19x" workaround — that
 *    scale constant and its justification are gone entirely, not just unused.
 *  - transport: `RouteMarkerToken` (`src/scene/map/tokens/RouteMarkerToken.tsx`) reused as-is —
 *    the SAME textured-coin component the map's route snappoints render, rather than a second,
 *    untextured "upright solid-color coin" path. Replaces the previous `TransportCoin` (a solid
 *    faction-color material on the same `coin8.obj` geometry, stood upright specifically to avoid
 *    looking like a flat disc without a texture to distinguish its two faces) — now that the real
 *    `transport.jpg` texture is available, the coin can just lie flat like it does on the map.
 */
import { Suspense, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import type { Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { RouteMarkerToken } from '../../scene/map/tokens/RouteMarkerToken'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { factionWorkerIconArt } from './buildAssets'
import type { PlacedItemKind } from './buildComposition'

/** The flat worker marker's on-screen WIDTH (world units) — sized to read at roughly the same
 *  visual weight as a unit token (`UNIT_MODEL_HEIGHT`) in the same parking-space camera. Height
 *  is derived from the loaded texture's own aspect so the marker's true (non-square) silhouette
 *  isn't stretched into a square. */
const WORKER_MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1

/**
 * A flat, alpha-keyed textured quad lying on the ground plane — the worker's real marker art
 * (`factionWorkerIconArt`), not a 3D model. Texture loading follows `Planet.tsx`'s / `BaseMarker`'s
 * per-instance texture effect exactly (load + set `.map` + dispose on unmount/url-change,
 * StrictMode-safe). `alphaTest` (rather than plain `transparent`) avoids depth-sort artefacts
 * against the other flat/upright pieces sharing this scene.
 */
function WorkerMarker({ leaderSlug, position }: { leaderSlug: LeaderSlug; position?: [number, number, number] }) {
  const url = factionWorkerIconArt(leaderSlug)
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
    [],
  )
  const [aspect, setAspect] = useState(1) // width/height; corrected once the real texture loads

  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(url, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      texture = tex
      material.map = tex
      material.needsUpdate = true
      const { width, height } = tex.image as { width: number; height: number }
      if (width > 0 && height > 0) setAspect(width / height)
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
    }
  }, [url, material])
  useEffect(() => () => material.dispose(), [material])

  const width = WORKER_MARKER_WIDTH
  const height = width / aspect

  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh material={material}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  )
}

/** A consistent light rig for the modal canvases (an ambient fill + one key directional), matching
 *  the emphasis `<UnitModel>`'s solid material needs to read its silhouette. */
export function BuildLights() {
  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 5, 4]} intensity={1.1} />
      <directionalLight position={[-3, 2, -2]} intensity={0.35} />
    </>
  )
}

/** Render one build-thing's model/art at `position` (default origin). Wrapped in its own
 *  `<Suspense>` so an individual model still loading never blanks its whole canvas. `kind: 'unit'`
 *  uses its own per-unit model + size multiplier; `worker` the flat textured marker; `transport`
 *  the real textured coin (`RouteMarkerToken`, reused from the map).
 *
 * `unitDefId` arrives in the WIRE-CONTRACT id space (a `BuildableUnitDef.unitDefId` /
 * `PlacedItem.unitDefId` — see their docs in `engine/types.ts`/`buildComposition.ts`): the raw,
 * race-prefixed catalog id in live mode (`terran_marine`), or a mock fixture's single bare id
 * space. Resolving a model here goes through `unitModelFor` (`scene/map/tokens/unitModelFor.ts`),
 * which strips to the bare model-registry id (`wireUnitTypeToDefId`, e.g. `terran_marine` ->
 * `marine`) at the point of lookup, not earlier, so every other consumer of `unitDefId` (legality
 * checks, drop-target matching, the submitted `BuildUnit`) keeps comparing wire ids against wire
 * ids. `unitModelFor`'s stripping is idempotent on an already-bare id (no recognized race prefix,
 * no underscores), so this is a no-op in mock mode — mock mode's rendering is unaffected.
 * `scene/map/BuildPlacementLayer.tsx` and `scene/map/tokens/PendingUnitTokens.tsx` resolve the
 * same wire ids through the same helper, for the same reason — see `unitModelFor`'s own header for
 * why it's shared rather than open-coded a third and fourth time. */
export function ModelView({
  kind,
  unitDefId,
  race,
  color,
  leaderSlug,
  position,
  opacity,
}: {
  kind: PlacedItemKind
  unitDefId?: string
  race: Race
  color: string
  leaderSlug: LeaderSlug
  position?: [number, number, number]
  /** [Iteration 4 follow-up] Forwarded to `<UnitModel>` for the `unit` branch only — worker/
   *  transport pieces are never gated by the parking→map placement legality this drives (doc 04
   *  §8: neither is map-draggable), so they ignore it. Defaults to fully opaque (`UnitModel`'s own
   *  default) when omitted. */
  opacity?: number
}) {
  if (kind === 'transport') {
    return (
      <Suspense fallback={null}>
        <RouteMarkerToken leaderSlug={leaderSlug} position={position} />
      </Suspense>
    )
  }
  if (kind === 'worker') {
    return (
      <Suspense fallback={null}>
        <WorkerMarker leaderSlug={leaderSlug} position={position} />
      </Suspense>
    )
  }
  const { url, scale } = unitModelFor(unitDefId, race)
  return (
    <Suspense fallback={null}>
      <UnitModel modelUrl={url} color={color} scale={scale} position={position} opacity={opacity} />
    </Suspense>
  )
}
