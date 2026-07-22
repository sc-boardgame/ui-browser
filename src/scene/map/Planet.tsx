/**
 * One planet: the World*.obj variant (selected by `directions`) with the planet marker
 * textured onto its top face, plus attachment tokens. The planet's NAME is baked into the
 * JPG art (iteration 2), so there is no client-drawn label — `name` is kept only for the
 * three-object name / cursor affordance. Handles planet-click -> camera focus (doc 04 §6.5).
 *
 * Iteration 2 (02): the face is subdivided into `areaCount` areas (dividers baked into the
 * art); we render a marker anchor per area and register ONE drop target PER AREA (replacing
 * the old single 'planet' target). Order markers pile on the lower-left hexagon. The old
 * ConquestChip is gone.
 *
 * [Live-testing bug fix] The old z-axis half-disc marker render path (`<ZAxisMarker>`, driven by
 * the deprecated `PlanetState.zAxisStubs`) is REMOVED entirely — it rendered on every printed
 * connector with no route yet, which during live Setup planet placement meant a marker on every
 * still-open connector (semantically wrong: a dangling "not yet connected" stub is not the same
 * thing as a real z-axis route). `zAxisStubs` stays in the type (deprecated) but nothing reads it
 * here anymore. See docs/design/ui-design/10-known-limitations.md.
 *
 * A REAL z-axis route marker render path replaces it: `<ZAxisMarkers>`, driven by the newer
 * `PlanetState.zAxisRouteMarkers` (one entry per genuine z-axis route connector this planet
 * carries, populated only for actual `ZAxisRoute`s — never for a merely-dangling stub).
 *
 * Black-background handling: the model's top-face UVs sample the disc art on the disc and
 * push the image's black corners onto the stub tips / outside the disc (doc 04 §6.1 option
 * 1 — verified against the models). The block sides/stubs get a neutral dark material.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { gridToWorld, PLANET_DISC_RADIUS, worldModelUrl } from '../constants'
import { STUB_MATERIAL_COLOR, FOCUS_RING_COLOR, CLICK_TRAVEL_THRESHOLD_PX } from '../sceneConstants'
import { useWorldModel } from './useWorldModel'
import { makeOwnerVisuals } from './ownerColor'
import { areaSnappoints } from './areas'
import { AreaMarkers } from './AreaMarkers'
import { OrderMarkerStack } from './tokens/OrderSlots'
import { UnitGroupTokens } from './tokens/UnitGroupTokens'
import { DebugUnitTokens } from './tokens/DebugUnitTokens'
import { ZAxisMarkers } from './tokens/ZAxisMarkers'
import { BaseMarker } from './tokens/BaseMarker'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'
import { handlePlanetClick } from '../../live/liveGestures'

export function Planet({
  planet,
  name,
  faceArt,
}: {
  planet: PlanetState
  name: string
  faceArt: string
}) {
  const world = gridToWorld(planet.pos.x, planet.pos.z)
  // Model derived from directions (doc 04 §6.1). PlanetMeta.modelOverride is not used by
  // the fixtures; add it here later if a specific model is ever pinned.
  const url = useMemo(() => worldModelUrl(planet.directions), [planet.directions])
  const { topGeo, restGeo } = useWorldModel(url)

  const players = useGameStore((s) => s.players)
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  // Base marker owner -> leader resolution (see BaseMarker.tsx / baseMarkerOwner.ts headers).
  // `planet.base` is planet-level (no per-area placement in the view model — see those files'
  // headers for the limitation), so at most one leader slug is resolved per planet.
  const baseOwnerId = planet.base?.ownerId
  const baseLeaderSlug = useMemo(
    () => (baseOwnerId ? resolveBaseMarkerLeaderSlug(players, baseOwnerId) : null),
    [players, baseOwnerId],
  )
  const setFocusTarget = useUiStore((s) => s.setFocusTarget)
  const selectedId = useUiStore((s) => s.selectedEntityId)
  const setSelectedEntityId = useUiStore((s) => s.setSelectedEntityId)

  const [hovered, setHovered] = useState(false)
  useCursor(hovered)

  const rotationY = planet.rotationY ?? 0
  // Area centroids (planet-local). Shared by the area anchors/drop targets and the units.
  const areas = useMemo(
    () => areaSnappoints(planet.areaCount, PLANET_DISC_RADIUS),
    [planet.areaCount],
  )

  // --- top-face texture (owned per-planet; loaded + disposed here, StrictMode-safe) ---
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 }),
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(faceArt, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
    }
  }, [faceArt, material])
  useEffect(() => () => material.dispose(), [material])

  // --- click vs. drag-pan discrimination for planet-focus (doc 04 §6.5) ---
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    downAt.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    const d = downAt.current
    downAt.current = null
    if (!d) return
    const travel = Math.hypot(e.clientX - d.x, e.clientY - d.y)
    if (travel <= CLICK_TRAVEL_THRESHOLD_PX) {
      // The old behavior — always available (mock: this IS the click; live: the chooser's
      // "Focus planet" row + the no-candidates fallback both call it).
      const focus = () => {
        setFocusTarget({ x: world.x, z: world.z })
        setSelectedEntityId(planet.id)
      }
      // Live + legal PlaceOrders ⇒ a chooser (order types + Focus row); else plain focus (§3.5).
      handlePlanetClick(planet.id, focus, { x: e.clientX, y: e.clientY })
    }
  }

  const focused = selectedId === planet.id

  return (
    <group
      name={name}
      position={[world.x, 0, world.z]}
      rotation={[0, rotationY, 0]}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* textured disc top (+ stub tops) */}
      <mesh geometry={topGeo} material={material} />
      {/* block sides / bottom: neutral dark */}
      <mesh geometry={restGeo}>
        <meshStandardMaterial color={STUB_MATERIAL_COLOR} roughness={0.9} metalness={0.05} />
      </mesh>

      {focused && (
        <mesh position={[0, 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[PLANET_DISC_RADIUS * 1.02, PLANET_DISC_RADIUS * 1.14, 48]} />
          <meshBasicMaterial color={FOCUS_RING_COLOR} transparent opacity={0.6} />
        </mesh>
      )}

      {/* per-area anchors + per-area drop targets */}
      <AreaMarkers planetId={planet.id} areas={areas} world={world} rotationY={rotationY} />

      {/* real z-axis route markers (see this file's header) */}
      {planet.zAxisRouteMarkers && planet.zAxisRouteMarkers.length > 0 && (
        <ZAxisMarkers markers={planet.zAxisRouteMarkers} />
      )}

      {/* base marker — planet-level (no area index in the view model), see BaseMarker.tsx */}
      {planet.base && baseLeaderSlug && <BaseMarker leaderSlug={baseLeaderSlug} />}

      {planet.orderSlots.length > 0 && (
        <OrderMarkerStack planetId={planet.id} slots={planet.orderSlots} />
      )}
      {planet.unitGroups.length > 0 && (
        <UnitGroupTokens
          planetId={planet.id}
          groups={planet.unitGroups}
          areas={areas}
          ownerVisuals={ownerVisuals}
        />
      )}
      {/* Client-only visual debug overlay (Console panel's Debug tab) — never derived from
          gameStore, rendered as an additional, non-interactive layer on top of real units. */}
      <DebugUnitTokens planetId={planet.id} areas={areas} />
    </group>
  )
}
