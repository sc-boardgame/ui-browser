/**
 * Shared "a little larger" playfield card-width constants (Iteration 2, docs
 * .../iteration2/03-cards-and-hand.md §1) — a ~25% bump over the pre-Iteration-2
 * widths, centralized here (and mirrored as `:root` CSS custom properties in
 * `src/index.css` for visibility/consistency) so "a little larger" stays a one-line
 * edit instead of scattered literals.
 *
 * `<Card>`/`<CardBack>`'s `width` prop takes a plain px number (height derives from
 * `CARD_ASPECT`), so these are TS numbers, not `var(...)` reads — the CSS custom
 * properties are documentation of the same numbers, not the runtime source of truth.
 *
 * Resource cards (Stream D, `04-resources-and-faction-ui.md`) are explicitly exempt —
 * they own their own (small) sizing. The hand has its own, larger sizing — see
 * `handLayout.ts`'s `DEFAULT_HAND_CONFIG.cardWidth`.
 *
 * [Iteration 14, M4] `CARD_W_INPLAY` / `CARD_W_DRAW_DISCARD` — the old flat widths for
 * `EventCardsInPlay` / `TechnologiesInPlay` / `DrawDiscardPiles` — moved to
 * `bottomCardSizes.ts` as `inPlayCardWidthPx` / `pileCardWidthPx`, viewport-derived
 * functions rather than constants (docs `.../iteration14/04-cards-piles-hand.md` §2).
 * `CARD_W_EVENT_TRAY` / `CARD_W_COMMON_PLAY` are other surfaces, out of scope for that
 * iteration, and stay here unchanged.
 */
/**
 * [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2, R2] `EventCardTray`'s row —
 * "prominent... in the centre of the screen" (R1) but "not too large, so several fit next to each
 * other" (R2: driven by "several must fit in a row", not a fixed pixel target). Larger than the
 * combat hand's own rest width (`handLayout.ts`'s `DEFAULT_HAND_CONFIG.cardWidth`, but that
 * hand is compact-and-overlapped at rest, never meant to be read side-by-side) and much larger
 * than the bottom-HUD's small reference strips (`bottomCardSizes.ts`'s `inPlayCardWidthPx` /
 * `pileCardWidthPx`). Pinned by `cardSizes.test.ts`: at least four fit, with margin to spare, at
 * a conservative 16:9 desktop width.
 */
export const CARD_W_EVENT_TRAY = 150
/**
 * [Iteration 12, M6, R-B, doc `.../iteration12/03-new-surfaces.md` §2.2] `CommonPlayArea`'s
 * top-left corner strip — "cards at a small width," per this repo's own sizing convention. Same
 * width as the old bottom-bar `EventCardsInPlay` strip's flat constant (now
 * `bottomCardSizes.ts`'s viewport-derived `inPlayCardWidthPx`, which `CommonPlayArea` does NOT
 * use — this surface is explicitly out of Iteration 14's scope and keeps its own fixed width):
 * both are small reference strips read at a glance, not a row meant to be read card-by-card like
 * the event-card tray.
 */
export const CARD_W_COMMON_PLAY = 72
