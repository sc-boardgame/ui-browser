/**
 * Center-top parking-space modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`,
 * opened together with the building modal). Two parts, per the feature brief:
 *   - a FREE-DROP area (no snapping): the `<StagingCanvas>` where worker/transport/unit models
 *     dragged from the building modal land at their exact drop position. The area's DOM element is
 *     registered as the drag drop target (`stagingDropTarget.ts`) so `BuildDragContext` can
 *     hit-test releases against it.
 *   - TWO labelled readout areas below it (Iteration 4, doc .../iteration4/03 §5 — replaces the
 *     old single `crystal N gas N` cost strip, which used to show the resource-cost marker art
 *     alongside the numbers — a real, full-quality shared strip, `resourcemarkers.jpg`, not a
 *     git-lfs placeholder; see `buildAssets.ts`'s header):
 *       - **Requested** — the whole cart's cost, unchanged arithmetic
 *         (`totalCost(placedItemsToBuildItems(items), tracks, raceCosts)`, `buildCost.ts`, already
 *         pure + tested). Only the labels changed — the blue resource is called Minerals now,
 *         see `resourceLabels.ts` for the terminology guardrail.
 *       - **Available** — what the player has actually staged so far, by dragging workers onto
 *         resource cards in the resource modal (`availableFromStaging`, `buildResources.ts`). A
 *         mismatched (shortfall) number is TINTED — a display comparison, never a legality check;
 *         the server is still the only authority on whether a payment is accepted.
 *
 * Requested vs. Available is NOT "how much is left to pay" — the engine builds exactly ONE unit
 * per `BuildUnit` command, so **Requested is the cart total; a placement pays what is staged
 * now.** If the whole cart's worth is staged and only one item is placed, the server answers
 * `IncorrectResourcePayment` and the drop rolls back (Stream D) — honest, and free of any
 * client-side partitioning rule (doc 03 §6). To make that legible rather than surprising, hovering
 * a parked piece shows its OWN cost in a small chip (`itemCost`, `buildCost.ts` — no new
 * arithmetic), via `StagingCanvas`'s `onHoverItem`.
 *
 * Client-only prototype for the CART shape itself: composing items is still local (`buildStore`).
 * The PAYMENT half (Available, and the submitted command) is real staged-worker state
 * (`buildStagingStore`) fed by the resource modal's `'staging'` mode — nothing here computes
 * worker placement, it only reads the same store.
 *
 * [Iteration 4, item 5 — doc .../iteration4/04] A parked **unit** can be dragged out of this modal
 * onto the map, which sends a real `BuildUnit` carrying the staged payment.
 *
 * **Iteration 4 follow-up (doc 04 §8, now built)**: parked **worker** and **transport** items are
 * ALSO map-draggable in live mode now — they were originally excluded because they're different
 * commands with no planet-area target: `BuildWorkers(order, count, payment)` has no map target at
 * all (dragging one anywhere OUTSIDE this modal's own drop area fires it, count always `1` per
 * dragged item), and `BuildTransport(order, route, payment)` targets a route/z-axis snappoint
 * instead of a planet area. Both gestures reuse the exact same payment-composition and cart-
 * rollback discipline the unit gesture already established — see `hud/build/placementDrag.ts`'s
 * `releaseWorkerPlacement`/`releaseTransportPlacement`.
 *
 * **The gesture is live-only in every case** (doc 04 §7). In mock mode no parked item is draggable
 * to the map at all and the footer says so, rather than a second optimistic `gameStore` mutation
 * being added for commands that have a real path (`12-live-map.md` §12.4.2's no-optimism
 * decision). Click-to-remove is unchanged in both modes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { cardId } from '../../engine/types'
import type { BuildingTrack, RaceBuildCosts, Race, ResourceCost } from '../../engine/types'
import { FACTION_BY_SLUG } from '../../state/factions'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { usePlacementStore } from '../../state/placementStore'
import { CardEnlargedOverlay } from '../common/CardEnlargedOverlay'
import { ownTechnologyCardId } from './ownTechnologyCard'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { useBuildingOrModuleCosts, useIsLiveMode, useOverlayPage, useTechnologyCosts } from '../../live/liveReact'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import { useBuildDrag } from './buildDragApi'
import { itemCost, totalCost } from './buildCost'
import { placedItemsToBuildItems } from './buildComposition'
import { autoAllocateWorkers, availableFromStaging } from './buildResources'
import { stagedTokens } from '../../state/buildStaging'
import { itemsForPage } from './buildStepItems'
import { BuildStepIndicator } from './BuildStepIndicator'
import { StagingCanvas } from './StagingCanvas'
import { useBuildStore } from './buildStore'
import { setStagingDropElement } from './stagingDropTarget'
import { useLongPressHover } from '../common/useLongPressHover'

const CRYSTAL_ICON = '/assets/resources/crystal-blank.png'
const GAS_ICON = '/assets/resources/gas-blank.png'

/** The one-line footer shown in mock mode, where the parking→map placement gesture doesn't exist
 *  (doc .../iteration4/04 §7). Mirrors `resourceModalPolicy.ts`'s live-hint convention. Generic
 *  "placement" (not "unit placement") since the Iteration 4 follow-up extended this to
 *  worker/transport items too — doc 04 §8. */
const STAGING_PLACEMENT_HINT = 'placement needs a live Build order'

/** One Requested/Available area: a labelled box holding the two type numbers. `shortfall` tints
 *  the numbers that fall short of `compareTo` (Available vs. Requested) — cosmetic only. */
function ResourceArea({
  label,
  cost,
  shortfallAgainst,
}: {
  label: string
  cost: ResourceCost
  /** When given, a type whose `cost` value is LESS than the corresponding value here is tinted
   *  as a shortfall (display comparison only — see the file header). */
  shortfallAgainst?: ResourceCost
}) {
  return (
    <div className="staging-modal__resource-area">
      <span className="staging-modal__resource-area-label">{label}</span>
      <div className="staging-modal__resource-values">
        <span
          className={`staging-modal__resource-item staging-modal__resource-item--crystal${
            shortfallAgainst && cost.crystal < shortfallAgainst.crystal
              ? ' staging-modal__resource-item--shortfall'
              : ''
          }`}
        >
          <img className="staging-modal__resource-icon" src={CRYSTAL_ICON} alt="" draggable={false} />
          {RESOURCE_LABEL.crystal} <strong>{cost.crystal}</strong>
        </span>
        <span
          className={`staging-modal__resource-item staging-modal__resource-item--gas${
            shortfallAgainst && cost.gas < shortfallAgainst.gas ? ' staging-modal__resource-item--shortfall' : ''
          }`}
        >
          <img className="staging-modal__resource-icon" src={GAS_ICON} alt="" draggable={false} />
          {RESOURCE_LABEL.gas} <strong>{cost.gas}</strong>
        </span>
      </div>
    </div>
  )
}

export function StagingModal({
  race,
  color,
  leaderSlug,
  tracks,
  raceCosts,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
  raceCosts: RaceBuildCosts
}) {
  const items = useBuildStore((s) => s.items)
  const clearItems = useBuildStore((s) => s.clearItems)
  const resourceCards = useGameStore((s) => s.localPlayer.resourceCards)
  const buildings = useGameStore((s) => s.catalog.buildings)
  const modules = useGameStore((s) => s.catalog.modules)
  const staged = useBuildStagingStore((s) => s.staged)
  const dropRef = useRef<HTMLDivElement | null>(null)
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null)

  /**
   * [Iteration 13, M5 — long-press as hover, doc `.../iteration13/02-platform-foundations.md` §5.2]
   * `onHoverItem` is passed straight to `<StagingCanvas>` below, exactly as it always was — the
   * per-item `onPointerOver`/`onPointerOut` that call it live in `StagingCanvas.tsx`'s `ParkedItem`,
   * a file this milestone does not own (`04-milestones.md` §2 M5's own file list names only THIS
   * file for this call site) and does not touch. That raw `onPointerOver`/`onPointerOut` pair fires
   * at first contact for touch exactly like every other call site's did before this milestone (see
   * `useLongPressHover.ts`'s own header) — this milestone cannot gate it at the SOURCE the way the
   * other four call sites gate theirs, because that source carries no `pointerType`/travel data
   * through `onHoverItem`'s `(id: string | null) => void` signature to gate WITH.
   *
   * The fix lives entirely on this side of the boundary instead: `rawHoveredItemIdRef` always
   * records the latest id `StagingCanvas` reports (so the long-press timer below has something to
   * apply once it fires), and `pointerTypeRef` — kept current by a CAPTURE-phase listener on
   * `dropRef` (below; capture runs before the canvas's own target-phase listener, so it is never a
   * tick behind the very `pointerover` that triggers the first `onHoverItem` call of a touch) —
   * decides whether `handleHoverItem` applies an id to `hoveredItemId` immediately (mouse — BYTE-
   * IDENTICAL to this file's pre-existing behaviour, and what keeps
   * `StagingModal.technologyHover.test.tsx` passing unmodified, since that suite never dispatches a
   * pointer event and `pointerTypeRef` stays at its `'mouse'` default) or leaves it for the gated
   * `longPressHover` trigger below to apply after `LONG_PRESS_MS`.
   */
  const rawHoveredItemIdRef = useRef<string | null>(null)
  const pointerTypeRef = useRef<string>('mouse')
  const longPressHover = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    onHoverStart: () => setHoveredItemId(rawHoveredItemIdRef.current),
    onHoverEnd: () => setHoveredItemId(null),
  })
  const handleHoverItem = useCallback((id: string | null) => {
    rawHoveredItemIdRef.current = id
    if (pointerTypeRef.current !== 'mouse') {
      // Non-mouse: never apply a hover START immediately — only the long-press timer above may.
      // A hover END (id === null) is always safe/immediate to apply, mirroring what `onPointerOut`
      // already did for every pointer type before this milestone.
      if (id === null) setHoveredItemId(null)
      return
    }
    setHoveredItemId(id)
  }, [])

  useEffect(() => {
    const el = dropRef.current
    if (!el) return
    const trackPointerType = (e: Event) => {
      pointerTypeRef.current = (e as PointerEvent).pointerType
    }
    // Capture, not bubble: must observe the pointer's type before StagingCanvas's own
    // target-phase `pointerover` handler (inside the `<canvas>`) fires `onHoverItem` for the very
    // first contact of a press — see this block's own comment above.
    el.addEventListener('pointerover', trackPointerType, true)
    el.addEventListener('pointerdown', trackPointerType, true)
    return () => {
      el.removeEventListener('pointerover', trackPointerType, true)
      el.removeEventListener('pointerdown', trackPointerType, true)
    }
  }, [])

  const live = useIsLiveMode()
  // Read here, in DOM-land under `<BuildDragProvider>`, and threaded into the parking `<Canvas>` —
  // see `StagingCanvas`'s header for why the context is not read inside the canvas itself.
  const { startDrag } = useBuildDrag()

  // Register the free-drop area as the drag drop target for its mounted lifetime (see
  // stagingDropTarget.ts — the building modal's drag hook reads its live rect on release).
  useEffect(() => {
    setStagingDropElement(dropRef.current)
    return () => setStagingDropElement(null)
  }, [])

  // [Iteration 6, doc 10 §5] A parked technology is priced from the OFFERED `PurchaseTechnology`'s
  // own payment (never a catalog lookup by name — see `buildCost.technologyCost`), so both readouts
  // below take the offered-cost map alongside the three catalog maps. `{}` in mock mode and
  // whenever nothing is on offer, which is exactly the zero-cost degrade `itemCost` already has for
  // every unrecognized id.
  const technologyCosts = useTechnologyCosts()
  // [reported live: a staged technology showed no cost] The SECOND pricing source `buildCost.
  // technologyCost` consults, for a technology staged from the Inventory (browsable with no
  // Research order open at all, so `technologyCosts` above is empty for it): that copy's own
  // printed `CardDef.cost`, keyed by the exact `CardId` the drag carried. Passing the whole
  // `catalog.cards` map — rather than deriving a `CardId -> ResourceCost` one here — keeps this a
  // plain reference read with no per-render allocation to memoize.
  const cards = useGameStore((s) => s.catalog.cards)
  // [Iteration 11, M6b] `useTechnologyCosts`'s sibling for a parked `'building'`/`'module'` item
  // funded by an Event card (Base Construction/Brilliant Engineering) — see that hook's own doc
  // comment for why there is no plain-purchase offered-cost map to merge with here.
  const buildingOrModuleCosts = useBuildingOrModuleCosts()

  // [maintainer: the staging no longer clears itself between Build steps] So it can hold items
  // from a step that has already ended; Requested — and the Auto allocation below — count only the
  // items the CURRENT step can build (`buildStepItems.ts`). No order driving the overlay (mock
  // mode, browsing) keeps every item, as before.
  const page = useOverlayPage()
  const stepItems = useMemo(() => itemsForPage(items, live ? page : null), [items, live, page])

  const requested = useMemo(
    () =>
      totalCost(
        placedItemsToBuildItems(stepItems),
        tracks,
        raceCosts,
        buildings,
        modules,
        technologyCosts,
        cards,
        buildingOrModuleCosts.buildings,
        buildingOrModuleCosts.modules,
      ),
    [stepItems, tracks, raceCosts, buildings, modules, technologyCosts, cards, buildingOrModuleCosts],
  )
  const available = useMemo(() => availableFromStaging(staged, resourceCards), [staged, resourceCards])

  // The resource overview's Auto toggle (`buildStagingStore.autoAllocate`): re-stage the workers
  // whenever what they must pay for, or what they can be placed on, actually changes. Keyed on the
  // VALUES rather than the arrays' identities, because every live re-seed hands back fresh arrays
  // with the same contents — re-running on those would undo a hand-placed tweak for nothing.
  const autoAllocate = useBuildStagingStore((s) => s.autoAllocate)
  const workersAvailable = useGameStore((s) => s.localPlayer.workers.available)
  // Marked resource tokens pay their share first (`stagedToPaymentWire` spends them before any
  // worker), so Auto only places workers for what is left.
  const tokens = stagedTokens(staged)
  const workerRequested = {
    crystal: Math.max(0, requested.crystal - tokens.crystal),
    gas: Math.max(0, requested.gas - tokens.gas),
  }
  const autoAllocationKey = autoAllocate
    ? JSON.stringify([
        workerRequested.crystal,
        workerRequested.gas,
        workersAvailable,
        resourceCards.map((c) => [c.id, c.type, c.value, c.workersPlaced, c.depletionState ?? 'NONE', !!c.isDefault]),
      ])
    : null
  const autoInputsRef = useRef({ requested: workerRequested, resourceCards, workersAvailable })
  autoInputsRef.current = { requested: workerRequested, resourceCards, workersAvailable }
  useEffect(() => {
    if (autoAllocationKey === null) return
    const inputs = autoInputsRef.current
    useBuildStagingStore
      .getState()
      .setStaged(autoAllocateWorkers(inputs.requested, inputs.resourceCards, inputs.workersAvailable))
  }, [autoAllocationKey])

  const hoveredItem = hoveredItemId ? items.find((it) => it.id === hoveredItemId) : undefined

  // [maintainer request] Hovering a parked TECHNOLOGY pops the same prominent enlarged card the
  // Inventory's own tiles show — same component, same `'stagingBelow'` anchor, so the two surfaces
  // can never drift apart (`hud/common/CardEnlargedOverlay.tsx`, extracted from `<Card>` for
  // exactly this: a parked card is an R3F mesh, so there is no `<Card>` to hover and no preview
  // rect to grow from).
  //
  // **It must vanish the moment a drag starts** — the maintainer's own caveat, and a real hazard
  // rather than a nicety: `StagingCanvas`'s `ParkedItem` returns `null` while its own placement
  // drag is in flight, so the mesh UNMOUNTS mid-gesture and may never emit the `onPointerOut` that
  // would otherwise clear `hoveredItemId`. Gating on `placementStore.drag` (a discrete
  // start/end-only subscription, never a per-move one) closes that hole for every kind of drag at
  // once, rather than relying on a pointer event that provably may not arrive.
  const placementDragging = usePlacementStore((s) => s.drag !== null)
  const faction = FACTION_BY_SLUG[leaderSlug]
  const hoveredTechnologyCardId = useGameStore((s) => {
    if (placementDragging || hoveredItem?.kind !== 'technology' || !hoveredItem.technologyId) return undefined
    // Same two-step resolution the canvas itself uses for the parked model's texture: the exact
    // staged copy when the drag carried one, else the viewer's OWN faction's copy of that design
    // (never the catalog's globally-lowest id — see `ownTechnologyCard.ts`'s header).
    return hoveredItem.technologyCardId !== undefined
      ? cardId(hoveredItem.technologyCardId)
      : ownTechnologyCardId(hoveredItem.technologyId, faction, s.catalog)
  })
  const hoveredCost = hoveredItem
    ? itemCost(
        placedItemsToBuildItems([hoveredItem])[0]!,
        tracks,
        raceCosts,
        buildings,
        modules,
        technologyCosts,
        cards,
        buildingOrModuleCosts.buildings,
        buildingOrModuleCosts.modules,
      )
    : undefined

  return (
    <div className="staging-modal">
      <div className="staging-modal__header">
        <h2 className="staging-modal__title">Staging</h2>
        {live && <BuildStepIndicator page={page} variant="staging" />}
        <button
          type="button"
          className="staging-modal__clear"
          onClick={clearItems}
          disabled={items.length === 0}
        >
          Clear
        </button>
      </div>

      <div
        ref={dropRef}
        className="staging-modal__drop"
        aria-label="Parking space free-drop area"
        onPointerDown={longPressHover.onPointerDown}
        onPointerMove={longPressHover.onPointerMove}
        onPointerUp={longPressHover.onPointerUp}
        onPointerCancel={longPressHover.onPointerCancel}
        onPointerLeave={longPressHover.onPointerLeave}
      >
        <StagingCanvas
          items={items}
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          raceCosts={raceCosts}
          startDrag={startDrag}
          onHoverItem={handleHoverItem}
        />
        {items.length === 0 && (
          <p className="staging-modal__hint">Drag workers, transports and units here</p>
        )}
        {hoveredCost && (
          // doc 03 §6's "a small `2◆ 1▲` chip" — one extra readout, no new arithmetic
          // (`itemCost`, already pure + tested).
          <div className="staging-modal__item-cost-chip" aria-hidden="true">
            <span className="staging-modal__item-cost-chip-value staging-modal__item-cost-chip-value--crystal">
              {hoveredCost.crystal}◆
            </span>
            <span className="staging-modal__item-cost-chip-value staging-modal__item-cost-chip-value--gas">
              {hoveredCost.gas}▲
            </span>
          </div>
        )}
      </div>

      <div className="staging-modal__resources">
        <ResourceArea label="Requested" cost={requested} />
        <ResourceArea label="Available" cost={available} shortfallAgainst={requested} />
      </div>

      {/* Mock mode: the map placement gesture doesn't exist (doc 04 §7). Same hint style the
          resource modal uses for its own live-mode gating. */}
      {!live && <p className="staging-modal__placement-hint">{STAGING_PLACEMENT_HINT}</p>}

      {/* The hovered parked technology's own card, big enough to read — see the
          `hoveredTechnologyCardId` selector above for when it shows and why the drag gate is
          there. No pointer handlers: the pointer is over the 3D canvas, not this overlay, and
          giving it its own enter/leave would fight the canvas's `onPointerOver`/`onPointerOut`. */}
      {hoveredTechnologyCardId !== undefined && (
        <CardEnlargedOverlay id={hoveredTechnologyCardId} anchor="stagingBelow" />
      )}
    </div>
  )
}
