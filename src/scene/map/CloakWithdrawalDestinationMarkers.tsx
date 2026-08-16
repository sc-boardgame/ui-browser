/**
 * CloakWithdrawalDestinationMarkers — the map half of the Step-7 cloak-withdrawal handoff (this
 * task), built the same way `RetreatDestinationMarkers.tsx` was built for `Retreat`.
 *
 * ## ⚠ ORIENTATION (retreat task) — `RetreatDestinationMarkers.tsx` NO LONGER EXISTS
 *
 * This file cites its `Retreat` twin roughly a dozen times below, and every one of those citations is
 * now historical: the maintainer asked for the in-combat retreat destination pick to be removed
 * outright — *"Retreating should only be happening via the map (drag and drop)"* — so
 * `RetreatDestinationMarkers.tsx`, `liveGestures`' whole retreat-pick section, and the
 * `[Choose where to retreat]` button that armed them are all deleted. The citations are kept rather
 * than scrubbed because they explain WHY this file is shaped the way it is, and that reasoning did
 * not stop being true when its subject was deleted; just don't go looking for the file.
 *
 * **This flow is unaffected, and that is a fact that was checked rather than assumed.** A cloak
 * withdrawal is a different decision at a different step, with its own flag, its own candidates and
 * its own commands; the two shared no state and no code. They did share one thing, discovered only
 * when the retreat side was removed and this file's tests failed with a bare `ReferenceError`: the
 * `battlePresence` **import** arrived via the retreat section's import block in `liveGestures.ts`.
 * It is now imported by the cloak section itself. Nothing else here moved.
 *
 * `hud/combat/CombatCloakWithdrawalPrompt.tsx`'s own header has the full derivation of why this is a
 * map pick and not a chooser list (the maintainer's `Retreat` precedent — *"'Choose where to retreat'
 * should open the map instead of selectable buttons"* — applied to a decision the engine itself
 * shapes the same way, a destination pick, not a unit pick per `CombatChoiceOverlay.tsx`'s own H16).
 * This file is the board itself: one flat, translucent, clickable disc over every area the server is
 * currently offering as a withdrawal destination, drawn only while the pick is armed, gone the
 * instant it ends.
 *
 * ```
 *  [Withdraw the cloaked unit]       hud/combat/CombatCloakWithdrawalPrompt.tsx
 *    → liveGestures.beginCloakWithdrawalPick()   ARMS the pick; the viewport HIDES (never closes)
 *    → THIS FILE                                 highlights every offered area, waits for a click
 *    → liveGestures.submitCloakWithdrawalClick(planet, area)
 *        → the server's own `WithdrawCloakedUnit` for that area, submitted DIRECTLY — no chooser,
 *          no picker: unlike `Retreat`, there is no WHICH-UNITS step and no route dimension, so a
 *          click is always the whole answer (`commandBridge.ts`'s own section header)
 * ```
 *
 * ## Reused, not invented
 *
 * Three reuses, the same three `RetreatDestinationMarkers.tsx`'s own header names:
 *
 *  - **The candidate selection** is `commandBridge.cloakWithdrawalDestinationCandidates`, via
 *    `liveGestures.combatAcceptsCloakWithdrawalDestination`/`submitCloakWithdrawalClick`. Nothing
 *    here reads `legal` directly — `scene/**` may not import `sc-console/core`
 *    (`live/importBoundary.test.ts` rule 2) — so this file asks `liveGestures` a boolean and hands
 *    back a `(planetId, areaIndex)` pair, exactly as the retreat markers do.
 *  - **The per-area component shape** is `RetreatDestinationItem`'s own: one child component per area
 *    so each area's hook call has a stable component instance, and `null` — not an empty `<group>` —
 *    when that area has nothing to show, so an ordinary frame adds ZERO nodes to `Planet.tsx`'s
 *    render.
 *  - **The mount** is `RetreatDestinationMarkers`'s: one more line in `Planet.tsx`, beside it, sharing
 *    the `areas` centroids that file already computes once.
 *
 * ## Why a distinct Y-lift from `RETREAT_DESTINATION_Y`, even though the two never render together
 *
 * A `SkirmishResolution` (Step 7, this file) and a `Retreat` (Step 9, `RetreatDestinationMarkers`)
 * never coexist (`state/combatTypes.ts`'s own header states why), so the two decals could safely
 * share one Y-plane and never actually overlap in practice. A SEPARATE constant is kept anyway
 * (still derived off `TOKEN_Y`, never a hand-copied literal) so this file has no runtime coupling to
 * `RetreatDestinationMarkers.tsx`'s own internals — the two modules independently derive the same
 * kind of number rather than one importing the other's constant, matching the standing
 * "duplicated rather than shared" discipline this feature area already uses
 * (`commandBridge.ts`'s `matchRetreatDestinations` reproducing its own collapse key rather than
 * sharing it, this file's own sibling task).
 *
 * ## H-N1: this click must not ALSO place an order, or arm click-to-focus
 *
 * Identical hazard, identical fix, to `RetreatDestinationMarkers.tsx`'s own H-N1 section: both
 * `onPointerDown` and `onClick` stop propagation, `onClick` as its FIRST statement, and the disc sits
 * above the area ring's own plane so the ray reaches it first.
 *
 * ## Spectators, and mock mode
 *
 * Neither needs a gate here, for the same reason `RetreatDestinationMarkers.tsx` needs none: nothing
 * renders unless a pick is ARMED, arming happens in exactly one place
 * (`CombatCloakWithdrawalPrompt`'s button, already `isSpectator`-gated and live-only), and
 * `cloakWithdrawalPickActive()` is `false` in mock mode unconditionally because
 * `combatCloakWithdrawalDestinations()` is.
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

/** The decal's plane. See this file's header for why it is a SEPARATE constant from
 *  `RETREAT_DESTINATION_Y` even though the two decisions never render at once. Derived from
 *  `TOKEN_Y`, never a hand-copied literal, so a future retune of the token plane carries this with
 *  it — the same small, deliberate lift `RETREAT_DESTINATION_Y` uses, so the ray reaches this disc
 *  first and H-N1's `stopPropagation` has something to stop. */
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
