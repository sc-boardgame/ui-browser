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
 * Visual treatment mirrors `tokens/PendingUnitTokens.tsx`'s "never reads as confirmed board state"
 * pulsing opacity for units. The transport gets a plain emissive lift (the real coin model, no
 * opacity animation) — `RouteMarkerToken`'s material has no `transparent`/`opacity` knob, and doc
 * 05's acceptance list doesn't ask for a token feedback on the transport specifically (only "can
 * only be dropped on a connected route"), so this stays intentionally simpler here.
 */
import { useMemo, useRef } from 'react'
import type { Group, Mesh, MeshStandardMaterial } from 'three'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useStartingForcesStore } from '../../state/startingForcesStore'
import { useBasePlanetUiId, useStartingForcesRoster } from '../../live/liveReact'
import { DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../sceneConstants'
import { clusterOffsets } from './tokens/clusterLayout'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelFor } from './tokens/unitModelFor'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import { leaderSlugFromHeroArt } from '../../state/factions'

const PENDING_OPACITY = 0.55
const PENDING_PULSE_MIN = 0.15
const PENDING_PULSE_MAX = 0.65
const PENDING_PULSE_SPEED = 4.5
/** World-unit spacing between multiple provisional units sharing one area — mirrors
 *  `RouteMarkers.tsx`'s own `TRANSPORT_SPREAD_SPACING` use of `clusterOffsets` at a similar scale. */
const CLUSTER_SPACING = 0.9

/** One provisional unit token — the `tokens/PendingUnitTokens.tsx` pulse, reused verbatim (kept
 *  local rather than shared: that file's own pulse is keyed to `placementStore.pending`'s
 *  different lifecycle, and doc 05's O5 decision is explicitly NOT to share that store's shape). */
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
  const ref = useRef<Group>(null)
  const prepared = useRef(false)

  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const t = 0.5 * (1 + Math.sin(clock.elapsedTime * PENDING_PULSE_SPEED))
    const pulse = PENDING_PULSE_MIN + (PENDING_PULSE_MAX - PENDING_PULSE_MIN) * t
    g.traverse((o) => {
      const material = (o as Mesh).material as MeshStandardMaterial | undefined
      if (!material || material.emissiveIntensity === undefined) return
      if (!prepared.current) {
        material.transparent = true
        material.depthWrite = false
        material.needsUpdate = true
      }
      material.opacity = PENDING_OPACITY
      material.emissiveIntensity = pulse
    })
    prepared.current = true
  })

  const { url, scale } = unitModelFor(unitDefId, race)
  return (
    <UnitModel
      ref={ref}
      modelUrl={url}
      color={color}
      scale={scale}
      emissive={DROP_HIGHLIGHT_COLOR}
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

  const transportAnchor = transportUiRoute ? dropTargets[transportUiRoute]?.worldAnchor : undefined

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
      {transportAnchor && (
        <group position={[transportAnchor.x, TOKEN_Y, transportAnchor.z]}>
          <RouteMarkerToken
            leaderSlug={leaderSlugFromHeroArt(players.find((p) => p.id === localPlayerId)?.heroArt)}
            emissive={DROP_HIGHLIGHT_COLOR}
            emissiveIntensity={0.35}
          />
        </group>
      )}
    </group>
  )
}
