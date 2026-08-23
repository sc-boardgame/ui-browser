/**
 * The REAL asset behind every Setup staging tile — one kind→mesh dispatcher, mirroring
 * `hud/build/buildModels.tsx`'s `ModelView` for the Setup-phase kinds.
 *
 * ## Why this file exists
 *
 * Reported live: *"z-axis, bases and units do not show the actual (3d) assets in the staging
 * area"* / *"dragging only shows labels, not the real assets"*. What shipped rendered a flat
 * `<img>` for a planet and a `<span>` of text for the other four kinds, while every one of those
 * assets already had a working renderer in this repo. Nothing here is new art or a new loader:
 * every branch below delegates to the component the BOARD (or the build staging area) already
 * uses for that exact piece.
 *
 *  - `planet`    → `<PlanetModel>` — the `World*.obj` variant its printed connectors select, with
 *                  the same `Catalog.planetsMeta.faceArt` texture, extracted from `scene/map/
 *                  Planet.tsx` so the tile and the placed planet are provably one component.
 *  - `base`      → `<ModelView kind="base">` — `square.obj` + the per-leader `baseMarkerArt`, with
 *                  the staging-camera orientation fix (`packedMarkerYRotation`) the build staging
 *                  area already carries.
 *  - `unit`      → `<ModelView kind="unit">` — resolves `item.unitDefId` through `unitModelFor`
 *                  (the one place a wire unit id is stripped to a model-registry id), i.e. the
 *                  same per-unit `.obj`, painted in the faction colour, that lands on the board.
 *  - `transport` → `<ModelView kind="transport">` — `<RouteMarkerToken>`, the same textured coin
 *                  the map's route snappoints render.
 *  - `zaxis`     → `<ZAxisMarkers>` — the same half-disc marker `scene/map/SetupPlacementLayer.tsx`
 *                  already reuses for the half-placed end, and that `<Planet>` renders for a real
 *                  route.
 *
 * `ModelView` is imported from `hud/build/**` deliberately and narrowly: it is the repo's ONE
 * kind→mesh dispatcher (its own header says so, and `scene/map/BuildPlacementLayer.tsx` already
 * points at it as the canonical lookup), and it stays there because it depends on four build asset
 * modules with their own colocated tests. Nothing about the build CART — `buildStore`,
 * `buildComposition`, costs, legality — is reachable from here; this is an asset lookup and
 * nothing else.
 *
 * ## Positioning
 *
 * Every branch renders its piece at (or around) the tile canvas's world ORIGIN, because
 * `setupTileFraming.ts`'s cameras all look at the origin. Two pieces are authored with a built-in
 * offset relative to their planet — the z-axis marker sits out at the stub reach, and it rides at
 * `TOKEN_Y` above the disc — so this file cancels exactly those offsets with a wrapping `<group>`
 * rather than editing the shared token (which is `<Planet>`'s renderer and must keep its
 * planet-local geometry).
 */
import { Suspense } from 'react'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import { Z_AXIS_COLORS } from '../../live/projection/zAxisColors'
import { STUB_REACH } from '../../scene/constants'
import { TOKEN_Y, Z_AXIS_MARKER_OUTWARD_OFFSET } from '../../scene/sceneConstants'
import { PlanetModel } from '../../scene/map/tokens/PlanetModel'
import { ZAxisMarkers } from '../../scene/map/tokens/ZAxisMarkers'
import { ModelView } from '../build/buildModels'
import type { SetupPieceVisuals } from './setupPieceVisuals'
import type { StagingItem } from './setupStagingModel'

/** The printed direction the tile's z-axis marker is drawn on. Any direction renders the same
 *  half-disc (the token's own `rotationY` follows the direction); `'U'` points its outward arrow
 *  away from the camera, i.e. up the screen under the tile's top-down framing. */
const ZAXIS_TILE_DIRECTION = 'U' as const

/** How far out along its stub `ZAxisMarkers` places a marker — cancelled by the wrapping group so
 *  the tile's marker sits at the origin its camera looks at. Same two constants the token itself
 *  adds (`STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET`), read from the same place, so a change to
 *  either can never leave this tile framing empty space. */
const ZAXIS_TILE_REACH = STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET

/** The half-placed preview's colour, reused: a route that has not been submitted has no assigned
 *  colour yet (`zAxisColors.assignZAxisRouteColors` keys on a `RouteId` that does not exist), and
 *  `scene/map/SetupPlacementLayer.tsx` makes exactly this choice for exactly this reason. */
const ZAXIS_TILE_COLOR = Z_AXIS_COLORS[0]

/**
 * One staging item's 3D content, rendered at the tile canvas's origin.
 *
 * Each branch gets its own `<Suspense fallback={null}>`, exactly as `ModelView` does internally:
 * these components load `.obj`/texture assets and a suspending model must never blank the tile
 * (or, in a `<Canvas>` with no boundary of its own, throw).
 */
export function SetupPieceModel({ item, visuals }: { item: StagingItem; visuals: SetupPieceVisuals }) {
  const { race, color, leaderSlug } = visuals

  if (item.kind === 'planet') {
    // A planet with no reachable art (or an unknown ui id, so no printed connectors to pick a
    // model variant with) never reaches this component — `SetupStaging.tsx` renders the
    // `[PLACEHOLDER]` tile instead. Guarded here too rather than assumed: `worldModelUrl([])`
    // would name a file that does not exist, and a missing asset must never become a broken load.
    const manifest = PLANET_MANIFEST_BY_ID.get(item.uiId)
    if (!manifest || !item.art) return null
    return (
      <Suspense fallback={null}>
        <PlanetModel
          directions={[...manifest.directions]}
          faceArt={item.art}
          modelUrl={manifest.modelUrl}
        />
      </Suspense>
    )
  }

  if (item.kind === 'base') {
    return <ModelView kind="base" race={race} color={color} leaderSlug={leaderSlug} />
  }

  if (item.kind === 'unit') {
    return (
      <ModelView kind="unit" unitDefId={item.unitDefId} race={race} color={color} leaderSlug={leaderSlug} />
    )
  }

  if (item.kind === 'transport') {
    return <ModelView kind="transport" race={race} color={color} leaderSlug={leaderSlug} />
  }

  // `zaxis` — the marker token, un-offset from the stub it is authored to sit on (see this file's
  // header) so the tile's camera frames it centred.
  return (
    <Suspense fallback={null}>
      <group position={[0, -TOKEN_Y, ZAXIS_TILE_REACH]}>
        <ZAxisMarkers markers={[{ direction: ZAXIS_TILE_DIRECTION, colorName: ZAXIS_TILE_COLOR }]} />
      </group>
    </Suspense>
  )
}
