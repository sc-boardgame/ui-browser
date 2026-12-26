/** Event-card sprite-sheet grid geometry — the single source of truth. */

export const EVENT_GRID = {
  cols: 10,
  cellW: 500,
  cellH: 615,
} as const

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Pixel rect (top-left + size) for a 0-based cell index in the event-card sheet. */
export function eventCardRect(index: number): Rect {
  const col = index % EVENT_GRID.cols
  const row = Math.floor(index / EVENT_GRID.cols)
  return {
    x: col * EVENT_GRID.cellW,
    y: row * EVENT_GRID.cellH,
    w: EVENT_GRID.cellW,
    h: EVENT_GRID.cellH,
  }
}
