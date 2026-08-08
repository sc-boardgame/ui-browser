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
/**
 * [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2, R2] `EventCardTray`'s row —
 * "prominent... in the centre of the screen" (R1) but "not too large, so several fit next to each
 * other" (R2: driven by "several must fit in a row", not a fixed pixel target). Larger than the
 * combat hand's own rest width (`handLayout.ts`'s `DEFAULT_HAND_CONFIG.cardWidth = 84`, but that
 * hand is compact-and-overlapped at rest, never meant to be read side-by-side) and much larger
 * than `CARD_W_INPLAY`/`CARD_W_DRAW_DISCARD` above (both small reference strips). Pinned by
 * `cardSizes.test.ts`: at least four fit, with margin to spare, at a conservative 16:9 desktop
 * width.
 */
export const CARD_W_EVENT_TRAY = 150
/**
 * [Iteration 12, M6, R-B, doc `.../iteration12/03-new-surfaces.md` §2.2] `CommonPlayArea`'s
 * top-left corner strip — "cards at a small width," per this repo's own sizing convention (a
 * named constant beside `CARD_W_INPLAY` rather than an inline number). Same width as the
 * bottom-bar's `EventCardsInPlay` strip: both are small reference strips read at a glance, not a
 * row meant to be read card-by-card like the event-card tray.
 */
export const CARD_W_COMMON_PLAY = CARD_W_INPLAY
