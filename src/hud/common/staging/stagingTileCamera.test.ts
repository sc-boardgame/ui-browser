/**
 * `stagingTileCamera` — the two framings every staging TILE renders through.
 *
 * The first test is the extraction's own proof for the build flow: `MODEL_TILE_CAMERA` must stay
 * byte-identical to the literals `hud/build/ModelTile.tsx` shipped inline, so moving that tile onto
 * the shared component cannot have moved its camera. The rest pin `flatPieceCamera`'s derivation
 * (it frames the width it is asked for, at the elevation it is asked for) rather than a screenshot.
 */
import { describe, expect, it } from 'vitest'
import { FLAT_PIECE_ELEVATION_DEG, MODEL_TILE_CAMERA, flatPieceCamera } from './stagingTileCamera'

/** The visible ground/vertical extent at the look-at target for a perspective camera `d` away. */
function frustumHeightAt(distance: number, fovDeg: number): number {
  return 2 * distance * Math.tan((fovDeg * Math.PI) / 360)
}

const distanceOf = (c: { position: [number, number, number] }) => Math.hypot(...c.position)

describe('MODEL_TILE_CAMERA — the build ModelTile framing, unchanged by the extraction', () => {
  it('is exactly the geometry ModelTile shipped inline', () => {
    expect(MODEL_TILE_CAMERA).toEqual({ position: [0, 0.45, 1.05], fov: 40, target: [0, 0.18, 0] })
  })
})

describe('flatPieceCamera', () => {
  it('frames exactly the ground width it is asked for', () => {
    for (const width of [0.7, 2.8, 5.6]) {
      const cam = flatPieceCamera(width)
      expect(frustumHeightAt(distanceOf(cam), cam.fov)).toBeCloseTo(width, 6)
    }
  })

  it('sits at the requested elevation above the ground target', () => {
    const cam = flatPieceCamera(2, 65)
    const elevationDeg = (Math.atan2(cam.position[1], cam.position[2]) * 180) / Math.PI
    expect(elevationDeg).toBeCloseTo(65, 6)
    expect(cam.target).toEqual([0, 0, 0])
  })

  it('defaults to the shared flat elevation and the shared fov', () => {
    const cam = flatPieceCamera(2)
    expect((Math.atan2(cam.position[1], cam.position[2]) * 180) / Math.PI).toBeCloseTo(
      FLAT_PIECE_ELEVATION_DEG,
      6,
    )
    expect(cam.fov).toBe(MODEL_TILE_CAMERA.fov)
  })

  it('degrades a zero/negative/non-finite width to a valid camera rather than one at the target', () => {
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const cam = flatPieceCamera(bad)
      expect(Number.isFinite(distanceOf(cam))).toBe(true)
      expect(distanceOf(cam)).toBeGreaterThan(0)
    }
  })
})
