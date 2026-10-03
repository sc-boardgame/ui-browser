/**
 * StartingForcesLayer — the provisional board tokens for an in-progress `PlaceStartingForces`
 * composition (Iteration 7, Stream C, doc 05 §1/§3). Mounted ONCE at the map root (`Scene.tsx`,
 * alongside `BuildPlacementLayer` — the same "one layer, not one component per planet" shape),
 * NOT inside `<Planet>` (unlike `PendingUnitTokens`) — see `startingForcesStore.ts`'s header
 * "Provisional board tokens — open item O5" section for why: there is no per-drop world ground hit
 * to convert into a planet-local frame here, because a starting-forces drop always snaps to an
 * AREA (never a free point within one), so this layer resolves each token's world position from
 * the already-registered `DropTarget.worldAnchor` — the SAME anchor `AreaMarkers`/`RouteMarkers`
 * computed for their own rings — via `useUiStore.getState().dropTargets`, read directly (no
 * per-target subscription needed; `dropTargets` only grows/shrinks on mount/unmount of the map,
 * which has already happened by the time a Setup step with a base planet is reachable).
 *
 * Fully DERIVED, no separate "pending" list: `startingForcesStore`'s own `draft`+`placed` already
 * say everything ("which roster indexes are down, and in which area" / "is the transport route
 * chosen, and which one") — this component reads those two fields directly every render, plus
 * `useStartingForcesRoster()` for the `rosterIndex → unitDefId` lookup the store itself doesn't
 * carry (`startingForcesStore.ts` is deliberately just the command + placement bookkeeping, not a
 * roster cache).
 *
 * Visual treatment WAS a straight copy of `tokens/PendingUnitTokens.tsx`'s "never reads as
 * confirmed board state" pulsing-emissive/reduced-opacity look. **Deliberately diverged (defect
 * fix, real-play report): a starting-forces token is a different kind of provisional than a
 * `PendingUnitToken`.** `PendingUnitToken` is a one-RTT in-flight ghost for a command already
 * SUBMITTED — it exists for at most the round trip to the server, so a low, pulsing opacity
 * (`PENDING_OPACITY = 0.55`, pulsing between 0.15 and 0.65) reads fine as "still resolving." A
 * starting-forces token is the OPPOSITE: a COMMITTED LOCAL ASSIGNMENT the player is actively
 * composing, on the board for as long as it takes them to place their whole roster — it needs to
 * read as *present but not yet confirmed*, not as barely-there. Reported from real play as "TOO
 * transparent, barely visible" — the real culprit wasn't the 0.55 base so much as the fact that
 * NOTHING here held steady: even though this component's own `material.opacity` was already
 * pinned at the constant 0.55 (never itself pulsed, unlike this doc comment used to imply), the
 * EMISSIVE glow riding on top of it pulsed all the way down to 0.15 — and with only a translucent
 * base color and no glow, the model reads as washed into the board underneath it for a real
 * fraction of every cycle. Fixed by (1) raising the base opacity to `PENDING_OPACITY = 0.65` —
 * not a new number: it's `RouteMarkers.tsx`'s own `RouteSnapRing` resting-state opacity, the
 * established "this is real, not yet interacted with" baseline elsewhere on this same map, chosen
 * over inventing a fresh constant — and (2) dropping the pulse entirely for a fixed, modest
 * emissive lift instead (`PENDING_EMISSIVE_INTENSITY`, reusing the OLD pulse ceiling's value
 * rather than a new one) — a composing-in-progress token should hold steady, not flicker. Kept
 * translucent (not opaque) so it stays visually distinct from a real, placed unit token (fully
 * opaque, no emissive — see `tokens/UnitGroupTokens.tsx`), and kept below the transport's own
 * fixed emissive lift immediately below (a plain, non-flickering glow — no opacity knob on that
 * material either).
 */
import { useMemo } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useStartingForcesStore } from '../../state/startingForcesStore'
import { useLiveStore } from '../../live/liveStore'
import { transportGhostUiRoutes } from './transportGhost'
import { useBasePlanetUiId, useStartingForcesRoster } from '../../live/liveReact'
import { DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../sceneConstants'
import { clusterOffsets } from './tokens/clusterLayout'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelFor } from './tokens/unitModelFor'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import { leaderSlugFromHeroArt } from '../../state/factions'

/** [Defect fix] Raised from 0.55 (the `PendingUnitToken` in-flight-ghost ceiling) to 0.65 — reused
 *  verbatim from `RouteMarkers.tsx`'s `RouteSnapRing` resting opacity, not invented, since a
 *  committed local composition needs to sit ABOVE that ceiling to read as "clearly visible," per
 *  this file's header. */
const PENDING_OPACITY = 0.65
/** [Defect fix] A fixed emissive lift, not a pulse — the OLD pulse's own ceiling value, reused
 *  rather than inventing a new one, so the token still reads as "not a plain placed unit" without
 *  ever dipping toward invisible. See this file's header for why the pulse was removed. */
const PENDING_EMISSIVE_INTENSITY = 0.65
/** World-unit spacing between multiple provisional units sharing one area — mirrors
 *  `RouteMarkers.tsx`'s own `TRANSPORT_SPREAD_SPACING` use of `clusterOffsets` at a similar scale. */
const CLUSTER_SPACING = 0.9

/** One provisional unit token — a fixed (non-pulsing) reduced opacity + emissive lift, so it never
 *  reads as confirmed board state while still holding steady rather than flickering toward
 *  invisible (see this file's header for why this diverges from `tokens/PendingUnitTokens.tsx`'s
 *  per-frame pulse — kept local rather than shared regardless, since that file's lifecycle is
 *  `placementStore.pending`'s, not this store's, and doc 05's O5 decision is explicitly NOT to
 *  share that store's shape). Plain declarative props, no `ref`/`useFrame`/material traversal at
 *  all — `UnitModel` already accepts `opacity`/`emissiveIntensity` directly (its own doc comment:
 *  "every existing caller [of a reduced opacity] is unaffected" by defaulting to 1/opaque), so a
 *  FIXED value needs none of `PendingUnitTokens.tsx`'s imperative material-mutation machinery,
 *  which exists there only because ITS value changes every frame. */
function ProvisionalUnitToken({
  unitDefId,
  color,
  race,
  position,
}: {
  unitDefId: string
  color: string
  race: Parameters<typeof unitModelFor>[1]
  position: [number, number, number]
}) {
  const { url, scale } = unitModelFor(unitDefId, race)
  return (
    <UnitModel
      modelUrl={url}
      color={color}
      scale={scale}
      emissive={DROP_HIGHLIGHT_COLOR}
      emissiveIntensity={PENDING_EMISSIVE_INTENSITY}
      opacity={PENDING_OPACITY}
      position={position}
    />
  )
}

export function StartingForcesLayer() {
  const draft = useStartingForcesStore((s) => s.draft)
  const placed = useStartingForcesStore((s) => s.placed)
  const transportUiRoute = useStartingForcesStore((s) => s.transportUiRoute)
  const basePlanetUiId = useBasePlanetUiId()
  const roster = useStartingForcesRoster()
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const dropTargets = useUiStore((s) => s.dropTargets)
  const routeIdByUiRoute = useLiveStore((s) => s.index?.routeIdByUiRoute)

  const visuals = useMemo(() => makeOwnerVisuals(players), [players])

  if (!draft || !basePlanetUiId || !localPlayerId) return null
  const mine = visuals(localPlayerId)
  const labelByIndex = new Map(roster.map((r) => [r.rosterIndex, r.unitDefId]))

  // Group placed roster indexes by their assigned area, so several units sharing one area spread
  // out via the SAME pip layout `RouteMarkers.tsx`'s transport spread uses — one area anchor,
  // several offsets, deterministic and order-stable (sorted by rosterIndex).
  const byArea = new Map<number, number[]>()
  for (const rosterIndex of [...placed].sort((a, b) => a - b)) {
    const areaIndex = draft.unitAreaIndexes[rosterIndex]
    if (areaIndex === undefined) continue
    const list = byArea.get(areaIndex)
    if (list) list.push(rosterIndex)
    else byArea.set(areaIndex, [rosterIndex])
  }

  const unitTokens: { rosterIndex: number; unitDefId: string; position: [number, number, number] }[] = []
  for (const [areaIndex, rosterIndexes] of byArea) {
    const anchor = dropTargets[`${basePlanetUiId}#area${areaIndex}`]?.worldAnchor
    if (!anchor) continue // area target not registered yet (map still mounting) — skip, never guess
    const offsets = clusterOffsets(rosterIndexes.length, CLUSTER_SPACING)
    rosterIndexes.forEach((rosterIndex, i) => {
      const unitDefId = labelByIndex.get(rosterIndex)
      if (!unitDefId) return
      const offset = offsets[i] ?? { x: 0, z: 0 }
      unitTokens.push({
        rosterIndex,
        unitDefId,
        position: [anchor.x + offset.x, TOKEN_Y, anchor.z + offset.z],
      })
    })
  }

  const transportAnchors = (transportUiRoute ? transportGhostUiRoutes(transportUiRoute, routeIdByUiRoute) : [])
    .map((ui) => ({ ui, anchor: dropTargets[ui]?.worldAnchor }))
    .filter((t): t is { ui: string; anchor: NonNullable<typeof t.anchor> } => t.anchor !== undefined)
  const leaderSlug = leaderSlugFromHeroArt(players.find((p) => p.id === localPlayerId)?.heroArt)

  return (
    <group>
      {unitTokens.map((t) => (
        <ProvisionalUnitToken
          key={t.rosterIndex}
          unitDefId={t.unitDefId}
          color={mine.color}
          race={mine.race}
          position={t.position}
        />
      ))}
      {transportAnchors.map(({ ui, anchor }) => (
        <group key={ui} position={[anchor.x, TOKEN_Y, anchor.z]}>
          <RouteMarkerToken leaderSlug={leaderSlug} emissive={DROP_HIGHLIGHT_COLOR} emissiveIntensity={0.35} />
        </group>
      ))}
    </group>
  )
}
