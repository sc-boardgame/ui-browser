/**
 * Shared R3F building blocks for BOTH build modals' 3D content — the single place that maps a
 * "thing to build" (worker / transport / a specific unit) onto a rendered mesh, so the free-placed
 * parking pieces render the right thing for each kind (the building modal's own draggable source
 * tiles are now flat `<ImageTile>`s for worker/transport — see that file's header — and `ModelTile`
 * for units; this module is still shared by both surfaces for `ModelTile`'s unit path and every
 * parking-space representation).
 *
 * **[Iteration 7, Setup staging rework]** The light rig that used to live here (`BuildLights`) moved
 * to `hud/common/staging/PieceLights.tsx` VERBATIM — the Setup staging area needs the same rig, and
 * this module's own build-only dependencies (`buildAssets`/`buildTrackIcons`/`moduleMarkerIcons`/
 * `packedMarkerOrientation`, each with its own colocated test) are what keep `ModelView` itself
 * here rather than moving with it. `ModelView` stays the repo's ONE kind→mesh dispatcher and is
 * consumed by the Setup staging area too (`hud/setup/setupStagingModels.tsx`, for `kind: 'base'`);
 * every other Setup kind resolves through `scene/map/tokens/**` directly, so nothing about the
 * build CART (`buildComposition`/`buildStore`/legality) is reachable from Setup.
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
 *  - technology: a `CardMarker` — a flat, ground-lying quad carrying the whole card face at its own
 *    printed aspect. NOT a `PackedMarker`, which is what shipped and which produced a half-card
 *    stretched onto a square; see that component's own header for exactly why the square model's
 *    authored UV makes it the wrong surface for a full-bleed card image.
 *  - building/module/base (Iteration 5, Stream 8 part C — doc 09 §3.4/§4/§11.2 known-item): a
 *    `PackedMarker` — see that component's own header for the full reasoning, but in short: these
 *    three families are RAW, two-sided marker scans (a front view stacked over a back view in one
 *    JPG), and `Trapezoid.obj`/`square.obj` are AUTHORED with a matching packed UV — their top and
 *    bottom real geometric faces each already point at one half of exactly that layout (confirmed
 *    for `square.obj` by `BaseMarker.tsx`'s own header/`useBaseMarkerModel.ts`, and independently
 *    verified for `Trapezoid.obj` by inspecting its own `vt` coordinates: a ~9%-of-height band
 *    near v=1 is excluded from BOTH faces' UV, matching `buildArtCrop.mjs`'s own measured
 *    building-marker colour-bar height almost exactly). So the RAW scan is the CORRECT texture —
 *    trusting the model's own authored UV, exactly as `BaseMarker`/`useBaseMarkerModel` already do
 *    for `base.jpg`, not a new guess. This is the resolution to the two-sided-art follow-up doc
 *    09 §3.4/`moduleMarkerIcons.ts` flagged: painting a two-sided scan onto a model's UVs is only
 *    the known defect when the UV is REASSIGNED to a naive full-bleed mapping (`useZAxisMarkerModel
 *    .ts`'s own fix for a genuinely single-faced family) — here the UV is left untouched, which is
 *    the fix, not the bug.
 *
 *    **[fix(hud): module/base art rendered upside down]** `13-build-modal.md` §13.12 flagged this
 *    exact spot as unverified against a running renderer ("a cosmetic follow-up if wrong (a
 *    one-line rotation)") — confirmed live: the SQUARE model's front face (module/base — see
 *    `packedMarkerOrientation.ts`'s `packedMarkerYRotation`) renders rotated 180° from upright.
 *    Buildings (the TRAPEZOID model) are deliberately UNCHANGED — a different model/UV, and not
 *    part of the report. Kept in its own module rather than defined here — see that file's own
 *    header for why (this file's Fast-Refresh-only-exports-components convention).
 */
import { Suspense, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import type { Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { RouteMarkerToken } from '../../scene/map/tokens/RouteMarkerToken'
import { baseMarkerArt } from '../../scene/map/tokens/baseMarkerAssets'
import { useBaseMarkerModel } from '../../scene/map/tokens/useBaseMarkerModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { CARD_ASPECT } from '../common/cardGeometry'
import { factionWorkerIconArt, buildingMarkerArt, moduleMarkerArt } from './buildAssets'
import { buildingMarkerFileForLevel } from './buildTrackIcons'
import { moduleMarkerFile } from './moduleMarkerIcons'
import type { ModuleType } from './moduleMarkerIcons'
import type { PlacedItemKind } from './buildComposition'
import { packedMarkerYRotation } from './packedMarkerOrientation'

const TRAPEZOID_MODEL_URL = '/assets/models/Trapezoid.obj'
const SQUARE_MODEL_URL = '/assets/models/square.obj'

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

/** A parked technology card's on-screen WIDTH (world units) before `stagingModelScale` is applied.
 *  Sized off the same `UNIT_MODEL_HEIGHT` reference `WORKER_MARKER_WIDTH` uses, so the two flat
 *  families are proportioned against one number rather than two independently-tuned ones. Height is
 *  derived from the loaded texture's own aspect (falling back to the printed `CARD_ASPECT`), never
 *  assumed square. */
const CARD_MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1

/**
 * A flat, ground-lying quad showing a whole CARD face at its own printed aspect — the parked
 * technology's renderer.
 *
 * **Why not `PackedMarker` on `square.obj`, which is what shipped** (reported live: *"they are
 * displayed upside down and cropped in the staging area — looks like zoomed in on the card, the
 * card is not fully visible"*). That path is correct for the module/base/building marker families
 * and wrong for a card, for a reason specific to the model: `square.obj` is authored with a PACKED
 * UV — its top and bottom geometric faces each map to one HALF of a front-over-back marker scan
 * (see `useBaseMarkerModel.ts`'s header, which is why that hook deliberately preserves the authored
 * `uv` rather than reassigning a full-bleed one). Painting a whole-card image onto it therefore
 * shows one half of the card, stretched from the card's tall 1354×2089 shape onto a square face —
 * exactly the reported "zoomed in and cropped" — with its orientation decided by the marker UV, not
 * by the card. A technology card is not a two-sided token: it is one full-bleed image, so it needs
 * a full-bleed quad, which is what this is.
 *
 * The transform mirrors `WorkerMarker` above exactly (`rotation={[-Math.PI / 2, 0, 0]}`, so the
 * quad lies on the ground plane and the texture's top edge points AWAY from the camera — i.e. up
 * the screen under the Staging camera's top-down view). `MeshBasicMaterial`, like `WorkerMarker`
 * and unlike `PackedMarker`'s lit `MeshStandardMaterial`: printed rules text should read at full
 * contrast rather than being shaded by the rig. Texture loading follows the same
 * load/dispose-on-unmount-or-url-change effect every other texture consumer here uses.
 */
function CardMarker({
  textureUrl,
  fallbackColor,
  position,
}: {
  textureUrl: string | null
  fallbackColor: string
  position?: [number, number, number]
}) {
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: fallbackColor }),
    // Deliberately not re-created when `fallbackColor` changes after mount — mirrors
    // `PackedMarker`'s own identical choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  // width / height. Starts at the PRINTED card ratio so an un-loaded (or art-less) card is already
  // card-shaped rather than briefly square; corrected to the real image's own ratio once loaded.
  const [aspect, setAspect] = useState(1 / CARD_ASPECT)

  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(textureUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set('#ffffff')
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
      material.color.set(fallbackColor)
      material.needsUpdate = true
    }
  }, [textureUrl, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  const width = CARD_MARKER_WIDTH
  const height = width / aspect

  return (
    <group position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh material={material}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  )
}

/**
 * A "packed two-face marker" — building/module/base's shared parking-canvas renderer (see this
 * file's header for why painting the RAW two-sided scan onto `Trapezoid.obj`/`square.obj` is
 * correct here, not the doubled-image defect). Geometry via `useBaseMarkerModel` — REUSED
 * VERBATIM, not re-derived: that hook already does exactly the right thing for this shape (load +
 * center + scale an obj's geometry while leaving its authored `uv` completely untouched), and its
 * name is a historical artifact of its first caller (`BaseMarker.tsx`), not a restriction on what
 * it may be pointed at. Material/texture-loading mirrors `BaseMarker.tsx`'s own effect (opaque
 * `FrontSide`, `color` starts at `fallbackColor` and swaps to white once the real texture loads,
 * swaps back on unmount/url-change — StrictMode-safe). `textureUrl: null` (an unresolved marker —
 * e.g. no on-disk file for this building's level) renders the fallback-colored model with no
 * texture load attempted at all, the same "recognizable placeholder, never a broken image" shape
 * `ModelView`'s existing kinds already have.
 */
function PackedMarker({
  modelUrl,
  textureUrl,
  fallbackColor,
  position,
  rotationY = 0,
}: {
  modelUrl: string
  textureUrl: string | null
  fallbackColor: string
  position?: [number, number, number]
  /** [fix(hud): module/base art rendered upside down] Radians around Y — see `packedMarkerYRotation`
   *  above. Defaults to `0` (the shipped, unrotated orientation), so a caller that never passes it
   *  is unaffected. */
  rotationY?: number
}) {
  const geometry = useBaseMarkerModel(modelUrl)
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.FrontSide, // real geometric top/bottom faces carry the 2 sides — see header
        color: fallbackColor,
      }),
    // Deliberately not re-created when `fallbackColor` changes after mount — mirrors
    // `BaseMarker.tsx`'s own identical choice (a faction-color swap on an existing token is not a
    // real scenario here either).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(textureUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set('#ffffff')
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
      material.color.set(fallbackColor)
      material.needsUpdate = true
    }
  }, [textureUrl, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={geometry} material={material} />
    </group>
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
  buildingName,
  level,
  moduleType,
  technologyArt,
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
  /** `kind: 'building'` only — the track's printed name (`BuildingTrack.buildingName`, e.g.
   *  'Barracks'), resolved together with `level` into a marker file via
   *  `buildingMarkerFileForLevel`. */
  buildingName?: string
  /** `kind: 'building'` only — the level actually on offer (from the `legal` upgrade, never
   *  guessed — doc 09 §3.1). */
  level?: number
  /** `kind: 'module'` only — which of the three base-game module types. */
  moduleType?: ModuleType
  /** `kind: 'technology'` only (Iteration 6, doc 10 §4/§8) — the resolved on-disk card art, when a
   *  verified one exists. Supplied by `StagingCanvas`'s `ParkedItem` (Stream H4, doc 10 §8.0),
   *  which resolves `item.technologyId` (a `techName`) through `catalog.technologyCardIds` to a
   *  `CardId`, then that id's `art` off `catalog.cards` — the same `technologyCardArtById` lookup
   *  `projectCatalog.ts` merges into every card's `art`. A design with no verified manifest entry,
   *  or mock mode (which has no live catalog scan), still resolves to `undefined` here, and the
   *  `technology` branch below renders the untextured faction-colored model rather than a guessed
   *  (possibly broken) image — never a regression, only ever an upgrade over the placeholder. */
  technologyArt?: string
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
  if (kind === 'building') {
    const file = buildingName && level !== undefined ? buildingMarkerFileForLevel(buildingName, level) : ''
    // RAW two-sided source (NOT `buildingMarkerFrontArt`'s processed crop) — see this file's
    // header for why the raw scan is the correct texture for a model with authored packed UV.
    const url = file ? buildingMarkerArt(leaderSlug, file) : null
    return (
      <Suspense fallback={null}>
        <PackedMarker
          modelUrl={TRAPEZOID_MODEL_URL}
          textureUrl={url}
          fallbackColor={color}
          position={position}
          rotationY={packedMarkerYRotation('building')}
        />
      </Suspense>
    )
  }
  if (kind === 'module') {
    const file = moduleType ? moduleMarkerFile(race, moduleType) : ''
    const url = file ? moduleMarkerArt(leaderSlug, file) : null
    return (
      <Suspense fallback={null}>
        <PackedMarker
          modelUrl={SQUARE_MODEL_URL}
          textureUrl={url}
          fallbackColor={color}
          position={position}
          rotationY={packedMarkerYRotation('module')}
        />
      </Suspense>
    )
  }
  if (kind === 'base') {
    return (
      <Suspense fallback={null}>
        <PackedMarker
          modelUrl={SQUARE_MODEL_URL}
          textureUrl={baseMarkerArt(leaderSlug)}
          fallbackColor={color}
          rotationY={packedMarkerYRotation('base')}
          position={position}
        />
      </Suspense>
    )
  }
  if (kind === 'technology') {
    // [reported live: a staged technology renders upside down and cropped] A technology is a CARD,
    // not a packed two-face marker, so it gets `<CardMarker>` — a flat quad at the card's own
    // printed aspect — instead of `<PackedMarker>` on `square.obj`. See `CardMarker`'s own header
    // for exactly why the square model was wrong for it (in short: that model's authored UV maps
    // each of its two faces to one HALF of a packed front/back scan, so a whole-card image gets
    // half of itself stretched onto a square).
    //
    // **ART SEAM (Stream H4, doc 10 §8.0), unchanged by that swap.** `textureUrl` is
    // `technologyArt ?? null` — `StagingCanvas`'s `ParkedItem` resolves and threads it through
    // (see this prop's own doc comment above). A design with no verified art (or mock mode) still
    // passes `undefined`, and the `null` branch renders a plain faction-colored card-shaped quad
    // with NO texture load attempted at all — never a broken image (hookup guide §1.4).
    return (
      <Suspense fallback={null}>
        <CardMarker textureUrl={technologyArt ?? null} fallbackColor={color} position={position} />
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
