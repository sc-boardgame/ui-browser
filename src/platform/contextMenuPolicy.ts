/**
 * contextMenuPolicy — which `contextmenu` events the app swallows, and which it lets through.
 *
 * ## Why this module exists at all: the two engines disable long-press differently
 *
 * A long press on a touchscreen is one gesture with two completely separate browser behaviours
 * behind it, and each engine exposes a different switch for them:
 *
 * | Built-in                                     | WebKit / iOS                      | Blink / Android            |
 * |----------------------------------------------|-----------------------------------|----------------------------|
 * | The long-press **callout** (Copy / Look Up…)  | `-webkit-touch-callout: none`     | **not implemented** — Blink never shipped the property; the menu is the `contextmenu` EVENT |
 * | The long-press **text selection** (the blue marking field) | `user-select: none`  | `user-select: none`        |
 *
 * `index.css`'s `#app-root` block sets both properties, which is why iOS has been quiet since
 * Iteration 13 M3. On Android only the second row was ever covered: `-webkit-touch-callout` is a
 * WebKit-only property that Blink parses as an unknown declaration and drops, so a long press over
 * the HUD still raised Chrome's own menu (*Copy link address*, *Open image in new tab*, *Search
 * image with Google*, the paste/select menu). Cancelling the `contextmenu` event is the ONLY
 * spelling that suppresses it — there is no Android CSS equivalent to reach for.
 *
 * The event is not touch-specific, so the same handler is also what removes desktop right-click
 * over the app. That is deliberate and consistent with the map, which has suppressed its own
 * `contextmenu` since the right-drag-rotate gesture landed (`scene/controls/usePanZoom.ts`) — the
 * app now behaves the same way over its DOM chrome as it does over the board.
 *
 * ## The two carve-outs
 *
 * The rule is scoped, not blanket, and both exceptions are asserted positively by
 * `contextMenuPolicy.test.ts` rather than left to inspection:
 *
 *  1. **Outside `#app-root`** the app declines to interfere at all. Anything mounted beside the app
 *     — the `/join` failure page, a future error boundary, a dev overlay — is an ordinary web page
 *     and gets ordinary browser behaviour. This mirrors the scoping decision `index.css` already
 *     makes for `user-select`, where `html`/`body` deliberately carry no rule.
 *  2. **The console panel and any editable field** keep their menu. `.console-panel` is this app's
 *     one copy/paste workflow (the log and the bug-report box) and is already the single carve-out
 *     in the `user-select` rule; taking its right-click *Copy* away would delete the other half of
 *     the same workflow. Editable fields are carved out by ELEMENT rather than by location, so a
 *     future text input mounted outside the console keeps its paste menu without anyone having to
 *     remember this file exists.
 *
 * Pure and DOM-free by design: it takes an `EventTarget` and answers a boolean, so the whole policy
 * is testable without dispatching anything. `hud/ContextMenuSuppressor.tsx` is the one caller.
 */

/** The app's own subtree. Nothing outside it is this policy's business (carve-out 1). */
export const APP_ROOT_SELECTOR = '#app-root'

/**
 * Elements that keep the browser's menu (carve-out 2). `.console-panel` is the copy/paste
 * workflow; the rest are fields where the menu carries *Paste*, which nothing in this app
 * replaces. `select` is included because its menu is how a keyboard-less user opens it.
 */
export const CONTEXT_MENU_ALLOWED_SELECTOR =
  '.console-panel, input, textarea, select, [contenteditable=""], [contenteditable="true"]'

/** Duck-typed `Element` test — an event target may be a `Document`, a `Window`, or (in a browser
 *  that retargets to one) a text node, none of which can be asked about ancestry. */
function asElement(target: EventTarget | null): Element | null {
  const el = target as Element | null
  return el && typeof el.closest === 'function' ? el : null
}

/**
 * Whether the app should cancel a `contextmenu` event raised on `target`.
 *
 * `true` for anything inside `#app-root` that is not inside the console panel and is not an
 * editable field; `false` for everything else, including a target the browser did not give us an
 * element for (never guess — an unknown target is left alone).
 */
export function suppressesContextMenu(target: EventTarget | null): boolean {
  const el = asElement(target)
  if (!el) return false
  if (!el.closest(APP_ROOT_SELECTOR)) return false
  return el.closest(CONTEXT_MENU_ALLOWED_SELECTOR) === null
}
