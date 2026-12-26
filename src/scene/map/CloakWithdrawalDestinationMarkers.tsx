/**
 * CloakWithdrawalDestinationMarkers — the map half of the Step-7 cloak-withdrawal handoff (this
 * task), built the same way `RetreatDestinationMarkers.tsx` was built for `Retreat`.
 */
import { useState, useSyncExternalStore } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../engine/types'
import { AREA_ANCHOR_RADIUS, DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../sceneConstants'
import type { AreaSnap } from './areas'
import {
  cloakWithdrawalPickActive,
  combatAcceptsCloakWithdrawalDestination,
  submitCloakWithdrawalClick,
  subscribeCloakWithdrawalPick,
} from '../../live/liveGestures'
import { useLiveLegalSeq } from '../../live/liveReact'

/**
 * The decal's plane. Derived from `TOKEN_Y`, never a hand-copied literal, so a future retune of
 * the token plane carries this with it — the same small, deliberate lift `RETREAT_DESTINATION_Y`
 * uses, so the ray reaches this disc first and H-N1's `stopPropagation` has something to stop.
 */
export const CLOAK_WITHDRAWAL_DESTINATION_Y = TOKEN_Y + 0.06

/** Radius of the clickable decal — deliberately WIDER than `AREA_ANCHOR_RADIUS` (the anchor ring it
 *  covers), the same forgiving-target reason `RETREAT_DESTINATION_RADIUS` states. Expressed as a
 *  multiple of the ring's own radius, so it scales with the board like every other size in
 *  `scene/**`. */
export const CLOAK_WITHDRAWAL_DESTINATION_RADIUS = AREA_ANCHOR_RADIUS * 1.7

/** Is a cloak-withdrawal destination pick running? A `useSyncExternalStore` pair over
 *  `liveGestures`' module-scope flag, the same shape `useRetreatDestinationPick` uses one flow over.
 *  `useLiveLegalSeq()` is the SECOND trigger and is load-bearing: the snapshot is `armed AND legal
 *  still offers a withdrawal`, and the half that changes without a notify is the legal cache. */
function useCloakWithdrawalDestinationPick(): boolean {
  useLiveLegalSeq()
  return useSyncExternalStore(
    subscribeCloakWithdrawalPick,
    cloakWithdrawalPickActive,
    cloakWithdrawalPickActive,
  )
}

/** One area's destination decal, or nothing at all — the same per-area shape
 *  `RetreatDestinationItem` uses, for the same stable-hook-instance reason. */
function CloakWithdrawalDestinationItem({
  planetId,
  area,
}: {
  planetId: PlanetId
  area: AreaSnap
}) {
  const picking = useCloakWithdrawalDestinationPick()
  const [hovered, setHovered] = useState(false)

  // Both halves, in this order: no pick running ⇒ never ask the bridge anything; pick running ⇒ the
  // server's own answer for THIS area. No DOM at all when the answer is no.
  const offered = picking && combatAcceptsCloakWithdrawalDestination(planetId, area.index)
  if (!offered) return null

  // H-N1, unconditional. Stops `Planet.tsx`'s ancestor pointerdown/pointerup click-to-focus gesture
  // from ever arming off a press on this decal.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
  }

  const onClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation() // H-N1 — FIRST statement: never reach the area ring's PlaceOrder onClick.
    submitCloakWithdrawalClick(planetId, area.index)
  }

  return (
    <mesh
      position={[area.local.x, CLOAK_WITHDRAWAL_DESTINATION_Y, area.local.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <circleGeometry args={[CLOAK_WITHDRAWAL_DESTINATION_RADIUS, 40]} />
      {/* The same `DROP_HIGHLIGHT_COLOR` every other legal-destination affordance on this board uses
          (`AreaMarkers.tsx`'s four drop highlights, `RetreatDestinationMarkers.tsx`'s own decal) — a
          withdrawal destination is one more "you may put something here", so it gets the palette's
          existing colour rather than a new one. */}
      <meshBasicMaterial
        color={DROP_HIGHLIGHT_COLOR}
        transparent
        opacity={hovered ? 0.62 : 0.34}
        depthWrite={false}
      />
    </mesh>
  )
}

export function CloakWithdrawalDestinationMarkers({
  planetId,
  areas,
}: {
  planetId: PlanetId
  areas: AreaSnap[]
}) {
  return (
    <>
      {areas.map((area) => (
        <CloakWithdrawalDestinationItem key={area.index} planetId={planetId} area={area} />
      ))}
    </>
  )
}
