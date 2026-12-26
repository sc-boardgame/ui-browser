/**
 * The one definition of "a phone-sized viewport", shared by the TypeScript that has to reason
 * about it and asserted against the CSS that has to match it.
 */

/** Below-or-equal this width, a viewport is phone-sized. */
export const PHONE_MAX_WIDTH_PX = 767.98

/** Below-or-equal this height, a viewport is phone-sized — the landscape half of the pair. */
export const PHONE_MAX_HEIGHT_PX = 479.98

/** The media query the stylesheets carry, spelled once so the test can look for it verbatim. */
export const PHONE_MEDIA_QUERY = `(max-width: ${PHONE_MAX_WIDTH_PX}px), (max-height: ${PHONE_MAX_HEIGHT_PX}px)`

/** Pure and total: EITHER axis being small is enough, so one function answers both orientations. */
export function isPhoneSizedViewport(viewportWidthPx: number, viewportHeightPx: number): boolean {
  return viewportWidthPx <= PHONE_MAX_WIDTH_PX || viewportHeightPx <= PHONE_MAX_HEIGHT_PX
}
