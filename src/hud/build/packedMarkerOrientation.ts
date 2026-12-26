/**
 * That verification was wrong. Reported live against a real running renderer,
 * leader/race-crossed (Terran arcturusmengsk, Zerg queenofblades): a true top-down camera on the
 * Staging marker, at `Math.PI`, shows the SAME base's `-front.png` icon (the honest,
 * already-correct 2D reference — see `moduleBaseFrontCrop.ts`/`scripts/prep-assets.mjs`'s own
 * 180°-rotation fix for THAT asset family) rotated 180° from upright — the printed icon strip
 * that belongs at the BOTTOM of the marker renders at the TOP instead.
 */
export type PackedMarkerKind = 'building' | 'module' | 'base'

/** The Y-axis rotation (radians) a `PackedMarker` needs so its front face reads upright — always
 *  `0`. Every `PackedMarkerKind` trusts its model's own authored UV verbatim (see this file's
 *  header); no kind needs a runtime spin. */
export function packedMarkerYRotation(_kind: PackedMarkerKind): number {
  return 0
}
