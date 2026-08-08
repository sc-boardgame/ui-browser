/**
 * SetupRotateButtons — the two small left/right rotate buttons for the Setup planet drag
 * (Iteration 13, **M14**; doc `.../iteration13/02-platform-foundations.md` §5.3, closing Q2).
 *
 * A direct maintainer ruling, verbatim: *"For the rotation of planets, add 2 small left right
 * rotate buttons at the bottom left during setup (one finger drags, one finger presses rotation
 * button)."* This OVERRODE the plan's own prior recommendation (accept the Setup wheel-cycle as a
 * permanent touch gap) — see doc `06-open-questions.md` Q2. It is **not** a mobile-only affordance:
 * the buttons render on desktop too, beside the still-working wheel, which is what keeps a control
 * gated to nothing — never to `pointerType` or a device guess — inside the iteration's one rule (a
 * control that exists on both is a feature, not a mobile branch; a control gated to touch would be
 * the violation).
 *
 * ── "Rotate" is a SELECTION, never a computed angle ────────────────────────────────────────────
 * Exactly like the mousewheel-rotate feature this sits beside: `setupPlacementCycle.ts`'s header is
 * emphatic that the server enumerates one `PlacePlanet` candidate per printed side a tile could
 * present at an attachment, and "rotating" only ever walks to the next candidate sharing the
 * hovered ghost's grid cell. Both buttons call the SAME `cycleSetupPlacement` the mousewheel
 * handler now routes through (`live/liveGestures.ts`) — one walk, three callers, so the wheel and
 * the buttons can never disagree (doc 02 §5.3's "one function" rule).
 *
 * ── Placement and gating (doc 02 §5.3's table) ─────────────────────────────────────────────────
 * Mounted here as an OWN fixed-position element — a sibling of `<SetupStaging>` in
 * `HudOverlay.tsx`, NOT a child of it. That is load-bearing, not stylistic: `SetupStaging` is a
 * `Modal`, and a control that lived inside one would inherit whatever that container does to
 * itself mid-drag. This repo has shipped the "unpressable exactly when needed" defect twice
 * already (`13-build-modal.md` §13.8.2 and the iteration-5 integration fix) — see hazard H14. An
 * own element sidesteps the whole class of bug rather than re-auditing `SetupStaging.css` for it
 * (which, as of this milestone, does not have it — only its mini-`<Canvas>` box is
 * `pointer-events: none`).
 *
 * Mounted unconditionally by `HudOverlay` (the same "must OBSERVE a step transition, so can't be
 * mounted behind it" discipline every sibling there follows); renders `null` outside live mode
 * (mock mode mounts nothing — `useSetupFrame()` is itself `null` there) and outside the two
 * planet-placement steps. Rendered for the WHOLE step, `disabled` + `aria-disabled` (never
 * unmounted) while no `'setupPlanet'` drag is in flight — a control that materialises under a
 * finger mid-gesture is the same defect class as H14, and rendering it for the whole step makes
 * the affordance discoverable before a tile is ever picked up.
 *
 * ── The multi-touch requirement (doc 02 §5.3, hazard H13) ──────────────────────────────────────
 * "One finger drags, one finger presses" needs two live pointers with different `pointerId`s to
 * coexist. That only works because `SetupStaging.tsx`'s drag now runs through M2's
 * `beginPointerSession`, which filters every event by the DRAGGING finger's own `pointerId` — a
 * second finger's `pointerdown`/`pointerup` on a button below is simply invisible to that session.
 * See `SetupStaging.pointerSession.test.tsx` for that guarantee pinned from the drag's side, and
 * this component's own `.pointerIsolation.test.tsx` for the same guarantee observed end to end
 * through a real button press.
 *
 * Four small constraints (doc 02 §5.3), each capable of breaking the feature alone:
 *  1. `onPointerDown`, never `onClick` — a multi-touch sequence may never synthesize a click.
 *  2. `e.stopPropagation()` + `e.preventDefault()`, and `touch-action: none` on each button (CSS) —
 *     the press must not reach the canvas beneath or become a scroll.
 *  3. Not inside any fading / `pointer-events: none` container (see above).
 *  4. Never captures the drag's pointer — a button captures its own `pointerId` or none. Neither
 *     button below calls `setPointerCapture` at all.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useSetupFrame } from '../../live/liveReact'
import { cycleSetupPlacement } from '../../live/liveGestures'
import { useSetupPlacementStore } from '../../state/setupPlacementStore'
import type { SetupStep } from '../../engine/types'
import './SetupRotateButtons.css'

/** The two Setup steps `setupStagingModel.ts` offers planet tiles for — the ONLY steps these
 *  buttons render during. Kept as its own narrow set (not `setupStepHasStagingRow`, which also
 *  covers the z-axis and starting-forces steps, where there is no planet drag to rotate at all)
 *  so this component's gate says exactly what it means. */
const PLANET_PLACEMENT_STEPS: ReadonlySet<SetupStep> = new Set(['PLACE_PLANETS_ROUND_1', 'PLACE_PLANETS_ROUND_2'])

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
