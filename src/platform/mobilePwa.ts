/**
 * mobilePwa.ts — pure, DOM-free decision logic for the mobile-only PWA affordances the
 * maintainer requested: "browsers (especially on phone / Safari iOS) go into full screen / hide
 * toolbar automatically", refined by two follow-up rulings once the platform constraints were
 * put to the maintainer:
 * - **Fullscreen:** "manifest + first tap fullscreen but only on mobile devices - not on
 *   desktop!"
 * - **Install:** "add dismissable hint on IOS and use android install prompt for android"
 */

// ── Platform signals — how each raw browser read maps to the semantic booleans the decisions below
//    take as input. Committed as named constants (not re-derived ad hoc at each call site) so the
//    query strings the effects pass to `matchMedia` and the ones this comment documents can never
//    drift apart. ──────────────────────────────────────────────────────────────────────────────

/**
 * The maintainer's own definition of "mobile" for this feature, as a capability query rather
 * than user-agent sniffing: touch-PRIMARY, no hover.
 */
export const TOUCH_PRIMARY_MEDIA_QUERY = '(pointer: coarse) and (hover: none)'

/** Android/desktop Chrome's own "running with no browser chrome, already installed" signal —
 *  Safari never implemented this media feature (see `isStandaloneDisplay` below for its own). */
export const STANDALONE_DISPLAY_MODE_QUERY = '(display-mode: standalone)'

/**
 * PURE. "Already running standalone/installed" combines two independent, platform-specific
 * signals: Android/desktop Chrome's `(display-mode: standalone)` media feature, and iOS Safari's
 * own `navigator.standalone` boolean.
 */
export function isStandaloneDisplay(
  displayModeStandalone: boolean,
  iosNavigatorStandalone: boolean,
): boolean {
  return displayModeStandalone || iosNavigatorStandalone
}

/**
 * PURE. iOS Safari is the only engine that defines `navigator.standalone` AT ALL — it is always
 * `true` or `false` there, and always `undefined` everywhere else (desktop Safari included, and
 * every Chromium browser on any platform).
 */
export function isIosSafari(navigatorStandalone: boolean | undefined): boolean {
  return navigatorStandalone !== undefined
}

// ── Decision 1: auto-fullscreen on the first qualifying mobile gesture ────────────────────────

/**
 * The kind of DOM event a fullscreen-request attempt is being considered for. Deliberately a
 * closed union rather than a raw event-type string, so a call site can't accidentally pass through
 * an event kind this module hasn't reasoned about.
 */
export type FullscreenGesture = 'click' | 'pointerup' | 'pointerdown' | 'keydown'

export interface FullscreenGateInput {
  /** `matchMedia(TOUCH_PRIMARY_MEDIA_QUERY).matches` at the time of the gesture. */
  isTouchPrimary: boolean
  /** `isStandaloneDisplay(...)` — already installed/fullscreen-launched, nothing to request. */
  isStandalone: boolean
  /**
   * `typeof document.documentElement.requestFullscreen === 'function'` — false on iPhone Safari,
   * true on Android Chrome and (irrelevant here, gated out by `isTouchPrimary` first) most
   * desktop browsers.
   */
  hasFullscreenApi: boolean
  /** Whether `requestFullscreen()` has already been called once this session — see `shouldRequestFullscreen`'s own "fire at most once" contract. */
  alreadyRequested: boolean
  /** `uiStore.drag !== null || placementStore.drag !== null`, read at the moment of the gesture —
   *  the caller's own drag-safety check (see this function's closing comment). */
  dragActive: boolean
  /** Which DOM event this candidate gesture is. */
  gesture: FullscreenGesture
}

/**
 * PURE. Whether THIS gesture should trigger `element.requestFullscreen`.
 *
 * Every branch below is independently pinned by `mobilePwa.test.ts` — together they are the full
 * gate: mobile-only (`isTouchPrimary`), not already standalone, only where the API exists at all
 * (excludes iPhone Safari architecturally, not by luck), at most once ever, and never mid-drag.
 */
export function shouldRequestFullscreen(input: FullscreenGateInput): boolean {
  if (input.alreadyRequested) return false
  if (!input.isTouchPrimary) return false
  if (input.isStandalone) return false // already fullscreen/standalone — nothing to request
  if (!input.hasFullscreenApi) return false // iPhone Safari: no Fullscreen API at all
  if (input.gesture === 'pointerdown') return false
  if (input.dragActive) return false
  return true
}

// ── Decision 2: the iOS "Add to Home Screen" dismissible hint ─────────────────────────────────

/**
 * ⚠ THE INSTALL / ADD-TO-HOME-SCREEN HALF OF THIS MODULE IS GONE — maintainer: *"remove again
 * the option to save the website as app locally (both ios and android) / for ios remove the info
 * message to save it to the homescreen."*
 */
