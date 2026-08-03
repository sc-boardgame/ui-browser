/**
 * RetreatDestinationMarkers — the map half of "choose where to retreat" (Iteration 10, R.2), whose
 * CLICK this task simplifies further — see the CORRECTION below.
 *
 * The maintainer's ask, in full: *"'Choose where to retreat' should open the map instead of
 * selectable buttons."* This is the map. One flat, translucent, clickable disc over every area the
 * server is currently offering the retreat to, drawn only while a destination pick is running, and
 * gone the instant the pick ends.
 *
 * ```
 *  [Choose where to retreat]         hud/combat/CombatRetreatPrompt.tsx
 *    → liveGestures.beginRetreatDestinationPick()   ARMS the pick; the viewport HIDES (never closes)
 *    → THIS FILE                                    highlights every offered area, waits for a click
 *    → liveGestures.submitRetreatClick(planet, area)
 *        → exactly one raw candidate for this destination ⇒ submitted DIRECTLY — no chooser, no
 *          picker (this task; see that function's own header for the full derivation)
 *        → otherwise ⇒ `submitRetreatDestination` (R.2, unchanged): submitCombatCandidates,
 *          1 ⇒ submitAndReport's `Retreat` interception, >1 ⇒ the shipped CommandChooser
 *        → live/hud/RetreatPicker.tsx                ⭐ THE SHIPPED PICKER, REUSED — not touched
 * ```
 *
 * ## ⚠⚠⚠ CORRECTION (this task) — the click is now sufficient ON ITS OWN, when it can be
 *
 * The maintainer's verdict on R.2 as shipped: *"clicking the area where to retreat all units to —
 * however … clicking that area should be enough — the units should automatically be moved to that
 * area then."* Before this task, EVERY click here still landed in `RetreatPicker` for a second,
 * WHICH-UNITS step. `liveGestures.submitRetreatClick`'s own header carries the full derivation
 * (re-measured against `LegalCommandGenerator.legalRetreats:1538-1587`): when the retreat is a
 * `BTL-BG-290` full mandatory one, `combinations(ownUnits, requiredCount)` has exactly one member,
 * so the click already names every retreating unit and is submitted verbatim. When it is a
 * `BTL-BG-260` excess-only retreat, more than one same-size unit combination can survive — a real
 * choice with no "largest" candidate to prefer — and THAT case still reaches `RetreatPicker`,
 * unchanged, exactly as before this task. This file's own click handler did not have to change at
 * all: it already handed the destination to `liveGestures` and let that layer decide what to do
 * with it, which is exactly what makes this a one-line swap (`submitRetreatDestination` →
 * `submitRetreatClick`) rather than a rewrite.
 *
 * ## Reused, not invented
 *
 * Three separate reuses, each of an existing shape rather than a new one:
 *
 *  - **The candidate selection** is `commandBridge.matchRetreatDrop` (via `submitRetreatDestination`)
 *    and, new for this task, `commandBridge.retreatDestinationCandidates` (via `submitRetreatClick`)
 *    — both the SAME predicate, called with no dragged unit (the Iteration 6 matcher's own
 *    documented degrade) and with the battle's planet as the source. See `liveGestures.ts`'s own
 *    section headers for why that is exact rather than approximate. Nothing here reads `legal`, and
 *    nothing here can: `scene/**` may not import `sc-console/core` (`live/importBoundary.test.ts`
 *    rule 2), so this file asks `liveGestures` a boolean and hands it back a `(planetId, areaIndex)`
 *    pair. The command that reaches the wire is an element of `legal` by identity, all the way down.
 *  - **The per-area component shape** is `AreaMarkers.tsx`'s `AreaDropTarget` / `BattleAreaMarker`'s
 *    `BattleAreaMarkerItem`: one child component per area so each area's hook call has a stable
 *    component instance, and `null` — not an empty `<group>` — when that area has nothing to show,
 *    so an ordinary frame adds ZERO nodes to `Planet.tsx`'s render.
 *  - **The mount** is `BattleAreaMarker`'s: one line in `Planet.tsx`, beside the existing
 *    `<AreaMarkers …/>`/`<BattleAreaMarker …/>` calls, sharing the `areas` centroids that file
 *    already computes once.
 *
 * ## ⚠ H-N1: this click must not ALSO place an order, or arm click-to-focus
 *
 * The map's click targets share one raycast column inside `<Planet>`'s group: this disc, the area
 * ring's own `onClick` (`AreaMarkers.tsx` — a live-mode `PlaceOrder`/Setup `PlaceBase` submit) and
 * `Planet.tsx`'s ancestor pointerdown/pointerup travel-distance click-to-focus gesture. R3F
 * dispatches to every hit unless a handler stops propagation, so — exactly as
 * `BattleAreaMarker.tsx` does, and for exactly the same reason — **both** `onPointerDown` and
 * `onClick` stop propagation, and `onClick` stops it as its FIRST statement, before doing anything
 * else. `RetreatDestinationMarkers.test.tsx` spies both, and asserts `handleSetupAreaClick` is
 * never called.
 *
 * The disc also sits ABOVE the area ring's plane (`RETREAT_DESTINATION_Y` vs. `TOKEN_Y - 0.02`), so
 * a ray from the camera reaches it first and the stop actually has something to stop. That height
 * is a small, deliberate lift, NOT `BATTLE_MARKER_Y`: this is a floor decal the player aims at, not
 * a floating icon, and it must not collide with the spinning battle marker's own hit proxy.
 *
 * ## Why it is a big filled disc and not a ring
 *
 * `battleMarkerGeometry.ts`'s second maintainer pass records the lesson directly — *"make the
 * general area clickable … not just exactly the asset (it's hard to click)"* — and answers it with
 * a deliberately oversized invisible hit proxy. Same lesson, applied at the point of design instead
 * of as a patch: the target is a solid circle noticeably wider than the anchor ring it covers, so
 * "click the area" means clicking anywhere near its middle. It is translucent (`opacity` well under
 * 1, `depthWrite: false`) so the printed area art, the units standing on it and the anchor ring
 * underneath all stay readable — a retreat destination is chosen by looking at what is already
 * there.
 *
 * ## Spectators, and mock mode
 *
 * Neither needs a gate here, and adding one would be the derivation this layer exists to avoid.
 * Nothing renders unless a pick is ARMED, arming happens in exactly one place
 * (`CombatRetreatPrompt`'s button, which is already `isSpectator`-gated and live-only), and
 * `retreatDestinationPickActive()` is `false` in mock mode unconditionally because
 * `combatRetreatDestinations()` is. A spectator, a mock board and an ordinary live frame all render
 * byte-identically to before this file existed.
 */
import { useState, useSyncExternalStore } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../engine/types'
import { AREA_ANCHOR_RADIUS, DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../sceneConstants'
import type { AreaSnap } from './areas'
import {
  combatAcceptsRetreatDestination,
  retreatDestinationPickActive,
  submitRetreatClick,
  subscribeRetreatDestinationPick,
} from '../../live/liveGestures'
import { useLiveLegalSeq } from '../../live/liveReact'

/** The decal's plane — a small, deliberate lift above the area ring (`TOKEN_Y - 0.02`,
 *  `AreaMarkers.tsx`) so the ray reaches this disc FIRST and H-N1's `stopPropagation` has something
 *  to stop. DERIVED from `TOKEN_Y`, never a hand-copied literal, so a future retune of the token
 *  plane carries this with it. Nowhere near `BATTLE_MARKER_Y` (`DRAG_LIFT_Y + 0.4`, ~1.6) — this is
 *  a floor decal, not a floating icon, and must not share a plane with the battle marker's hit
 *  proxy. */
export const RETREAT_DESTINATION_Y = TOKEN_Y + 0.06

/** Radius of the clickable decal — deliberately WIDER than `AREA_ANCHOR_RADIUS` (the anchor ring it
 *  covers), for the forgiving-target reason in this file's header. Expressed as a multiple of the
 *  ring's own radius, so it scales with the board like every other size in `scene/**`. */
export const RETREAT_DESTINATION_RADIUS = AREA_ANCHOR_RADIUS * 1.7

/** Is a destination pick running? A `useSyncExternalStore` pair over `liveGestures`' module-scope
 *  flag (`useCombatReseedEpoch`'s own shape, one layer over — the flag has to be readable from both
 *  `hud/combat/**` and here, which is what makes `live/**` its home). `useLiveLegalSeq()` is the
 *  SECOND trigger and is load-bearing, not decorative: the snapshot is `armed AND legal still
 *  offers a retreat`, and the half that changes without a `notifyRetreatPick()` is the legal cache
 *  — the reseed that concludes the battle empties it, and this is what makes the highlight vanish
 *  with the offer instead of lingering over a finished battle. */
function useRetreatDestinationPick(): boolean {
  useLiveLegalSeq()
  return useSyncExternalStore(
    subscribeRetreatDestinationPick,
    retreatDestinationPickActive,
    retreatDestinationPickActive,
  )
}

/** One area's destination decal, or nothing at all. A separate component for the same reason
 *  `AreaDropTarget`/`BattleAreaMarkerItem` are: a stable component instance per area for the hook
 *  call above (see this file's header). */
function RetreatDestinationItem({ planetId, area }: { planetId: PlanetId; area: AreaSnap }) {
  const picking = useRetreatDestinationPick()
  const [hovered, setHovered] = useState(false)

  // Both halves, in this order: no pick running ⇒ never ask the bridge anything; pick running ⇒ the
  // server's own answer for THIS area. No DOM at all when the answer is no — see the header.
  const offered = picking && combatAcceptsRetreatDestination(planetId, area.index)
  if (!offered) return null

  // H-N1, unconditional. Stops `Planet.tsx`'s ancestor pointerdown/pointerup click-to-focus
  // gesture from ever arming off a press on this decal.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
  }

  const onClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation() // H-N1 — FIRST statement: never reach the area ring's PlaceOrder onClick.
    submitRetreatClick(planetId, area.index)
  }

  return (
    <mesh
      position={[area.local.x, RETREAT_DESTINATION_Y, area.local.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <circleGeometry args={[RETREAT_DESTINATION_RADIUS, 40]} />
      {/* The same `DROP_HIGHLIGHT_COLOR` every other legal-destination affordance on this board
          uses (`AreaMarkers.tsx`'s four drop highlights) — a retreat destination is one more of
          them, so it gets the palette's existing "you may put something here" colour rather than a
          fifth one. Hover only lifts the opacity, never the colour: the same contract
          `BattleMarkerToken` states for its own hover. */}
      <meshBasicMaterial
        color={DROP_HIGHLIGHT_COLOR}
        transparent
        opacity={hovered ? 0.62 : 0.34}
        depthWrite={false}
      />
    </mesh>
  )
}

export function RetreatDestinationMarkers({
  planetId,
  areas,
}: {
  planetId: PlanetId
  areas: AreaSnap[]
}) {
  return (
    <>
      {areas.map((area) => (
        <RetreatDestinationItem key={area.index} planetId={planetId} area={area} />
      ))}
    </>
  )
}
