/**
 * Compact resource summary panel (Iteration 3, 03 §3; reworked Iteration 14, item 3 — docs
 * .../iteration14/03-resource-overview.md) — replaces Iteration 2's read-only per-planet
 * resource-card strip (the old ResourceCards.tsx). Shows FOUR fields:
 *   1 Unavailable Workers · 2 Worker Pool (available) · 3 Crystal · 4 Gas
 * driven entirely by SERVER-PROVIDED numbers (localPlayer.workers + resourceSummary) — the
 * UI never computes a total (cardinal rule). Fields 3 & 4 draw a value + a placed-worker
 * count over the blank crystal/gas card art. Every overlay position comes from the
 * measured-aspect helpers in resourceLayout.ts — no inline pixel geometry.
 *
 * Iteration 14, item 3 rework (the worker-pool ART strip is gone entirely — this is not a
 * further tweak of Iteration 3.1's asymmetric-halves compensation, that compensation is
 * deleted along with the art it existed for):
 *  - `.resource-summary__workers` is a NEW row above the crystal field: two small hoverable
 *    halves, each a worker icon with its count overlapping it (not beside it). No background
 *    art — see ResourceSummary.css. The unavailable half's icon is desaturated/dimmed; its
 *    NUMBER is not (an unreadable count is not the ask).
 *  - Gas now renders BELOW crystal — by DOM ORDER (`.resource-summary__resources-column`,
 *    `flex-direction: column`), not CSS `order` — so the panel is three stacked rows: workers,
 *    crystal, gas.
 *  - The panel moved further left: it is now the FIRST child of the bottom HUD's left cluster
 *    (ahead of the faction panel), and Iteration 14 M2 deletes the buildable-units grid and
 *    module slots that used to sit between the faction panel and this one. See
 *    docs/agents/tasks/iteration14/03-resource-overview.md §6.
 *
 * The whole panel is a single click target: clicking (or Enter/Space) anywhere — INCLUDING a
 * worker half — opens the reusable resource <Modal> hosting <ResourceModal> (the cards in
 * detail + worker DnD). The worker halves carry only a `title`/`aria-label` (native tooltip,
 * hover-only reveal, keyboard-reachable via the paired `aria-label`); they add no `onClick` of
 * their own, so the click reaches `.resource-summary`'s handler exactly like clicking anywhere
 * else in the panel.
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
  worstDepletionOfType,
} from './resourceLayout'
import './ResourceSummary.css'

const CRYSTAL_BLANK_IMG = '/assets/resources/crystal-blank.png'
const GAS_BLANK_IMG = '/assets/resources/gas-blank.png'
const WORKER_ICON = '/assets/markers/special/worker.png'

/** Rendered width of the compact crystal/gas fields (px), AT `--ui-scale: 1` — a layout knob
 *  (like handLayout's consts); every DERIVED value (heights, overlay anchors) comes from
 *  resourceLayout's measured-aspect helpers, not from more literals.
 *
 *  [Iteration 14, item 3] Was 108. The panel is now THREE stacked rows (worker row, crystal,
 *  gas) instead of two, and its total height must still clear `--bottom-h` at EVERY reference
 *  viewport — the binding one being 852x393, where `--bottom-h` is 65.5px at `--ui-scale:
 *  0.546`. 100 is the largest width for which it clears with a margin worth having (3.0px
 *  there, 7.2px at 1280x720). See docs/agents/tasks/iteration14/03-resource-overview.md §5 and
 *  this folder's `verify-geometry.mjs`. Scaled via `scaledPx` at the point of use below, as
 *  before (hazard H8: `scaledPx(N, 1) === N`, so desktop is byte-identical). */
const RESOURCE_FIELD_WIDTH_PX = 100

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

  // [live device defect follow-up] `RESOURCE_FIELD_WIDTH_PX` used to never shrink with
  // `--ui-scale` at all — see the milestone report and `bottomBarScaling.test.ts`'s "fit
  // arithmetic" block. Scaled here, at the point of use, exactly like `EventCardsInPlay`'s
  // `scaledPx(CARD_W_INPLAY, uiScale)`.
  const uiScale = useUiScale()
  const resourceFieldWidth = scaledPx(RESOURCE_FIELD_WIDTH_PX, uiScale)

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
        {/* Fields 1 & 2 — the worker row, "relatively small": left, the not-available pool
            (partly greyed-out icon), right, the available pool. No background art — see
            ResourceSummary.css. Neither half has its own onClick; hover/focus only reveals
            the native tooltip, and a click still falls through to the panel's own handler.

            [live-rendering defect fix] The icon is a plain `background-image` DIV, not an
            `<img>`. `markers/special/worker.png` is a 6000x9000 scan whose actual artwork
            occupies only a fraction of the canvas (measured: x [867,5133], y [2513,6633] —
            ~71%/46% of the canvas' own width/height); rendered whole via `object-fit: contain`
            at this row's 22px "relatively small" target, the visible pictogram shrank to
            roughly 10x10 CSS px — imperceptible, reported as "no worker icon". A background
            image lets `.resource-summary__workers-icon` (ResourceSummary.css) crop/zoom to the
            measured content box instead of shrinking the whole mostly-empty canvas — something
            `object-fit`/`object-position` alone cannot express (they crop to the CONTAINER's
            aspect ratio, not to an arbitrary sub-rectangle). The existing 52-60px badges
            elsewhere (`.resource-summary__worker-icon`, unchanged, still plain `<img>`) use the
            same source and are large enough that the defect is far less pronounced there — out
            of this fix's scope. See docs/design/ui-design/10-known-limitations.md's
            "oversized-source-asset" note. */}
        <div className="resource-summary__workers">
          <div
            className="resource-summary__worker-half resource-summary__worker-half--unavailable"
            title="Unavailable workers"
            aria-label={`Unavailable workers: ${workers.unavailable}`}
          >
            <div
              className="resource-summary__workers-icon"
              style={{ backgroundImage: `url(${WORKER_ICON})` }}
              aria-hidden="true"
            />
            <span className="resource-summary__workers-count">{workers.unavailable}</span>
          </div>
          <div
            className="resource-summary__worker-half"
            title="Available workers"
            aria-label={`Available workers: ${workers.available}`}
          >
            <div
              className="resource-summary__workers-icon"
              style={{ backgroundImage: `url(${WORKER_ICON})` }}
              aria-hidden="true"
            />
            <span className="resource-summary__workers-count">{workers.available}</span>
          </div>
        </div>

        {/* Fields 3 & 4 — crystal, then gas BELOW it (Iteration 14 item 3: DOM order, not CSS
            `order`), in their own column beneath the worker row above. */}
        <div className="resource-summary__resources-column">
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
