import { describe, expect, it } from 'vitest'
import { PLANET_DISC_RADIUS } from '../../constants'
import { AREA_ANCHOR_RADIUS } from '../../sceneConstants'
import { BASE_MARKER_SIZE, baseMarkerPosition } from './baseMarkerGeometry'

describe('BASE_MARKER_SIZE — on-board footprint knob', () => {
  it('is a positive fraction of the disc radius, sized to fit inside one area wedge', () => {
    expect(BASE_MARKER_SIZE).toBeGreaterThan(0)
    // Comfortably smaller than the disc itself...
    expect(BASE_MARKER_SIZE).toBeLessThan(PLANET_DISC_RADIUS)
    // ...and on the same order as the other per-area anchor tokens (AREA_ANCHOR_RADIUS is a
    // RADIUS, so its diameter is the fair comparison), not a disc-spanning square anymore.
    expect(BASE_MARKER_SIZE).toBeLessThan(AREA_ANCHOR_RADIUS * 4)
  })
})

describe('baseMarkerPosition — area centroid + height -> render tuple', () => {
  it('places the marker at the given area-local x/z, lifted to the given tokenY', () => {
    expect(baseMarkerPosition({ x: 0.5, z: -0.3 }, 0.22)).toEqual([0.5, 0.22, -0.3])
  })

  it('is a pure function of its inputs alone', () => {
    expect(baseMarkerPosition({ x: 0, z: 0 }, 0)).toEqual([0, 0, 0])
    expect(baseMarkerPosition({ x: -1.2, z: 1.5 }, 1.5)).toEqual([-1.2, 1.5, 1.5])
  })
})
