/**
 * BattleAreaMarker — MK.5 (`docs/agents/tasks/iteration9/03-battle-marker.md`, the MK.5 row of the
 * file-ownership table and its acceptance line). The composition that makes the battle marker
 * actually appear on the map: iterates a planet's areas, asks `useBattleAreaMarker` (MK.3) per area
 * whether a battle sits there, and renders `<BattleMarkerToken>` (MK.4) for the one that does.
 *
 * Mounted from `Planet.tsx` with ONE line, beside the existing `<AreaMarkers .../>` call — nothing
 * else in that file changes (this milestone's own file-ownership row).
 *
 * ── why a Fragment, not a wrapping <group> ──────────────────────────────────────────────────────
 * The MK.5 acceptance line requires `Planet.tsx` to render **byte-identically** when no battle
 * exists anywhere. A per-area sub-component (`BattleAreaMarkerItem`) returns `null` outright when
 * its own `useBattleAreaMarker` is `false` — no wrapping element, not even an empty `<group>` — so
 * the top-level `BattleAreaMarker` (a bare `<>...</>`) contributes ZERO DOM nodes to `Planet.tsx`'s
 * render whenever nothing is active. An empty `<group>` per area would still add empty tags to the
 * tree and break the byte-identical guarantee even though it's visually inert.
 *
 * ── H-N1: why BOTH onPointerDown and onClick stop propagation ──────────────────────────────────
 * The marker sits at `BATTLE_MARKER_Y` (MK.2), a different height than the area's own
 * click-to-place-order ring (`AreaMarkers.tsx`'s `TOKEN_Y` plane) and than `Planet.tsx`'s own
 * ancestor `<group>` (which owns a pointerdown/pointerup travel-distance click-to-focus gesture,
 * `Planet.tsx:86-99`) — all three share the same raycast column, inside the same `<Planet>` group.
 * Without stopping propagation on BOTH events, a click on the marker could also reach the area
 * ring's own `onClick` (a live-mode `PlaceOrder` submit) or Planet's own ancestor click-to-focus
 * logic. `onPointerDown` stops UNCONDITIONALLY, in both live and mock mode — Planet's own ancestor
 * gesture is live-mode-only in effect but the stop must not depend on that, since a live-mode press
 * on the marker would otherwise still arm it even before this milestone wires any click of its own.
 * `onClick` only exists at all in mock mode (see below), and stops propagation as its first line,
 * before doing anything else — the same double-stop shape `RouteMarkers.tsx:185-202`'s marker
 * `<group>` already uses, reused here for a new reason (the area ring's `PlaceOrder` click, not
 * `RouteMarkers`' own drag gesture).
 *
 * ── H-N2: the honesty split — live mode gets NO click handler at all ───────────────────────────
 * Per doc 03 §8: without iteration9's `A.1 projectBattle` + `E.1`/`E.2` (`useCombatLifecycle`
 * seeding `combatStore` from a real frame), a live-mode click could only ever open the hand-authored
 * `EXAMPLE_BATTLE` fixture — showing a battle that is NOT the one the marker is standing over. The
 * repo's idiom for "not yet interactive" is "no handler at all, not a disabled one"
 * (`CombatCardSlots.tsx`'s card-back hover/lock trigger; **B.4**'s empty-`legal` `onPress`). So
 * `onClick` below is `undefined` in live mode — not a no-op, not a handler that early-returns.
 * `EXAMPLE_BATTLE`/`openCombat` are never imported here. MK.6 amends this file, once its dependency
 * lands, to add the live branch (§8 point 3) — nothing else in this file changes for that.
 *
 * ── mock mode: reuse, not a new store action (doc 03 §9) ────────────────────────────────────────
 * The click calls `useCombatStore.setState({ open: true })` directly — the exact same reopen call
 * `TopBar.tsx:83`'s own second-click path already makes. `close()` only clears `open`
 * (`combatStore.ts:154-158`), so `planetId`/`areaIndex` (and everything else) survive a dismissed
 * viewport — which is exactly why `useBattleAreaMarker`'s mock branch can still say "there is a
 * battle here" after the debug viewport is closed, and why reopening it needs no reseed.
 */
import { useState } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../engine/types'
import { useBattleAreaMarker, useIsLiveMode } from '../../live/liveReact'
import { useCombatStore } from '../../state/combatStore'
import type { AreaSnap } from './areas'
import { battleMarkerPosition, BATTLE_MARKER_Y } from './tokens/battleMarkerGeometry'
import { BattleMarkerToken } from './tokens/BattleMarkerToken'

/** One area's marker, or nothing. A separate component (not an inline map body) so
 *  `useBattleAreaMarker`'s hook call has a stable per-area component instance — the same reason
 *  `AreaMarkers.tsx` factors its own per-area body into `AreaDropTarget`. */
function BattleAreaMarkerItem({ planetId, area }: { planetId: PlanetId; area: AreaSnap }) {
  const active = useBattleAreaMarker(planetId, area.index)
  const live = useIsLiveMode()
  const [hovered, setHovered] = useState(false)

  // See file header, "why a Fragment, not a wrapping <group>": no battle here -> no DOM at all.
  if (!active) return null

  // H-N1 (unconditional — see file header). Stops Planet.tsx's own ancestor pointerdown/pointerup
  // click-to-focus travel-distance logic from ever arming off a press on this marker.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
  }

  // H-N2: live mode gets no handler at all (see file header). Mock mode reopens the viewport via
  // the same `setState({ open: true })` call TopBar.tsx's own reopen path uses (doc 03 §9).
  const onClick = live
    ? undefined
    : (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation() // H-N1 — never let this reach the area ring's own onClick beneath it.
        useCombatStore.setState({ open: true })
      }

  return (
    <group
      position={battleMarkerPosition(area.local, BATTLE_MARKER_Y)}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <BattleMarkerToken active={active} hovered={hovered} />
    </group>
  )
}

export function BattleAreaMarker({ planetId, areas }: { planetId: PlanetId; areas: AreaSnap[] }) {
  return (
    <>
      {areas.map((area) => (
        <BattleAreaMarkerItem key={area.index} planetId={planetId} area={area} />
      ))}
    </>
  )
}
