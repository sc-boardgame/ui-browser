/**
 * Where an enlarged card overlay goes — pure, colocated-tested, consumed by `<Card>`'s own
 * `enlargeAnchor` prop.
 *
 * Two anchors exist, and they are genuinely different problems:
 *
 *  - **`'preview'`** (the default, and every pre-existing `<Card>` call site's behaviour): centre
 *    the enlarged box on the preview it grew from, biased hard toward the top of the viewport and
 *    clamped on-screen — `cardPosition.ts`'s `computeEnlargedPosition` with `Card.tsx`'s
 *    `ENLARGED_TOP_ANCHOR_FRACTION`. Right for the hand, the discard, event cards in play: previews
 *    that sit LOW, whose enlargement would otherwise cover the play area beneath them.
 *
 *  - **`'stagingBelow'`** (new): pin the enlarged box into the free map band to the LEFT of and
 *    BELOW the Staging panel. Right for a card previewed inside the right-hand **Inventory** panel,
 *    where the top-of-viewport anchor is actively wrong — reported live: hovering a technology tile
 *    threw the enlarged card up over the Inventory panel it was hovered in, covering the very grid
 *    the player was browsing. *"When hovering over technology cards, they should be prominently
 *    displayed further to the left, below the Staging Area."*
 *
 * The band is `buildLayout.ts`'s own `mapDropBandPx` — the region that module already computes, and
 * already guarantees no panel of the three-panel build layout covers (Resources and Inventory tile
 * to Staging's left and right, and it stops at the bottom bar's own top edge). Reusing it means
 * this anchor cannot drift out of agreement with the panels: re-tune `STAGING_PLACEMENT` and this
 * follows automatically.
 */
import { mapDropBandPx } from '../build/buildLayout'
import { CARD_ASPECT } from './cardGeometry'
import { isPhoneSizedViewport } from './phoneViewport'

/** Breathing room between the enlarged card and the band's own edges, px. Matches
 *  `computeEnlargedPosition`'s own default `margin`, so the two anchors sit equally clear of
 *  whatever bounds them. */
const BAND_MARGIN_PX = 12

/** Never shrink below this width even in a very short window — under it the printed rules text,
 *  the whole reason for enlarging, stops being readable and a smaller box helps nobody. */
const MIN_WIDTH_PX = 200

/** Nor grow past this: the band is much wider than one card, and a card scaled to the full band
 *  height on a tall display would dominate the screen. */
const MAX_WIDTH_PX = 480

export interface EnlargedRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * The enlarged-card rect for the `'stagingBelow'` anchor at a given viewport: as tall as the free
 * band under the Staging panel allows (clamped), width derived from the card's own aspect, and
 * pinned to the band's LEFT edge — which is Staging's own left edge, i.e. as far left as the build
 * layout has free space, exactly as asked.
 *
 * Returns a full rect (not just a position, as `computeEnlargedPosition` does) because the SIZE is
 * part of what this anchor decides: the point of the band is that a card can be much bigger there
 * than the preview-anchored 340px cap allows, without covering anything.
 *
 * Pure, total, and DOM-free — `viewportWidth`/`viewportHeight` are parameters so this is testable
 * at any window size without a browser.
 */
export function stagingBelowEnlargedRect(viewportWidth: number, viewportHeight: number): EnlargedRect {
  // [maintainer, live device] *"When long pressing a technology card in the inventory ui, it appears
  // under the staging area. For mobile devices, we need the technology card to appear OVER the
  // staging area (at the top of the screen)."*
  //
  // The band this anchor targets is the free map space BELOW Staging — which is the whole point of
  // it on a desktop, where that band is large and the alternative (the top anchor) covered the
  // Inventory grid being browsed. On a phone the same reasoning inverts: `mapDropBandPx` is
  // measured between Staging's bottom edge and the bottom bar's top edge, and at 393x852 that is a
  // sliver. The card is pinned into it, so it lands low, small, and — with the Staging panel filling
  // everything above it — reads as tucked underneath. There is no free band to aim at, so the
  // anchor stops aiming at one and covers the Staging panel instead.
  //
  // This is a positional fix, not a stacking one, and that was worth checking before writing it:
  // `.hud-card-enlarged` is `--z-pop-raised` (45) and `.hud-modal` is `--z-hud-pop` (40), so the
  // overlay already paints above the panel. "Appears under" was about where it is, not what covers
  // it — the two failure modes look identical in a screenshot and have nothing in common as fixes.
  if (isPhoneSizedViewport(viewportWidth, viewportHeight)) {
    return phoneTopEnlargedRect(viewportWidth, viewportHeight)
  }
  const band = mapDropBandPx(viewportWidth, viewportHeight)

  const availableHeight = Math.max(0, band.bottom - band.top - 2 * BAND_MARGIN_PX)
  const availableWidth = Math.max(0, band.right - band.left - 2 * BAND_MARGIN_PX)

  const widthFromHeight = availableHeight / CARD_ASPECT
  const width = clamp(Math.min(widthFromHeight, availableWidth), MIN_WIDTH_PX, MAX_WIDTH_PX)
  const height = width * CARD_ASPECT

  return {
    left: band.left + BAND_MARGIN_PX,
    // Centre what's left of the band vertically when the card is height-clamped, so a wide/short
    // window doesn't leave the card jammed against the band's top edge with a gap under it.
    top: band.top + Math.max(BAND_MARGIN_PX, (band.bottom - band.top - height) / 2),
    width,
    height,
  }
}

/** The most of a phone's height an enlarged card may take. Not a fit constraint — it is what stops
 *  a transient hover preview from becoming the whole screen on a tall device, where the card's own
 *  aspect would otherwise let it run the full 852px. The card still covers the Staging panel, which
 *  is the ask; it does not cover everything. */
const PHONE_MAX_HEIGHT_FRACTION = 0.55

/**
 * The phone rect: horizontally centred, pinned to the TOP of the viewport, sized to the larger of
 * what the width allows and what {@link PHONE_MAX_HEIGHT_FRACTION} allows, and never below
 * `MIN_WIDTH_PX` — the readability floor is kept here for the same reason the desktop branch keeps
 * it, since an unreadable card helps nobody on either.
 *
 * ⚠ `top` is the margin alone, deliberately, and the Dynamic Island is handled ELSEWHERE — by a
 * `margin-top: var(--safe-top)` on `.hud-card-enlarged` inside the same phone media query (see
 * `Card.css`). It is done that way because this function is pure and DOM-free by contract — it
 * takes a viewport size and nothing else, and `env(safe-area-inset-top)` is neither. `margin-top`
 * ADDS to an inline `top` rather than replacing it, so the stylesheet can supply the inset without
 * fighting the inline style React writes, and this stays testable at any size without a browser.
 */
function phoneTopEnlargedRect(viewportWidth: number, viewportHeight: number): EnlargedRect {
  const availableWidth = Math.max(0, viewportWidth - 2 * BAND_MARGIN_PX)
  const availableHeight = Math.max(0, viewportHeight * PHONE_MAX_HEIGHT_FRACTION - 2 * BAND_MARGIN_PX)

  const width = clamp(Math.min(availableWidth, availableHeight / CARD_ASPECT), MIN_WIDTH_PX, MAX_WIDTH_PX)
  const height = width * CARD_ASPECT

  return {
    // [maintainer follow-up] *"The technology card now opens in the middle of the screen — move it
    // further to the left."* It was centred; it is now pinned to the left margin, which also makes
    // the two branches agree: the desktop rect sits at `band.left + BAND_MARGIN_PX`, i.e. as far
    // left as the layout has room, for the same reason the original desktop report gave ("they
    // should be prominently displayed further to the left"). One anchor, one horizontal rule.
    //
    // The `min`/`max` pair is not defensive noise: `width` is clamped UP to `MIN_WIDTH_PX`, so on a
    // viewport narrower than ~224px it can exceed the available width. There the card starts at the
    // very edge and overhangs right, rather than being pushed off the left where its own left edge —
    // the side a reader starts from — would be the part that is lost.
    left: Math.max(0, Math.min(BAND_MARGIN_PX, viewportWidth - width)),
    top: BAND_MARGIN_PX,
    width,
    height,
  }
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return min
  return Math.min(Math.max(value, min), max)
}
