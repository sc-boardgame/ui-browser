/**
 * One planet: the World*.obj variant (selected by `directions`) with the planet marker textured
 * onto its top face, plus attachment tokens. The planet's NAME is baked into the JPG art, so
 * there is no client-drawn label — `name` is kept only for the three-object name / cursor
 * affordance.
 *
 * A REAL z-axis route marker render path replaces it: `<ZAxisMarkers>`, driven by the newer
 * `PlanetState.zAxisRouteMarkers` (one entry per genuine z-axis route connector this planet
 * carries, populated only for actual `ZAxisRoute`s — never for a merely-dangling stub).
 */
import { Suspense, useMemo, useRef, useState } from 'react'
import { useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { gridToWorld, PLANET_DISC_RADIUS } from '../constants'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../sceneConstants'
import { makeOwnerVisuals } from './ownerColor'
import { areaIndexAt, areaSnappoints, worldToPlanetLocal } from './areas'
import { AreaMarkers } from './AreaMarkers'
import { OrderMarkerStack } from './tokens/OrderSlots'
import { UnitGroupTokens } from './tokens/UnitGroupTokens'
import { PendingUnitTokens } from './tokens/PendingUnitTokens'
import { DebugUnitTokens } from './tokens/DebugUnitTokens'
import { PlanetModel } from './tokens/PlanetModel'
import { ZAxisMarkers } from './tokens/ZAxisMarkers'
import { stubFacesPlanet } from './tokens/zAxisMarkerGeometry'
import { useIsLiveMode } from '../../live/liveReact'
import { TokenMotion } from '../fx/TokenMotion'
import { depletionTokenId, planetTokenId } from '../../live/fx/boardPieces'
import { BaseMarker } from './tokens/BaseMarker'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'
import { DepletionMarker } from './tokens/DepletionMarker'
import { InstallationMarker } from './tokens/InstallationMarker'
import { BoardTokenMarkers } from './tokens/BoardTokenMarkers'
import { installationMarkerArt } from './tokens/installationMarkerAssets'
import { FACTION_COLOR_BY_SLUG } from '../../state/factions'
import { handleBaseClick, handlePlanetClick } from '../../live/liveGestures'
import { handleSacrificeAreaClick } from '../../live/ultimateSacrifice'
import { BattleAreaMarker } from './BattleAreaMarker'
import { CloakWithdrawalDestinationMarkers } from './CloakWithdrawalDestinationMarkers'

/** For markers whose place is set by the group around them. */
const ORIGIN = { x: 0, z: 0 }

export function Planet({
  planet,
  name,
  faceArt,
}: {
  planet: PlanetState
  name: string
  faceArt: string
}) {
  const world = gridToWorld(planet.pos.x, planet.pos.z)

  const players = useGameStore((s) => s.players)
  // [#34] A z-axis marker whose stub points straight at a neighbouring planet is pulled in clear
  // of it, which needs the other planets' grid cells, not just this one's.
  const allPlanets = useGameStore((s) => s.planets)
  const zAxisMarkers = useMemo(
    () =>
      (planet.zAxisRouteMarkers ?? []).map((m) => ({
        ...m,
        facesPlanet: stubFacesPlanet(allPlanets, planet.id, m.direction),
      })),
    [allPlanets, planet.id, planet.zAxisRouteMarkers],
  )
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  // Base marker owner -> leader resolution, per base. Each base's AREA placement is resolved
  // below, once `areas` exists, from its own `areaIndex`.
  const baseLeaderSlugs = useMemo(
    () => planet.bases.map((b) => resolveBaseMarkerLeaderSlug(players, b.ownerId)),
    [players, planet.bases],
  )
  const [hovered, setHovered] = useState(false)
  useCursor(hovered)
  const live = useIsLiveMode()

  const rotationY = planet.rotationY ?? 0
  // Area centroids (planet-local). Shared by the area anchors/drop targets and the units.
  const areas = useMemo(
    () => areaSnappoints(planet.areaCount, PLANET_DISC_RADIUS, planet.layout),
    [planet.areaCount, planet.layout],
  )

  const downAt = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    downAt.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    const d = downAt.current
    downAt.current = null
    if (!d) return
    const travel = Math.hypot(e.clientX - d.x, e.clientY - d.y)
    if (travel <= CLICK_TRAVEL_THRESHOLD_PX) {
      const area = areaIndexAt(
        areas,
        worldToPlanetLocal(e.point, world, rotationY),
        PLANET_DISC_RADIUS,
      )
      if (area !== undefined && handleSacrificeAreaClick(planet.id, area)) return
      // Live + legal PlaceOrders ⇒ a chooser of order types; else no-op (§3.5).
      handlePlanetClick(planet.id, { x: e.clientX, y: e.clientY })
    }
  }

  return (
    <group
      name={name}
      position={[world.x, 0, world.z]}
      rotation={[0, rotationY, 0]}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/*
       * The planet's own body — model variant + top-face texture + neutral sides. Model derived
       * from directions; PlanetMeta.modelOverride is not used by the fixtures — add it in that
       * component later if a specific model is ever pinned.
       */}
      <TokenMotion id={planetTokenId(planet.id)}>
        <PlanetModel directions={planet.directions} faceArt={faceArt} modelUrl={planet.modelUrl} />

        {/* per-area anchors + per-area drop targets */}
        <AreaMarkers planetId={planet.id} areas={areas} world={world} rotationY={rotationY} />
      </TokenMotion>

      {/* the spinning battle marker, one per area with a battle on it */}
      <BattleAreaMarker planetId={planet.id} areas={areas} />

      {/*
       * `<RetreatDestinationMarkers>` stood here — click-to-retreat highlights, armed by the
       * combat viewport's own "Choose where to retreat" button. A click on a highlighted area
       * was a second way to answer a retreat beside the drag, and it is the drag that stays.
       * The unit-drag path onto an area is untouched and is now the only way to retreat.
       */}

      {/* the Step-7 cloak-withdrawal destinations — a DIFFERENT decision with its own independent
          pick flag (see CloakWithdrawalDestinationMarkers.tsx's header for why it never was the
          retreat flag reused — which is also why removing the retreat pick left it alone).
          Renders zero nodes in every other frame, the same guarantee `<BattleAreaMarker>` makes. */}
      <CloakWithdrawalDestinationMarkers planetId={planet.id} areas={areas} />

      {/* real z-axis route markers */}
      {zAxisMarkers.length > 0 && <ZAxisMarkers markers={zAxisMarkers} />}

      {/*
       * base markers — one per base, each snapped to its OWN area centroid, like a unit token
       * (see BaseMarker.tsx / baseMarkerGeometry.ts). `areaIndex ??
       */}
      {planet.bases.map((base, i) => {
        const leaderSlug = baseLeaderSlugs[i]
        if (!leaderSlug) return null
        const at = areas[Math.min(base.areaIndex ?? 0, areas.length - 1)].local
        return (
          // Live-mode-only click → the destroy chooser (a plain click, no drag involved — unlike
          // the unit-token gesture). `e.stopPropagation` so it never also reaches the
          // planet-click `PlaceOrder` handler or the camera pan. The click names THIS base
          // (#32), not just its planet, so the chooser offers the one clicked.
          <group
            key={base.id}
            onClick={
              live
                ? (e: ThreeEvent<PointerEvent>) => {
                    if (
                      handleSacrificeAreaClick(planet.id, base.areaIndex ?? 0) ||
                      handleBaseClick(base.id, {
                        x: e.nativeEvent.clientX,
                        y: e.nativeEvent.clientY,
                      })
                    ) {
                      e.stopPropagation()
                    }
                  }
                : undefined
            }
          >
            <TokenMotion id={base.id} position={[at.x, 0, at.z]}>
              <BaseMarker
                leaderSlug={leaderSlug}
                position={ORIGIN}
                planetId={planet.id}
                baseUiId={base.id}
              />
            </TokenMotion>
          </group>
        )
      })}

      {/* [sc-boardgame/ui-browser#100] Brood War installation tokens — one per installation, on its
          own area's centroid exactly like a base (an area holds one or the other, never both). The
          art is picked by the installation's type and, for the Infested Command Center, its
          owner's leader (`installationMarkerAssets.ts`). Inert — see InstallationMarker.tsx. */}
      {(planet.installations ?? []).map((inst) => {
        const leaderSlug = resolveBaseMarkerLeaderSlug(players, inst.ownerId)
        const at = areas[Math.min(inst.areaIndex, areas.length - 1)].local
        return (
          <TokenMotion key={inst.id} id={inst.id} position={[at.x, 0, at.z]}>
            <InstallationMarker
              art={installationMarkerArt(inst.type, leaderSlug)}
              fallbackColor={FACTION_COLOR_BY_SLUG[leaderSlug]}
              position={ORIGIN}
            />
          </TokenMotion>
        )
      })}

      {/* Brood War board tokens beside the base: Tactical Mastery's special conquest-point tokens and
          the Defend order's guard tokens (BoardTokenMarkers.tsx). Zero nodes on every planet that
          holds neither — every base-game planet. */}
      <BoardTokenMarkers
        conquestPointTokens={planet.conquestPointTokens}
        guardTokens={planet.guardTokens}
        scenarioItems={planet.scenarioItems}
        areas={areas}
      />

      {/*
       * depletion markers — one per AREA whose `PlanetArea.depletion` is present and not
       * 'NONE', placed BESIDE that area's base.
       */}
      {areas.map((a) => {
        const state = planet.areas[a.index]?.depletion
        return state && state !== 'NONE' ? (
          <TokenMotion
            key={`dep-${a.index}`}
            id={depletionTokenId(planet.id, a.index)}
            position={[a.local.x, 0, a.local.z]}
          >
            <DepletionMarker state={state} position={ORIGIN} />
          </TokenMotion>
        ) : null
      })}

      {planet.orderSlots.length > 0 && (
        // By itself, so that loading the order faces never blanks the map.
        <Suspense fallback={null}>
          <OrderMarkerStack
            planetId={planet.id}
            slots={planet.orderSlots}
            directions={planet.directions}
            modelUrl={planet.modelUrl}
          />
        </Suspense>
      )}
      {planet.unitGroups.length > 0 && (
        <UnitGroupTokens planet={planet} areas={areas} ownerVisuals={ownerVisuals} />
      )}
      {/*
       * Provisionally-placed units: a BuildUnit has been submitted for each and its outcome
       * isn't known yet. Rendered here (not in a top-level layer) so the world→planet-local
       * conversion is free — this group already carries the same `world` + `rotationY` the
       * pending entry's raw world ground hit must be inverted against.
       */}
      <PendingUnitTokens
        planetId={planet.id}
        world={world}
        rotationY={rotationY}
        ownerVisuals={ownerVisuals}
      />
      {/* Client-only visual debug overlay (Console panel's Debug tab) — never derived from
          gameStore, rendered as an additional, non-interactive layer on top of real units. */}
      <DebugUnitTokens planetId={planet.id} areas={areas} />
    </group>
  )
}
