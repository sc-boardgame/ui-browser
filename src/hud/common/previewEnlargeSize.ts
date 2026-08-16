/**
 * previewEnlargeSize — the `'preview'` card-enlarge anchor's SIZE, as one pure function.
 *
 * Split out of `CardEnlargedOverlay.tsx` rather than exported from it: a component file that also
 * exports a plain function breaks Fast Refresh (oxlint's `react(only-export-components)`), and this
 * repo's standing preference is a pure module with a colocated test anyway. The other two anchors'
 * geometry already lives that way in `cardEnlargeAnchor.ts`; this is `'preview'`'s equivalent, kept
 * separate only because it is the one anchor whose rect is preview-RELATIVE (the position half stays
 * in `cardPosition.ts`) — so this module owns the size and nothing else.
 *
 * ## [Live feedback] *"On desktop, the shown event cards can be a bit larger (when selecting an
 * event card)."*
 *
 * Raising the CAP alone would have done nothing where it was asked for: at 1280x720 the fraction
 * (0.24 → 307px) was already under the old 340px cap, so only viewports wider than ~1417px ever felt
 * it. The fraction is what binds on a desktop, so that is what moved — 0.24 → 0.30, with the cap
 * lifted to 420 so the wider displays it now unblocks are not immediately re-clamped.
 *
 * **The phone is untouched, by arithmetic rather than by a device branch.** {@link MIN_WIDTH} binds
 * there, not the fraction: a 393px-wide phone computes 118px at 0.30 (94px at 0.24) — both far below
 * the 220px readability floor, so both clamp up to exactly 220. Keeping it a continuous curve rather
 * than a viewport-width branch is the same discipline `useHoverCapable`'s capability gate and
 * `--ui-scale` already follow.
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
 * Never taller than this share of the viewport — a guard this anchor did not previously have at all,
 * added WITH the size increase rather than after it.
 *
 * Without it the width came from the viewport's width alone, so a short-but-wide window (a landscape
 * phone, a half-height desktop window) could be handed a card taller than the screen. At the old
 * 0.24/340 that was merely unlikely; at 0.30/420 it would have been reachable, so the increase
 * brings its own bound instead of relying on one.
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
