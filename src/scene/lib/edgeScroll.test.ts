import { describe, expect, it } from 'vitest'
import { edgeDistances, edgeScrollVelocity, farthest, type MapView, type Rect } from './edgeScroll'

const RECT = { left: 0, top: 0, width: 1000, height: 600 } // band: 56px
const view = (canvas: Rect, panels: Partial<MapView['panels']> = {}): MapView => ({
  canvas,
  panels: { left: [], top: [], bottom: [], ...panels },
})
const MIDDLE = edgeDistances(500, 300, view(RECT))

/** The velocity for a piece picked up in the middle and now held at (x, y). */
const heldAt = (x: number, y: number, on = view(RECT)) => {
  const now = edgeDistances(x, y, on)
  return edgeScrollVelocity(now, farthest(MIDDLE, now), on.canvas)
}

describe('edgeScrollVelocity', () => {
  it('does nothing away from the edges', () => {
    expect(heldAt(500, 300)).toEqual({ x: 0, y: 0 })
    expect(heldAt(57, 57)).toEqual({ x: 0, y: 0 })
  })

  it('moves towards the edge the piece is held at, both axes in a corner', () => {
    expect(heldAt(990, 300).x).toBeGreaterThan(0)
    expect(heldAt(10, 300).x).toBeLessThan(0)
    expect(heldAt(500, 590).y).toBeGreaterThan(0)
    expect(heldAt(500, 10).y).toBeLessThan(0)
    const corner = heldAt(995, 5)
    expect(corner.x).toBeGreaterThan(0)
    expect(corner.y).toBeLessThan(0)
  })

  it('gets faster closer to the edge, and is at full speed at and beyond it', () => {
    expect(heldAt(960, 300).x).toBeLessThan(heldAt(980, 300).x)
    expect(heldAt(1000, 300).x).toBe(1)
    expect(heldAt(1400, 300).x).toBe(1)
  })

  it('uses a narrower band on a phone', () => {
    const phone = view({ left: 0, top: 0, width: 667, height: 375 }) // band: 40px
    expect(heldAt(620, 180, phone).x).toBe(0)
    expect(heldAt(640, 180, phone).x).toBeGreaterThan(0)
  })

  it('a piece picked up inside the band moves nothing until it goes closer to the edge', () => {
    const press = edgeDistances(970, 300, view(RECT))
    expect(edgeScrollVelocity(press, press, RECT)).toEqual({ x: 0, y: 0 })
    const closer = edgeDistances(985, 300, view(RECT))
    expect(edgeScrollVelocity(closer, farthest(press, closer), RECT).x).toBeGreaterThan(0)
  })

  it('a piece picked up inside the band gets the full band once it has left it', () => {
    const press = edgeDistances(970, 300, view(RECT))
    const reached = farthest(press, MIDDLE)
    expect(edgeScrollVelocity(press, reached, RECT).x).toBeGreaterThan(0)
  })

  describe('where panels cover the edge of the map', () => {
    // Two player cards down the left with the usual gap, the phase strip and the hand.
    const covered = view(RECT, {
      left: [
        { left: 8, top: 100, width: 192, height: 100 },
        { left: 8, top: 208, width: 192, height: 100 },
      ],
      top: [{ left: 300, top: 8, width: 300, height: 72 }],
      bottom: [{ left: 600, top: 520, width: 380, height: 80 }],
    })

    it('scrolls when the piece is pushed against a panel', () => {
      expect(heldAt(200, 150, covered).x).toBeLessThan(0)
      expect(heldAt(450, 80, covered).y).toBeLessThan(0)
      expect(heldAt(700, 520, covered).y).toBeGreaterThan(0)
    })

    it('is at full speed over the panel, long before the edge of the screen', () => {
      expect(heldAt(172, 150, covered).x).toBe(-1)
      expect(heldAt(60, 150, covered).x).toBe(-1)
    })

    it('does not stop in the gap between two player cards', () => {
      expect(heldAt(172, 204, covered).x).toBe(-1)
    })

    it('leaves the map beside the panels alone', () => {
      expect(heldAt(240, 150, covered)).toEqual({ x: 0, y: 0 })
      expect(heldAt(150, 400, covered)).toEqual({ x: 0, y: 0 })
      expect(heldAt(650, 80, covered)).toEqual({ x: 0, y: 0 })
      expect(heldAt(500, 530, covered)).toEqual({ x: 0, y: 0 })
    })
  })
})
