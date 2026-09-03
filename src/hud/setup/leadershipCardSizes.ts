/**
 * leadershipCardSizes — how wide a Leadership card renders on the Setup picker, as pure functions
 * of the viewport (`bottomCardSizes.ts`'s idiom: `<Card>` takes a px number and cannot read a media
 * query, so the size is arithmetic in TypeScript, and a continuous curve rather than a device
 * branch). Reading the scan happens through `<Card>`'s own hover/long-press enlarge, which has its
 * own readability floor (`previewEnlargeSize.ts`) — these sizes only have to make the cards
 * recognisable in place and let a whole row fit.
 */
import { CARD_ASPECT } from '../common/cardGeometry'
import { isPhoneSizedViewport } from '../common/phoneViewport'

/** The choice surface: three cards side by side, as tall as the room between the header/seat row
 *  above and the Commit button below allows — the fraction of the viewport height that room is,
 *  measured on the shipped layout, then capped by a third of the width so three always fit in one
 *  row on a desktop. Floored so a card never becomes a sliver on a short window. */
export const CHOICE_HEIGHT_FRACTION_DESKTOP = 0.6
export const CHOICE_HEIGHT_FRACTION_PHONE = 0.52
export const CHOICE_MIN_WIDTH = 120
export const CHOICE_MAX_WIDTH = 440

export function leadershipChoiceCardWidthPx(vw: number, vh: number): number {
  const phone = isPhoneSizedViewport(vw, vh)
  const fromHeight =
    (vh * (phone ? CHOICE_HEIGHT_FRACTION_PHONE : CHOICE_HEIGHT_FRACTION_DESKTOP)) / CARD_ASPECT
  // Three cards, two gaps and the surface padding, in one row — on a phone the row scrolls instead.
  const fromWidth = phone ? Infinity : (vw - 96) / 3
  return Math.round(
    Math.min(CHOICE_MAX_WIDTH, Math.max(CHOICE_MIN_WIDTH, Math.min(fromHeight, fromWidth))),
  )
}

/** The faction detail's Stage I preview row: a reference-strip size (three visible at once beside
 *  the portrait on a desktop, a scrolling row on a phone), never the reading size. */
export const PREVIEW_WIDTH_FRACTION = 0.13
export const PREVIEW_MIN_WIDTH = 110
export const PREVIEW_MAX_WIDTH = 230

export function leadershipPreviewCardWidthPx(vw: number, vh: number): number {
  if (isPhoneSizedViewport(vw, vh)) return PREVIEW_MIN_WIDTH
  return Math.round(
    Math.min(PREVIEW_MAX_WIDTH, Math.max(PREVIEW_MIN_WIDTH, vw * PREVIEW_WIDTH_FRACTION)),
  )
}

/** The seat roster's face-down/face-up miniature during the choice: a token, not a reading size. */
export const SEAT_CARD_WIDTH = 40
