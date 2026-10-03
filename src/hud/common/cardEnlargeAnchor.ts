/**
 * Where an enlarged card overlay goes — pure, colocated-tested, consumed by `<Card>`'s own
 * `enlargeAnchor` prop.
 *
 * Three anchors exist, and they are genuinely different problems:
 *
 *  - **`'preview'`** (the default, and every pre-existing `<Card>` call site's behaviour): centre
 *    the enlarged box on the preview it grew from, biased hard toward the top of the viewport and
 *    clamped on-screen — `cardPosition.ts`'s `computeEnlargedPosition` with `Card.tsx`'s
 *    `ENLARGED_TOP_ANCHOR_FRACTION`. Right for `ResourceModal`/`EventCardTray`/`CommonPlayArea`/the
 *    combat surfaces/the discard card: previews that sit LOW, whose enlargement would otherwise
 *    cover the play area beneath them.
 *
 *  - **`'stagingBelow'`** (new in iteration 8): pin the enlarged box into the free map band to the
 *    LEFT of and BELOW the Staging panel. Right for a card previewed inside the right-hand
 *    **Inventory** panel, where the top-of-viewport anchor is actively wrong — reported live:
 *    hovering a technology tile threw the enlarged card up over the Inventory panel it was hovered
 *    in, covering the very grid the player was browsing. *"When hovering over technology cards,
 *    they should be prominently displayed further to the left, below the Staging Area."*
 *
 *  - **`'prompt'`** (new in iteration 14, M8): a FIXED rect, independent of any preview at all —
 *    the same rect for every hand card, every in-play card, every viewport size. Right for the
 *    hand/event-cards/technologies-in-play "prominent display" the ask names, which used to slide a
 *    few px per card because it reused the `'preview'` anchor's preview-relative centring. See
 *    `promptEnlargedRect` below.
 *
 * The `'stagingBelow'` band is `buildLayout.ts`'s own `mapDropBandPx` — the region that module
 * already computes, and already guarantees no panel of the three-panel build layout covers
 * (Resources and Inventory tile to Staging's left and right, and it stops at the bottom bar's own
 * top edge). Reusing it means this anchor cannot drift out of agreement with the panels: re-tune
 * `STAGING_PLACEMENT` and this follows automatically.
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

/** The most of the viewport height the prompt card may take. Below the top bar plus its own
 *  margins there is more room than this at every reference viewport; the cap is what stops a
 *  short-but-wide window (1280x600) from deriving a card taller than the screen. */
const PROMPT_MAX_HEIGHT_FRACTION = 0.68

/** [maintainer, live feedback] *"Make the prominent view of cards appear on the right side of the
 *  screen, not in the center."* `promptEnlargedRect`'s own horizontal clearance from the viewport's
 *  right edge — the SAME token the right cluster (`CardHand` + `DrawDiscardPiles`) already uses for
 *  its own `right` inset, `index.css`'s `--hud-gap: calc(8px * var(--ui-scale))`
 *  (`BottomHud.css`'s `.hud-bottom-hud__cluster--right { right: var(--hud-gap) }`). Reusing that
 *  exact gutter, rather than inventing a new inset, is what makes the prompt card read as part of
 *  the same right-edge composition the hand/piles already establish, instead of a second,
 *  differently-spaced margin. `8` is this file's own mirror of the token's base — the same
 *  `hudGapPx(scale) = 8 * scale` shape `PlayBoundary.test.ts` already uses for the identical CSS
 *  var, kept as a local literal here (not exported) since nothing outside this function needs it. */
const RIGHT_GAP_BASE_PX = 8

/**
 * The `'prompt'` anchor: the FIXED rect the prominent display occupies, for a card selected in the
 * hand or in an in-play strip. Independent of which card was selected and of where its preview sat
 * — that independence IS the feature (iteration 14, item 4: *"this prominent display position
 * should be fixed, currently it is slightly relative to the cards position in the hand"*).
 *
 * Anchored to the RIGHT edge of the viewport, `RIGHT_GAP_BASE_PX * scale` clear of it — live
 * feedback on the shipped centred version: *"Make the prominent view of cards appear on the right
 * side of the screen, not in the center."* The centred version avoided mirroring `--rail-w` (the
 * LEFT rail); that reasoning does not transfer to the right edge, where there is no rail to clear
 * and where the right cluster's own inset (`--hud-gap`) is already a plain, reusable constant with
 * no such mirroring hazard.
 *
 * ⚠ This puts the prompt card in the SAME horizontal band the hand/draw/discard-pile cluster
 * occupies (`BottomHud.css`'s `.hud-bottom-hud__cluster--right`). Not a correctness bug — the
 * overlay paints at `--z-pop-raised` (45), above the cluster's own stacking — and at every
 * reference viewport but one there is a real vertical gap besides. ⚠ [Re-checked after the
 * live-feedback hand re-tune — `bottomCardSizes.ts` / `bottomOverflow.ts`; the clearance is printed
 * by `verify-geometry.mjs`'s own "hovered hand card vs. the prompt card" block, so it is re-derived
 * rather than re-guessed whenever either side moves.] The hand card got 10% shorter, which is the
 * one term of this clearance NOTHING here controls, and every gap widened with it: at 1280×720 the
 * prompt card's bottom edge (`--hud-safe-top` + its own height, ≈525px) now sits ~39px above the
 * hand cluster's highest full-hover top edge (564px, was 548px — the old gap was ~23px); at
 * 1920×1080 it is ~73px (was ~48px). At 1280×600 — the one reference viewport where
 * `PROMPT_MAX_HEIGHT_FRACTION`'s cap binds, and previously the marginal one, where the two edges
 * came within a handful of pixels of each other at the hand's fullest (100%, card-hover) extent —
 * the gap is now ~18px. Still the tightest of the three, and still an overlay-over-cluster
 * relationship rather than a load-bearing one, but no longer a near-touch. Nothing in this file was
 * changed to earn that; it fell out of the hand shrinking.
 *
 * `top` is `0` and the real top inset is applied in CSS as `margin-top: var(--hud-safe-top)` on
 * `.hud-card-enlarged--prompt` — the same split `phoneTopEnlargedRect` already uses for
 * `--safe-top`, and for the same reason: this function is pure and DOM-free by contract, and
 * `env()`/`--topbar-h` are neither. `margin-top` ADDS to an inline `top`, so the stylesheet
 * supplies the inset without fighting the inline style React writes.
 *
 * PURE. Pass a viewport and a scale; get a rect.
 */
export function promptEnlargedRect(vw: number, vh: number, scale: number): EnlargedRect {
  if (isPhoneSizedViewport(vw, vh)) return phoneTopEnlargedRect(vw, vh)

  // NOTE: this file's own `clamp(value, min, max)` early-returns `min` whenever `min > max` — right
  // for `stagingBelowEnlargedRect`'s "content wider than the available band" case, WRONG here: the
  // 0.24*vw term is the VALUE being bounded, and `280 * scale` / `460 * scale` are the (always-
  // ordered, since `scale` > 0) min/max either side of it. At 1920x1080 `0.24 * vw` (460.8) exceeds
  // `460 * scale` (460) — a legitimate value-above-max case, not a min>max one — so the arguments
  // are passed in that role order rather than in the doc's display order.
  const byWidth = clamp(0.24 * vw, 280 * scale, 460 * scale)
  const byHeight = (vh * PROMPT_MAX_HEIGHT_FRACTION) / CARD_ASPECT
  const width = Math.max(MIN_WIDTH_PX, Math.min(byWidth, byHeight))
  const height = width * CARD_ASPECT

  return { left: Math.max(0, vw - width - RIGHT_GAP_BASE_PX * scale), top: 0, width, height }
}

/**
 * The `'inPlay'` anchor: the prominent display for a card in an in-play panel (`hud/inplay/`).
 * Maintainer: *"Make the prominent display for in-play cards always appear on the right side in the
 * same place."* On a desktop that is exactly `promptEnlargedRect` (already right-pinned). On a phone
 * `promptEnlargedRect` falls back to the shared phone rect, which is LEFT-pinned (a Staging-panel
 * concern) — so this keeps that rect's size and moves it to the right edge instead.
 */
export function inPlayEnlargedRect(vw: number, vh: number, scale: number): EnlargedRect {
  const rect = promptEnlargedRect(vw, vh, scale)
  if (!isPhoneSizedViewport(vw, vh)) return rect
  return { ...rect, left: Math.max(0, vw - rect.width - BAND_MARGIN_PX) }
}
