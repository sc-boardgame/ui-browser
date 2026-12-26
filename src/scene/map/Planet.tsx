/**
 * One planet: the World*.obj variant (selected by `directions`) with the planet marker
 * textured onto its top face, plus attachment tokens. The planet's NAME is baked into the
 * JPG art (iteration 2), so there is no client-drawn label — `name` is kept only for the
 * three-object name / cursor affordance. Handles planet-click -> order placement (§3.5); the old
 * click-to-focus-camera behavior was removed — it overlapped with click-to-place-order. Camera
 * focus infrastructure (`uiStore.focusTarget`/`CameraRig`) stays in place for other triggers.
 *
 * Iteration 2 (02): the face is subdivided into `areaCount` areas (dividers baked into the
 * art); we render a marker anchor per area and register ONE drop target PER AREA (replacing
 * the old single 'planet' target). Order markers pile on the lower-left hexagon. The old
 * ConquestChip is gone.
 *
 * [Live-testing bug fix] The old z-axis half-disc marker render path (`<ZAxisMarker>`, driven by
 * the deprecated `PlanetState.zAxisStubs`) is REMOVED entirely — it rendered on every printed
 * connector with no route yet, which during live Setup planet placement meant a marker on every
 * still-open connector (semantically wrong: a dangling "not yet connected" stub is not the same
 * thing as a real z-axis route). `zAxisStubs` stays in the type (deprecated) but nothing reads it
 * here anymore. See docs/design/ui-design/10-known-limitations.md.
 *
 * A REAL z-axis route marker render path replaces it: `<ZAxisMarkers>`, driven by the newer
 * `PlanetState.zAxisRouteMarkers` (one entry per genuine z-axis route connector this planet
 * carries, populated only for actual `ZAxisRoute`s — never for a merely-dangling stub).
 *
 * Black-background handling: the model's top-face UVs sample the disc art on the disc and
 * push the image's black corners onto the stub tips / outside the disc (doc 04 §6.1 option
 * 1 — verified against the models). The block sides/stubs get a neutral dark material.
 */
import { useMemo, useRef, useState } from 'react'
import { useCursor } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { gridToWorld, PLANET_DISC_RADIUS } from '../constants'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../sceneConstants'
import { makeOwnerVisuals } from './ownerColor'
import { areaSnappoints } from './areas'
import { AreaMarkers } from './AreaMarkers'
import { OrderMarkerStack } from './tokens/OrderSlots'
import { UnitGroupTokens } from './tokens/UnitGroupTokens'
import { PendingUnitTokens } from './tokens/PendingUnitTokens'
import { DebugUnitTokens } from './tokens/DebugUnitTokens'
import { PlanetModel } from './tokens/PlanetModel'
import { ZAxisMarkers } from './tokens/ZAxisMarkers'
import { stubFacesPlanet } from './tokens/zAxisMarkerGeometry'
import { useIsLiveMode } from '../../live/liveReact'
import { BaseMarker } from './tokens/BaseMarker'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'
import { DepletionMarker } from './tokens/DepletionMarker'
import { InstallationMarker } from './tokens/InstallationMarker'
import { BoardTokenMarkers } from './tokens/BoardTokenMarkers'
import { installationMarkerArt } from './tokens/installationMarkerAssets'
import { FACTION_COLOR_BY_SLUG } from '../../state/factions'
import { handleBaseClick, handlePlanetClick } from '../../live/liveGestures'
import { BattleAreaMarker } from './BattleAreaMarker'
import { CloakWithdrawalDestinationMarkers } from './CloakWithdrawalDestinationMarkers'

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
  // Base marker owner -> leader resolution, per base (see BaseMarker.tsx / baseMarkerOwner.ts
  // headers). Each base's AREA placement is resolved below, once `areas` exists, from its own
  // `areaIndex`. [sc-boardgame/ui-browser#32] A planet holds one base per AREA, so this is a list:
  // rendering only the first is exactly the reported bug.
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
    () => areaSnappoints(planet.areaCount, PLANET_DISC_RADIUS),
    [planet.areaCount],
  )

  // --- click vs. drag-pan discrimination for planet click-to-place-order ---
  // Still needed to tell a click (order placement) from a pan/drag; camera-focus-on-click was
  // removed (it overlapped with click-to-place-order — see liveGestures.ts `handlePlanetClick`).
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
      {/* The planet's own body — model variant + top-face texture + neutral sides. Extracted to
          `tokens/PlanetModel.tsx` (Iteration 7) so the Setup staging area's planet tile and its
          carried piece render the SAME object the board does, instead of a flat `<img>`. Model
          derived from directions (doc 04 §6.1); PlanetMeta.modelOverride is not used by the
          fixtures — add it in that component later if a specific model is ever pinned. */}
      <PlanetModel directions={planet.directions} faceArt={faceArt} modelUrl={planet.modelUrl} />

      {/* per-area anchors + per-area drop targets */}
      <AreaMarkers planetId={planet.id} areas={areas} world={world} rotationY={rotationY} />

      {/* the spinning battle marker, one per area with a battle on it (iteration9 doc 03, MK.5) */}
      <BattleAreaMarker planetId={planet.id} areas={areas} />

      {/* [Retreat task] `<RetreatDestinationMarkers>` stood here — click-to-retreat highlights,
          armed by the combat viewport's own "Choose where to retreat" button. Both are deleted:
          *"Retreating should only be happening via the map (drag and drop)."* A click on a
          highlighted area was a second way to answer a retreat beside the drag, and it is the drag
          that stays. The unit-drag path onto an area (`AreaMarkers` below/above + `liveGestures`'
          `matchRetreatDrop` entry in the unit-drop matcher list) is untouched and is now the only
          way to retreat. */}

      {/* the Step-7 cloak-withdrawal destinations — a DIFFERENT decision with its own independent
          pick flag (see CloakWithdrawalDestinationMarkers.tsx's header for why it never was the
          retreat flag reused — which is also why removing the retreat pick left it alone).
          Renders zero nodes in every other frame, the same guarantee `<BattleAreaMarker>` makes. */}
      <CloakWithdrawalDestinationMarkers planetId={planet.id} areas={areas} />

      {/* real z-axis route markers (see this file's header) */}
      {zAxisMarkers.length > 0 && <ZAxisMarkers markers={zAxisMarkers} />}

      {/* base markers — one per base, each snapped to its OWN area centroid, like a unit token
          (see BaseMarker.tsx / baseMarkerGeometry.ts). `areaIndex ?? 0` covers mock fixtures with
          no real area yet; `Math.min(..., areas.length - 1)` defensively clamps a stale/
          out-of-range index rather than indexing past the current layout's area count.
          [sc-boardgame/ui-browser#32] Every base renders — this used to draw at most one, so a
          second player's base on the same planet was simply invisible. */}
      {planet.bases.map((base, i) => {
        const leaderSlug = baseLeaderSlugs[i]
        if (!leaderSlug) return null
        return (
          // [Iter. 6, Stream F, doc 08 §4.2] Live-mode-only click → the destroy chooser (a plain
          // click, no drag involved — unlike the unit-token gesture). `e.stopPropagation()` so it
          // never also reaches the planet-click `PlaceOrder` handler or the camera pan. The click
          // names THIS base (#32), not just its planet, so the chooser offers the one clicked.
          <group
            key={base.id}
            onClick={
              live
                ? (e: ThreeEvent<PointerEvent>) => {
                    if (handleBaseClick(base.id, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })) {
                      e.stopPropagation()
                    }
                  }
                : undefined
            }
          >
            <BaseMarker
              leaderSlug={leaderSlug}
              position={areas[Math.min(base.areaIndex ?? 0, areas.length - 1)].local}
              planetId={planet.id}
              baseUiId={base.id}
            />
          </group>
        )
      })}

      {/* [sc-boardgame/ui-browser#100] Brood War installation tokens — one per installation, on its
          own area's centroid exactly like a base (an area holds one or the other, never both). The
          art is picked by the installation's type and, for the Infested Command Center, its
          owner's leader (`installationMarkerAssets.ts`). Inert — see InstallationMarker.tsx. */}
      {(planet.installations ?? []).map((inst) => {
        const leaderSlug = resolveBaseMarkerLeaderSlug(players, inst.ownerId)
        return (
          <InstallationMarker
            key={inst.id}
            art={installationMarkerArt(inst.type, leaderSlug)}
            fallbackColor={FACTION_COLOR_BY_SLUG[leaderSlug]}
            position={areas[Math.min(inst.areaIndex, areas.length - 1)].local}
          />
        )
      })}

      {/* Brood War board tokens beside the base: Tactical Mastery's special conquest-point tokens and
          the Defend order's guard tokens (BoardTokenMarkers.tsx). Zero nodes on every planet that
          holds neither — every base-game planet. */}
      <BoardTokenMarkers
        conquestPointTokens={planet.conquestPointTokens}
        guardTokens={planet.guardTokens}
        areas={areas}
      />

      {/* depletion markers — one per AREA whose `PlanetArea.depletion` is present and not 'NONE',
          placed BESIDE that area's base (R-C, doc 03 §3; see `depletionMarkerGeometry.ts`'s own
          header for the offset). An all-'NONE'/all-absent planet renders zero extra nodes here —
          the same byte-identical-when-inert guarantee `<BattleAreaMarker>` above documents. */}
      {areas.map((a) => {
        const state = planet.areas[a.index]?.depletion
        return state && state !== 'NONE' ? (
          <DepletionMarker key={`dep-${a.index}`} state={state} position={a.local} />
        ) : null
      })}

      {planet.orderSlots.length > 0 && (
        <OrderMarkerStack
          planetId={planet.id}
          slots={planet.orderSlots}
          directions={planet.directions}
          modelUrl={planet.modelUrl}
        />
      )}
      {planet.unitGroups.length > 0 && (
        <UnitGroupTokens
          planetId={planet.id}
          groups={planet.unitGroups}
          areas={areas}
          ownerVisuals={ownerVisuals}
        />
      )}
      {/* [Iteration 4, item 5] Provisionally-placed units: a BuildUnit has been submitted for
          each and its outcome isn't known yet. Rendered here (not in a top-level layer) so the
          world→planet-local conversion is free — this group already carries the same `world` +
          `rotationY` the pending entry's raw world ground hit must be inverted against. */}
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
