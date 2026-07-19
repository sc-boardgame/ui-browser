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

/** One resource card in detail: the full art, a value overlay, and — when workers sit on it
 *  — a draggable worker cluster that returns a worker to the pool on drop. Also a snap
 *  target so pool workers can be dropped onto it. */
function DetailCard(props: {
  card: ResourceCardState
  registry: SnapRegistry
  offsetTop: number
  zIndex: number
  active: boolean
  onActiveTargetChange: (targetId: string | null) => void
}) {
  const { card, registry, offsetTop, zIndex, active, onActiveTargetChange } = props
  const snapRef = useSnapTarget(registry, card.id)
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)

  return (
    <div
      ref={snapRef}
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
        alt={`${card.type === 'crystal' ? 'Crystal' : 'Gas'} resource, value ${card.value}`}
        draggable={false}
      />
      <span className="resource-modal__card-value">{card.value}</span>
      {card.workersPlaced > 0 && (
        <div className="resource-modal__card-workers">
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
          onActiveTargetChange={onActiveTargetChange}
        />
      ))}
    </div>
  )
}
