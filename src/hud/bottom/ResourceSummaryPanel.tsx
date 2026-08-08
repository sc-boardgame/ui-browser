/**
 * Compact resource summary panel (Iteration 3, 03 §3) — replaces Iteration 2's read-only
 * per-planet resource-card strip (the old ResourceCards.tsx). Shows FOUR fields:
 *   1 Unavailable Workers · 2 Worker Pool (available) · 3 Minerals · 4 Gas
 * driven entirely by SERVER-PROVIDED numbers (localPlayer.workers + resourceSummary) — the
 * UI never computes a total (cardinal rule). Fields 1 & 2 share ONE worker-pool image (its
 * two labelled halves); fields 3 & 4 draw a value + a placed-worker count over the blank
 * crystal/gas card art. Every overlay position comes from the measured-aspect helpers in
 * resourceLayout.ts — no inline pixel geometry.
 *
 * Iteration 3.1 fix pass:
 *  - item 1: lives INLINE in <BottomBar> now (left of <EventCardsInPlay>), not a fixed
 *    top-of-map overlay — see BottomBar.tsx/HudOverlay.tsx. The "MODULES" placeholder that
 *    used to sit beside these fields is REMOVED entirely (the real module slots already
 *    exist in the bottom bar's left cluster — <ModuleSlots> — this was a confusing
 *    duplicate). The fields are now TWO stacked rows — the worker-pool strip on top, the
 *    crystal + gas fields side by side below it — rather than one flat horizontal row, so
 *    the panel is narrower/taller but still comfortably fits under `--bottom-h` (see
 *    ResourceSummary.css).
 *  - item 3: the "Unavailable Workers" number sits a LITTLE LOWER than the "Worker Pool"
 *    number — the worker-pool art's two labelled halves aren't at the same height (see
 *    resourceLayout.ts's `unavailableWorkerYOffsetPx`). Only the unavailable number moves.
 *  - item 2: the worker-symbol icon is rendered at `--worker-icon-size` (ResourceSummary.css),
 *    doubled from its previous size — see that file's comment.
 *
 * The whole panel is a single click target: clicking (or Enter/Space) anywhere opens the
 * reusable resource <Modal> hosting <ResourceModal> (the cards in detail + worker DnD).
 *
 * Iteration 4, item 1 (docs .../iteration4/01): the modal's open flag was lifted out of local
 * `useState` into `uiStore` so the build overlay can open it too (its payment staging happens
 * INSIDE this modal — see doc 03). Reads narrow `uiStore` selectors, never the whole store. While
 * the build overlay is open, the modal is repositioned via `RESOURCE_BUILD_PLACEMENT` (doc 01 §5)
 * so the three panels tile without overlap; closed, it keeps its original default placement.
 *
 * (sc-boardgame/ui-browser#9) Each `ResourceField` also shows a small depletion badge whenever
 * ANY of the player's own real (non-`isDefault`) cards of that type is depleted —
 * `worstDepletionOfType` reduces however many same-type cards exist down to the single worst
 * state this compact layout has room for; the resource MODAL (opened by clicking this panel)
 * still shows every card's own exact state. Additive: `depletionLabel` returns `undefined` for
 * `'NONE'`, so a player with no depleted cards sees this panel exactly as before.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { useUiScale, scaledPx } from '../../state/uiScale'
import { useBuildStore } from '../build/buildStore'
import { RESOURCE_BUILD_PLACEMENT } from '../build/buildLayout'
import { PLACEMENT_DRAG_MODAL_CLASS } from '../build/placementModalClass'
import { Modal } from '../common/Modal'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import { ResourceModal } from './ResourceModal'
import type { ResourceDepletionState } from '../../engine/types'
import {
  depletionLabel,
  RESOURCE_FIELD_ANCHORS,
  resourceFieldHeightPx,
  unavailableWorkerYOffsetPx,
  workerPoolHalfCenters,
  workerPoolHeightPx,
  worstDepletionOfType,
} from './resourceLayout'
import './ResourceSummary.css'

const WORKERPOOL_IMG = '/assets/resources/workerpool.png'
const CRYSTAL_BLANK_IMG = '/assets/resources/crystal-blank.png'
const GAS_BLANK_IMG = '/assets/resources/gas-blank.png'
const WORKER_ICON = '/assets/markers/special/worker.png'

/** Rendered widths of the compact fields (px), AT `--ui-scale: 1` — layout knobs (like
 *  handLayout's consts); every DERIVED value (heights, overlay anchors) comes from
 *  resourceLayout's measured-aspect helpers, not from more literals. Sized smaller than the
 *  panel's earlier single-row layout because the panel is now TWO stacked rows (worker-pool row
 *  + resources row, see this file's header comment) — the combined row heights plus the
 *  inter-row gap must still clear comfortably under `--bottom-h`'s smallest clamped value.
 *
 *  [live device defect follow-up] These two were the largest unscaled TS terms left after the
 *  CSS-half fix (`bottomBarScaling.test.ts`'s own header) — 120px/108px flat, in a bar whose
 *  content box shrinks to ~64.5px at 852×393. Scaled via `scaledPx` AT THE POINT OF USE below
 *  (doc 03 §2.5's pattern, already followed by `EventCardsInPlay.tsx`/`DrawDiscardPiles.tsx`/
 *  `CardHand.tsx`) — left unchanged here so they keep documenting "what it is at 1×" (hazard
 *  H8: `scaledPx(N, 1) === N`, asserted in `bottomBarScaling.test.ts`). */
const WORKERPOOL_FIELD_WIDTH_PX = 120
const RESOURCE_FIELD_WIDTH_PX = 108

const HALF = workerPoolHalfCenters()
const pct = (fraction: number) => `${fraction * 100}%`

/** One crystal/gas summary field: blank card art with a value (right, type-colored) and a
 *  worker symbol + placed count (left) overlaid at the measured-aspect anchor fractions. */
function ResourceField({
  type,
  img,
  value,
  workers,
  depletion,
  width,
}: {
  type: 'crystal' | 'gas'
  img: string
  value: number
  workers: number
  /** (sc-boardgame/ui-browser#9) Worst depletion state among this type's own cards — see
   *  `worstDepletionOfType`. `'NONE'` renders no badge at all (additive-only). */
  depletion: ResourceDepletionState
  /** [live device defect follow-up] Rendered width (px), ALREADY scaled by the caller —
   *  `scaledPx(RESOURCE_FIELD_WIDTH_PX, uiScale)`. Taken as a prop (not read from the module
   *  constant directly) so this stays a pure presentational component. */
  width: number
}) {
  const height = resourceFieldHeightPx(type, width)
  const depletionText = depletionLabel(depletion)
  return (
    <div
      className={`resource-summary__field resource-summary__field--${type}`}
      style={{ width, height }}
    >
      <img className="resource-summary__field-bg" src={img} alt="" draggable={false} />
      <div
        className="resource-summary__worker-cluster"
        style={{ left: pct(RESOURCE_FIELD_ANCHORS.worker) }}
      >
        <img className="resource-summary__worker-icon" src={WORKER_ICON} alt="" draggable={false} />
        <span className="resource-summary__worker-count">{workers}</span>
      </div>
      <span className="resource-summary__value" style={{ left: pct(RESOURCE_FIELD_ANCHORS.value) }}>
        {value}
      </span>
      {depletionText !== undefined && (
        <span
          className={`resource-summary__depletion-badge resource-summary__depletion-badge--${depletion.toLowerCase()}`}
          title={depletionText}
          aria-label={`${RESOURCE_LABEL[type]}: ${depletionText.toLowerCase()}`}
        >
          {depletion === 'FULLY_DEPLETED' ? '⚑' : '⚠'}
        </span>
      )}
    </div>
  )
}

export function ResourceSummaryPanel() {
  const workers = useGameStore((s) => s.localPlayer.workers)
  const summary = useGameStore((s) => s.localPlayer.resourceSummary)
  const resourceCards = useGameStore((s) => s.localPlayer.resourceCards)
  const open = useUiStore((s) => s.resourceModalOpen)
  const openResourceModal = useUiStore((s) => s.openResourceModal)
  const closeResourceModal = useUiStore((s) => s.closeResourceModal)
  const buildOpen = useBuildStore((s) => s.open)
  // [Iteration 4, item 5 — doc .../iteration4/04 §4.2] Fade this panel back while a parked unit is
  // being dragged onto the map, so the real model on the board shows through. Discrete
  // subscription: drag start/end only, never per-move.
  const placementDragging = usePlacementStore((s) => s.drag !== null)

  // [live device defect follow-up] `WORKERPOOL_FIELD_WIDTH_PX`/`RESOURCE_FIELD_WIDTH_PX` are the
  // panel's own two biggest terms and used to never shrink with `--ui-scale` at all — see the
  // milestone report and `bottomBarScaling.test.ts`'s "fit arithmetic" block. Scaled here, at the
  // point of use, exactly like `EventCardsInPlay`'s `scaledPx(CARD_W_INPLAY, uiScale)`.
  const uiScale = useUiScale()
  const workerpoolWidth = scaledPx(WORKERPOOL_FIELD_WIDTH_PX, uiScale)
  const resourceFieldWidth = scaledPx(RESOURCE_FIELD_WIDTH_PX, uiScale)
  const workerPoolHeight = workerPoolHeightPx(workerpoolWidth)

  const openModal = () => openResourceModal('user')
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      openModal()
    }
  }

  return (
    <>
      <div
        className="resource-summary"
        role="button"
        tabIndex={0}
        aria-label="Resources — open detail"
        onClick={openModal}
        onKeyDown={onKeyDown}
      >
        {/* Fields 1 & 2 — top row: one worker-pool image, two numbers centered in each
            labelled half. */}
        <div
          className="resource-summary__workerpool"
          style={{ width: workerpoolWidth, height: workerPoolHeight }}
        >
          <img
            className="resource-summary__workerpool-bg"
            src={WORKERPOOL_IMG}
            alt=""
            draggable={false}
          />
          <span
            className="resource-summary__pool-number resource-summary__pool-number--unavailable"
            style={{
              left: pct(HALF.unavailable),
              top: `calc(50% + ${unavailableWorkerYOffsetPx(workerPoolHeight)}px)`,
            }}
            aria-label={`Unavailable workers: ${workers.unavailable}`}
          >
            {workers.unavailable}
          </span>
          <span
            className="resource-summary__pool-number"
            style={{ left: pct(HALF.available) }}
            aria-label={`Worker pool: ${workers.available}`}
          >
            {workers.available}
          </span>
        </div>

        {/* Fields 3 & 4 — crystal + gas, side by side in their own row BELOW the worker-pool
            strip above (Iteration 3.1 restack — see this file's header comment). */}
        <div className="resource-summary__resources-row">
          <ResourceField
            type="crystal"
            img={CRYSTAL_BLANK_IMG}
            value={summary.crystal.value}
            workers={summary.crystal.workers}
            depletion={worstDepletionOfType(resourceCards, 'crystal')}
            width={resourceFieldWidth}
          />
          <ResourceField
            type="gas"
            img={GAS_BLANK_IMG}
            value={summary.gas.value}
            workers={summary.gas.workers}
            depletion={worstDepletionOfType(resourceCards, 'gas')}
            width={resourceFieldWidth}
          />
        </div>
      </div>

      <Modal
        open={open}
        onClose={closeResourceModal}
        ariaLabel="Resources detail"
        placement={buildOpen ? RESOURCE_BUILD_PLACEMENT : undefined}
        dismissOnClickAway={false}
        dismissOnEscape={false}
        className={placementDragging ? PLACEMENT_DRAG_MODAL_CLASS : undefined}
      >
        <ResourceModal />
      </Modal>
    </>
  )
}
