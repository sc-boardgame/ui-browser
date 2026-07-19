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
 */
import { useMemo, useState } from 'react'
import type { ResourceType } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { CARD_ASPECT } from '../common/cardGeometry'
import { SnapRegistry } from '../common/dnd/snapRegistry'
import { useDomDrag, useSnapTarget } from '../common/dnd/useDomDrag'
import type { ResourceCardState } from '../../engine/types'
import { groupResources, resourceFieldHeightPx, stackOffset } from './resourceLayout'
import './ResourceModal.css'

const WORKER_ICON = '/assets/markers/special/worker.png'
/** Id of the worker-pool snap target (workers dragged here are returned to the pool). */
const POOL_TARGET_ID = 'worker-pool'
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
}) {
  const { registry, count, label, onDrop, onActiveTargetChange } = props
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
        onPointerDown={startDrag}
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

/** One resource card in detail: the full art and — when workers sit on it — a draggable
 *  worker cluster that returns a worker to the pool on drop. Also a snap target (anchored
 *  to the card's TOP-LEFT corner — item 6C, see the file header comment) so pool workers
 *  can be dropped onto it, even when the card sits stacked behind another. NO value overlay
 *  in the modal (item 6B) — the compact panel keeps the value; here only the ORANGE
 *  worker-count overlay is shown. */
function DetailCard(props: {
  card: ResourceCardState
  registry: SnapRegistry
  offsetTop: number
  zIndex: number
  active: boolean
  stripHeightPx: number
  onActiveTargetChange: (targetId: string | null) => void
}) {
  const { card, registry, offsetTop, zIndex, active, stripHeightPx, onActiveTargetChange } = props
  const snapRef = useSnapTarget(registry, card.id)
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)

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
      {/* Item 6C: the snap target is this small top-left anchor, not the whole card — see
          the file header comment for why that's what keeps every stacked card reachable. */}
      <div
        ref={snapRef}
        className="resource-modal__card-snap-anchor"
        style={{ width: DETAIL_CARD_WIDTH_PX, height: stripHeightPx }}
        aria-hidden="true"
      />
      {card.workersPlaced > 0 && (
        // Vertically centered on the card's own exposed STRIP (same region the item 6C
        // snap-anchor above uses), not the full card height — a covered card's full-height
        // center can sit behind the next card in the stack (higher z-index, opaque art),
        // which would hide this badge; the strip is the one region always exposed.
        <div className="resource-modal__card-workers" style={{ top: stripHeightPx / 2 }}>
          <DraggableWorker
            registry={registry}
            count={card.workersPlaced}
            label={`Return a worker from ${card.type} (value ${card.value}) to the pool`}
            onActiveTargetChange={onActiveTargetChange}
            onDrop={(targetId) => {
              // Dragging a card's worker back onto the pool returns it (-1).
              if (targetId === POOL_TARGET_ID) placeWorkerOnResource(card.id, -1)
            }}
          />
        </div>
      )}
    </div>
  )
}

export function ResourceModal() {
  const resourceCards = useGameStore((s) => s.localPlayer.resourceCards)
  const workers = useGameStore((s) => s.localPlayer.workers)
  const resourceHeaders = useGameStore((s) => s.catalog.resourceHeaders)
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)

  // One registry per open modal instance (stable across re-renders).
  const registry = useMemo(() => new SnapRegistry(), [])
  const [activeTarget, setActiveTarget] = useState<string | null>(null)

  const rows = groupResources(resourceCards)
  const poolRef = useSnapTarget(registry, POOL_TARGET_ID)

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
          onDrop={(targetId) => {
            // Dropping a pool worker on a resource card places it there (+1). A drop on the
            // pool itself (or a miss) is a no-op snap-back.
            if (targetId && targetId !== POOL_TARGET_ID) placeWorkerOnResource(targetId, +1)
          }}
        />
      </div>

      <div className="resource-modal__grid">
        {/* Item 6B: the default crystal/gas headers — the resource everyone always has,
            shown once above each column, ABOVE every planet row. */}
        <div className="resource-modal__header-row">
          <img
            className="resource-modal__column-header"
            src={resourceHeaders.crystal}
            alt="Crystal (default resource)"
            style={{ width: DETAIL_CARD_WIDTH_PX, height: resourceFieldHeightPx('crystal', DETAIL_CARD_WIDTH_PX) }}
            draggable={false}
          />
          <img
            className="resource-modal__column-header"
            src={resourceHeaders.gas}
            alt="Gas (default resource)"
            style={{ width: DETAIL_CARD_WIDTH_PX, height: resourceFieldHeightPx('gas', DETAIL_CARD_WIDTH_PX) }}
            draggable={false}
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
}) {
  const { type, cards, registry, activeTarget, onActiveTargetChange } = props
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
        />
      ))}
    </div>
  )
}
