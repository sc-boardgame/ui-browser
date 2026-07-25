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
 */
import type { ModalPlacement } from '../common/Modal'

/** Resources modal placement WHILE the build overlay is open. When the build overlay is closed,
 *  `ResourceSummaryPanel` passes no placement at all and the modal keeps its original far-left/
 *  far-top default (Modal.css) — no regression to the standalone flow. */
export const RESOURCE_BUILD_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: '1vw',
  right: 'auto',
  width: '27vw',
  height: '92vh',
}

export const PARKING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: '30vw',
  right: 'auto',
  width: '38vw',
  height: '42vh',
}

export const BUILDING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: 'auto',
  right: '1.5vw',
  width: '26vw',
  height: '92vh',
}
