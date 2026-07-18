import { describe, expect, it } from 'vitest'
import { EVENT_GRID, eventCardRect } from './eventCardGrid'

describe('eventCardRect', () => {
  it('places index 0 at the sheet origin', () => {
    expect(eventCardRect(0)).toEqual({ x: 0, y: 0, w: EVENT_GRID.cellW, h: EVENT_GRID.cellH })
  })

  it('advances one cell width per column within a row', () => {
    expect(eventCardRect(1)).toEqual({
      x: EVENT_GRID.cellW,
      y: 0,
      w: EVENT_GRID.cellW,
      h: EVENT_GRID.cellH,
    })
    expect(eventCardRect(9)).toEqual({
      x: 9 * EVENT_GRID.cellW,
      y: 0,
      w: EVENT_GRID.cellW,
      h: EVENT_GRID.cellH,
    })
  })

  it('wraps to the next row after `cols` cells, resetting x and advancing y', () => {
    // index 10 = row 1, col 0 (cols = 10)
    expect(eventCardRect(10)).toEqual({
      x: 0,
      y: EVENT_GRID.cellH,
      w: EVENT_GRID.cellW,
      h: EVENT_GRID.cellH,
    })
    // index 15 = row 1, col 5
    expect(eventCardRect(15)).toEqual({
      x: 5 * EVENT_GRID.cellW,
      y: EVENT_GRID.cellH,
      w: EVENT_GRID.cellW,
      h: EVENT_GRID.cellH,
    })
  })

  it('every rect stays within the documented 5000x4900 sheet bounds for the full 45-card range', () => {
    for (let i = 0; i < 45; i++) {
      const rect = eventCardRect(i)
      expect(rect.x + rect.w).toBeLessThanOrEqual(5000)
      expect(rect.y + rect.h).toBeLessThanOrEqual(4900)
    }
  })
})
