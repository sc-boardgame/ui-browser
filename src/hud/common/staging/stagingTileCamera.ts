/**
 * The staging TILE's camera geometry — pure, colocated-tested, and the single source of truth
 * `hud/common/staging/StagingTile.tsx` frames every mini `<Canvas>` from.
 *
 * Two framings, because a staged piece is one of two SHAPES, exactly as
 * `hud/build/stagingLayout. ts`'s `STAGING_MODEL_SCALE` already splits its own per-kind factors
 * into two families.
 */

export interface StagingTileCamera {
  /** World position. */
  position: [number, number, number]
  /** Vertical field of view, degrees. */
  fov: number
  /** The point the camera looks at (applied via `camera.lookAt` in `onCreated`). */
  target: [number, number, number]
}

/**
 * `hud/build/ModelTile.tsx`'s shipped framing, verbatim — the DEFAULT, so every pre-existing
 * build call site renders byte-identically after the extraction.
 */
export const MODEL_TILE_CAMERA: StagingTileCamera = {
  position: [0, 0.45, 1.05],
  fov: 40,
  target: [0, 0.18, 0],
}

/** Elevation above the ground plane for a FLAT piece, degrees. 65° reads close to square-on while
 *  staying short of a degenerate straight-down view — the same reasoning (and the same band)
 *  `hud/build/stagingLayout.ts`'s `STAGING_CAMERA_ELEVATION_DEG` records for the build staging
 *  canvas, not a second independently-tuned number. */
export const FLAT_PIECE_ELEVATION_DEG = 65

/** The smallest ground width `flatPieceCamera` will frame — a caller passing `0`/a negative/a
 *  non-finite width gets a tiny-but-valid camera rather than one at the target (or at NaN), the
 *  same "degrade, never throw, never produce a non-finite coordinate" contract
 *  `stagingGroundPoint` has. */
const MIN_FRAME_WIDTH = 0.01

/**
 * A steep, ground-plane-centred camera framing `frameWidth` world units of ground.
 *
 * Derived, never tuned: the distance is the one that makes the perspective frustum's height at
 * the target equal `frameWidth` (`2 · d · tan(fov/2)`), so a caller states the size of the thing
 * it wants to see and the geometry follows.
 */
export function flatPieceCamera(
  frameWidth: number,
  elevationDeg: number = FLAT_PIECE_ELEVATION_DEG,
  fovDeg: number = MODEL_TILE_CAMERA.fov,
): StagingTileCamera {
  const width =
    Number.isFinite(frameWidth) && frameWidth > MIN_FRAME_WIDTH ? frameWidth : MIN_FRAME_WIDTH
  const distance = width / (2 * Math.tan((fovDeg * Math.PI) / 360))
  const elevation = (elevationDeg * Math.PI) / 180
  return {
    position: [0, distance * Math.sin(elevation), distance * Math.cos(elevation)],
    fov: fovDeg,
    target: [0, 0, 0],
  }
}
