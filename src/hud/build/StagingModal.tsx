/**
 * Center-top parking-space modal content (rendered inside a reusable `<Modal>` by
 * `BuildOverlay`, opened together with the building modal).
 *
 * Requested vs. Available is NOT "how much is left to pay" — the engine builds exactly ONE unit
 * per `BuildUnit` command, so **Requested is the cart total; a placement pays what is staged
 * now.**
 *
 * Client-only prototype for the CART shape itself: composing items is still local
 * (`buildStore`).
 *
 * **The gesture is live-only in every case**.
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
import {
  useBuildingOrModuleCosts,
  useBuildSpecialOrderInfo,
  useIsLiveMode,
  useOverlayPage,
  useTechnologyCosts,
} from '../../live/liveReact'
import type { OverlayPage } from '../../live/buildStepFlow'
import { RESOURCE_ICON_ART } from '../left/playerCardArt'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import { useBuildDrag } from './buildDragApi'
import { itemCost, totalCost } from './buildCost'
import { placedItemsToBuildItems } from './buildComposition'
import type { PlacedItem } from './buildComposition'
import {
  autoAllocateWorkers,
  availableFromStaging,
  resourceHeadroom,
  withSpecialOrderDiscount,
} from './buildResources'
import { stagedTokens } from '../../state/buildStaging'
import { useBuildPlace } from '../../live/useTurnLine'
import { itemsForPage } from './buildStepItems'
import { BuildStepIndicator } from './BuildStepIndicator'
import { StagingCanvas } from './StagingCanvas'
import { useBuildStore } from './buildStore'
import { setStagingDropElement } from './stagingDropTarget'
import { useLongPressHover } from '../common/useLongPressHover'

/**
 * The one-line footer shown in mock mode, where the parking→map placement gesture doesn't exist.
 * Mirrors `resourceModalPolicy.ts`'s live-hint convention.
 */
const STAGING_PLACEMENT_HINT = 'You can place these once you play a Build order.'

/** What is in the staging looks paid for and done, but nothing is sent before it is dragged out. */
function notBuiltYet(items: readonly PlacedItem[], page: OverlayPage | null): string {
  const verb = page === 'TECHNOLOGY' ? 'bought' : 'built'
  const now = page !== null && itemsForPage(items, page).length > 0
  return now ? `Not ${verb} yet: drag onto the map` : `Not ${verb} yet`
}

/** How much of the price the staged workers and tokens cover, one square per resource. */
function PaymentMeter({
  type,
  paid,
  due,
  discounted,
}: {
  type: 'crystal' | 'gas'
  paid: number
  due: number
  /** A special order's discount is taken off this resource. */
  discounted: boolean
}) {
  const short = paid < due
  return (
    <div
      className={`staging-modal__meter staging-modal__meter--${type}${short ? ' staging-modal__meter--short' : ''}`}
    >
      <img
        className="staging-modal__resource-icon"
        src={RESOURCE_ICON_ART[type]}
        alt=""
        draggable={false}
      />
      <span className="staging-modal__meter-value">
        <strong>{paid}</strong>/<strong>{due}</strong> paid
      </span>
      {discounted && <span className="staging-modal__meter-discount">1 off</span>}
      <span className="staging-modal__meter-name">{RESOURCE_LABEL[type]}</span>
      <span className="staging-modal__meter-track" aria-hidden="true">
        {Array.from({ length: Math.max(paid, due, 1) }, (_, i) => (
          <i key={i} className={i < paid ? 'is-paid' : i < due ? 'is-due' : undefined} />
        ))}
      </span>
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
   * The fix lives entirely on this side of the boundary instead: `rawHoveredItemIdRef` always
   * records the latest id `StagingCanvas` reports, and `pointerTypeRef` — kept current by a
   * CAPTURE-phase listener on `dropRef` — decides whether `handleHoverItem` applies an id to
   * `hoveredItemId` immediately (mouse — BYTE- IDENTICAL to this file's pre-existing behaviour,
   * and what keeps `StagingModal.technologyHover.test.tsx` passing unmodified, since that suite
   * never dispatches a pointer event and `pointerTypeRef` stays at its `'mouse'` default) or
   * leaves it for the gated `longPressHover` trigger below to apply after `LONG_PRESS_MS`.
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

  // A parked technology is priced from the OFFERED `PurchaseTechnology`'s own payment (never a
  // catalog lookup by name — see `buildCost.technologyCost`), so both readouts below take the
  // offered-cost map alongside the three catalog maps.
  const technologyCosts = useTechnologyCosts()
  // The SECOND pricing source `buildCost. technologyCost` consults, for a technology staged from
  // the Inventory: that copy's own printed `CardDef.cost`, keyed by the exact `CardId` the drag
  // carried. Passing the whole `catalog.cards` map — rather than deriving a `CardId ->
  // ResourceCost` one here — keeps this a plain reference read with no per-render allocation to
  // memoize.
  const cards = useGameStore((s) => s.catalog.cards)
  // `useTechnologyCosts`'s sibling for a parked `'building'`/`'module'` item funded by an Event
  // card (Base Construction/Brilliant Engineering) — see that hook's own doc comment for why
  // there is no plain-purchase offered-cost map to merge with here.
  const buildingOrModuleCosts = useBuildingOrModuleCosts()

  // So it can hold items from a step that has already ended or is still to come. Requested — and
  // the Auto allocation below — count EVERY staged item, whatever the current step
  // (ui-browser#135: "requested resources for ALL things in the staging area"); the page only
  // drives the step indicator.
  const page = useOverlayPage()
  const place = useBuildPlace()

  const { requested, discountable } = useMemo(() => {
    const price = (of: PlacedItem[]) =>
      totalCost(
        placedItemsToBuildItems(of),
        tracks,
        raceCosts,
        buildings,
        modules,
        technologyCosts,
        cards,
        buildingOrModuleCosts.buildings,
        buildingOrModuleCosts.modules,
      )
    // A Build order's discount never covers a technology.
    return {
      requested: price(items),
      discountable: price(items.filter((item) => item.kind !== 'technology')),
    }
  }, [items, tracks, raceCosts, buildings, modules, technologyCosts, cards, buildingOrModuleCosts])
  const available = useMemo(
    () => availableFromStaging(staged, resourceCards),
    [staged, resourceCards],
  )
  const specialOrder = useBuildSpecialOrderInfo()
  const discountOpen = !!specialOrder?.special && !specialOrder.discountUsed
  const priceWhenPaying = (payable: ResourceCost) =>
    discountOpen ? withSpecialOrderDiscount(requested, discountable, payable) : requested
  const due = priceWhenPaying(available)

  // The resource overview's Auto toggle (`buildStagingStore.autoAllocate`): re-stage the workers
  // whenever what they must pay for, or what they can be placed on, actually changes. Keyed on the
  // VALUES rather than the arrays' identities, because every live re-seed hands back fresh arrays
  // with the same contents — re-running on those would undo a hand-placed tweak for nothing.
  const autoAllocate = useBuildStagingStore((s) => s.autoAllocate)
  const workersAvailable = useGameStore((s) => s.localPlayer.workers.available)
  // Marked resource tokens pay their share first (`stagedToPaymentWire` spends them before any
  // worker), so Auto only places workers for what is left.
  const tokens = stagedTokens(staged)
  const headroom = resourceHeadroom(resourceCards)
  const autoPrice = priceWhenPaying({
    crystal: headroom.crystal + tokens.crystal,
    gas: headroom.gas + tokens.gas,
  })
  const workerRequested = {
    crystal: Math.max(0, autoPrice.crystal - tokens.crystal),
    gas: Math.max(0, autoPrice.gas - tokens.gas),
  }
  const autoAllocationKey = autoAllocate
    ? JSON.stringify([
        workerRequested.crystal,
        workerRequested.gas,
        workersAvailable,
        resourceCards.map((c) => [
          c.id,
          c.type,
          c.value,
          c.workersPlaced,
          c.depletionState ?? 'NONE',
          !!c.isDefault,
        ]),
      ])
    : null
  const autoInputsRef = useRef({ requested: workerRequested, resourceCards, workersAvailable })
  autoInputsRef.current = { requested: workerRequested, resourceCards, workersAvailable }
  useEffect(() => {
    if (autoAllocationKey === null) return
    const inputs = autoInputsRef.current
    useBuildStagingStore
      .getState()
      .setStaged(
        autoAllocateWorkers(inputs.requested, inputs.resourceCards, inputs.workersAvailable),
      )
  }, [autoAllocationKey])

  const hoveredItem = hoveredItemId ? items.find((it) => it.id === hoveredItemId) : undefined

  // Hovering a parked TECHNOLOGY pops the same prominent enlarged card the Inventory's own tiles
  // show — same component, same `'stagingBelow'` anchor, so the two surfaces can never drift
  // apart (`hud/common/CardEnlargedOverlay.tsx`, extracted from `<Card>` for exactly this: a
  // parked card is an R3F mesh, so there is no `<Card>` to hover and no preview rect to grow
  // from).
  const placementDragging = usePlacementStore((s) => s.drag !== null)
  const faction = FACTION_BY_SLUG[leaderSlug]
  const hoveredTechnologyCardId = useGameStore((s) => {
    if (placementDragging || hoveredItem?.kind !== 'technology' || !hoveredItem.technologyId)
      return undefined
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
        <h2 className="staging-modal__title">{place ? `Build on ${place}` : 'Staging'}</h2>
        {live && <BuildStepIndicator page={page} />}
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
        <div className="staging-modal__pieces">
          <StagingCanvas
            items={items}
            race={race}
            color={color}
            leaderSlug={leaderSlug}
            raceCosts={raceCosts}
            startDrag={startDrag}
            onHoverItem={handleHoverItem}
          />
        </div>
        {items.length === 0 && (
          <p className="staging-modal__hint">
            {page === 'TECHNOLOGY'
              ? 'Drag a technology card here, then onto the map to buy it'
              : 'Add things here, then drag them onto the map to build'}
          </p>
        )}
        {items.length > 0 && (
          <button
            type="button"
            className="staging-modal__clear"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={clearItems}
          >
            Clear
          </button>
        )}
        {hoveredCost && (
          <div className="staging-modal__item-cost-chip" aria-hidden="true">
            <span className="staging-modal__item-cost-chip-value staging-modal__item-cost-chip-value--crystal">
              {hoveredCost.crystal} {RESOURCE_LABEL.crystal.toLowerCase()}
            </span>
            <span className="staging-modal__item-cost-chip-value staging-modal__item-cost-chip-value--gas">
              {hoveredCost.gas} {RESOURCE_LABEL.gas.toLowerCase()}
            </span>
          </div>
        )}
      </div>

      {live && items.length > 0 && (
        <p className="staging-modal__not-built">{notBuiltYet(items, page)}</p>
      )}

      <div className="staging-modal__resources">
        {(['crystal', 'gas'] as const).map((type) => (
          <PaymentMeter
            key={type}
            type={type}
            paid={available[type]}
            due={due[type]}
            discounted={due[type] < requested[type]}
          />
        ))}
      </div>

      {/*
       * Mock mode: the map placement gesture doesn't exist. Same hint style the resource modal
       * uses for its own live-mode gating.
       */}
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
