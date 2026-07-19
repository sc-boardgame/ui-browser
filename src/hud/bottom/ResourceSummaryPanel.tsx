/**
 * Compact resource summary panel (Iteration 3, 03 §3) — replaces Iteration 2's read-only
 * per-planet resource-card strip (the old ResourceCards.tsx). It sits top-left of the play
 * area (where ResourceCards did) and shows FOUR fields next to a module-slot placeholder:
 *   1 Unavailable Workers · 2 Worker Pool (available) · 3 Crystal · 4 Gas
 * driven entirely by SERVER-PROVIDED numbers (localPlayer.workers + resourceSummary) — the
 * UI never computes a total (cardinal rule). Fields 1 & 2 share ONE worker-pool image (its
 * two labelled halves); fields 3 & 4 draw a value + a placed-worker count over the blank
 * crystal/gas card art. Every overlay position comes from the measured-aspect helpers in
 * resourceLayout.ts — no inline pixel geometry.
 *
 * The whole panel is a single click target: clicking (or Enter/Space) anywhere opens the
 * reusable resource <Modal> hosting <ResourceModal> (the cards in detail + worker DnD).
 */
import { useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { Modal } from '../common/Modal'
import { ResourceModal } from './ResourceModal'
import {
  RESOURCE_FIELD_ANCHORS,
  resourceFieldHeightPx,
  workerPoolHalfCenters,
  workerPoolHeightPx,
} from './resourceLayout'
import './ResourceSummary.css'

const WORKERPOOL_IMG = '/assets/resources/workerpool.png'
const CRYSTAL_BLANK_IMG = '/assets/resources/crystal-blank.png'
const GAS_BLANK_IMG = '/assets/resources/gas-blank.png'
const WORKER_ICON = '/assets/markers/special/worker.png'

/** Rendered widths of the compact fields (px). Layout knobs (like handLayout's consts);
 *  every DERIVED value (heights, overlay anchors) comes from resourceLayout's measured-aspect
 *  helpers, not from more literals. */
const WORKERPOOL_FIELD_WIDTH_PX = 208
const RESOURCE_FIELD_WIDTH_PX = 148

const HALF = workerPoolHalfCenters()
const pct = (fraction: number) => `${fraction * 100}%`

/** One crystal/gas summary field: blank card art with a value (right, type-colored) and a
 *  worker symbol + placed count (left) overlaid at the measured-aspect anchor fractions. */
function ResourceField({
  type,
  img,
  value,
  workers,
}: {
  type: 'crystal' | 'gas'
  img: string
  value: number
  workers: number
}) {
  const height = resourceFieldHeightPx(type, RESOURCE_FIELD_WIDTH_PX)
  return (
    <div
      className={`resource-summary__field resource-summary__field--${type}`}
      style={{ width: RESOURCE_FIELD_WIDTH_PX, height }}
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
    </div>
  )
}

export function ResourceSummaryPanel() {
  const workers = useGameStore((s) => s.localPlayer.workers)
  const summary = useGameStore((s) => s.localPlayer.resourceSummary)
  const [open, setOpen] = useState(false)

  const workerPoolHeight = workerPoolHeightPx(WORKERPOOL_FIELD_WIDTH_PX)

  const openModal = () => setOpen(true)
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
        {/* [PLACEHOLDER] compact module-slot stub — mirrors ModuleSlots (which stays in
            BottomBar); it only makes the panel read as "[modules] | [4 fields]" per the prompt. */}
        <div className="resource-summary__modules" aria-label="Modules (placeholder)">
          <span className="resource-summary__modules-label">Modules</span>
          <div className="resource-summary__modules-grid">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="resource-summary__module-slot" />
            ))}
          </div>
        </div>

        <div className="resource-summary__fields">
          {/* Fields 1 & 2 — one worker-pool image, two numbers centered in each labelled half. */}
          <div
            className="resource-summary__workerpool"
            style={{ width: WORKERPOOL_FIELD_WIDTH_PX, height: workerPoolHeight }}
          >
            <img
              className="resource-summary__workerpool-bg"
              src={WORKERPOOL_IMG}
              alt=""
              draggable={false}
            />
            <span
              className="resource-summary__pool-number"
              style={{ left: pct(HALF.unavailable) }}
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

          {/* Field 3 — crystal; Field 4 — gas. */}
          <ResourceField
            type="crystal"
            img={CRYSTAL_BLANK_IMG}
            value={summary.crystal.value}
            workers={summary.crystal.workers}
          />
          <ResourceField
            type="gas"
            img={GAS_BLANK_IMG}
            value={summary.gas.value}
            workers={summary.gas.workers}
          />
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} ariaLabel="Resources detail">
        <ResourceModal />
      </Modal>
    </>
  )
}
