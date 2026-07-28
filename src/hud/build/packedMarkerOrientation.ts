/**
 * [fix(hud): module/base art rendered upside down] `13-build-modal.md` §13.12 flagged
 * `buildModels.tsx`'s `PackedMarker` (the building/module/base parking-canvas 3D marker) as
 * unverified against a running renderer: *"which of a `PackedMarker`'s two real geometric faces
 * ends up visibly 'up' … a cosmetic follow-up if wrong (a one-line rotation)."* Confirmed live: the
 * SQUARE model's front face (module/base) renders rotated 180° from upright.
 *
 * `packedMarkerYRotation` is that one-line rotation — kept in its own module (rather than inlined
 * on `PackedMarker`'s JSX, or living alongside `buildModels.tsx`'s components) for two reasons:
 *  1. it is pinned by a test (`packedMarkerOrientation.test.ts`), the same "pull a decision out so
 *     a silent revert shows up in review" discipline `buildAvailability.ts`'s
 *     `inventoryUnitDraggability` already established for this codebase;
 *  2. `buildModels.tsx` exports ONLY components (`BuildLights`, `ModelView`) — adding a plain
 *     function/type export there trips `react-hooks/only-export-components`'s Fast Refresh lint
 *     rule, which this codebase's own `npm run lint` bar requires silent.
 *
 * Buildings (the TRAPEZOID model, a different model/UV entirely) are deliberately UNCHANGED — not
 * part of the maintainer's report, and `buildModels.tsx`'s own header explains why the trapezoid
 * and square models were verified/measured together but are not interchangeable.
 */
export type PackedMarkerKind = 'building' | 'module' | 'base'

/** The Y-axis rotation (radians) a `PackedMarker` needs so its front face reads upright. Only the
 *  SQUARE model (module/base) needed the correction; the TRAPEZOID model (building) keeps its
 *  shipped, unrotated orientation. */
export function packedMarkerYRotation(kind: PackedMarkerKind): number {
  return kind === 'building' ? 0 : Math.PI
}
