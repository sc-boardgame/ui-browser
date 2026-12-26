/**
 * Where an enlarged card overlay goes — pure, colocated-tested, consumed by `<Card>`'s own
 * `enlargeAnchor` prop.
 *
 * Reusing it means this anchor cannot drift out of agreement with the panels: re-tune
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
 * The enlarged-card rect for the `'stagingBelow'` anchor at a given viewport: as tall as the
 * free band under the Staging panel allows (clamped), width derived from the card's own aspect,
 * and pinned to the band's LEFT edge — which is Staging's own left edge, i.e. as far left as the
 * build layout has free space, exactly as asked.
 */
export function stagingBelowEnlargedRect(
  viewportWidth: number,
  viewportHeight: number,
): EnlargedRect {
  // *"When long pressing a technology card in the inventory ui, it appears under the staging
  // area.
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

/**
 * The most of a phone's height an enlarged card may take. Not a fit constraint — it is what
 * stops a transient hover preview from becoming the whole screen on a tall device, where the
 * card's own aspect would otherwise let it run the full 852px.
 */
const PHONE_MAX_HEIGHT_FRACTION = 0.55

/**
 * The phone rect: horizontally centred, pinned to the TOP of the viewport, sized to the larger
 * of what the width allows and what {@link PHONE_MAX_HEIGHT_FRACTION} allows, and never below
 * `MIN_WIDTH_PX` — the readability floor is kept here for the same reason the desktop branch
 * keeps it, since an unreadable card helps nobody on either.
 */
function phoneTopEnlargedRect(viewportWidth: number, viewportHeight: number): EnlargedRect {
  const availableWidth = Math.max(0, viewportWidth - 2 * BAND_MARGIN_PX)
  const availableHeight = Math.max(
    0,
    viewportHeight * PHONE_MAX_HEIGHT_FRACTION - 2 * BAND_MARGIN_PX,
  )

  const width = clamp(
    Math.min(availableWidth, availableHeight / CARD_ASPECT),
    MIN_WIDTH_PX,
    MAX_WIDTH_PX,
  )
  const height = width * CARD_ASPECT

  return {
    // *"The technology card now opens in the middle of the screen — move it further to the
    // left."*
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

/**
 * *"Make the prominent view of cards appear on the right side of the screen, not in the
 * center."*
 */
const RIGHT_GAP_BASE_PX = 8

/**
 * The `'prompt'` anchor: the FIXED rect the prominent display occupies, for a card selected in
 * the hand or in an in-play strip. Independent of which card was selected and of where its
 * preview sat — that independence IS the feature.
 */
export function promptEnlargedRect(vw: number, vh: number, scale: number): EnlargedRect {
  if (isPhoneSizedViewport(vw, vh)) return phoneTopEnlargedRect(vw, vh)

  // NOTE: this file's own `clamp(value, min, max)` early-returns `min` whenever `min > max` —
  // right for `stagingBelowEnlargedRect`'s "content wider than the available band" case, WRONG
  // here: the 0.24*vw term is the VALUE being bounded, and `280 * scale` / `460 * scale` are the
  // (always- ordered, since `scale` > 0) min/max either side of it.
  const byWidth = clamp(0.24 * vw, 280 * scale, 460 * scale)
  const byHeight = (vh * PROMPT_MAX_HEIGHT_FRACTION) / CARD_ASPECT
  const width = Math.max(MIN_WIDTH_PX, Math.min(byWidth, byHeight))
  const height = width * CARD_ASPECT

  return { left: Math.max(0, vw - width - RIGHT_GAP_BASE_PX * scale), top: 0, width, height }
}

/**
 * The `'inPlay'` anchor: the prominent display for a card in an in-play panel (`hud/inplay/`).
 * Maintainer: *"Make the prominent display for in-play cards always appear on the right side in
 * the same place."*
 */
export function inPlayEnlargedRect(vw: number, vh: number, scale: number): EnlargedRect {
  const rect = promptEnlargedRect(vw, vh, scale)
  if (!isPhoneSizedViewport(vw, vh)) return rect
  return { ...rect, left: Math.max(0, vw - rect.width - BAND_MARGIN_PX) }
}
