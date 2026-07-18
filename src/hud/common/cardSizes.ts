/**
 * Shared "a little larger" playfield card-width constants (Iteration 2, docs
 * .../iteration2/03-cards-and-hand.md §1) — a ~25% bump over the pre-Iteration-2
 * widths, centralized here (and mirrored as `:root` CSS custom properties in
 * `src/index.css` for visibility/consistency) so "a little larger" stays a one-line
 * edit instead of scattered literals across `EventCardsInPlay.tsx` /
 * `DrawDiscardPiles.tsx`.
 *
 * `<Card>`/`<CardBack>`'s `width` prop takes a plain px number (height derives from
 * `CARD_ASPECT`), so these are TS numbers, not `var(...)` reads — the CSS custom
 * properties are documentation of the same numbers, not the runtime source of truth.
 *
 * Resource cards (Stream D, `04-resources-and-faction-ui.md`) are explicitly exempt —
 * they own their own (small) sizing. The hand has its own, larger sizing — see
 * `handLayout.ts`'s `DEFAULT_HAND_CONFIG.cardWidth`.
 */
/** EventCardsInPlay — was 56px. */
export const CARD_W_INPLAY = 72
/** DrawDiscardPiles (draw + discard piles) — was 54px. */
export const CARD_W_DRAW_DISCARD = 68
