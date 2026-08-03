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
 * logic. `onPointerDown` stops UNCONDITIONALLY, in both live and mock mode. `onClick` is also
 * unconditional as of MK.6 (see "H-N2 → MK.6" below) and stops propagation as its first line, before
 * doing anything else — the same double-stop shape `RouteMarkers.tsx:185-202`'s marker `<group>`
 * already uses, reused here for a new reason (the area ring's `PlaceOrder` click, not `RouteMarkers`'
 * own drag gesture).
 *
 * ── H-N2 → MK.6: the honesty split, now closed ──────────────────────────────────────────────────
 * MK.5 shipped `onClick = undefined` in live mode, because at that time a live click could only
 * have opened the hand-authored `EXAMPLE_BATTLE` fixture — a battle that is NOT the one the marker
 * is standing over (doc 03 §8). **That dependency has since landed**: `useCombatLifecycle`
 * (`live/liveReact.ts`, A.4/E.1) is mounted unconditionally in `CombatViewport` — which is itself
 * mounted unconditionally in `HudOverlay` — so it runs on every accepted frame regardless of whether
 * the viewport is open, and reseeds `combatStore` from `projectBattle(wireView, catalog)` every time
 * (doc 03 §8 point 3, `useCombatLifecycle`'s own header: *"reseeds on every accepted frame, not only
 * the transition"*). By the time this marker's `useBattleAreaMarker` live branch is `true` (i.e. a
 * real `BattleFrame` sits at the top of `wireView`'s stack), `combatStore` already holds THAT
 * battle's real, truthful contents — not a fixture, and not something this file has to seed itself.
 *
 * **So what is the live click actually FOR, if the lifecycle already opens the viewport on arrival?**
 * Checked against the code, not assumed: `useCombatLifecycle`'s `useEffect` deps are
 * `[live, wireView, catalog]` — it only re-runs when `wireView`'s IDENTITY changes, i.e. once per
 * accepted frame. If the player presses Escape / the viewport's back button while the SAME battle
 * frame is still current, `combatStore.close()` runs (leaving `planetId`/`areaIndex`/everything else
 * untouched, `combatStore.ts:154-158`, same as mock mode) but `wireView` has not changed — so the
 * effect does not re-run, and the viewport stays closed until the NEXT frame lands. The marker,
 * however, is still visible the whole time (`useBattleAreaMarker`'s live branch reads presence off
 * the still-current `wireView`, independent of `combatStore.open`). **Reopening a manually-dismissed
 * viewport for a still-live battle is the one genuine job left for this click** — the lifecycle does
 * not do it, and nothing else does either.
 *
 * ── the live click: reuse, not a new writer (doc 03 §8/§9, H9) ─────────────────────────────────
 * Because `combatStore` is already truthfully seeded by the observer, the live click needs NO new
 * logic beyond mock mode's own: `useCombatStore.setState({ open: true })`, the exact same call
 * `TopBar.tsx:83` and the mock branch below already make. It never constructs a `CombatState`, never
 * calls `openCombat` itself, and never imports `EXAMPLE_BATTLE` — the observer (`useCombatLifecycle`)
 * remains the sole writer of battle CONTENT (H9); this click only ever flips `open`. `onClick` is
 * therefore unconditional now — mock and live do the identical thing, for different (but both
 * honest) reasons: mock mode reopens the maintainer's own debug fixture; live mode reopens the
 * lifecycle's own last truthful seed.
 */
import { useState } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId } from '../../engine/types'
import { useBattleAreaMarker } from '../../live/liveReact'
import { useCombatStore } from '../../state/combatStore'
import type { AreaSnap } from './areas'
import { battleMarkerPosition, BATTLE_MARKER_Y } from './tokens/battleMarkerGeometry'
import { BattleMarkerToken } from './tokens/BattleMarkerToken'

/** One area's marker, or nothing. A separate component (not an inline map body) so
 *  `useBattleAreaMarker`'s hook call has a stable per-area component instance — the same reason
 *  `AreaMarkers.tsx` factors its own per-area body into `AreaDropTarget`. */
function BattleAreaMarkerItem({ planetId, area }: { planetId: PlanetId; area: AreaSnap }) {
  const active = useBattleAreaMarker(planetId, area.index)
  const [hovered, setHovered] = useState(false)

  // See file header, "why a Fragment, not a wrapping <group>": no battle here -> no DOM at all.
  if (!active) return null

  // H-N1 (unconditional — see file header). Stops Planet.tsx's own ancestor pointerdown/pointerup
  // click-to-focus travel-distance logic from ever arming off a press on this marker.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
  }

  // MK.6: unconditional in both modes now (see file header, "H-N2 → MK.6"). Mock mode reopens the
  // maintainer's own debug fixture; live mode reopens `useCombatLifecycle`'s own last truthful seed
  // — both via the exact same `setState({ open: true })` call TopBar.tsx's own reopen path uses
  // (doc 03 §9), never a fresh `openCombat`/`EXAMPLE_BATTLE` call.
  const onClick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation() // H-N1 — first statement, never let this reach the area ring's onClick beneath it.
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
