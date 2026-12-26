/**
 * previewEnlargeSize — the `'preview'` card-enlarge anchor's SIZE, as one pure function.
 *
 * Split out of `CardEnlargedOverlay.tsx` rather than exported from it: a component file that
 * also exports a plain function breaks Fast Refresh (oxlint's `react(only-export-components)`),
 * and this repo's standing preference is a pure module with a colocated test anyway.
 */
import { CARD_ASPECT } from './cardGeometry'

/** Never shrink below this: under it the printed rules text — the whole reason to enlarge — stops
 *  being readable, and a smaller box helps nobody. */
export const MIN_WIDTH = 220

/** Nor grow past it: a card scaled to a very large display would dominate the screen. */
export const MAX_WIDTH = 420

/** Share of the viewport WIDTH an enlarged card aims for. */
export const WIDTH_FRACTION = 0.3

/**
 * Never taller than this share of the viewport — a guard this anchor did not previously have at
 * all, added WITH the size increase rather than after it.
 */
export const MAX_HEIGHT_FRACTION = 0.82

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

/**
 * The enlarged width for a given viewport: whichever of the two budgets is tighter, then the
 * readability floor and the dominance cap.
 *
 * {@link MIN_WIDTH} deliberately wins over BOTH — below it the card is unreadable, which defeats the
 * purpose, and a card that overflows a very short window beats one nobody can read.
 */
export function previewEnlargedWidth(viewportWidth: number, viewportHeight: number): number {
  const byWidth = viewportWidth * WIDTH_FRACTION
  const byHeight = (viewportHeight * MAX_HEIGHT_FRACTION) / CARD_ASPECT
  return clamp(Math.min(byWidth, byHeight), MIN_WIDTH, MAX_WIDTH)
}
