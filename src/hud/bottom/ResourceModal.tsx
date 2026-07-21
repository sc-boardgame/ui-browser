/**
 * Resource detail + worker drag-and-drop (Iteration 3, 03 §4.2/§4.4) — the content rendered
 * inside the reusable `<Modal>` (Modal.tsx knows nothing about this). It shows:
 *  - the resource cards IN DETAIL (large/readable), grouped/stacked with the SAME pure
 *    helpers the compact panel retired (`groupResources` / `stackOffset` from
 *    resourceLayout.ts), now living here;
 *  - a worker-pool region: a single draggable worker token + the `workers.available` count;
 *  - each card as a drop target with a snappoint (the DOM DnD from common/dnd/*).
 *
 * Dropping a pool worker on a card calls `gameStore.placeWorkerOnResource(cardId, +1)`;
 * dragging a card's worker back onto the pool calls it with `-1`. NOTHING here computes a
 * total — it moves whole worker tokens and lets the (mock) store adjust the already
 * server-provided numbers. TODO: reconcile with server events (the store marks the seam).
 *
 * Iteration 3.1 fix pass (item 6):
 *  - 6A: the worker icon is rendered at `--worker-icon-size-detail` (ResourceModal.css),
 *    doubled from its previous size.
 *  - 6B: the blue/green VALUE number is no longer shown on a per-planet card in this modal
 *    (the compact panel keeps its own value — see ResourceSummaryPanel.tsx, unchanged). The
 *    orange worker-count overlay stays. Above each column, the default resource "header"
 *    that's always true for every player (`catalog.resourceHeaders.crystal` / `.gas` — the
 *    SAME `resource-{crystal,gas}-default-processed.png` assets already copied by
 *    prep-assets.mjs and measured by assetDimensions.test.ts for Iteration 2's retired
 *    ResourceCards strip, just newly wired up here) is rendered once per column.
 *  - 6C: each card's DnD snappoint is registered on a small anchor pinned to the card's
 *    TOP-LEFT corner (`resource-modal__card-snap-anchor`), not the card's full bounding
 *    rect. Stacked cards cascade downward with a HIGHER z-index on top (see `stackOffset` /
 *    `DetailColumn` below): a covered card's exposed pixels are exactly its own top strip
 *    (height = that column's `stripHeightPx`), which always contains its own top-left
 *    corner — so this anchor is always inside the visible, reachable area, for every card
 *    in a stack, not just the topmost one (whose old full-rect CENTER could land underneath
 *    the next card and be undroppable).
 *
 * Iteration 3.1 fix pass, item 6B follow-up (worker-drop headers): the two default headers
 * are now ALSO snap targets, given the SAME drop capability as a per-planet card — dropping a
 * pool worker on a header calls `placeWorkerOnResource('default-crystal'|'default-gas', +1)`
 * (the pool's drop handler already resolves ANY non-pool target id, so no change was needed
 * there). Each header is backed by a synthetic `ResourceCardState` entry in the fixture
 * (`isDefault: true` — see types.ts) purely so `placeWorkerOnResource` (which looks a card up
 * by id in `resourceCards`) works on it completely unchanged. `CardSnapOverlay` below factors
 * the snap-anchor + orange worker-badge markup out of `DetailCard` so `HeaderCard` can reuse
 * the identical DnD/badge logic instead of duplicating it. Default cards are filtered OUT of
 * the per-planet grid (`groupResources` input) so they render exactly once, as a header only.
 */
import { useMemo, useState } from 'react'
import type { ResourceType } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { CARD_ASPECT } from '../common/cardGeometry'
import { SnapRegistry } from '../common/dnd/snapRegistry'
import { useDomDrag, useSnapTarget } from '../common/dnd/useDomDrag'
import type { ResourceCardState } from '../../engine/types'
import { useIsLiveMode } from '../../live/liveReact'
import { groupResources, resourceFieldHeightPx, stackOffset } from './resourceLayout'
import { RESOURCE_MODAL_LIVE_HINT, resourceModalDndDisabled } from './resourceModalPolicy'
import './ResourceModal.css'

const WORKER_ICON = '/assets/markers/special/worker.png'
/** Id of the worker-pool snap target (workers dragged here are returned to the pool). */
const POOL_TARGET_ID = 'worker-pool'
/** Ids of the two synthetic `isDefault` resource cards backing the always-present crystal/gas
 *  headers (see the file header comment + types.ts's `isDefault` doc comment). Must match the
 *  ids seeded in `playerView.ts`'s `resourceCards`. */
const DEFAULT_CRYSTAL_CARD_ID = 'default-crystal'
const DEFAULT_GAS_CARD_ID = 'default-gas'
/** Snap radius (px) — generous, since detail cards are large. */
const SNAP_RADIUS_PX = 90
/** Detail cards are large/readable (this is the "in detail" view), unlike the compact panel. */
const DETAIL_CARD_WIDTH_PX = 116
const DETAIL_CARD_HEIGHT_PX = Math.round(DETAIL_CARD_WIDTH_PX * CARD_ASPECT)

/** A worker token that can be dragged onto a snap target. Renders a resting token plus a
 *  floating clone (position:fixed, moved imperatively by the hook) while dragging. Generic
 *  over its drop behavior — the parent supplies `onDrop`. */
function DraggableWorker(props: {
  registry: SnapRegistry
  count: number
  label: string
  onDrop: (targetId: string | null) => void
  onActiveTargetChange: (targetId: string | null) => void
  /** hookup Phase 3, M4, doc 04 §4.3: true in live mode — no drag source. Default false (mock,
   *  untouched). */
  disabled?: boolean
}) {
  const { registry, count, label, onDrop, onActiveTargetChange, disabled = false } = props
  const { floatRef, dragging, startDrag } = useDomDrag({
    registry,
    radius: SNAP_RADIUS_PX,
    onDrop,
    onActiveTargetChange,
  })

  return (
    <>
      <div
        className="resource-modal__worker resource-modal__worker--source"
        role="button"
        tabIndex={0}
        aria-label={label}
        style={{ opacity: dragging ? 0.3 : 1 }}
        onPointerDown={disabled ? undefined : startDrag}
      >
        <img className="resource-modal__worker-icon" src={WORKER_ICON} alt="" draggable={false} />
        <span className="resource-modal__worker-count">{count}</span>
      </div>
      {dragging && (
        <div ref={floatRef} className="resource-modal__worker resource-modal__worker--floating">
          <img className="resource-modal__worker-icon" src={WORKER_ICON} alt="" draggable={false} />
        </div>
      )}
    </>
  )
}

/** The snap-target anchor + orange worker-count badge shared by every drop target in this
 *  modal — both a per-planet `DetailCard` and a default-header `HeaderCard`. Registers the
 *  anchor at the caller's TOP-LEFT corner (item 6C) sized `anchorWidthPx` x `anchorHeightPx`
 *  (the parent must be `position: relative` and this rendered as its first absolutely
 *  positioned child), and — when workers sit on the card — a draggable worker cluster
 *  vertically centered on that same anchor that returns a worker to the pool on drop.
 *  Factored out so headers get IDENTICAL DnD/badge behavior to a planet card, not a
 *  reimplementation of it. */
function CardSnapOverlay(props: {
  cardId: string
  cardType: ResourceType
  cardValue: number
  workersPlaced: number
  registry: SnapRegistry
  anchorWidthPx: number
  anchorHeightPx: number
  onActiveTargetChange: (targetId: string | null) => void
  /** hookup Phase 3, M4, doc 04 §4.3: true in live mode — no snap registration, no drag source. */
  disabled?: boolean
}) {
  const {
    cardId,
    cardType,
    cardValue,
    workersPlaced,
    registry,
    anchorWidthPx,
    anchorHeightPx,
    onActiveTargetChange,
    disabled = false,
  } = props
  const snapRef = useSnapTarget(registry, cardId, disabled)
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)

  return (
    <>
      {/* Item 6C: the snap target is this small top-left anchor, not the whole card/header —
          see the file header comment for why that's what keeps every stacked card (and, now,
          every header) reachable. */}
      <div
        ref={snapRef}
        className="resource-modal__card-snap-anchor"
        style={{ width: anchorWidthPx, height: anchorHeightPx }}
        aria-hidden="true"
      />
      {workersPlaced > 0 && (
        // Vertically centered on the anchor (same region the item 6C snap-anchor above
        // uses), not the full card height — a covered card's full-height center can sit
        // behind the next card in the stack (higher z-index, opaque art), which would hide
        // this badge; the anchor's own region is the one always exposed.
        <div className="resource-modal__card-workers" style={{ top: anchorHeightPx / 2 }}>
          <DraggableWorker
            registry={registry}
            count={workersPlaced}
            label={`Return a worker from ${cardType} (value ${cardValue}) to the pool`}
            onActiveTargetChange={onActiveTargetChange}
            disabled={disabled}
            onDrop={(targetId) => {
              // Dragging a card's worker back onto the pool returns it (-1).
              if (targetId === POOL_TARGET_ID) placeWorkerOnResource(cardId, -1)
            }}
          />
        </div>
      )}
    </>
  )
}

/** One resource card in detail: the full art plus the shared `CardSnapOverlay` (snap target +
 *  worker badge). NO value overlay in the modal (item 6B) — the compact panel keeps the
 *  value; here only the ORANGE worker-count overlay is shown. */
function DetailCard(props: {
  card: ResourceCardState
  registry: SnapRegistry
  offsetTop: number
  zIndex: number
  active: boolean
  stripHeightPx: number
  onActiveTargetChange: (targetId: string | null) => void
  disabled?: boolean
}) {
  const { card, registry, offsetTop, zIndex, active, stripHeightPx, onActiveTargetChange, disabled } = props

  return (
    <div
      className={`resource-modal__card resource-modal__card--${card.type}${
        active ? ' resource-modal__card--active' : ''
      }`}
      style={{
        width: DETAIL_CARD_WIDTH_PX,
        height: DETAIL_CARD_HEIGHT_PX,
        top: offsetTop,
        zIndex,
      }}
    >
      <img
        className="resource-modal__card-art"
        src={card.art}
        alt={`${card.type === 'crystal' ? 'Crystal' : 'Gas'} resource`}
        draggable={false}
      />
      <CardSnapOverlay
        cardId={card.id}
        cardType={card.type}
        cardValue={card.value}
        workersPlaced={card.workersPlaced}
        registry={registry}
        anchorWidthPx={DETAIL_CARD_WIDTH_PX}
        anchorHeightPx={stripHeightPx}
        onActiveTargetChange={onActiveTargetChange}
        disabled={disabled}
      />
    </div>
  )
}

/** One default crystal/gas HEADER, given the same worker-drop capability as a per-planet
 *  `DetailCard` (item 6B follow-up, see the file header comment) via the shared
 *  `CardSnapOverlay`. Unlike a `DetailCard`, a header is never stacked, so its anchor covers
 *  the header's FULL rendered size, not just a top strip. `card` is the backing `isDefault`
 *  resource-card entry (may be undefined if the fixture ever drifts — see `ResourceModal`;
 *  the header art still renders, just without a drop target, rather than crashing). */
function HeaderCard(props: {
  card: ResourceCardState | undefined
  src: string
  alt: string
  registry: SnapRegistry
  active: boolean
  widthPx: number
  heightPx: number
  onActiveTargetChange: (targetId: string | null) => void
  disabled?: boolean
}) {
  const { card, src, alt, registry, active, widthPx, heightPx, onActiveTargetChange, disabled } = props

  return (
    <div
      className={`resource-modal__header${active ? ' resource-modal__header--active' : ''}`}
      style={{ width: widthPx, height: heightPx }}
    >
      <img
        className="resource-modal__column-header"
        src={src}
        alt={alt}
        style={{ width: widthPx, height: heightPx }}
        draggable={false}
      />
      {card && (
        <CardSnapOverlay
          cardId={card.id}
          cardType={card.type}
          cardValue={card.value}
          workersPlaced={card.workersPlaced}
          registry={registry}
          anchorWidthPx={widthPx}
          anchorHeightPx={heightPx}
          onActiveTargetChange={onActiveTargetChange}
          disabled={disabled}
        />
      )}
    </div>
  )
}

export function ResourceModal() {
  const resourceCards = useGameStore((s) => s.localPlayer.resourceCards)
  const workers = useGameStore((s) => s.localPlayer.workers)
  const resourceHeaders = useGameStore((s) => s.catalog.resourceHeaders)
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)

  // Live-mode policy (hookup Phase 3, M4, doc 04 §4.3): no standalone worker-placement command
  // exists server-side, so this mock-only DnD prototype becomes read-only in live mode — no drag
  // source, no snap registration (see `useSnapTarget`'s `disabled` param + `DraggableWorker`'s).
  // Mock path (`live === false`) is entirely untouched (`dndDisabled` is `false`, same as before
  // this change existed).
  const live = useIsLiveMode()
  const dndDisabled = resourceModalDndDisabled(live)

  // One registry per open modal instance (stable across re-renders).
  const registry = useMemo(() => new SnapRegistry(), [])
  const [activeTarget, setActiveTarget] = useState<string | null>(null)

  // Item 6B follow-up: the two default header cards are looked up by id, not rendered via
  // `groupResources`/the per-planet grid — see the `rows` filter below and the file header
  // comment. `find` (not a Map) is fine at this size (2 cards among a handful).
  const defaultCrystalCard = resourceCards.find((c) => c.id === DEFAULT_CRYSTAL_CARD_ID)
  const defaultGasCard = resourceCards.find((c) => c.id === DEFAULT_GAS_CARD_ID)
  // Default cards are excluded from the per-planet grid — they render ONLY as the two
  // headers above (item 6B), never duplicated as a planet-row card.
  const rows = groupResources(resourceCards.filter((c) => !c.isDefault))
  const poolRef = useSnapTarget(registry, POOL_TARGET_ID, dndDisabled)

  return (
    <div className="resource-modal">
      <h2 className="resource-modal__title">Resources</h2>

      <div
        ref={poolRef}
        className={`resource-modal__pool${
          activeTarget === POOL_TARGET_ID ? ' resource-modal__pool--active' : ''
        }`}
      >
        <span className="resource-modal__pool-label">Worker Pool</span>
        <DraggableWorker
          registry={registry}
          count={workers.available}
          label="Drag a worker from the pool onto a resource"
          onActiveTargetChange={setActiveTarget}
          disabled={dndDisabled}
          onDrop={(targetId) => {
            // Dropping a pool worker on a resource card places it there (+1). A drop on the
            // pool itself (or a miss) is a no-op snap-back.
            if (targetId && targetId !== POOL_TARGET_ID) placeWorkerOnResource(targetId, +1)
          }}
        />
      </div>

      {dndDisabled && <p className="resource-modal__live-hint">{RESOURCE_MODAL_LIVE_HINT}</p>}

      <div className="resource-modal__grid">
        {/* Item 6B: the default crystal/gas headers — the resource everyone always has,
            shown once above each column, ABOVE every planet row. Item 6B follow-up: each is
            also a worker-drop snap target, backed by its own `isDefault` resource-card entry
            (see the file header comment + HeaderCard/CardSnapOverlay above). */}
        <div className="resource-modal__header-row">
          <HeaderCard
            card={defaultCrystalCard}
            src={resourceHeaders.crystal}
            alt="Crystal (default resource)"
            registry={registry}
            active={activeTarget === DEFAULT_CRYSTAL_CARD_ID}
            widthPx={DETAIL_CARD_WIDTH_PX}
            heightPx={resourceFieldHeightPx('crystal', DETAIL_CARD_WIDTH_PX)}
            onActiveTargetChange={setActiveTarget}
            disabled={dndDisabled}
          />
          <HeaderCard
            card={defaultGasCard}
            src={resourceHeaders.gas}
            alt="Gas (default resource)"
            registry={registry}
            active={activeTarget === DEFAULT_GAS_CARD_ID}
            widthPx={DETAIL_CARD_WIDTH_PX}
            heightPx={resourceFieldHeightPx('gas', DETAIL_CARD_WIDTH_PX)}
            onActiveTargetChange={setActiveTarget}
            disabled={dndDisabled}
          />
        </div>

        {rows.map((row) => (
          <div className="resource-modal__row" key={row.planetId}>
            {row.columns.map((column) => (
              <DetailColumn
                key={column.type}
                type={column.type}
                cards={column.cards}
                registry={registry}
                activeTarget={activeTarget}
                onActiveTargetChange={setActiveTarget}
                disabled={dndDisabled}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** A same-planet same-type stack of detail cards (reuses `stackOffset`, at the detail width).
 *  An empty column still reserves space so crystal/gas stay in aligned columns. */
function DetailColumn(props: {
  type: ResourceType
  cards: ResourceCardState[]
  registry: SnapRegistry
  activeTarget: string | null
  onActiveTargetChange: (targetId: string | null) => void
  disabled?: boolean
}) {
  const { type, cards, registry, activeTarget, onActiveTargetChange, disabled } = props
  const stripHeight = resourceFieldHeightPx(type, DETAIL_CARD_WIDTH_PX)
  const stackHeight =
    cards.length === 0
      ? DETAIL_CARD_HEIGHT_PX
      : DETAIL_CARD_HEIGHT_PX + stackOffset(cards.length - 1, stripHeight)

  return (
    <div className="resource-modal__column" style={{ width: DETAIL_CARD_WIDTH_PX, height: stackHeight }}>
      {cards.map((card, i) => (
        <DetailCard
          key={card.id}
          card={card}
          registry={registry}
          offsetTop={stackOffset(i, stripHeight)}
          zIndex={i + 1}
          active={activeTarget === card.id}
          stripHeightPx={stripHeight}
          onActiveTargetChange={onActiveTargetChange}
          disabled={disabled}
        />
      ))}
    </div>
  )
}
