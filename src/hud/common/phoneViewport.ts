/**
 * The one definition of "a phone-sized viewport", shared by the TypeScript that has to reason about
 * it and asserted against the CSS that has to match it.
 *
 * ## Why this exists at all
 *
 * Iteration 13's rule is that there is **no breakpoint and no device branch anywhere** — every
 * mechanism is capability-gated (`env()`, `pointerType`, `@media (hover: …)`, a finger count), which
 * is what keeps a hybrid touchscreen laptop correct. That rule is still right for everything it
 * covers, and it is deliberately set aside for a small, named set of layout decisions that it
 * cannot express, each documented where it is taken:
 *
 *  - `console/ConsolePanel.css` — the console goes full screen rather than floating in a corner.
 *  - `hud/top/TopBar.css` — the menu button loses its composition inset and sits on the edge.
 *  - `hud/build/BuildOverlay.css` — the Inventory panel takes the whole screen height.
 *  - `cardEnlargeAnchor.ts` — an enlarged technology card goes over the Staging panel instead of
 *    into the free band below it.
 *
 * What those have in common is that they are not *smaller* versions of the desktop composition;
 * they are the composition being abandoned because there is nothing left to compose around.
 * `--ui-scale` can scale a box, but "sit flush", "fill the screen" and "put it on top instead of
 * below" are not scalings of "float with a gap".
 *
 * ## Why the numbers live in TypeScript when three of the four uses are CSS
 *
 * Because the fourth is arithmetic — `stagingBelowEnlargedRect` computes a rect and has to make the
 * same call the stylesheets make, at the same threshold, or a phone gets the full-screen console and
 * the desktop card position at the same time. CSS cannot export to TS, so the constants are declared
 * here and `phoneViewport.test.ts` reads every `@media` block in `src/**` that uses them and asserts
 * the numbers agree. A drift between the two is the exact bug this file exists to make impossible,
 * and it would otherwise be invisible in every unit test and on every desktop.
 *
 * ## The thresholds
 *
 * `.98` rather than round numbers so a viewport exactly 768px or 480px wide/tall is NOT phone-sized
 * — the usual "max-width is inclusive" off-by-one. They catch a phone in either orientation and
 * little else: 393×852 (iPhone 15 Pro portrait) matches on width, 852×393 (the same device rotated)
 * matches on height, and a 900×600 desktop window matches neither.
 *
 * **This is not device detection and must not be described as such.** A desktop browser resized
 * this small gets the same treatment, which is correct: the reasoning is entirely about how much
 * room there is, never about what hardware is asking.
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
