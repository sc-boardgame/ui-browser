/**
 * Shared "a little larger" playfield card-width constants — a ~25% bump over the pre-Iteration-2
 * widths, centralized here (and mirrored as `:root` CSS custom properties in `src/index.css` for
 * visibility/consistency) so "a little larger" stays a one-line edit instead of scattered
 * literals.
 */
import { isPhoneSizedViewport } from './phoneViewport'

/** A card in the rows laid over the map (event cards, opponents' cards, bought technology). Large
 *  enough to read the title and tell the cards apart, small enough that a whole card fits between
 *  the phase strip and the action bar and four fit side by side on a desktop. */
export function eventTrayCardWidthPx(vw: number, vh: number): number {
  if (isPhoneSizedViewport(vw, vh)) return Math.round(Math.min(150, Math.max(100, vh * 0.32)))
  return Math.round(Math.min(240, Math.max(150, Math.min(vh * 0.235, (vw * 0.84 - 72) / 4))))
}
/**
 * `CommonPlayArea`'s top-left corner strip — "cards at a small width," per this repo's own
 * sizing convention.
 */
export const CARD_W_COMMON_PLAY = 72
