/**
 * Shared placement constants for the three panels that appear together while the build overlay
 * is open (Iteration 4, Stream B — docs .../iteration4/01-resource-modal-coupling.md §5): the
 * Resources modal (left), the Parking Space modal (centre-top), and the Build modal (right).
 *
 * Lives in its own module, outside `BuildOverlay.tsx`, so `ResourceSummaryPanel` (a sibling
 * three levels away in `hud/bottom/`) can read the resource-modal placement without importing a
 * component module — see doc 01 §5.
 *
 * These three tile across the top and both edges, leaving a contiguous free MAP BAND across the
 * centre-bottom (roughly `x ∈ [30vw, 68vw] × y ∈ [45vh, 100vh]`, plus everything below each side
 * panel's own bottom edge) — Stream D's drop surface. Checked against a real screenshot at 16:9
 * and at a narrow window (see the iteration4 task folder for the shots); re-tune here, not in the
 * components, if the band ever shrinks to nothing.
 *
 * [Iteration 6, Stream D, docs .../iteration6/06 §2] `RESOURCE_BUILD_PLACEMENT`/
 * `BUILDING_PLACEMENT` used to specify a flat `height: '92vh'`, which put their bottom edge at
 * 94.5vh — well past the bottom bar's own top edge (`100vh - var(--bottom-h)` ≈ 83.5vh) and
 * overlapping the hand, draw/discard piles, faction logo and compact resource summary by ~11vh.
 * Both now anchor their bottom edge to the bar-aware `--hud-safe-bottom` var (index.css) instead
 * of guessing a height — see each constant's own doc comment. `PARKING_PLACEMENT` is deliberately
 * untouched (already clear of the bar at 44.5vh; Stream J re-tiles it later, on purpose).
 * Shortening the two side panels only WIDENS the centre-bottom map band above, never shrinks it.
 */
import type { ModalPlacement } from '../common/Modal'

/** Resources modal placement WHILE the build overlay is open. When the build overlay is closed,
 *  `ResourceSummaryPanel` passes no placement at all and the modal keeps its original far-left/
 *  far-top default (Modal.css) — no regression to the standalone flow.
 *
 *  [Iteration 6, Stream D, docs .../iteration6/06 §2.2] `top` is unchanged (the brief: only the
 *  BOTTOM was wrong) but the modal no longer specifies a fixed `height` at all — `bottom` anchors
 *  the bottom edge to the bar-aware `--hud-safe-bottom` (index.css) instead, so it can never
 *  overlap the bottom bar regardless of window height. `height: 'auto'` is REQUIRED alongside
 *  `bottom`: `.hud-modal` hard-codes `height: var(--modal-h)` in CSS, so a placement that sets
 *  `bottom` but leaves `height` undefined would have the CSS height silently win and `bottom`
 *  would be ignored — see `Modal.tsx`/`Modal.css` and doc 06 §2.3. */
export const RESOURCE_BUILD_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: '1vw',
  right: 'auto',
  width: '27vw',
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

/** [Iteration 6, Stream D, docs .../iteration6/06 §2.2] Deliberately UNCHANGED by Stream D — its
 *  height and drag band must stay exactly as they were; Stream J (doc 12 §2.2) re-tiles and
 *  renames this modal (Parking Space → Staging) later, on purpose, and D2 must not pre-empt it. */
export const PARKING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: '30vw',
  right: 'auto',
  width: '38vw',
  height: '42vh',
}

/** [Iteration 6, Stream D, docs .../iteration6/06 §2.2] Same bar-aware bottom-edge fix as
 *  `RESOURCE_BUILD_PLACEMENT` above — see that constant's doc comment for the full reasoning. */
export const BUILDING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: 'auto',
  right: '1.5vw',
  width: '26vw',
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}
