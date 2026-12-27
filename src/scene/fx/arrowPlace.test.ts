import { describe, expect, it } from 'vitest'
import { arrowPlace } from './arrowPlace'

const box = { left: 0, top: 0, width: 1000, height: 600 }
/** Player cards along the left, the hand along the bottom. */
const mapVisibleAt = (x: number, y: number) => x > 250 && y < 500

describe('arrowPlace', () => {
  it('needs no arrow to a move in plain view', () => {
    expect(arrowPlace({ x: 600, y: 300 }, box, mapVisibleAt)).toBeNull()
  })

  it.each([
    ['off the right edge', { x: 1800, y: 300 }, 0],
    ['above the screen', { x: 500, y: -400 }, -Math.PI / 2],
    ['below the screen', { x: 500, y: 1400 }, Math.PI / 2],
  ])('points to a move %s', (_, target, angle) => {
    const place = arrowPlace(target, box, mapVisibleAt)!
    expect(place.angle).toBeCloseTo(angle, 5)
    expect(mapVisibleAt(place.x, place.y)).toBe(true)
  })

  it('stays clear of the panel that hides the move', () => {
    const place = arrowPlace({ x: 100, y: 300 }, box, mapVisibleAt)!
    expect(Math.abs(place.angle)).toBeCloseTo(Math.PI, 5)
    expect(place.x - 30).toBeGreaterThan(250)
  })

  it('gives up when the map is covered', () => {
    expect(arrowPlace({ x: 1800, y: 300 }, box, () => false)).toBeNull()
  })
})
