/**
 * Event-card sprite-sheet grid geometry — the single source of truth (per docs
 * .../06-assets-and-data.md §1.3: "Provide a single eventCardRect(index) -> {x,y,w,h}
 * helper so the grid geometry is defined once").
 *
 * `eventcardsfront.jpg` is a 5000x4900 sheet, a 10-column grid of 45 event cards.
 * Confirmed by extracting cell (col 0, row 0) and (col 1, row 0) during asset prep and
 * visually verifying two distinct, cleanly-cropped cards with no bleed/overlap (see
 * scripts/prep-assets.mjs, which imports this module to slice the 1-2 example cells
 * the prototype ships).
 *
 * This module has no build-time or runtime side effects (pure data + a pure function),
 * so it is safe to import from both a plain Node script (scripts/prep-assets.mjs) and
 * from the app/runtime (e.g. a future `eventCardRect`-based CSS/canvas crop fallback,
 * per doc 06 §1.3's "runtime crop" alternative) and from tests.
 */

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
