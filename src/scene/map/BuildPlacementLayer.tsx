/**
 * The in-flight parking→map placement, rendered as its REAL unit model on the board (Iteration 4,
 * item 5 — doc .../iteration4/04 §4.1). Mounted inside the map `<Canvas>` alongside `<DragLayer/>`.
 *
 * Same shape as `DragLayer`'s floating token — a `<UnitModel>` whose position is written every
 * frame from a ref, never from state — but driven by a DOM pointer stream instead of scene pointer
 * events: this drag STARTS inside the parking modal, a `position: fixed` DOM panel on top of the
 * canvas, so the canvas never sees the pointer at all. `placementStore`'s module-level ground ref
 * (written by `hud/build/placementDrag.ts`'s `trackPlacementGround`, which asks the camera
 * controller for a pure ground-plane hit) is what crosses that boundary. No `setState` in
 * `useFrame`; the only React state read here is the discrete `drag` (mount/unmount).
 *
 * Together with the modals' `hud-modal--placement-drag` fade (doc 04 §4.2) this IS the transition:
 * the panels recede and the model emerges over the board under the cursor.
 *
 * **Iteration 4 follow-up (doc 04 §8)**: `placementStore.drag` now also carries `kind: 'worker'`/
 * `'transport'` in-flight descriptors (the parking→map gesture now covers all three cart kinds),
 * neither of which has a `unitDefId` to resolve a `UnitModel` for. This layer stays `'unit'`-only
 * — it renders nothing for the other two kinds (no ghost at all during those drags; the route/
 * z-axis snap rings `RouteMarkers.tsx` already draws unconditionally are the only on-map affordance
 * for a transport drag today). A richer ghost for those two kinds is a plausible follow-up, not
 * built here — out of scope for a best-effort pass with no live-verification budget.
 *
 * **[Iteration 11, M7 — doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`]** The gate now
 * admits a SECOND kind: `'grantedUnit'`, an Event card's unit gift in flight from
 * `hud/event/EventCardStaging.tsx`. It renders exactly the same way a `'unit'` drag does, from the
 * same `unitModelFor` lookup, because by the time the drag exists its real wire unit ids have
 * already been resolved from the card definition and captured on the drag
 * (`PlacementDrag.unitDefIds` — see `state/placementStore.ts`).
 *
 * Two deliberate narrowings, both about honesty rather than effort:
 *  - **ONE ghost, even for a two-unit branch.** Reinforcements/Flagship grant two unit types that
 *    land in the same area atomically; the ghost draws the first, and the staging tile it came from
 *    carries the full printed label (`"1× Marine + 1× Siege Tank"`). A row of ghosts would need a
 *    layout the ground-projected single position does not have.
 *  - **No ghost at all when `unitDefIds` is empty**, rather than `unitModelFor`'s
 *    race-representative fallback. That fallback is right for a build cart and wrong here: it would
 *    draw a unit type the card never printed (`06-open-questions.md` Q2 — "never guess a unit
 *    type"). `grantedUnitModelIds` has already applied that filter at drag-start.
 */
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { usePlacementStore, getPlacementGround } from '../../state/placementStore'
import { DRAG_LIFT_Y, DROP_HIGHLIGHT_COLOR } from '../sceneConstants'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelFor } from './tokens/unitModelFor'
import { InstallationMarker } from './tokens/InstallationMarker'
import { installationMarkerArt } from './tokens/installationMarkerAssets'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'
import { CoinMarker } from './tokens/CoinMarker'
import { CONQUEST_POINT_TOKEN_ART } from './tokens/boardTokenAssets'
import { CONQUEST_POINT_TOKEN_SCALE, DEFEND_ORDER_COIN_SCALE } from './tokens/boardTokenGeometry'

export function BuildPlacementLayer() {
  const drag = usePlacementStore((s) => s.drag) // discrete: mount/unmount only
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  const floatRef = useRef<Group>(null)

  useFrame(() => {
    const g = floatRef.current
    if (!g) return
    const p = getPlacementGround()
    // Hidden until the first ground sample lands (and again whenever the pointer leaves the map),
    // so the model never flashes at the world origin. Imperative — a `visible` state flag here
    // would be a per-move setState.
    g.visible = p !== null
    if (p) g.position.set(p.x, DRAG_LIFT_Y, p.z)
  })

  if (!drag || !localPlayerId) return null
  // [sc-boardgame/ui-browser#100] An owed installation token in flight: the real token, lifted and
  // following the pointer — the same "the board model IS the ghost" rule as the units below. The
  // group carries the world position, so the marker itself sits at the group's origin.
  if (drag.kind === 'installation') {
    const leaderSlug = resolveBaseMarkerLeaderSlug(players, localPlayerId)
    return (
      <group ref={floatRef} visible={false}>
        <InstallationMarker
          art={installationMarkerArt(drag.installation, leaderSlug)}
          fallbackColor={ownerVisuals(localPlayerId).color}
          position={{ x: 0, z: 0 }}
        />
      </group>
    )
  }
  // The installation's sibling: an owed Tactical Mastery conquest-point token (the shared coin).
  if (drag.kind === 'conquestPointToken') {
    return (
      <group ref={floatRef} visible={false}>
        <CoinMarker artUrl={CONQUEST_POINT_TOKEN_ART.url} scale={CONQUEST_POINT_TOKEN_SCALE} />
      </group>
    )
  }
  // The Brood War Defend order: the viewer's own Defend token.
  if (drag.kind === 'defendOrder') {
    return (
      <group ref={floatRef} visible={false}>
        <CoinMarker artUrl={drag.artUrl} scale={DEFEND_ORDER_COIN_SCALE} />
      </group>
    )
  }
  // [Iteration 11, M7] The one wire id this ghost draws — `'unit'`'s own, or the FIRST of a granted
  // branch's already-filtered ids (see this file's header for both narrowings). Every other
  // `PlacementDrag` kind still renders nothing at all.
  const ghostUnitDefId =
    drag.kind === 'unit'
      ? drag.unitDefId
      : drag.kind === 'grantedUnit' || drag.kind === 'heldUnits'
        ? drag.unitDefIds[0]
        : drag.kind === 'hero'
          ? drag.unitDefId
          : undefined
  if (ghostUnitDefId === undefined) return null

  // The placement is always the local player's own build/grant, so the visuals come from their
  // faction. (A gift may print another race's unit — Scouting Party offers Zerglings to everyone —
  // but the units become THIS player's, so the owner colour is right; `race` below is only
  // `unitModelUrl`'s fallback, which an id that got this far never reaches.)
  const visuals = ownerVisuals(localPlayerId)
  // `drag.unitDefId` is the WIRE-CONTRACT id (`PlacedItem.unitDefId` — see its doc comment), a
  // raw race-prefixed catalog id in live mode (`terran_marine`), NOT the bare model-registry id
  // `unitModelUrl`/`unitModelScale` key on. `unitModelFor` strips it at this point of lookup
  // (mirroring `hud/build/buildModels.tsx`'s `ModelView`) — passing `drag.unitDefId` straight
  // through here was the exact bug where the in-flight drag ghost always rendered the race's
  // default unit. If a fifth model-lookup call site is ever added, route it through
  // `unitModelFor` too rather than open-coding the strip again.
  const { url, scale } = unitModelFor(ghostUnitDefId, visuals.race)
  return (
    <UnitModel
      ref={floatRef}
      modelUrl={url}
      color={visuals.color}
      scale={scale}
      emissive={DROP_HIGHLIGHT_COLOR}
      emissiveIntensity={0.35}
      heroTokenArt={drag.kind === 'hero' ? visuals.heroTokenArt : undefined}
    />
  )
}
