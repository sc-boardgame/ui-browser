/**
 * How wide a card renders inside an in-play panel. A pure function of the viewport, in the
 * `bottomCardSizes.ts` idiom (`<Card>` takes a px number and cannot read a media query).
 *
 * Compact on purpose — about the size of a resting hand card, smaller on a phone — because the
 * panel only has to make each card recognisable in place. Reading one is the hover (desktop) or
 * hold (touch) prominent display, which has its own readability floor.
 */
export const PANEL_CARD_MIN_W = 40
export const PANEL_CARD_MAX_W = 96

export function inPlayPanelCardWidthPx(vw: number, vh: number): number {
  return Math.round(
    Math.min(PANEL_CARD_MAX_W, Math.max(PANEL_CARD_MIN_W, Math.min(0.05 * vw, 0.09 * vh))),
  )
}
