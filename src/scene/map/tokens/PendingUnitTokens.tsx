/**
 * Provisionally-placed units: one model per `placementStore.pending` entry on THIS planet, drawn
 * visibly unfinished — reduced opacity plus a slow emissive pulse — so it never reads as confirmed
 * board state (Iteration 4, item 5 — doc .../iteration4/04 §6).
 *
 * Mounted inside `<Planet>` (right after `<UnitGroupTokens>`), which is what makes the coordinate
 * conversion free: a `PendingUnit` stores the RAW WORLD ground hit the player released at, and
 * this component already holds that planet's `world` offset and `rotationY`, so it converts with
 * `areas.ts`'s `worldToPlanetLocal` — the exact inverse of the transform `AreaMarkers` applies to
 * build its drop anchors, shared by both callers. Keeping the conversion here (rather than storing
 * a planet-local point) keeps `live/**` and `hud/**` out of scene-space math entirely; `live/**`
 * may not import `scene/**` at all.
 *
 * LIFECYCLE HONESTY, worth stating where it is visible: an entry is removed the moment its
 * `BuildUnit` submit RESOLVES, not when the re-seeded view is observed to contain the new unit.
 * This repo does no client-side event folding (hookup guide §2.4) — the ~1-RTT re-seed lands
 * immediately after and renders the real unit from `gameStore` — so there may be a one-frame gap
 * where neither the provisional nor the real model is on the board. That is the honest,
 * architecture-consistent behaviour, not a bug to paper over with a matcher that guesses which new
 * `UnitGroup` corresponds to our command.
 *
 * Per-frame work is imperative (material mutation in `useFrame`), never `setState` — the repo's
 * hard rule. The materials mutated here are per-instance (`<meshStandardMaterial>` inside
 * `UnitModel`'s own mesh), so nothing shared is touched.
 */
import { useRef } from 'react'
import type { Group, Mesh, MeshStandardMaterial } from 'three'
import { useFrame } from '@react-three/fiber'
import type { PlanetId } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
import { usePlacementStore } from '../../../state/placementStore'
import type { PendingUnit } from '../../../state/placementStore'
import { DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../../sceneConstants'
import { worldToPlanetLocal } from '../areas'
import type { OwnerVisuals } from '../ownerColor'
import { UnitModel } from './UnitModel'
import { unitModelFor } from './unitModelFor'

/** How see-through a provisional unit is, and the emissive pulse it rides. Local to this file —
 *  nothing else renders a provisional token. */
const PENDING_OPACITY = 0.55
const PENDING_PULSE_MIN = 0.15
const PENDING_PULSE_MAX = 0.65
/** Radians per second of the pulse — deliberately slow (~1.4 s per cycle) so it reads as "waiting",
 *  not as an alert. */
const PENDING_PULSE_SPEED = 4.5

function PendingUnitToken({
  entry,
  world,
  rotationY,
  visuals,
}: {
  entry: PendingUnit
  world: { x: number; z: number }
  rotationY: number
  visuals: OwnerVisuals
}) {
  const ref = useRef<Group>(null)
  const prepared = useRef(false)
  const local = worldToPlanetLocal(entry.world, world, rotationY)

  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const t = 0.5 * (1 + Math.sin(clock.elapsedTime * PENDING_PULSE_SPEED))
    const pulse = PENDING_PULSE_MIN + (PENDING_PULSE_MAX - PENDING_PULSE_MIN) * t
    g.traverse((o) => {
      const material = (o as Mesh).material as MeshStandardMaterial | undefined
      if (!material || material.emissiveIntensity === undefined) return
      if (!prepared.current) {
        // One-time material setup. `transparent` changes the shader program, so it needs
        // `needsUpdate` — hence the guard rather than reassigning it every frame.
        material.transparent = true
        material.depthWrite = false
        material.needsUpdate = true
      }
      material.opacity = PENDING_OPACITY
      material.emissiveIntensity = pulse
    })
    prepared.current = true
  })

  // `entry.unitDefId` is the same WIRE-CONTRACT id the build cart carried (`PendingUnit.unitDefId`
  // — see its doc comment), NOT the bare model-registry id. `unitModelFor` strips it at this
  // point of lookup — the identical bug/fix as `BuildPlacementLayer.tsx`'s in-flight drag ghost,
  // one step later in the same parking→map gesture. Route any future model-lookup site through
  // `unitModelFor` rather than open-coding the strip again.
  const { url, scale } = unitModelFor(entry.unitDefId, visuals.race)
  return (
    <UnitModel
      ref={ref}
      modelUrl={url}
      color={visuals.color}
      scale={scale}
      emissive={DROP_HIGHLIGHT_COLOR}
      position={[local.x, TOKEN_Y, local.z]}
    />
  )
}

export function PendingUnitTokens({
  planetId,
  world,
  rotationY,
  ownerVisuals,
}: {
  planetId: PlanetId
  world: { x: number; z: number }
  rotationY: number
  ownerVisuals: (ownerId: string) => OwnerVisuals
}) {
  const pending = usePlacementStore((s) => s.pending)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const mine = pending.filter((e) => e.uiPlanetId === planetId)
  if (mine.length === 0 || !localPlayerId) return null

  // A pending placement is always the local player's own build (it came out of their parking
  // space), so its visuals resolve from their faction — exactly like every other owned token.
  const visuals = ownerVisuals(localPlayerId)
  return (
    <group>
      {mine.map((entry) => (
        <PendingUnitToken
          key={entry.id}
          entry={entry}
          world={world}
          rotationY={rotationY}
          visuals={visuals}
        />
      ))}
    </group>
  )
}
