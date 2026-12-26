/** contextMenuPolicy — which `contextmenu` events the app swallows, and which it lets through. */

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
