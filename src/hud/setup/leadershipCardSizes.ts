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

/** The choice surface: three cards in one row. On a desktop each card has its caption below, so the
 *  room between the seat row and the bottom bar limits the height. On a phone the caption sits
 *  beside the card, so a card gets half of a third of the width. */
export const CHOICE_HEIGHT_FRACTION_DESKTOP = 0.5
export const CHOICE_HEIGHT_FRACTION_PHONE = 0.52
export const CHOICE_MIN_WIDTH_DESKTOP = 120
export const CHOICE_MIN_WIDTH_PHONE = 96
export const CHOICE_MAX_WIDTH = 440

export function leadershipChoiceCardWidthPx(vw: number, vh: number): number {
  const phone = isPhoneSizedViewport(vw, vh)
  const fromHeight =
    (vh * (phone ? CHOICE_HEIGHT_FRACTION_PHONE : CHOICE_HEIGHT_FRACTION_DESKTOP)) / CARD_ASPECT
  const fromWidth = phone ? (vw - 48) / 6 : (vw - 128) / 3
  const min = phone ? CHOICE_MIN_WIDTH_PHONE : CHOICE_MIN_WIDTH_DESKTOP
  return Math.round(Math.min(CHOICE_MAX_WIDTH, Math.max(min, Math.min(fromHeight, fromWidth))))
}

/** `count` cards with only a name below them, in one row; the row scrolls below the minimum width. */
export function cardRowWidthPx(vw: number, vh: number, count: number): number {
  const phone = isPhoneSizedViewport(vw, vh)
  const fromHeight = (vh * (phone ? 0.42 : CHOICE_HEIGHT_FRACTION_DESKTOP)) / CARD_ASPECT
  const fromWidth = (vw - 128) / Math.max(count, 1) - 12
  return Math.round(Math.max(CHOICE_MIN_WIDTH_PHONE, Math.min(fromHeight, fromWidth)))
}

/** The faction detail's Stage I preview row: a reference-strip size (three visible at once beside
 *  the portrait on a desktop, a scrolling row on a phone), never the reading size. */
export const PREVIEW_WIDTH_FRACTION = 0.145
export const PREVIEW_MIN_WIDTH = 110
export const PREVIEW_MAX_WIDTH = 260

export function leadershipPreviewCardWidthPx(vw: number, vh: number): number {
  if (isPhoneSizedViewport(vw, vh)) return PREVIEW_MIN_WIDTH
  return Math.round(
    Math.min(PREVIEW_MAX_WIDTH, Math.max(PREVIEW_MIN_WIDTH, vw * PREVIEW_WIDTH_FRACTION)),
  )
}

/** The seat roster's face-down/face-up miniature during the choice: a token, not a reading size. */
export const SEAT_CARD_WIDTH = 40
