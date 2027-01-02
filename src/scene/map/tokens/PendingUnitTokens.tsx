/**
 * Provisionally-placed units: one model per `placementStore.pending` entry on THIS planet, drawn
 * visibly unfinished — reduced opacity plus a slow emissive pulse — so it never reads as
 * confirmed board state.
 *
 * Per-frame work is imperative (material mutation in `useFrame`), never `setState` — the repo's
 * hard rule.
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

  // `entry.unitDefId` is the same WIRE-CONTRACT id the build cart carried, NOT the bare
  // model-registry id. `unitModelFor` strips it at this point of lookup — the identical bug/fix
  // as `BuildPlacementLayer.tsx`'s in-flight drag ghost, one step later in the same parking→map
  // gesture.
  const { url, scale, ring } = unitModelFor(entry.unitDefId, visuals.race)
  return (
    <UnitModel
      ref={ref}
      modelUrl={url}
      ring={ring}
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
