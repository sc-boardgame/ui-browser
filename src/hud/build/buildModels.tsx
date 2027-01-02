/**
 * Shared R3F building blocks for BOTH build modals' 3D content — the single place that maps a
 * "thing to build" (worker / transport / a specific unit) onto a rendered mesh, so the
 * free-placed parking pieces render the right thing for each kind.
 *
 * Buildings (the TRAPEZOID model) are deliberately UNCHANGED — a different model/UV, and not
 * part of the report.
 */
import { Suspense, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../scene/lib/cappedTexture'
import type { Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { RouteMarkerToken } from '../../scene/map/tokens/RouteMarkerToken'
import { CoinMarker } from '../../scene/map/tokens/CoinMarker'
import { baseMarkerArt } from '../../scene/map/tokens/baseMarkerAssets'
import { useBaseMarkerModel } from '../../scene/map/tokens/useBaseMarkerModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { CardMarker } from '../common/CardMarker'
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
 * (`factionWorkerIconArt`), not a 3D model. Texture loading follows `Planet.tsx`'s /
 * `BaseMarker`'s per-instance texture effect exactly (load + set `.map` + dispose on
 * unmount/url-change, StrictMode-safe).
 */
function WorkerMarker({
  leaderSlug,
  position,
}: {
  leaderSlug: LeaderSlug
  position?: [number, number, number]
}) {
  const url = factionWorkerIconArt(leaderSlug)
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
    [],
  )
  const [aspect, setAspect] = useState(1) // width/height; corrected once the real texture loads

  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(url, (tex) => {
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

/** A "packed two-face marker" — building/module/base's shared parking-canvas renderer. */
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
  /** Radians around Y — see `packedMarkerYRotation` above. */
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
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(textureUrl, (tex) => {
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

/**
 * Render one build-thing's model/art at `position` (default origin). Wrapped in its own
 * `<Suspense>` so an individual model still loading never blanks its whole canvas.
 */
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
  heroTokenArt,
}: {
  kind: PlacedItemKind
  unitDefId?: string
  race: Race
  color: string
  leaderSlug: LeaderSlug
  position?: [number, number, number]
  /**
   * Forwarded to `<UnitModel>` for the `unit` branch only — worker/ transport pieces are never
   * gated by the parking→map placement legality this drives, so they ignore it. Defaults to
   * fully opaque (`UnitModel`'s own default) when omitted.
   */
  opacity?: number
  /** `kind: 'building'` only — the track's printed name (`BuildingTrack.buildingName`, e.g.
   *  'Barracks'), resolved together with `level` into a marker file via
   *  `buildingMarkerFileForLevel`. */
  buildingName?: string
  /** `kind: 'building'` only — the level actually on offer. */
  level?: number
  /** `kind: 'module'` only — which of the three base-game module types. */
  moduleType?: ModuleType
  /** `kind: 'technology'` only — the resolved on-disk card art, when a verified one exists. */
  technologyArt?: string
  /** `kind: 'unit'` only — set for a hero: the figure is drawn on this hero token (`UnitModel`). */
  heroTokenArt?: string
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
    const file =
      buildingName && level !== undefined ? buildingMarkerFileForLevel(buildingName, level) : ''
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
    // A technology is a CARD, not a packed two-face marker, so it gets `<CardMarker>` — a flat
    // quad at the card's own printed aspect — instead of `<PackedMarker>` on `square.obj`.
    return (
      <Suspense fallback={null}>
        <CardMarker textureUrl={technologyArt ?? null} fallbackColor={color} position={position} />
      </Suspense>
    )
  }
  const { url, scale, ring } = unitModelFor(unitDefId, race)
  return (
    <Suspense fallback={null}>
      <UnitModel
        modelUrl={url}
        ring={ring}
        color={color}
        scale={scale}
        position={position}
        opacity={opacity}
        heroTokenArt={heroTokenArt}
      />
    </Suspense>
  )
}

/**
 * [sc-boardgame/ui-browser#100] A Brood War installation token for a staging tile
 * (`hud/installation/InstallationStaging.tsx`).
 */
export function InstallationModelView({
  textureUrl,
  color,
}: {
  textureUrl: string | null
  color: string
}) {
  return (
    <Suspense fallback={null}>
      <PackedMarker
        modelUrl={SQUARE_MODEL_URL}
        textureUrl={textureUrl}
        fallbackColor={color}
        rotationY={packedMarkerYRotation('base')}
      />
    </Suspense>
  )
}

/**
 * A round Brood War token in the transport-coin layout for a staging tile — Tactical Mastery's
 * special conquest-point token (`hud/staging/ConquestPointTokenStaging.tsx`). The same
 * `CoinMarker` the map draws it with, at the same scale, so the tile shows the exact piece.
 */
export function CoinModelView({ artUrl, scale }: { artUrl: string; scale?: number }) {
  return (
    <Suspense fallback={null}>
      <CoinMarker artUrl={artUrl} scale={scale} />
    </Suspense>
  )
}
