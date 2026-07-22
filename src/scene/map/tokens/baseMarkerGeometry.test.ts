import { describe, expect, it } from 'vitest'
import { PLANET_DISC_RADIUS } from '../../constants'
import { BASE_MARKER_ANCHOR, BASE_MARKER_SIZE, baseMarkerPosition } from './baseMarkerGeometry'

describe('BASE_MARKER_SIZE — on-board footprint knob', () => {
  it('is a positive fraction of the disc radius (sits on the disc, not off it)', () => {
    expect(BASE_MARKER_SIZE).toBeGreaterThan(0)
    expect(BASE_MARKER_SIZE).toBeLessThan(PLANET_DISC_RADIUS * 2) // smaller than the full disc diameter
  })
})

describe('BASE_MARKER_ANCHOR — planet-local placement knob', () => {
  it('is the disc center — clear of the order-hex pile and every layout\'s area wedges', () => {
    expect(BASE_MARKER_ANCHOR).toEqual({ x: 0, z: 0 })
  })
})

describe('baseMarkerPosition — anchor + height -> render tuple', () => {
  it('places the marker at the anchor, lifted to the given tokenY', () => {
    expect(baseMarkerPosition(0.22)).toEqual([0, 0.22, 0])
  })

  it('is a pure function of tokenY alone (anchor is fixed)', () => {
    expect(baseMarkerPosition(0)).toEqual([0, 0, 0])
    expect(baseMarkerPosition(1.5)).toEqual([0, 1.5, 0])
  })
})
