/**
 * The parking-space → map placement gesture, hud side (Iteration 4, Stream D, docs
 * .../iteration4/04 §§3, 5.3 — extended by the Iteration 4 FOLLOW-UP, doc 04 §8, to cover the two
 * commands that iteration deliberately scoped out). Three things live here, in order of
 * increasing impurity:
 *
 *  1. `isClickNotDrag` — the pure click-vs-drag discriminator. A parked model's press used to be a
 *     plain `onClick` that removed the item; it now has to serve BOTH meanings, so a release
 *     within `DRAG_THRESHOLD_PX` of the press is still a click (remove), and anything further is a
 *     drag onto the map.
 *  2. `trackPlacementGround` / `releasePlacementDrag` — the drag's two window-event bodies, driven
 *     by `BuildDragContext`'s single set of listeners (§4.3: one provider, two release rules).
 *  3. `useStagingItemPress` — the per-item orchestration hook `StagingCanvas` binds.
 *
 * WHY A `window` LISTENER CAN DRIVE A WORLD POSITION AT ALL (doc 04 §1, the insight the whole
 * stream rests on): `CameraController.groundHitFromClient(x, y)` — reached from outside the R3F
 * tree via `live/cameraRegistry` — is pure math over the camera and the ground plane. It does not
 * care which DOM element is under the pointer, whether a `position: fixed` modal is in the way, or
 * whether the map canvas ever saw the event. So the drag crosses the portal boundary, the
 * z-index and the renderer without any of them being involved.
 *
 * THREE COMMANDS, THREE RELEASE RULES (doc 04 §8, now built — originally deferred): all three
 * `PlacedItemKind`s are draggable out of the staging in live mode, but each resolves and
 * submits differently, because each targets something different:
 *  - `kind: 'unit'` → `BuildUnit(order, unit, areaIndex, payment, destroys)` — resolved against a
 *    planet AREA (`resolveBuildPlacementTarget`, unchanged from the original Stream D).
 *  - `kind: 'worker'` → `BuildWorkers(order, count, payment)` — no map target at all (`count` is
 *    always `1` here — see `submitBuildWorkersPlacement`'s header). The release rule is instead a
 *    DOM-rect check: released ANYWHERE OUTSIDE the staging's own drop area fires the build;
 *    released inside it (or the rect can't be read) is a no-op, so this never fires from what
 *    reads, to the player, as "still fiddling inside the modal."
 *  - `kind: 'transport'` → `BuildTransport(order, route, payment)` — resolved against a route/
 *    z-axis snappoint (`resolveTransportPlacementTarget`), mirroring the unit case but against
 *    `RouteMarkers.tsx`'s targets instead of `AreaMarkers`'.
 *
 * LIVE-ONLY (doc 04 §7): the gesture is gated at the entry point on `useIsLiveMode()` (+ the
 * relevant `useBuildableNow`/`useBuildableWorkersNow`/`useBuildableTransportNow` presence check for
 * the inert/warning tint only — never the drag itself, hookup guide §3.4), never inside a store. In
 * mock mode a parked item is not draggable to the map at all and the parking modal says so.
 *
 * [Iteration 5, Stream 8 part C — doc 09 §3.5/§4/§5/§6] THREE more release rules, plus a shared
 * gate change to two of the pre-existing ones:
 *  - `kind: 'building'` / `kind: 'module'` → `PurchaseBuildingOrModule(order, upgrade, payment,
 *    useSpecialDiscount)` — WORKER-shaped: no map target at all (`releaseBuildingPlacement`/
 *    `releaseModulePlacement`), just the shared `isSubmitReleaseNow` gate below.
 *  - `kind: 'base'` → `BuildBase(order, areaIndex, payment, useSpecialDiscount)` — UNIT-shaped:
 *    resolved against a planet AREA (`resolveBasePlacementTarget`, `live/buildDrop.ts` — a thin
 *    reuse of `resolveBuildPlacementTarget`'s raycast, doc 09 §4).
 *  - **§6 — the shared `isSubmitReleaseNow` gate.** Doc 09 §6 is a real behaviour decision, not a
 *    silent tweak: "outside the parking rect AND not over any other `hud-modal`" replaces the
 *    worker release's old rule ("outside the parking rect", full stop) for `worker`/`transport`/
 *    `building`/`module` — the four gestures the doc names explicitly. `transport` gains a check
 *    it never had at all before (its raycast previously ran unconditionally on release — and a
 *    ground raycast does not consult the DOM at all, so a release visually over the Resources or
 *    Building modal could still hit whatever scene target happens to sit underneath it); `worker`
 *    swaps its inverted-rect-only check for the same shared predicate. Both changes are STRICTLY
 *    SAFER (fewer releases fire, never more) — see the pure `isSubmitRelease` in
 *    `buildComposition.ts` for the tested logic. **Corrected after a live defect report:** it was
 *    "strictly safer" and also strictly WRONG for the real geometry — the three panels that can be
 *    mounted during a placement drag all fade to `opacity: 0.18` + `pointer-events: none` for the
 *    duration of the gesture (so the player can aim at the board through them) and between them
 *    cover most of the viewport, so a well-aimed drop was silently discarded. `blockingModalRects`
 *    now excludes the faded panels; see its doc comment. `unit`/`base` are UNCHANGED (still pure raycast,
 *    no rect gate) — the doc's own §6 recommendation names only workers/transports/buildings/
 *    modules, and a raycast-resolved area drop already requires landing ON a real registered
 *    target, which a DOM modal essentially never overlaps in practice for those two.
 *
 * [Iteration 6, Stream H2 — doc `.../iteration6/10-technology-purchase.md` §6] A SEVENTH release
 * rule, and the first driven by a RESEARCH order rather than a Build one:
 *  - `kind: 'technology'` → `PurchaseTechnology(order, techName, payment)` — WORKER-shaped (no map
 *    target at all, just the shared `isSubmitReleaseNow` gate). No new drag controller, no new
 *    payment editor, no new modal: it is `releaseBuildingPlacement`'s sequence with a different
 *    matcher and a different cost source (`costOfTechnology` — the OFFERED command's own payment,
 *    never a catalog lookup by name; see that helper and `live/technologyCost.ts`).
 *
 * [Iteration 6, Stream I-b — doc `.../iteration6/11-strategy-payment.md` §5] That seventh rule
 * FORKS, and this is the only place the fork exists. An Event card's grant (Technological Advance /
 * Breakthrough) parks the identical `kind: 'technology'` cart item but submits a completely
 * different command — `PlayEventCard` + `PurchaseTechnologyChoice`, not `PurchaseTechnology`. Which
 * one a release means is decided at drag-START, by asking `legal` which of the two the server is
 * actually offering for this `techName` (`cardFundedTechnologyOnOffer`), and recorded on the
 * `PlacementDrag` as `funding`. Three things about that shape are deliberate:
 *  - **It is a presence check over `legal`, not a rule.** No phase test, no frame test, no
 *    "am I in Regrouping" — the same "did the server offer this" question every matcher asks.
 *  - **It is captured at drag-start, with the price.** A drag that began against one offer submits
 *    against that offer, or fails honestly; the price and the command can never drift apart.
 *  - **`'order'` is the default and the fallback**, so with no card-funded offer present (i.e.
 *    every Research order that has ever run through this file) the path below is byte-identical to
 *    M13's.
 *
 * [Iteration 11, M7 — doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] An EIGHTH release
 * rule, and the first that is not a build-cart gesture at all:
 *  - `kind: 'grantedUnit'` → `PlayEventCard` + `GainUnitsChoice(optionIndex, planet, areaIndex)` —
 *    UNIT-shaped (a real map target, resolved by area) but CART-FREE. See
 *    `releaseGrantedUnitPlacement` for the one place that difference is visible, and
 *    `state/placementStore.ts`'s own variant doc for why the drag carries neither `placedItemId`
 *    nor `cost`.
 *
 *  It also has no `useStagingItemPress` branch, and cannot have one — **a correction to
 *  `01-architecture.md` §6.1's three-branch-sites table, made after re-reading the code it cites.**
 *  That hook is parameterised on a `PlacedItem` (`buildComposition.ts`), i.e. on a `buildStore`
 *  CART entry; a granted unit has no cart entry by construction, so its drag-start lives with its
 *  own tiles, in `hud/event/EventCardStaging.tsx`, exactly as the Setup staging area's five drags
 *  live in `hud/setup/SetupStaging.tsx` rather than here. The shared halves it DOES reuse are the
 *  two that are genuinely shared: `trackPlacementGround` (the module-level ground ref the scene's
 *  ghost reads) and `releasePlacementDrag` below.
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
import { offeredTechnologyCost } from '../../live/technologyCost'
import {
  cardFundedBuildingOrModuleOnOffer,
  cardFundedTechnologyOnOffer,
  offeredCardFundedBuildingOrModulePrice,
  offeredCardFundedTechnologyPrice,
} from '../../live/cardFundedPurchase'
import { uiRaceToWireRace } from '../../live/projection/projectCatalog'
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
import type { ModuleType } from './moduleMarkerIcons'
import type { Race, RaceBuildCosts, ResourceCost } from '../../engine/types'
import { DRAG_THRESHOLD_PX, isClickNotDrag } from '../../scene/dnd/clickVsDrag'
// [Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] Own import line —
// added ADDITIVELY beside the imports above; nothing existing is touched. `resolveSceneDropTarget`
// is the SHARED half of every DOM→scene drop (`live/sceneDrop.ts`), reused verbatim rather than
// re-searched here.
import { resolveSceneDropTarget } from '../../live/sceneDrop'
import { grantedUnitDropId } from '../../live/liveGestures'
// ── [Iteration 13, M2 — pointer sessions] ───────────────────────────────────────────────────────
// Own import line, added ADDITIVELY below every import above; nothing existing is touched. M2 owns
// only this file's LISTENER BOOKKEEPING (`useStagingItemPress`'s window listeners, and the new
// `cancelPlacementDrag` abort entry point below) — never its geometry, its release rules or its
// submit paths. M8 lands in this same file later and owns the geometry; if you are merging the two,
// check THIS import block by hand first: iteration 12 lost 51 test files to two milestones each
// appending their own import line for the same symbol — no conflict, a duplicate-declaration parse
// error.
import { beginPointerSession, pointerIdOf } from '../common/dnd/pointerSession'
// In-play card panels: a cart unit released on a Leadership card in the viewer's own panel builds
// onto that card (`BuildUnitOntoLeadershipCard`), and a card's held units drag onto the map.
import { cardDropZoneAt, useCardDropHoverStore } from '../inplay/cardDropZones'
import { useInPlayPanelStore } from '../inplay/inPlayPanelStore'
import {
  liveLeadershipCardsAcceptingBuild,
  submitBuildUnitOntoCardPlacement,
} from '../../live/liveGestures'

// [Iter. 6, Stream F, doc 08 §4.1] `DRAG_THRESHOLD_PX`/`isClickNotDrag` now live in
// `scene/dnd/clickVsDrag.ts` (re-exported here so every existing import of this module keeps
// working unmodified) — `scene/controls/useDragToken.ts`'s unit-drag pointer-up needs the exact
// SAME threshold for its own click-vs-drag split, and `scene/**` cannot import `hud/**`. See that
// module's header for the full rationale; the doc comment below still describes the constant
// itself.
export { DRAG_THRESHOLD_PX, isClickNotDrag }

/** `unitDefId`'s printed cost, straight off the FULL catalog — every race's tracks flattened
 *  together rather than filtered to the local player's own race first. Safe because
 *  `BuildableUnitDef.unitDefId` is the wire-contract id and globally unique across races (no two
 *  races share one); this sidesteps re-deriving "which race is the local player" (`BuildOverlay.tsx`'s
 *  `RACE_BY_SLUG`/`leaderSlugFromHeroArt` dance) just to answer a lookup that doesn't need it.
 *
 *  `worker`/`transport` costs, by contrast, do need the local player's race (`RaceBuildCosts` is
 *  keyed `Record<Race, RaceBuildCosts>`, and worker/transport ids aren't globally unique the way a
 *  `unitDefId` is) — rather than re-derive it a second time here, that cost is captured at
 *  drag-START, in `useStagingItemPress`, from the `raceCosts` prop `StagingModal` already
 *  resolves once (see `PlacementDrag`'s own header in `state/placementStore.ts`). */
function costOfUnit(unitDefId: string): ResourceCost {
  const { terran, protoss, zerg } = useGameStore.getState().catalog.buildTracks
  return unitCostFromTracks(unitDefId, [...terran, ...protoss, ...zerg])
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

/** A technology's cost — the ONE cost on this page that is NOT a catalog read (doc 10 §5): it comes
 *  from the currently-offered `PurchaseTechnology`'s own payment (`live/technologyCost.ts`), because
 *  a technology's NAME does not determine its price. Same "captured at drag-START" convention as
 *  the two above; `{0,0}` for a name not on offer, never a throw. */
function costOfTechnology(technologyId: string): ResourceCost {
  return offeredTechnologyCost(technologyId)
}

/** [Iteration 6, Stream I-b] Which of the two technology commands a drag of `technologyId` means,
 *  and what it costs — resolved together, at drag-START, from the SAME `legal` read, so the price
 *  can never belong to the other offer. `'order'` unless an Event card is currently offering to
 *  fund this exact technology; see this file's header for why that fork lives only here. */
function technologyFunding(technologyId: string): { funding: 'order' | 'eventCard'; cost: ResourceCost } {
  return cardFundedTechnologyOnOffer(technologyId)
    ? { funding: 'eventCard', cost: offeredCardFundedTechnologyPrice(technologyId) }
    : { funding: 'order', cost: costOfTechnology(technologyId) }
}

/** [Iteration 11, M6b] `technologyFunding`'s exact sibling, one command over: which of the two
 *  building/module commands a drag means, and what it costs — resolved together at drag-START from
 *  the SAME `legal` read, so the price can never belong to the other offer. `'order'` unless an
 *  Event card is currently offering to fund this exact upgrade. The gesture arrives in the UI-side
 *  `Race` casing (matching `costOfModule`'s own param below); converted to the wire `Upgrade` shape
 *  ONCE here, since that is what `cardFundedBuildingOrModuleOnOffer`/`offeredCardFundedBuildingOrModulePrice`
 *  compare against — the same boundary crossing `submitPurchaseBuildingOrModulePlacement` makes for
 *  the plain path. */
function buildingOrModuleFunding(
  gesture: { kind: 'building'; buildingDefId: string } | { kind: 'module'; moduleDefId: { race: Race; type: ModuleType } },
): { funding: 'order' | 'eventCard'; cost: ResourceCost } {
  const upgrade =
    gesture.kind === 'building'
      ? ({ '@kind': 'Building', id: gesture.buildingDefId } as const)
      : ({
          '@kind': 'Module',
          id: { race: uiRaceToWireRace(gesture.moduleDefId.race), type: gesture.moduleDefId.type },
        } as const)
  const catalogCost =
    gesture.kind === 'building' ? costOfBuilding(gesture.buildingDefId) : costOfModule(gesture.moduleDefId)
  return cardFundedBuildingOrModuleOnOffer(upgrade)
    ? { funding: 'eventCard', cost: offeredCardFundedBuildingOrModulePrice(upgrade) }
    : { funding: 'order', cost: catalogCost }
}

/**
 * [Iteration 5, Stream 8 part C — doc 09 §6] The DOM-reading half of `isSubmitRelease` (the pure
 * half lives in `buildComposition.ts`, directly unit-tested there): reads the parking drop
 * element's LIVE rect (mirrors `getStagingDropRect`'s own "read live, not cached" convention) and
 * every OTHER currently-mounted `.hud-modal` panel's rect, excluding the parking modal's own
 * ancestor (so being over the parking modal's own chrome — outside its inner drop rect but still
 * inside its outer panel — is judged the SAME way it always was, by the drop-rect test alone; only
 * a genuinely DIFFERENT modal counts as "another modal").
 *
 * [LIVE DEFECT FIX, reported after Iteration 5] Each collected panel now carries whether it is
 * FADED BACK for the drag in flight (`PLACEMENT_DRAG_MODAL_CLASS`), and `blockingModalRects`
 * drops those before the rect test — a panel at `opacity: 0.18` with `pointer-events: none`, put
 * there so the player can aim at the board through it, must not then swallow the aimed release.
 * See `blockingModalRects`' own doc comment in `buildComposition.ts` for the full story and for
 * why doc 09 §6's intent survives intact.
 *
 * Guarded for two environments this file's tests exercise, neither of which has a real DOM:
 *  - the default `node` vitest environment (`document` doesn't exist at all) — early-returns no
 *    modal rects, matching every pre-existing `releaseWorkerPlacement` test's expectations exactly
 *    (they register a fake parking element via `setStagingDropElement`, never a real `.hud-modal`).
 *  - a fake parking element (`{ getBoundingClientRect: () => rect }`, no real `Element` methods) —
 *    `.closest` is read defensively rather than called unconditionally, so a fake with no
 *    `.closest` method degrades to "no parking-modal ancestor to exclude" rather than throwing.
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

/** `pointermove` body: refresh the module-level ground ref the scene's `BuildPlacementLayer` reads
 *  in `useFrame`. Never touches React or zustand state — see `placementStore`'s header. Written on
 *  every placement drag regardless of `kind` (harmless for `worker`, whose release rule never
 *  reads it — see this file's header). */
export function trackPlacementGround(clientX: number, clientY: number): void {
  setPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)
  // The Leadership-card snap highlight: only while a cart unit that some card would accept is in
  // flight, and the store write is change-only, so this costs one rect test per card per move.
  const hover = useCardDropHoverStore.getState()
  if (hover.acceptingCardKeys.size > 0) hover.setHovered(cardDropZoneAt(clientX, clientY, hover.acceptingCardKeys))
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
 * `pointerup` body — the full release sequence (doc 04 §5.3, extended by doc 04 §8), in exactly
 * this order:
 *
 * ```
 * endDrag(); setPlacementGround(null); buildDragStore.setActive(null)
 *  └─ dispatch on drag.kind → releaseUnitPlacement / releaseWorkerPlacement /
 *     releaseTransportPlacement (below) — each resolves its own target (or DOM-rect rule for
 *     workers), submits its own command, and rolls the cart item back on rejection/miss.
 * ```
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
  // [Iteration 11, M7] Placed before the `releaseBasePlacement` fallthrough, like every other
  // explicit kind — the fallthrough is `'base'`'s and must stay reachable only by it.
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

// ── [Iteration 13, M2 — pointer sessions] `pointercancel`'s body ────────────────────────────────

/**
 * The ABORT counterpart to {@link releasePlacementDrag} (doc
 * `.../iteration13/02-platform-foundations.md` §4.3; hazard H3). Runs `releasePlacementDrag`'s
 * shared preamble — end the drag, clear the ground ref, drop the `AreaMarkers` highlight — and then
 * **stops**, where `releasePlacementDrag` would go on to dispatch on `drag.kind`.
 *
 * Everything it does not do is the point:
 *
 *  - **Nothing is submitted.** No `submitBuild*`/`submitPurchase*`/`submitCardFunded*` call, for
 *    any of the eight kinds. A cancel is the browser taking the gesture away, not a release.
 *  - **Nothing is consumed.** `buildStagingStore.consume` is only ever reached from an ACCEPTED
 *    submit, so a cancel cannot spend a staged worker.
 *  - **The staged piece stays exactly where it was.** `buildStore.removeItem` is likewise only
 *    reached from a release path, so there is nothing to `restoreItem` either — the cart entry
 *    never left the cart.
 *
 * The panel fade restores itself for free: `PLACEMENT_DRAG_MODAL_CLASS` is applied off
 * `placementStore.drag`, so `endDrag()` un-fades the three placement panels the same way a normal
 * release does. That is the whole of doc 02 §4.3's `BuildDragContext`/`placementDrag` row.
 *
 * Callable with no drag in flight — the preamble is unconditional, mirroring
 * `releasePlacementDrag`'s own contract exactly.
 */
export function cancelPlacementDrag(): void {
  usePlacementStore.getState().endDrag()
  setPlacementGround(null)
  useBuildDragStore.getState().setActive(null)
  endCardDropTargets()
}

/**
 * `kind: 'unit'` release (doc 04 §5.3, unchanged by the follow-up): resolve the area under the
 * cursor, provisionally place, submit the composed `BuildUnit`, then either `consume` the spent
 * staging (accepted) or `restoreItem` the captured cart entry (rejected/errored/miss).
 *
 * **Live-defect fix (reported from real use — full story in `live/buildPayment.ts`'s header):**
 * an accepted build used to `buildStagingStore.clear()` unconditionally, wiping every staged
 * worker even when the payment only needed some of them. Now it `consume`s exactly `outcome.spent`
 * — the map `live/liveGestures.ts`'s `submitBuildPlacement` itself drew the ACCEPTED payment from
 * (via `selectConstructionPayment`) — so the remaining staged workers (and the minerals/gas they
 * represent) stay right where the player left them.
 *
 * **sc-boardgame/ui-browser#9 follow-up:** this used to RECOMPUTE `spent` here, independently,
 * via a second `stagedToPaymentWire(staged, cards, cost, index)` call against the unit's FULL
 * printed cost. That was safe only as long as `submitBuildPlacement` always composed against that
 * exact same full cost — once a special order's `SPO-BG-060` discount candidate could be chosen
 * instead (composing a SMALLER, sometimes genuinely EMPTY, payment), the recompute would silently
 * diverge from what was actually submitted: for a fully-discounted build (e.g. a 1-mineral unit
 * paid for free) the recompute would report `insufficient` against the untouched staging map
 * (nothing was ever staged) and skip `consume` entirely — harmless there only because there was
 * nothing to consume, but for a PARTIALLY discounted build (one resource genuinely staged and
 * spent) it would silently leave that spent worker marked as still-staged, corrupting every later
 * payment composed against the same staging map this Build order. Reading `outcome.spent` directly
 * (populated by the submit function that actually chose and composed the payment) cannot diverge.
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

  const pendingId = usePlacementStore.getState().addPending({
    unitDefId: drag.unitDefId,
    uiPlanetId: target.uiPlanetId,
    areaIndex: target.areaIndex,
    world: target.ground,
  })
  useBuildStore.getState().removeItem(drag.placedItemId)

  const staged = useBuildStagingStore.getState().staged
  const cost = costOfUnit(drag.unitDefId)

  const outcome = await submitBuildPlacement(drag.unitDefId, target.uiPlanetId, target.areaIndex, staged, cost)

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
async function releaseUnitOntoCard(drag: Extract<PlacementDrag, { kind: 'unit' }>, cardKey: string): Promise<void> {
  const item = useBuildStore.getState().items.find((it) => it.id === drag.placedItemId)
  if (!item) return
  useBuildStore.getState().removeItem(drag.placedItemId)
  const staged = useBuildStagingStore.getState().staged
  const outcome = await submitBuildUnitOntoCardPlacement(drag.unitDefId, cardKey, staged, costOfUnit(drag.unitDefId))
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

/** `kind: 'installation'` release (#100), and its sibling `'conquestPointToken'` (Tactical Mastery):
 *  the owed token onto a planet area — `'heldUnits'`-shaped, through the same shared scene search,
 *  so `AreaMarkers` stays the one place a drop on an area is interpreted (its `onDrop` submits the
 *  `PlaceInstallation` / `PlaceConquestPointToken`; for the Defend order's token,
 *  `UseDefendOrder`). A miss is a silent
 *  snap-back: the staging tile is a `legal`-derived read and simply keeps rendering. */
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
 * `kind: 'worker'` release (Iteration 4 follow-up, doc 04 §8). `BuildWorkers` has no map target at
 * all, so there is nothing to raycast — the maintainer's rule ("dragging them anywhere outside the
 * staging results in payment and the actual build command being fired") is a DOM-rect check
 * against the SAME parking drop area `buildComposition.dropPositionInRect`/`getStagingDropRect`
 * already hit-test the `'toStaging'` gesture against, just inverted: a position that resolves
 * INSIDE the rect (or the rect can't be read at all) is the no-op; only a genuine miss — outside —
 * fires the build. This must never fire from a release that is still, functionally, "inside the
 * modal fiddling with the item," which the DOM-rect check guarantees for free.
 *
 * **Count derivation — one worker per dragged cart item.** `BuildWorkers(order, count, payment)`
 * is submitted VERBATIM as the server offers it (`matchBuildWorkers`, `commandBridge.ts`), never
 * constructed here: `legalBuildWorkers` in the engine always offers `count: 1` (see that matcher's
 * doc comment, quoting the engine's own javadoc — "count = 1 is the one representative quantity
 * offered"). One `PlacedItem` of `kind: 'worker'` therefore maps to exactly one submitted
 * `BuildWorkers`, and the natural reading — each parked worker item IS one worker — falls straight
 * out of the data: there is no other count the server would ever hand back to select.
 *
 * [Iteration 5, doc 09 §6] The gate is now `isSubmitReleaseNow` (outside the parking rect AND not
 * over another `.hud-modal`), not a bare inverted rect test — see this file's header for why.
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
 * `kind: 'transport'` release (Iteration 4 follow-up, doc 04 §8): resolve the route/z-axis
 * snappoint under the cursor (`resolveTransportPlacementTarget` — a structural search, same
 * "always allow, but show it's illegal" property `resolveBuildPlacementTarget` has for units: a
 * miss is a silent snap-back, but a resolved-yet-illegal route still reaches
 * `submitBuildTransportPlacement`, which is the one that actually toasts), then submit the
 * composed `BuildTransport`. No `PendingUnit`-equivalent provisional token is rendered on the map
 * for a pending transport placement — unlike a unit, there is no `UnitModel` this represents, and
 * the ~1-RTT re-seed lands the real route marker just as promptly either way.
 *
 * [Iteration 5, doc 09 §6] Gains an `isSubmitReleaseNow` gate BEFORE the raycast — the gesture
 * previously ran `resolveTransportPlacementTarget` unconditionally on every release. A ground
 * raycast does not consult the DOM at all (`live/cameraRegistry.ts`'s whole reason for existing —
 * see `placementDrag.ts`'s file header), so a release visually over the Resources or Building
 * modal could still resolve to whatever scene target happened to sit underneath it. This gate
 * closes that: STRICTLY SAFER (some releases that used to attempt a raycast now snap back before
 * ever reaching one; none that used to snap back now fire).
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
  const outcome = await submitBuildTransportPlacement(target.uiRouteId, staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'building'` release (Iteration 5, doc 09 §3.5/§5/§6): WORKER-shaped — no map target at
 * all, `PurchaseBuildingOrModule` for a Building upgrade is matched purely on the `BuildingDefId`
 * (`matchPurchaseBuildingOrModule`, `commandBridge.ts`) — gated on the shared `isSubmitReleaseNow`
 * (outside the parking rect AND not over another modal).
 *
 * [Iteration 11, M6b] `drag.funding` — captured at drag-start, see this file's header — picks which
 * of the two building/module commands this release submits, the exact `releaseTechnologyPlacement`
 * fork one command over. `undefined`/`'order'` takes the pre-M6b branch unchanged.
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
      : await submitPurchaseBuildingOrModulePlacement(gesture, staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/** `kind: 'module'` release (Iteration 5, doc 09 §3.5/§5/§6): same WORKER-shaped rule as
 *  buildings above, matched on the composite `ModuleDefId` (`{race, type}`) instead of a bare
 *  `BuildingDefId`. [Iteration 11, M6b] Same `drag.funding` fork as `releaseBuildingPlacement`. */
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
      : await submitPurchaseBuildingOrModulePlacement(gesture, staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'technology'` release (Iteration 6, doc 10 §6): WORKER-shaped — `PurchaseTechnology` has
 * no map target at all, so this is the shared `isSubmitReleaseNow` gate (outside the Staging rect
 * AND not over another modal) plus the same capture-remove-submit-or-restore sequence the four
 * kinds above use, byte for byte. The one thing worth saying out loud: an UNDER-STAGED release is
 * answered by `submitPurchaseTechnologyPlacement` itself, before any network call, so the item
 * comes back into the cart on an honest toast rather than on a server round-trip (doc 05's
 * acceptance line for step 19).
 *
 * A SUCCESSFUL purchase ends the Research order. Nothing here acts on that: the cart entry is
 * already gone (removed before the submit), and the overlay closes only when the next re-seed
 * carries no `ResearchFrame` and `handleBuildStepChange`/`buildOverlayLifecycleAction` observe the
 * page transition — never because this function decided the order was over.
 *
 * [Iteration 6, Stream I-b] `drag.funding` — captured at drag-start, see this file's header —
 * picks which of the two technology commands this release submits. Everything around that one
 * ternary (the release gate, the cart capture/restore, the `spent` consume) is shared, because both
 * commands are the same gesture with the same payment composed the same way. `undefined`/`'order'`
 * takes the M13 branch unchanged.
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
 * `kind: 'base'` release (Iteration 5, doc 09 §4/§5): UNIT-shaped — unlike buildings/modules, a
 * base HAS a map target, so this resolves an area under the cursor
 * (`resolveBasePlacementTarget`, a thin reuse of `resolveBuildPlacementTarget`'s raycast — see
 * that resolver's own header) and submits the composed `BuildBase`. No `isSubmitReleaseNow` gate
 * (doc 09 §6 names only workers/transports/buildings/modules — see this file's header) and no
 * `PendingUnit`-equivalent provisional token, mirroring `releaseTransportPlacement`'s own reasoning
 * (no `UnitModel` this represents; the ~1-RTT re-seed lands the real base marker just as promptly).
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
  const outcome = await submitBuildBasePlacement(target.uiPlanetId, target.areaIndex, staged, drag.cost)

  if (outcome.kind === 'ok') {
    if (outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
    return
  }
  useBuildStore.getState().restoreItem(item)
}

/**
 * `kind: 'grantedUnit'` release (Iteration 11, M7, doc
 * `.../iteration11/03-resolution-kinds/01-gainUnits.md` §5): UNIT-shaped in its target resolution —
 * a granted unit HAS a map destination, so this resolves the area under the cursor and submits the
 * `PlayEventCard` the server is offering for exactly that (card, option, area).
 *
 * **The rollback is where it diverges from every other release in this file, and the difference is
 * the point.** The seven above capture a `buildStore` cart entry before submitting and
 * `restoreItem` it on rejection. **There is no cart item here.** The staging tile is a
 * `legal`-derived READ (`live/liveReact.ts`'s `useGrantedUnitOffers`), not client state: on a
 * rejection the tile simply keeps rendering, because `legal` still offers it, and the next re-seed
 * removes it if it no longer does. Adding a restore path would create a second source of truth for
 * a tile that already has one — which is also why this function touches `buildStore` not at all,
 * and why `placementDrag.test.ts` asserts `restoreItem` is never called on a rejected granted-unit
 * submit.
 *
 * **No provisional `PendingUnit` token either.** `addPending` is keyed on a single `unitDefId`, and
 * a gift branch can grant several units of several types atomically (Reinforcements' Marine + Siege
 * Tank); rendering N provisional tokens stacked at one ground point would be worse feedback than
 * none. This follows `releaseTransportPlacement`/`releaseBasePlacement`'s own reasoning verbatim —
 * the ~1-RTT re-seed lands the real units just as promptly. (A deviation from doc §5's sketched
 * sequence, which assumed the one-unit shape.)
 *
 * **No `isSubmitReleaseNow` gate**, matching `unit`/`base`: a raycast-resolved area drop already
 * requires landing ON a real registered, ACCEPTING target — and `AreaMarkers`' `accepts` for this
 * payload is itself a `legal` presence check — so a release over a DOM panel essentially never
 * resolves to anything in the first place.
 *
 * **The submit goes through the resolved target's own `onDrop`**, not through a submit call made
 * here — `hud/setup/SetupStaging.tsx`'s `'setupUnit'` release does exactly this, and it keeps
 * `AreaMarkers.tsx` the single place where "what does a drop on a planet area MEAN" is answered,
 * for this payload kind as for the four before it. The shared half stays the search
 * (`resolveSceneDropTarget`), never the commit — hookup guide §3.7's settled rule.
 */
function releaseGrantedUnitPlacement(
  drag: Extract<PlacementDrag, { kind: 'grantedUnit' }>,
  clientX: number,
  clientY: number,
): void {
  const payload = { kind: 'grantedUnit' as const, id: grantedUnitDropId(drag.cardId, drag.optionIndex) }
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
  /** [Iteration 13, M2] The pressing pointer's id, so the press session can filter every event by
   *  it (doc 02 §4, hazard H13). OPTIONAL, and additively so: every real event this hook is bound
   *  to — a DOM `PointerEvent`, a React synthetic one, an R3F `ThreeEvent<PointerEvent>` — carries
   *  one, but the hand-rolled press fakes this repo's tests build do not, and they must keep
   *  type-checking and behaving unmodified. Absent ⇒ `pointerIdOf` yields `ADOPT_FIRST_POINTER_ID`
   *  and the session latches onto the first event it sees. */
  pointerId?: number
}

/**
 * One parked item's press lifecycle. Returns the `onPointerDown` handler to bind.
 *
 * `startDrag` is passed IN rather than pulled from `useBuildDrag()` inside the caller: the parked
 * models live inside the parking `<Canvas>` (a separate R3F reconciler), so the context is read
 * once in `StagingModal` — plain DOM, unambiguously under the provider — and threaded down as
 * a prop, exactly as `onHoverItem` already is. No reliance on context crossing the renderer.
 *
 * On press: record the origin and bind window listeners. On the first move past the threshold the
 * drag begins (placement state + the free `AreaMarkers` ring-highlight via `buildDragStore.setActive`
 * for `kind: 'unit'` only, plus the first ground sample for every kind) and this hook hands the
 * pointer over to `BuildDragProvider`'s listeners. A release before that threshold is the
 * prototype's remove-on-click, unchanged, for any kind.
 *
 * `raceCosts` (Iteration 4 follow-up, doc 04 §8): only consulted for `kind: 'worker'`/`'transport'`
 * — the printed cost is captured into the `PlacementDrag` at drag-start (see that type's own
 * header in `state/placementStore.ts` for why here rather than re-derived at release time).
 */
export function useStagingItemPress(opts: {
  item: PlacedItem
  /** Whether this item may be dragged onto the map at all (live mode — see
   *  `stagingDraggability.ts`; no longer gated on any per-item legality check). */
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

      // [Iteration 13, M2] `detach` is now the pointer session's own disposer (idempotent, and safe
      // to call from inside any handler). Assigned after `beginPointerSession` returns, below; the
      // handlers only ever run from an event, i.e. long after that.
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
          // Free reuse: this is the same store `AreaMarkers` already watches, so every legal area
          // ring-highlights for the dragged unit type with nothing new built (doc 04 §3).
          useBuildDragStore.getState().setActive(current.item.unitDefId)
          beginCardDropTargets(current.item.unitDefId)
        } else if (current.item.kind === 'worker' || current.item.kind === 'transport') {
          usePlacementStore.getState().startDrag({
            kind: current.item.kind,
            placedItemId: current.item.id,
            label: current.label,
            origin: { x: current.item.x, y: current.item.y },
            cost: current.item.kind === 'worker' ? current.raceCosts.worker : current.raceCosts.transport,
          })
        } else if (current.item.kind === 'building' && current.item.buildingDefId) {
          // [Iteration 11, M6b] `funding` and `cost` come from one resolution, so the price always
          // belongs to the command this drag will actually submit (see this file's header).
          const building = buildingOrModuleFunding({ kind: 'building', buildingDefId: current.item.buildingDefId })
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
          const mod = buildingOrModuleFunding({ kind: 'module', moduleDefId: current.item.moduleDefId })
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
          // [Iteration 6, Stream I-b] `funding` and `cost` come from one resolution, so the price
          // always belongs to the command this drag will actually submit (see this file's header).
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
      // [Iteration 13, M2 — doc 02 §4.3] The abort path for the PRESS, which is a strictly smaller
      // thing than the drag it may hand over to. Two cases, and neither has anything to unwind:
      //  - the threshold was never crossed (`started === false`): nothing was started, and the
      //    press is simply abandoned — deliberately NOT routed to `onClick`, because a cancelled
      //    press is not a click and must not remove the parked item;
      //  - the threshold WAS crossed: this session disposed itself at that moment and
      //    `BuildDragProvider` owns the pointer, so its own `onCancel` runs `cancelPlacementDrag`.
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
