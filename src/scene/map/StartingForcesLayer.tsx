/**
 * StartingForcesLayer — the provisional board tokens for an in-progress `PlaceStartingForces`
 * composition.
 *
 * Visual treatment WAS a straight copy of `tokens/PendingUnitTokens.tsx`'s "never reads as
 * confirmed board state" pulsing-emissive/reduced-opacity look.
 */
import { useEffect, useMemo } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useStartingForcesStore } from '../../state/startingForcesStore'
import { useLiveStore } from '../../live/liveStore'
import { transportGhostUiRoutes } from './transportGhost'
import { useBasePlanetUiId, useSetupFrame, useStartingForcesRoster } from '../../live/liveReact'
import { gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../sceneConstants'
import { clusterOffsets } from './tokens/clusterLayout'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelFor } from './tokens/unitModelFor'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import { leaderSlugFromHeroArt } from '../../state/factions'

/**
 * Raised from 0.55 (the `PendingUnitToken` in-flight-ghost ceiling) to 0.65 — reused verbatim
 * from `RouteMarkers.tsx`'s `RouteSnapRing` resting opacity, not invented, since a committed
 * local composition needs to sit ABOVE that ceiling to read as "clearly visible," per this
 * file's header.
 */
const PENDING_OPACITY = 0.65
/**
 * A fixed emissive lift, not a pulse — the OLD pulse's own ceiling value, reused rather than
 * inventing a new one, so the token still reads as "not a plain placed unit" without ever
 * dipping toward invisible.
 */
const PENDING_EMISSIVE_INTENSITY = 0.65
/** A scenario puts a player's pieces on several planets, one after the other: the camera goes along. */
function useCameraOnScenarioPlanet() {
  const frame = useSetupFrame()
  const inScenario = frame?.scenarioForce != null
  const placingBase = frame?.pendingBaseDecisionForMe
  const planetId = useBasePlanetUiId()
  const pos = useGameStore((s) => s.planets.find((p) => p.id === planetId)?.pos)
  const x = inScenario ? pos?.x : undefined
  const z = inScenario ? pos?.z : undefined
  useEffect(() => {
    if (x === undefined || z === undefined) return
    // The tray with the pieces has to be laid out first: the camera looks at what it leaves free.
    const timer = setTimeout(() => useUiStore.getState().setFocusTarget(gridToWorld(x, z)), 100)
    return () => clearTimeout(timer)
  }, [x, z, placingBase])
}

/** World-unit spacing between multiple provisional units sharing one area — mirrors
 *  `RouteMarkers.tsx`'s own `TRANSPORT_SPREAD_SPACING` use of `clusterOffsets` at a similar scale. */
const CLUSTER_SPACING = 0.9

/**
 * One provisional unit token — a fixed (non-pulsing) reduced opacity + emissive lift, so it
 * never reads as confirmed board state while still holding steady rather than flickering toward
 * invisible.
 */
function ProvisionalUnitToken({
  unitDefId,
  color,
  race,
  heroTokenArt,
  position,
}: {
  unitDefId: string
  color: string
  race: Parameters<typeof unitModelFor>[1]
  heroTokenArt: string | undefined
  position: [number, number, number]
}) {
  const { url, scale, ring } = unitModelFor(unitDefId, race)
  return (
    <UnitModel
      modelUrl={url}
      ring={ring}
      color={color}
      scale={scale}
      emissive={DROP_HIGHLIGHT_COLOR}
      emissiveIntensity={PENDING_EMISSIVE_INTENSITY}
      opacity={PENDING_OPACITY}
      heroTokenArt={heroTokenArt}
      position={position}
    />
  )
}

export function StartingForcesLayer() {
  useCameraOnScenarioPlanet()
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

  const unitTokens: {
    rosterIndex: number
    unitDefId: string
    position: [number, number, number]
  }[] = []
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

  const transportAnchors = (
    transportUiRoute ? transportGhostUiRoutes(transportUiRoute, routeIdByUiRoute) : []
  )
    .map((ui) => ({ ui, anchor: dropTargets[ui]?.worldAnchor }))
    .filter(
      (t): t is { ui: string; anchor: NonNullable<typeof t.anchor> } => t.anchor !== undefined,
    )
  const leaderSlug = leaderSlugFromHeroArt(players.find((p) => p.id === localPlayerId)?.heroArt)

  return (
    <group>
      {unitTokens.map((t) => (
        <ProvisionalUnitToken
          key={t.rosterIndex}
          unitDefId={t.unitDefId}
          color={mine.color}
          race={mine.race}
          heroTokenArt={roster[t.rosterIndex]?.hero ? mine.heroTokenArt : undefined}
          position={t.position}
        />
      ))}
      {transportAnchors.map(({ ui, anchor }) => (
        <group key={ui} position={[anchor.x, TOKEN_Y, anchor.z]}>
          <RouteMarkerToken
            leaderSlug={leaderSlug}
            emissive={DROP_HIGHLIGHT_COLOR}
            emissiveIntensity={0.35}
          />
        </group>
      ))}
    </group>
  )
}
