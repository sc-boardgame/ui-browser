/**
 * Center-top parking-space modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`,
 * opened together with the building modal). Two parts, per the feature brief:
 *   - a FREE-DROP area (no snapping): the `<ParkingCanvas>` where worker/transport/unit models
 *     dragged from the building modal land at their exact drop position. The area's DOM element is
 *     registered as the drag drop target (`parkingDropTarget.ts`) so `BuildDragContext` can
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
 * arithmetic), via `ParkingCanvas`'s `onHoverItem`.
 *
 * Client-only prototype for the CART shape itself: composing items is still local (`buildStore`).
 * The PAYMENT half (Available, and the submitted command) is real staged-worker state
 * (`buildStagingStore`) fed by the resource modal's `'staging'` mode — nothing here computes
 * worker placement, it only reads the same store.
 *
 * [Iteration 4, item 5 — doc .../iteration4/04] A parked **unit** can now be dragged out of this
 * modal onto the map, which sends a real `BuildUnit` carrying the staged payment. Two scope facts
 * a future reader should not file as bugs:
 *  - **`worker` and `transport` cart items are NOT map-draggable** (doc 04 §8). They are different
 *    commands and neither has a planet-area target: `BuildWorkers(count, payment)` has no map
 *    target at all, and `BuildTransport(route, payment)` targets a ROUTE. Dragging either onto the
 *    map is a deliberate no-op snap-back this iteration; the route-target follow-up is sketched in
 *    doc 04 §8.
 *  - **The gesture is live-only** (doc 04 §7). In mock mode a parked unit is not draggable to the
 *    map at all and the footer says so, rather than a second optimistic `gameStore` mutation being
 *    added for a command that has a real path (`12-live-map.md` §12.4.2's no-optimism decision).
 *    Click-to-remove is unchanged in both modes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BuildingTrack, RaceBuildCosts, Race, ResourceCost } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { useIsLiveMode } from '../../live/liveReact'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import { useBuildDrag } from './buildDragApi'
import { itemCost, totalCost } from './buildCost'
import { placedItemsToBuildItems } from './buildComposition'
import { availableFromStaging } from './buildResources'
import { ParkingCanvas } from './ParkingCanvas'
import { useBuildStore } from './buildStore'
import { setParkingDropElement } from './parkingDropTarget'

const CRYSTAL_ICON = '/assets/resources/crystal-blank.png'
const GAS_ICON = '/assets/resources/gas-blank.png'

/** The one-line footer shown in mock mode, where the parking→map placement gesture doesn't exist
 *  (doc .../iteration4/04 §7). Mirrors `resourceModalPolicy.ts`'s live-hint convention. */
const PARKING_PLACEMENT_HINT = 'unit placement needs a live Build order'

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
    <div className="parking-modal__resource-area">
      <span className="parking-modal__resource-area-label">{label}</span>
      <div className="parking-modal__resource-values">
        <span
          className={`parking-modal__resource-item parking-modal__resource-item--crystal${
            shortfallAgainst && cost.crystal < shortfallAgainst.crystal
              ? ' parking-modal__resource-item--shortfall'
              : ''
          }`}
        >
          <img className="parking-modal__resource-icon" src={CRYSTAL_ICON} alt="" draggable={false} />
          {RESOURCE_LABEL.crystal} <strong>{cost.crystal}</strong>
        </span>
        <span
          className={`parking-modal__resource-item parking-modal__resource-item--gas${
            shortfallAgainst && cost.gas < shortfallAgainst.gas ? ' parking-modal__resource-item--shortfall' : ''
          }`}
        >
          <img className="parking-modal__resource-icon" src={GAS_ICON} alt="" draggable={false} />
          {RESOURCE_LABEL.gas} <strong>{cost.gas}</strong>
        </span>
      </div>
    </div>
  )
}

export function ParkingSpaceModal({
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
  const staged = useBuildStagingStore((s) => s.staged)
  const dropRef = useRef<HTMLDivElement | null>(null)
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null)
  const live = useIsLiveMode()
  // Read here, in DOM-land under `<BuildDragProvider>`, and threaded into the parking `<Canvas>` —
  // see `ParkingCanvas`'s header for why the context is not read inside the canvas itself.
  const { startDrag } = useBuildDrag()

  // Register the free-drop area as the drag drop target for its mounted lifetime (see
  // parkingDropTarget.ts — the building modal's drag hook reads its live rect on release).
  useEffect(() => {
    setParkingDropElement(dropRef.current)
    return () => setParkingDropElement(null)
  }, [])

  const requested = useMemo(
    () => totalCost(placedItemsToBuildItems(items), tracks, raceCosts),
    [items, tracks, raceCosts],
  )
  const available = useMemo(() => availableFromStaging(staged, resourceCards), [staged, resourceCards])

  const hoveredItem = hoveredItemId ? items.find((it) => it.id === hoveredItemId) : undefined
  const hoveredCost = hoveredItem
    ? itemCost(placedItemsToBuildItems([hoveredItem])[0]!, tracks, raceCosts)
    : undefined

  return (
    <div className="parking-modal">
      <div className="parking-modal__header">
        <h2 className="parking-modal__title">Parking Space</h2>
        <button
          type="button"
          className="parking-modal__clear"
          onClick={clearItems}
          disabled={items.length === 0}
        >
          Clear
        </button>
      </div>

      <div ref={dropRef} className="parking-modal__drop" aria-label="Parking space free-drop area">
        <ParkingCanvas
          items={items}
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          startDrag={startDrag}
          onHoverItem={setHoveredItemId}
        />
        {items.length === 0 && (
          <p className="parking-modal__hint">Drag workers, transports and units here</p>
        )}
        {hoveredCost && (
          // doc 03 §6's "a small `2◆ 1▲` chip" — one extra readout, no new arithmetic
          // (`itemCost`, already pure + tested).
          <div className="parking-modal__item-cost-chip" aria-hidden="true">
            <span className="parking-modal__item-cost-chip-value parking-modal__item-cost-chip-value--crystal">
              {hoveredCost.crystal}◆
            </span>
            <span className="parking-modal__item-cost-chip-value parking-modal__item-cost-chip-value--gas">
              {hoveredCost.gas}▲
            </span>
          </div>
        )}
      </div>

      <div className="parking-modal__resources">
        <ResourceArea label="Requested" cost={requested} />
        <ResourceArea label="Available" cost={available} shortfallAgainst={requested} />
      </div>

      {/* Mock mode: the map placement gesture doesn't exist (doc 04 §7). Same hint style the
          resource modal uses for its own live-mode gating. */}
      {!live && <p className="parking-modal__placement-hint">{PARKING_PLACEMENT_HINT}</p>}
    </div>
  )
}
