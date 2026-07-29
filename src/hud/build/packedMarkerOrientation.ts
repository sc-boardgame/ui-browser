/**
 * [fix(hud): module/base 3D marker reverted to unrotated — the Math.PI "fix" was itself wrong]
 * `13-build-modal.md` §13.12 originally flagged `buildModels.tsx`'s `PackedMarker` (the
 * building/module/base parking-canvas 3D marker) as unverified against a running renderer; a
 * follow-up (`packedMarkerYRotation` returning `Math.PI` for module/base) claimed to confirm it
 * rendered upside down at the shipped, unrotated orientation and "fixed" it with a 180° spin.
 *
 * That verification was wrong. Reported live against a real running renderer, leader/race-crossed
 * (Terran arcturusmengsk, Zerg queenofblades): a true top-down camera on the Staging marker, at
 * `Math.PI`, shows the SAME base's `-front.png` icon (the honest, already-correct 2D reference —
 * see `moduleBaseFrontCrop.ts`/`scripts/prep-assets.mjs`'s own 180°-rotation fix for THAT asset
 * family) rotated 180° from upright — the printed icon strip that belongs at the BOTTOM of the
 * marker renders at the TOP instead. At `0` (no rotation), the SAME marker matches the 2D reference
 * exactly. So the marker's own authored UV (`square.obj`, trusted verbatim per
 * `useBaseMarkerModel.ts`'s header) was ALREADY correct all along — `packedMarkerYRotation`'s
 * `Math.PI` for module/base was the actual regression, not a fix.
 *
 * `packedMarkerYRotation` now always returns `0` — kept as its own tested function (not inlined,
 * not deleted) for the same reason it was extracted in the first place: a silent future revert to
 * `Math.PI` shows up in review via `packedMarkerOrientation.test.ts`, and `buildModels.tsx` exports
 * ONLY components (`BuildLights`, `ModelView`) — a plain function/type export there trips
 * `react-hooks/only-export-components`'s Fast Refresh lint rule, which this codebase's own `npm run
 * lint` bar requires silent.
 */
export type PackedMarkerKind = 'building' | 'module' | 'base'

/** The Y-axis rotation (radians) a `PackedMarker` needs so its front face reads upright — always
 *  `0`. Every `PackedMarkerKind` trusts its model's own authored UV verbatim (see this file's
 *  header); no kind needs a runtime spin. */
export function packedMarkerYRotation(_kind: PackedMarkerKind): number {
  return 0
}
