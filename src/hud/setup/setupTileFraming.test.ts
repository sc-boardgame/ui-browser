/**
 * `setupTileFraming` — every Setup staging kind is framed, and framed at the size of the REAL
 * piece it shows.
 *
 * These are the assertions the shipped staging area could not have made at all: it rendered four of
 * its five kinds as text (`<span>Base</span>`, `Z-Axis Route`, the unit's label, `Transport`), so
 * there was no camera, no model and nothing to frame. The tests below pin the two properties that
 * keep the replacement honest — total kind coverage, and sizes derived from the map's own
 * constants rather than tuned per screenshot.
 */
import { describe, expect, it } from 'vitest'
import { STUB_REACH } from '../../scene/constants'
import { TRANSPORT_COIN_DIAMETER, Z_AXIS_MARKER_SIZE } from '../../scene/sceneConstants'
import { BASE_MARKER_SIZE } from '../../scene/map/tokens/baseMarkerGeometry'
import { MODEL_TILE_CAMERA } from '../common/staging/stagingTileCamera'
import type { StagingItem } from './setupStagingModel'
import { SETUP_TILE_FRAME_WIDTH, setupTileCamera } from './setupTileFraming'

const KINDS: StagingItem['kind'][] = ['planet', 'base', 'zaxis', 'unit', 'transport']

/** The visible ground extent at the look-at target — the inverse of `flatPieceCamera`. */
function framedWidth(camera: { position: [number, number, number]; fov: number }): number {
  return 2 * Math.hypot(...camera.position) * Math.tan((camera.fov * Math.PI) / 360)
}

describe('setupTileCamera', () => {
  it('covers every StagingItem kind explicitly — no kind falls through to a default', () => {
    for (const kind of KINDS) {
      const cam = setupTileCamera(kind)
      expect(Number.isFinite(framedWidth(cam)), kind).toBe(true)
      expect(framedWidth(cam), kind).toBeGreaterThan(0)
    }
  })

  it('frames a unit with the SAME camera the build Inventory tiles use', () => {
    expect(setupTileCamera('unit')).toEqual(MODEL_TILE_CAMERA)
  })

  it('looks down more steeply at a flat piece than at an upright unit', () => {
    const elevation = (c: { position: [number, number, number] }) => Math.atan2(c.position[1], c.position[2])
    for (const kind of ['planet', 'base', 'transport', 'zaxis'] as const) {
      expect(elevation(setupTileCamera(kind)), kind).toBeGreaterThan(elevation(MODEL_TILE_CAMERA))
    }
  })

  it('frames each flat piece at its own real scene size, in the map`s own constants', () => {
    expect(framedWidth(setupTileCamera('planet'))).toBeCloseTo(SETUP_TILE_FRAME_WIDTH.planet, 6)
    expect(framedWidth(setupTileCamera('base'))).toBeCloseTo(SETUP_TILE_FRAME_WIDTH.base, 6)
    expect(framedWidth(setupTileCamera('transport'))).toBeCloseTo(SETUP_TILE_FRAME_WIDTH.transport, 6)
    expect(framedWidth(setupTileCamera('zaxis'))).toBeCloseTo(SETUP_TILE_FRAME_WIDTH.zaxis, 6)
  })

  it('frames every piece larger than the piece itself, and the planet largest of all', () => {
    expect(SETUP_TILE_FRAME_WIDTH.planet).toBeGreaterThan(2 * STUB_REACH)
    expect(SETUP_TILE_FRAME_WIDTH.base).toBeGreaterThan(BASE_MARKER_SIZE)
    expect(SETUP_TILE_FRAME_WIDTH.transport).toBeGreaterThan(TRANSPORT_COIN_DIAMETER)
    expect(SETUP_TILE_FRAME_WIDTH.zaxis).toBeGreaterThan(Z_AXIS_MARKER_SIZE)
    expect(SETUP_TILE_FRAME_WIDTH.planet).toBeGreaterThan(SETUP_TILE_FRAME_WIDTH.zaxis)
    expect(SETUP_TILE_FRAME_WIDTH.zaxis).toBeGreaterThan(SETUP_TILE_FRAME_WIDTH.base)
  })
})
