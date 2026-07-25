/**
 * The one CSS-modifier name shared by the three panels that fade back during a parking→map
 * placement drag (Iteration 4, item 5 — doc .../iteration4/04 §4.2). Its rule lives in
 * `hud/common/Modal.css` next to `.hud-modal`.
 *
 * A three-line module, for the same reason `buildLayout.ts` is one: the two callers
 * (`BuildOverlay.tsx` and `hud/bottom/ResourceSummaryPanel.tsx`) live in different folders and
 * neither should import the other's component module just to share a string.
 */
export const PLACEMENT_DRAG_MODAL_CLASS = 'hud-modal--placement-drag'
