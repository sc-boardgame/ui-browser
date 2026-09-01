/**
 * combatAbilityCardLayout — how wide a start-of-battle ability tile is, at any viewport.
 *
 * PURE and DOM-free (viewport is a parameter, not a read), the `hud/common/bottomCardSizes.ts`
 * convention, so every number in this module's own test is reproducible with no browser.
 *
 * ## Why a formula rather than a flat constant
 *
 * The maintainer's ask is *"show the actual cards on the screen (big, readable)"*, and separately
 * *"think of both mobile and desktop"*. Those pull in opposite directions with a flat px width:
 * anything big enough to read a card's printed text on a 1920-wide monitor overflows a 393-wide
 * phone, and anything that fits the phone is a postage stamp on the monitor.
 *
 * `<Card>`'s `width` prop is a plain px number (height derives from `CARD_ASPECT`), so this cannot
 * be a media query — it has to be arithmetic. Three terms, each earning its place, exactly as
 * `bottomCardSizes.ts` documents for the bottom HUD:
 *
 *  - the **`vw` term** is the design intent: about a third of the screen's width, so TWO tiles and
 *    their gap make a comfortable row on a phone (a third would fit only by shrinking the card to
 *    near its floor, which trades away the *"big, readable"* half of the ask for a column that
 *    scrolling already provides) and rather more make one on a desktop;
 *  - the **`vh` term** stops a WIDE-BUT-SHORT viewport deriving a card taller than the space it has
 *    — a phone in landscape (852×393) is the case, and the `vw` term alone would give it a 290px
 *    card (≈ 406px tall at `CARD_ASPECT`) inside a 393px-tall screen. Its coefficient is 0.28
 *    rather than a round 0.30 for a measured reason: this surface floats BETWEEN the header band
 *    (`clamp(44px, 7vh, 64px)`) and the hands band (`15vh`) plus the button area's own allowance,
 *    so the strip it actually gets is well under the full viewport height. At 852×393 that strip is
 *    ~182px and a 0.28 card is ~170px tall — it fits with room, where 0.30 filled it exactly;
 *  - the **floor/cap** keep the extremes sane: 96px is still a recognisable card face, and past
 *    240px a bigger tile buys nothing (the art stops gaining detail) while costing a row.
 *
 * ⚠ No `--ui-scale` term, deliberately — `combatHandConfig.ts`'s header argues this at length for
 * the neighbouring surface and the argument is unchanged here: nothing else inside the combat
 * viewport is `--ui-scale`-derived (the five band heights are `vh`/`clamp()` with no scale factor),
 * and one scaled surface among unscaled ones is worse than either extreme.
 *
 * Reference values, pinned by `combatAbilityCardLayout.test.ts`:
 *
 * | Viewport | Width |
 * |---|---|
 * | 1920×1080 desktop | 240 (cap) |
 * | 1280×720 desktop | 201.6 |
 * | 1024×768 | 215.04 |
 * | 768×1024 tablet portrait | 240 (cap) |
 * | 393×852 phone portrait | 133.62 |
 * | 852×393 phone landscape | 110.04 |
 * | 320×568 small phone | 108.8 |
 */

/** Never below this — a card face smaller than this stops being recognisable at all. */
export const ABILITY_CARD_MIN_W_PX = 96

/** Never above this — past here a bigger tile costs a row and buys no legibility. */
export const ABILITY_CARD_MAX_W_PX = 240

function clamp(lo: number, v: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi)
}

/** One ability tile's width in px at a given viewport. See this module's header for each term. */
export function startOfBattleCardWidthPx(vw: number, vh: number): number {
  return clamp(
    ABILITY_CARD_MIN_W_PX,
    Math.min(0.34 * vw, 0.28 * vh),
    ABILITY_CARD_MAX_W_PX,
  )
}
