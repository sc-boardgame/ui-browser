/**
 * The parking-space → map placement gesture, hud side. Three things live here, in order of
 * increasing impurity:
 * 1. `isClickNotDrag` — the pure click-vs-drag discriminator.
 * 2. `trackPlacementGround` / `releasePlacementDrag` — the drag's two window-event bodies,
 *   driven by `BuildDragContext`'s single set of listeners.
 * 3. `useStagingItemPress` — the per-item orchestration hook `StagingCanvas` binds.
 *
 * THREE COMMANDS, THREE RELEASE RULES: all three `PlacedItemKind`s are draggable out of the
 * staging in live mode, but each resolves and submits differently, because each targets
 * something different:
 * - `kind: 'unit'` → `BuildUnit(order, unit, areaIndex, payment, destroys)` — resolved against a
 *   planet AREA.
 * - `kind: 'worker'` → `BuildWorkers(order, count, payment)` — no map target at all.
 * - `kind: 'transport'` → `BuildTransport(order, route, payment)` — resolved against a route/
 *   z-axis snappoint (`resolveTransportPlacementTarget`), mirroring the unit case but against
 *   `RouteMarkers.tsx`'s targets instead of `AreaMarkers`'.
 *
 * LIVE-ONLY: the gesture is gated at the entry point on `useIsLiveMode`, never inside a store.
 * - `kind: 'building'` / `kind: 'module'` → `PurchaseBuildingOrModule(order, upgrade, payment,
 *   useSpecialDiscount)` — WORKER-shaped: no map target at all (`releaseBuildingPlacement`/
 *   `releaseModulePlacement`), just the shared `isSubmitReleaseNow` gate below.
 * - `kind: 'base'` → `BuildBase(order, areaIndex, payment, useSpecialDiscount)` — UNIT-shaped:
 *   resolved against a planet AREA.
 * - **§6 — the shared `isSubmitReleaseNow` gate.**
 *
 * That seventh rule FORKS, and this is the only place the fork exists.
 */
import { useCallback, useRef } from 'react'
import { getLiveCameraController } from '../../live/cameraRegistry'
import { useBuildDragStore } from '../../live/buildDragStore'
import {
  resolveBasePlacementTarget,
  resolveBuildPlacementTarget,
  resolveTransportPlacementTarget,
} from '../../live/buildDrop'
import {
  submitBuildBasePlacement,
  submitBuildPlacement,
  submitBuildTransportPlacement,
  submitBuildWorkersPlacement,
  submitCardFundedBuildingOrModulePurchase,
  submitCardFundedTechnologyPurchase,
  submitPurchaseBuildingOrModulePlacement,
  submitPurchaseTechnologyPlacement,
} from '../../live/liveGestures'
import { noteOwnDrop } from '../../live/fx/boardFx'
import { offeredTechnologyCost } from '../../live/technologyCost'
import {
  cardFundedBuildingOrModuleOnOffer,
  cardFundedTechnologyOnOffer,
  offeredCardFundedBuildingOrModulePrice,
  offeredCardFundedTechnologyPrice,
} from '../../live/cardFundedPurchase'
import { uiRaceToWireRace } from '../../live/projection/projectCatalog'
import { leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { setPlacementGround, usePlacementStore } from '../../state/placementStore'
import type { PlacementDrag } from '../../state/placementStore'
import type { BuildDragApi } from './buildDragApi'
import { useBuildStore } from './buildStore'
import { blockingModalRects, isSubmitRelease } from './buildComposition'
import type { DropRect, PlacedItem, PlacementModalRect } from './buildComposition'
import { getStagingDropElement } from './stagingDropTarget'
import { PLACEMENT_DRAG_MODAL_CLASS } from './placementModalClass'
import { buildingCost, moduleCost, unitCostFromTracks } from './buildCost'
import { takesSpecialOrderDiscount } from './buildResources'
import type { ModuleType } from './moduleMarkerIcons'
import type { Race, RaceBuildCosts, ResourceCost } from '../../engine/types'
import { DRAG_THRESHOLD_PX, isClickNotDrag } from '../../scene/dnd/clickVsDrag'
// `resolveSceneDropTarget` is the SHARED half of every DOM→scene drop (`live/sceneDrop.ts`),
// reused verbatim rather than re-searched here.
import { resolveSceneDropTarget } from '../../live/sceneDrop'
import { grantedUnitDropId } from '../../live/liveGestures'
// ── [ — pointer sessions] ──
import { beginPointerSession, pointerIdOf } from '../common/dnd/pointerSession'
// In-play card panels: a cart unit released on a Leadership card in the viewer's own panel builds
// onto that card (`BuildUnitOntoLeadershipCard`), and a card's held units drag onto the map.
import { cardDropZoneAt, useCardDropHoverStore } from '../inplay/cardDropZones'
import { useInPlayPanelStore } from '../inplay/inPlayPanelStore'
import {
  liveLeadershipCardsAcceptingBuild,
  submitBuildUnitOntoCardPlacement,
} from '../../live/liveGestures'

export { DRAG_THRESHOLD_PX, isClickNotDrag }

/**
 * `unitDefId`'s printed cost, straight off the FULL catalog — every race's tracks flattened
 * together rather than filtered to the local player's own race first.
 */
function costOfUnit(unitDefId: string): ResourceCost {
  const { terran, protoss, zerg } = useGameStore.getState().catalog.buildTracks
  return unitCostFromTracks(unitDefId, [...terran, ...protoss, ...zerg])
}

/**
 * What the workers still in the staging cost, once nothing else there could take a special order's
 * discount: the build being placed is then the last one that can (`selectConstructionPayment`).
 */
function reservedForWorkers(): ResourceCost {
  const { items } = useBuildStore.getState()
  if (items.some(takesSpecialOrderDiscount)) return { crystal: 0, gas: 0 }
  const workers = items.filter((item) => item.kind === 'worker').length
  const { players, localPlayerId, catalog } = useGameStore.getState()
  const me = players.find((p) => p.id === localPlayerId)
  const each = catalog.raceBuildCosts[RACE_BY_SLUG[leaderSlugFromHeroArt(me?.heroArt)]]?.worker
  return { crystal: workers * (each?.crystal ?? 0), gas: workers * (each?.gas ?? 0) }
}

/** `buildingDefId`'s printed cost, straight off the live-projected `Catalog.buildings` map —
 *  mirrors `costOfUnit`'s "read the full catalog, no race-filter needed" shape: a `BuildingDefId`
 *  is globally unique too. Captured at drag-START (`useStagingItemPress`), the same convention
 *  `worker`/`transport`/`base` costs already follow — see `PlacementDrag`'s header. */
function costOfBuilding(buildingDefId: string): ResourceCost {
  return buildingCost(buildingDefId, useGameStore.getState().catalog.buildings)
}

/** `moduleDefId`'s printed cost, straight off the live-projected `Catalog.modules` map. */
function costOfModule(moduleDefId: { race: Race; type: ModuleType }): ResourceCost {
  return moduleCost(moduleDefId, useGameStore.getState().catalog.modules)
}

/**
 * A technology's cost — the ONE cost on this page that is NOT a catalog read: it comes from the
 * currently-offered `PurchaseTechnology`'s own payment (`live/technologyCost.ts`), because a
 * technology's NAME does not determine its price. Same "captured at drag-START" convention as
 * the two above; `{0,0}` for a name not on offer, never a throw.
 */
function costOfTechnology(technologyId: string): ResourceCost {
  return offeredTechnologyCost(technologyId)
}

/**
 * Which of the two technology commands a drag of `technologyId` means, and what it costs —
 * resolved together, at drag-START, from the SAME `legal` read, so the price can never belong to
 * the other offer.
 */
function technologyFunding(technologyId: string): {
  funding: 'order' | 'eventCard'
  cost: ResourceCost
} {
  return cardFundedTechnologyOnOffer(technologyId)
    ? { funding: 'eventCard', cost: offeredCardFundedTechnologyPrice(technologyId) }
    : { funding: 'order', cost: costOfTechnology(technologyId) }
}

/**
 * `technologyFunding`'s exact sibling, one command over: which of the two building/module
 * commands a drag means, and what it costs — resolved together at drag-START from the SAME
 * `legal` read, so the price can never belong to the other offer. `'order'` unless an Event card
 * is currently offering to fund this exact upgrade.
 */
function buildingOrModuleFunding(
  gesture:
    | { kind: 'building'; buildingDefId: string }
    | { kind: 'module'; moduleDefId: { race: Race; type: ModuleType } },
): { funding: 'order' | 'eventCard'; cost: ResourceCost } {
  const upgrade =
    gesture.kind === 'building'
      ? ({ '@kind': 'Building', id: gesture.buildingDefId } as const)
      : ({
          '@kind': 'Module',
          id: { race: uiRaceToWireRace(gesture.moduleDefId.race), type: gesture.moduleDefId.type },
        } as const)
  const catalogCost =
    gesture.kind === 'building'
      ? costOfBuilding(gesture.buildingDefId)
      : costOfModule(gesture.moduleDefId)
  return cardFundedBuildingOrModuleOnOffer(upgrade)
    ? { funding: 'eventCard', cost: offeredCardFundedBuildingOrModulePrice(upgrade) }
    : { funding: 'order', cost: catalogCost }
}

/**
 * The DOM-reading half of `isSubmitRelease` (the pure half lives in `buildComposition.ts`,
 * directly unit-tested there): reads the parking drop element's LIVE rect (mirrors
 * `getStagingDropRect`'s own "read live, not cached" convention) and every OTHER
 * currently-mounted `.hud-modal` panel's rect, excluding the parking modal's own ancestor (so
 * being over the parking modal's own chrome — outside its inner drop rect but still inside its
 * outer panel — is judged the SAME way it always was, by the drop-rect test alone; only a
 * genuinely DIFFERENT modal counts as "another modal").
 */
function isSubmitReleaseNow(clientX: number, clientY: number): boolean {
  const parkingEl = getStagingDropElement()
  const stagingRect: DropRect | null = parkingEl?.getBoundingClientRect() ?? null
  const otherModals: PlacementModalRect[] = []
  if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
    const parkingModalEl =
      parkingEl && typeof parkingEl.closest === 'function' ? parkingEl.closest('.hud-modal') : null
    document.querySelectorAll('.hud-modal').forEach((el) => {
      if (el === parkingModalEl) return
      const rect = el.getBoundingClientRect()
      otherModals.push({
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        fadedForPlacementDrag: el.classList.contains(PLACEMENT_DRAG_MODAL_CLASS),
      })
    })
  }
  return isSubmitRelease(stagingRect, blockingModalRects(otherModals), clientX, clientY)
}

/**
 * `pointermove` body: refresh the module-level ground ref the scene's `BuildPlacementLayer`
 * reads in `useFrame`. Never touches React or zustand state.
 */
export function trackPlacementGround(clientX: number, clientY: number): void {
  setPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)
  // The Leadership-card snap highlight: only while a cart unit that some card would accept is in
  // flight, and the store write is change-only, so this costs one rect test per card per move.
  const hover = useCardDropHoverStore.getState()
  if (hover.acceptingCardKeys.size > 0)
    hover.setHovered(cardDropZoneAt(clientX, clientY, hover.acceptingCardKeys))
}

/** Drag-start half of the Leadership-card drop: remember which of the viewer's cards would take this
 *  unit, and open the viewer's own in-play panel so those cards are on screen to drop on. A no-op
 *  (nothing remembered, nothing opened) when no card would — the overwhelmingly common case. */
function beginCardDropTargets(unitDefId: string): void {
  const accepting = liveLeadershipCardsAcceptingBuild(unitDefId)
  useCardDropHoverStore.getState().setAccepting(accepting)
  if (accepting.size === 0) return
  const localPlayerId = useGameStore.getState().localPlayerId
  if (localPlayerId) useInPlayPanelStore.getState().openPlayer(localPlayerId)
}

function endCardDropTargets(): void {
  const hover = useCardDropHoverStore.getState()
  hover.setHovered(null)
  if (hover.acceptingCardKeys.size > 0) hover.setAccepting(new Set())
}

/**
 * `pointerup` body — the full release sequence.
 *
 * The shared header/preamble (ending the drag, clearing the ground ref, dropping the
 * `AreaMarkers` highlight) always runs, even when no drag is in flight — mirrors the original
 * unit-only sequence exactly.
 */
export async function releasePlacementDrag(clientX: number, clientY: number): Promise<void> {
  const drag = usePlacementStore.getState().drag
  usePlacementStore.getState().endDrag()
  setPlacementGround(null)
  useBuildDragStore.getState().setActive(null)
  endCardDropTargets()
  if (!drag) return

  if (drag.kind === 'unit') {
    await releaseUnitPlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'worker') {
    await releaseWorkerPlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'transport') {
    await releaseTransportPlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'building') {
    await releaseBuildingPlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'module') {
    await releaseModulePlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'technology') {
    await releaseTechnologyPlacement(drag, clientX, clientY)
    return
  }
  // Placed before the `releaseBasePlacement` fallthrough, like every other explicit kind — the
  // fallthrough is `'base'`'s and must stay reachable only by it.
  if (drag.kind === 'grantedUnit') {
    releaseGrantedUnitPlacement(drag, clientX, clientY)
    return
  }
  if (drag.kind === 'heldUnits') {
    releaseHeldUnitsPlacement(drag, clientX, clientY)
    return
  }
  if (
    drag.kind === 'installation' ||
    drag.kind === 'conquestPointToken' ||
    drag.kind === 'defendOrder'
  ) {
    releaseOwedTokenPlacement(drag.kind, clientX, clientY)
    return
  }
  if (drag.kind === 'hero') {
    releaseHeroPlacement(clientX, clientY)
    return
  }
  await releaseBasePlacement(drag, clientX, clientY)
}

// ── [ — pointer sessions] `pointercancel`'s body ──

/**
 * The ABORT counterpart to {@link releasePlacementDrag}. Runs `releasePlacementDrag`'s shared
 * preamble — end the drag, clear the ground ref, drop the `AreaMarkers` highlight — and then
 * **stops**, where `releasePlacementDrag` would go on to dispatch on `drag.kind`.
 * - **Nothing is submitted.**
 * - **Nothing is consumed.**
 * - **The staged piece stays exactly where it was.**
 */
export function cancelPlacementDrag(): void {
  usePlacementStore.getState().endDrag()
  setPlacementGround(null)
  useBuildDragStore.getState().setActive(null)
  endCardDropTargets()
}

/**
 * `kind: 'unit'` release: resolve the area under the cursor, provisionally place, submit the
 * composed `BuildUnit`, then either `consume` the spent staging (accepted) or `restoreItem` the
 * captured cart entry (rejected/errored/miss).
 */
async function releaseUnitPlacement(
  drag: Extract<PlacementDrag, { kind: 'unit' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  // A release over a Leadership card in an in-play panel is a build ONTO that card. Checked before
  // the ground raycast, which would otherwise resolve whatever planet sits behind the panel.
  const cardKey = cardDropZoneAt(clientX, clientY)
  if (cardKey !== null) {
    await releaseUnitOntoCard(drag, cardKey)
    return
  }

  const target = resolveBuildPlacementTarget(drag.unitDefId, clientX, clientY)
  if (!target) return // miss → snap-back; the item never left the cart

  // Captured BEFORE removeItem so the rollback can re-insert this exact record (id + x/y).
  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return

  noteOwnDrop(`${target.uiPlanetId}#${target.areaIndex}`, target.ground)
  const pendingId = usePlacementStore.getState().addPending({
    unitDefId: drag.unitDefId,
    uiPlanetId: target.uiPlanetId,
    areaIndex: target.areaIndex,
    world: target.ground,
  })
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const cost = costOfUnit(drag.unitDefId)

  const outcome = await submitBuildPlacement(
    drag.unitDefId,
    target.uiPlanetId,
    target.areaIndex,
    staged,
    cost,
    reservedForWorkers(),
  )

  usePlacementStore.getState().removePending(pendingId)
  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/** `releaseUnitPlacement`'s card branch: `BuildUnitOntoLeadershipCard` instead of `BuildUnit`, with
 *  the same capture → remove → submit → consume-or-restore sequence. No provisional map token —
 *  the unit is going onto the card, and the re-seed draws it there. */
async function releaseUnitOntoCard(
  drag: Extract<PlacementDrag, { kind: 'unit' }>,
  cardKey: string,
): Promise<void> {
  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)
  const staged = useBuildStagingStore.getState().staged
  const outcome = await submitBuildUnitOntoCardPlacement(
    drag.unitDefId,
    cardKey,
    staged,
    costOfUnit(drag.unitDefId),
    reservedForWorkers(),
  )
  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/** `kind: 'heldUnits'` release: the card's held stack onto a planet area. `'grantedUnit'`-shaped —
 *  resolved through the shared scene search, so `AreaMarkers` stays the one place a drop on an area
 *  is interpreted, and nothing to roll back on a miss or a rejection. */
function releaseHeldUnitsPlacement(
  drag: Extract<PlacementDrag, { kind: 'heldUnits' }>,
  clientX: number,
  clientY: number,
): void {
  const payload = { kind: 'heldUnits' as const, id: drag.cardKey }
  const resolution = resolveSceneDropTarget(payload, clientX, clientY)
  if (!resolution) return
  resolution.target.onDrop(payload)
}

/**
 * `kind: 'installation'` release (#100), and its sibling `'conquestPointToken'` (Tactical
 * Mastery): the owed token onto a planet area — `'heldUnits'`-shaped, through the same shared
 * scene search, so `AreaMarkers` stays the one place a drop on an area is interpreted (its
 * `onDrop` submits the `PlaceInstallation` / `PlaceConquestPointToken`; for the Defend order's
 * token, `UseDefendOrder`).
 */
function releaseOwedTokenPlacement(
  kind: 'installation' | 'conquestPointToken' | 'defendOrder',
  clientX: number,
  clientY: number,
): void {
  const payload = { kind, id: kind }
  const resolution = resolveSceneDropTarget(payload, clientX, clientY)
  if (!resolution) return
  resolution.target.onDrop(payload)
}

/** `kind: 'hero'` release: the hero tile onto a planet area. `'heldUnits'`-shaped — the area's own
 *  `onDrop` submits, and a miss or a rejection has nothing to roll back. */
function releaseHeroPlacement(clientX: number, clientY: number): void {
  const payload = { kind: 'hero' as const, id: 'hero' }
  const resolution = resolveSceneDropTarget(payload, clientX, clientY)
  if (!resolution) return
  resolution.target.onDrop(payload)
}

/**
 * `kind: 'worker'` release. This must never fire from a release that is still, functionally,
 * "inside the modal fiddling with the item," which the DOM-rect check guarantees for free.
 */
async function releaseWorkerPlacement(
  drag: Extract<PlacementDrag, { kind: 'worker' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  if (!isSubmitReleaseNow(clientX, clientY)) return

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const outcome = await submitBuildWorkersPlacement(staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'transport'` release: resolve the route/z-axis snappoint under the cursor
 * (`resolveTransportPlacementTarget` — a structural search, same "always allow, but show it's
 * illegal" property `resolveBuildPlacementTarget` has for units: a miss is a silent snap-back,
 * but a resolved-yet-illegal route still reaches `submitBuildTransportPlacement`, which is the
 * one that actually toasts), then submit the composed `BuildTransport`.
 */
async function releaseTransportPlacement(
  drag: Extract<PlacementDrag, { kind: 'transport' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  if (!isSubmitReleaseNow(clientX, clientY)) return
  const target = resolveTransportPlacementTarget(clientX, clientY)
  if (!target) return // miss → snap-back; the item never left the cart

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const outcome = await submitBuildTransportPlacement(
    target.uiRouteId,
    staged,
    drag.cost,
    reservedForWorkers(),
  )

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'building'` release: WORKER-shaped — no map target at all, `PurchaseBuildingOrModule`
 * for a Building upgrade is matched purely on the `BuildingDefId`
 * (`matchPurchaseBuildingOrModule`, `commandBridge.ts`) — gated on the shared
 * `isSubmitReleaseNow` (outside the parking rect AND not over another modal).
 */
async function releaseBuildingPlacement(
  drag: Extract<PlacementDrag, { kind: 'building' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  if (!isSubmitReleaseNow(clientX, clientY)) return

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const gesture = { kind: 'building' as const, buildingDefId: drag.buildingDefId }
  const outcome =
    drag.funding === 'eventCard'
      ? await submitCardFundedBuildingOrModulePurchase(gesture, staged, drag.cost)
      : await submitPurchaseBuildingOrModulePlacement(
          gesture,
          staged,
          drag.cost,
          reservedForWorkers(),
        )

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'module'` release: same WORKER-shaped rule as buildings above, matched on the composite
 * `ModuleDefId` (`{race, type}`) instead of a bare `BuildingDefId`.
 */
async function releaseModulePlacement(
  drag: Extract<PlacementDrag, { kind: 'module' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  if (!isSubmitReleaseNow(clientX, clientY)) return

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const gesture = { kind: 'module' as const, moduleDefId: drag.moduleDefId }
  const outcome =
    drag.funding === 'eventCard'
      ? await submitCardFundedBuildingOrModulePurchase(gesture, staged, drag.cost)
      : await submitPurchaseBuildingOrModulePlacement(
          gesture,
          staged,
          drag.cost,
          reservedForWorkers(),
        )

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'technology'` release: WORKER-shaped — `PurchaseTechnology` has no map target at all,
 * so this is the shared `isSubmitReleaseNow` gate (outside the Staging rect AND not over another
 * modal) plus the same capture-remove-submit-or-restore sequence the four kinds above use, byte
 * for byte.
 */
async function releaseTechnologyPlacement(
  drag: Extract<PlacementDrag, { kind: 'technology' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  if (!isSubmitReleaseNow(clientX, clientY)) return

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const outcome =
    drag.funding === 'eventCard'
      ? await submitCardFundedTechnologyPurchase(drag.technologyId, staged, drag.cost)
      : await submitPurchaseTechnologyPlacement(drag.technologyId, staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'base'` release: UNIT-shaped — unlike buildings/modules, a base HAS a map target, so
 * this resolves an area under the cursor and submits the composed `BuildBase`.
 */
async function releaseBasePlacement(
  drag: Extract<PlacementDrag, { kind: 'base' }>,
  clientX: number,
  clientY: number,
): Promise<void> {
  const target = resolveBasePlacementTarget(clientX, clientY)
  if (!target) return // miss → snap-back; the item never left the cart

  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const outcome = await submitBuildBasePlacement(
    target.uiPlanetId,
    target.areaIndex,
    staged,
    drag.cost,
    reservedForWorkers(),
  )

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'grantedUnit'` release: UNIT-shaped in its target resolution — a granted unit HAS a map
 * destination, so this resolves the area under the cursor and submits the `PlayEventCard` the
 * server is offering for exactly that (card, option, area).
 */
function releaseGrantedUnitPlacement(
  drag: Extract<PlacementDrag, { kind: 'grantedUnit' }>,
  clientX: number,
  clientY: number,
): void {
  const payload = {
    kind: 'grantedUnit' as const,
    id: grantedUnitDropId(drag.cardId, drag.optionIndex),
  }
  const resolution = resolveSceneDropTarget(payload, clientX, clientY)
  // A miss is a silent snap-back. Nothing left the staging area, so nothing has to come back —
  // and, unlike every release above, there is no cart entry whose absence would need repairing.
  if (!resolution) return
  resolution.target.onDrop(payload)
}

/** The minimum an R3F `ThreeEvent<PointerEvent>` needs to satisfy for the press handler — kept
 *  structural so this module needs no `@react-three/fiber` import and the hook is callable from a
 *  plain DOM handler too. */
export interface PressEventLike {
  button: number
  clientX: number
  clientY: number
  stopPropagation: () => void
  /**
   * The pressing pointer's id, so the press session can filter every event by it. OPTIONAL, and
   * additively so: every real event this hook is bound to — a DOM `PointerEvent`, a React
   * synthetic one, an R3F `ThreeEvent<PointerEvent>` — carries one, but the hand-rolled press
   * fakes this repo's tests build do not, and they must keep type-checking and behaving
   * unmodified.
   */
  pointerId?: number
}

/**
 * One parked item's press lifecycle. Returns the `onPointerDown` handler to bind.
 *
 * On the first move past the threshold the drag begins (placement state + the free `AreaMarkers`
 * ring-highlight via `buildDragStore.setActive` for `kind: 'unit'` only, plus the first ground
 * sample for every kind) and this hook hands the pointer over to `BuildDragProvider`'s
 * listeners.
 */
export function useStagingItemPress(opts: {
  item: PlacedItem
  /**
   * Whether this item may be dragged onto the map at all (live mode — see
   * `stagingDraggability.ts`; no longer gated on any per-item legality check).
   */
  draggable: boolean
  label: string
  color: string
  /** The local player's race's flat build costs — read for `kind: 'worker'`/`'transport'`/`'base'`
   *  (buildings/modules instead read `Catalog.buildings`/`Catalog.modules` via `costOfBuilding`/
   *  `costOfModule`, since a building/module cost isn't a flat per-race number). */
  raceCosts: RaceBuildCosts
  startDrag: BuildDragApi['startDrag']
  onClick: (id: string) => void
}): (e: PressEventLike) => void {
  // Held in a ref (refreshed every render) so the window listeners bound below read the CURRENT
  // props at event time without the handler having to be re-created — the same trick
  // `BuildDragContext` uses for its in-flight payload.
  const optsRef = useRef(opts)
  optsRef.current = opts

  return useCallback(
    (e: PressEventLike) => {
      if (e.button !== 0) return
      e.stopPropagation()
      const origin = { x: e.clientX, y: e.clientY }
      let started = false

      // `detach` is now the pointer session's own disposer (idempotent, and safe to call from
      // inside any handler). Assigned after `beginPointerSession` returns, below; the handlers
      // only ever run from an event, i.e. long after that.
      let detach: () => void = () => {}
      const onMove = (ev: PointerEvent) => {
        if (started) return
        const current = optsRef.current
        if (!current.draggable) return
        // A 'unit' item with no unitDefId, a 'building' with no buildingDefId, or a 'module' with
        // no moduleDefId can't be placed (shouldn't happen — see each field's own doc) — every
        // other kind has no such precondition.
        if (current.item.kind === 'unit' && !current.item.unitDefId) return
        if (current.item.kind === 'building' && !current.item.buildingDefId) return
        if (current.item.kind === 'module' && !current.item.moduleDefId) return
        if (current.item.kind === 'technology' && !current.item.technologyId) return
        if (isClickNotDrag(ev.clientX - origin.x, ev.clientY - origin.y)) return
        started = true
        detach() // BuildDragProvider owns the pointer from here

        if (current.item.kind === 'unit' && current.item.unitDefId) {
          usePlacementStore.getState().startDrag({
            kind: 'unit',
            placedItemId: current.item.id,
            unitDefId: current.item.unitDefId,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
          })
          // Free reuse: this is the same store `AreaMarkers` already watches, so every legal
          // area ring-highlights for the dragged unit type with nothing new built.
          useBuildDragStore.getState().setActive(current.item.unitDefId)
          beginCardDropTargets(current.item.unitDefId)
        } else if (current.item.kind === 'worker' || current.item.kind === 'transport') {
          usePlacementStore.getState().startDrag({
            kind: current.item.kind,
            placedItemId: current.item.id,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost:
              current.item.kind === 'worker'
                ? current.raceCosts.worker
                : current.raceCosts.transport,
          })
        } else if (current.item.kind === 'building' && current.item.buildingDefId) {
          // `funding` and `cost` come from one resolution, so the price always belongs to the
          // command this drag will actually submit.
          const building = buildingOrModuleFunding({
            kind: 'building',
            buildingDefId: current.item.buildingDefId,
          })
          usePlacementStore.getState().startDrag({
            kind: 'building',
            placedItemId: current.item.id,
            buildingDefId: current.item.buildingDefId,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost: building.cost,
            funding: building.funding,
          })
        } else if (current.item.kind === 'module' && current.item.moduleDefId) {
          const mod = buildingOrModuleFunding({
            kind: 'module',
            moduleDefId: current.item.moduleDefId,
          })
          usePlacementStore.getState().startDrag({
            kind: 'module',
            placedItemId: current.item.id,
            moduleDefId: current.item.moduleDefId,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost: mod.cost,
            funding: mod.funding,
          })
        } else if (current.item.kind === 'technology' && current.item.technologyId) {
          // `funding` and `cost` come from one resolution, so the price always belongs to the
          // command this drag will actually submit.
          const technology = technologyFunding(current.item.technologyId)
          usePlacementStore.getState().startDrag({
            kind: 'technology',
            placedItemId: current.item.id,
            technologyId: current.item.technologyId,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost: technology.cost,
            funding: technology.funding,
          })
        } else if (current.item.kind === 'base') {
          usePlacementStore.getState().startDrag({
            kind: 'base',
            placedItemId: current.item.id,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost: current.raceCosts.base,
          })
        }
        trackPlacementGround(ev.clientX, ev.clientY)
        current.startDrag(
          {
            kind: current.item.kind,
            unitDefId: current.item.unitDefId,
            technologyId: current.item.technologyId,
            label: current.label,
            color: current.color,
            target: 'toMap',
          },
          ev.clientX,
          ev.clientY,
        )
      }
      const onUp = (ev: PointerEvent) => {
        detach()
        if (started) return
        const current = optsRef.current
        if (isClickNotDrag(ev.clientX - origin.x, ev.clientY - origin.y)) {
          current.onClick(current.item.id)
        }
      }
      // The abort path for the PRESS, which is a strictly smaller thing than the drag it may
      // hand over to. Two cases, and neither has anything to unwind:
      // - the threshold was never crossed (`started === false`): nothing was started, and the
      //   press is simply abandoned — deliberately NOT routed to `onClick`, because a cancelled
      //   press is not a click and must not remove the parked item;
      // - the threshold WAS crossed: this session disposed itself at that moment and
      //   `BuildDragProvider` owns the pointer, so its own `onCancel` runs
      //   `cancelPlacementDrag`.
      const onCancel = () => {}
      // `document.body` is the nominal capture target: the press arrives from an R3F mesh inside
      // the parking `<Canvas>` (`StagingCanvas`), which hands over no DOM element to capture on.
      // Capture there is harmless — events retarget to body and still bubble to `window` — and it
      // is released the moment the drag starts or the press ends.
      detach = beginPointerSession(document.body, pointerIdOf(e), { onMove, onUp, onCancel })
    },
    // Every value the handler needs is read through `optsRef` at event time, so the handler
    // itself never goes stale and needs no deps — one stable identity per mounted item.
    [],
  )
}
