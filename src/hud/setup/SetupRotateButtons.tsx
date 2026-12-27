/**
 * SetupRotateButtons — the two small left/right rotate buttons for the Setup planet drag.
 *
 * It is **not** a mobile-only affordance: the buttons render on desktop too, beside the
 * still-working wheel, which is what keeps a control gated to nothing — never to `pointerType`
 * or a device guess — inside the iteration's one rule (a control that exists on both is a
 * feature, not a mobile branch; a control gated to touch would be the violation).
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useSetupFrame } from '../../live/liveReact'
import { cycleSetupPlacement } from '../../live/liveGestures'
import { useSetupPlacementStore } from '../../state/setupPlacementStore'
import type { SetupStep } from '../../engine/types'
import './SetupRotateButtons.css'

/** The Setup steps `setupStagingModel.ts` offers planet tiles for — the ONLY steps these
 *  buttons render during. Kept as its own narrow set (not `setupStepHasStagingRow`, which also
 *  covers the z-axis and starting-forces steps, where there is no planet drag to rotate at all)
 *  so this component's gate says exactly what it means. */
const PLANET_PLACEMENT_STEPS: ReadonlySet<SetupStep> = new Set([
  'PLACE_PLANETS_ROUND_1',
  'PLACE_PLANETS_ROUND_2',
  'PLACE_PLANETS_ROUND_3',
])

function press(direction: 1 | -1) {
  return (e: ReactPointerEvent<HTMLButtonElement>) => {
    // Constraint 2 — must not reach the canvas beneath (which would re-trigger scene gestures) or
    // become a scroll/zoom on the button itself.
    e.stopPropagation()
    e.preventDefault()
    // Constraint 4 — deliberately no `setPointerCapture` call here: this button captures nothing,
    // so the dragging finger's own session (captured on ITS tile) is completely unaffected.
    cycleSetupPlacement(direction)
  }
}

export function SetupRotateButtons() {
  const frame = useSetupFrame()
  const dragging = useSetupPlacementStore((s) => s.dragging?.kind === 'setupPlanet')

  if (!frame || !PLANET_PLACEMENT_STEPS.has(frame.step)) return null

  return (
    <div className="setup-rotate-buttons" aria-label="Rotate the dragged planet">
      <button
        type="button"
        className="setup-rotate-buttons__btn setup-rotate-buttons__btn--left"
        aria-label="Rotate planet left"
        disabled={!dragging}
        aria-disabled={!dragging}
        onPointerDown={press(-1)}
      >
        ‹
      </button>
      <button
        type="button"
        className="setup-rotate-buttons__btn setup-rotate-buttons__btn--right"
        aria-label="Rotate planet right"
        disabled={!dragging}
        aria-disabled={!dragging}
        onPointerDown={press(1)}
      >
        ›
      </button>
    </div>
  )
}
