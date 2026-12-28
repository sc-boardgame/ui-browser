/**
 * CloakWithdrawalDestinationMarkers — the map half of the Step-7 cloak-withdrawal handoff (this
 * task), built the same way `RetreatDestinationMarkers.tsx` was built for `Retreat`.
 */
import { useState, useSyncExternalStore } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../engine/types'
import { TOKEN_Y } from '../sceneConstants'
import { AreaHighlight } from './AreaHighlight'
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
    <AreaHighlight
      position={[area.local.x, CLOAK_WITHDRAWAL_DESTINATION_Y, area.local.z]}
      fillOpacity={hovered ? 0.6 : 0.3}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    />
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
