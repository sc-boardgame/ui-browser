/**
 * The staging TILE's camera geometry — pure, colocated-tested, and the single source of truth
 * `hud/common/staging/StagingTile.tsx` frames every mini `<Canvas>` from.
 *
 * Two framings, because a staged piece is one of two SHAPES, exactly as `hud/build/stagingLayout.
 * ts`'s `STAGING_MODEL_SCALE` already splits its own per-kind factors into two families:
 *
 *  - **Upright 3D pieces** (a unit model) — `MODEL_TILE_CAMERA`, the framing `hud/build/ModelTile.
 *    tsx` shipped, kept here VERBATIM (position/fov/look-at all unchanged) so migrating that tile
 *    onto the shared component is a pure refactor with no visual diff. Its ~23° elevation is right
 *    for a model that stands up: a steeper view would look down on the silhouette that identifies
 *    it.
 *  - **Flat, ground-lying pieces** (a planet disc, a base/transport/z-axis marker) — `flatPieceCamera`,
 *    a steep look-down at a caller-named ground WIDTH. A flat token seen at 23° is a foreshortened
 *    sliver — the same defect `stagingLayout.ts`'s header records for the build staging canvas's
 *    own shipped camera ("markers and cards read as steeply raked slivers") and fixes the same
 *    way, by raising the elevation rather than by inventing a second art path.
 *
 * `frameWidth` (world units) is what makes ONE flat camera serve pieces whose real scene sizes
 * differ by an order of magnitude (a `BASE_MARKER_SIZE` token is 0.44 across; a planet's
 * `World*.obj` spans 2 × `STUB_REACH` = 5.0). The alternative — one fixed camera plus a per-kind
 * model `scale` — is what the build staging canvas does, and it works there because that canvas
 * frames ONE shared ground for every piece at once. A tile frames exactly one piece, so naming the
 * ground it should fill is both simpler and honest about the intent ("show me 5.6 world units").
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
 * `hud/build/ModelTile.tsx`'s shipped framing, verbatim — the DEFAULT, so every pre-existing build
 * call site renders byte-identically after the extraction.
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
 * Derived, never tuned: the distance is the one that makes the perspective frustum's height at the
 * target equal `frameWidth` (`2 · d · tan(fov/2)`), so a caller states the size of the thing it
 * wants to see and the geometry follows. Vertical fit is used (not horizontal) because a tile's
 * canvas box is near-square and the vertical FOV is the axis three.js keeps fixed as the aspect
 * changes — framing the width instead would shrink the piece on a narrow tile.
 */
export function flatPieceCamera(
  frameWidth: number,
  elevationDeg: number = FLAT_PIECE_ELEVATION_DEG,
  fovDeg: number = MODEL_TILE_CAMERA.fov,
): StagingTileCamera {
  const width = Number.isFinite(frameWidth) && frameWidth > MIN_FRAME_WIDTH ? frameWidth : MIN_FRAME_WIDTH
  const distance = width / (2 * Math.tan((fovDeg * Math.PI) / 360))
  const elevation = (elevationDeg * Math.PI) / 180
  return {
    position: [0, distance * Math.sin(elevation), distance * Math.cos(elevation)],
    fov: fovDeg,
    target: [0, 0, 0],
  }
}
