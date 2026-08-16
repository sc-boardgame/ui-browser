/**
 * orientationLock.ts — pure, DOM-free decision logic for "force landscape on mobile devices"
 * (maintainer: *"can we force lock the ui-browser to landscape for mobile devices?"*).
 *
 * Same shape and same home as `mobilePwa.ts`, for the same reasons its header lays out: the
 * decisions are pure functions here, the DOM/React wiring is a render-nothing component
 * (`src/hud/OrientationGate.tsx`), and jsdom cannot evaluate media queries or the Screen
 * Orientation API at all — so pulling the decisions out as plain functions is what makes them
 * testable.
 *
 * ## THE HONEST ANSWER TO THE ASK: partly, and never on an iPhone
 *
 * A web page cannot make a phone rotate. There are exactly three mechanisms, and this is what each
 * one is actually worth here:
 *
 *  1. **`screen.orientation.lock('landscape')`** — a real lock, and the only real one. Two hard
 *     constraints, both from the spec, neither of them ours to relax:
 *       - it REQUIRES the document to be fullscreen (Chrome rejects with `NotSupportedError`
 *         otherwise, and the spec says so: "the document is not in fullscreen mode");
 *       - **Safari does not implement it at all** — `screen.orientation.lock` is `undefined` on
 *         iOS, every version. That is not a bug to work around; there is no API to call.
 *     So on Android Chrome it works, but only once the app is fullscreen — which this app already
 *     arranges, on the first tap, via `<FullscreenGesture/>`/`shouldRequestFullscreen`. That is why
 *     `shouldLockLandscape` below takes `isFullscreen` as an input rather than trying on load.
 *
 *  2. **The web-app manifest's `orientation: "landscape"`** — works, but ONLY for an installed PWA,
 *     and this app deliberately ships NO MANIFEST: it was removed on the maintainer's own
 *     instruction ("remove again the option to save the website as app locally (both ios and
 *     android)" — see `index.html`'s own block and `mobilePwa.ts`). Reinstating a manifest to get
 *     the orientation hint would re-add installability, which is exactly what was asked to go.
 *
 *  3. **A rotate-your-device gate** — not a lock at all: the page stays portrait and simply refuses
 *     to be useful there, showing "rotate to landscape" until the user does. Universally supported,
 *     because it is just CSS and a media query. This is the only mechanism that covers iPhone.
 *
 * This module implements 1 where it exists and 3 everywhere else, and does NOT pretend the result
 * is a lock on iOS. The two are complementary rather than redundant: on Android the lock usually
 * fires first and the gate is never seen; on iOS the gate is the whole feature.
 *
 * ## Why the gate is phone-only
 *
 * `isPhoneSizedViewport` (`hud/common/phoneViewport.ts`) is deliberately NOT reused for the gate's
 * own trigger. That helper answers "is this viewport phone-sized", which is true of a 852×393
 * landscape phone — the very orientation the gate wants. The gate's question is different: "is this
 * a touch device currently held in portrait". Hence `shouldShowRotateGate`'s own inputs.
 */

/** The media query that identifies a touch-primary device — the same one `mobilePwa.ts` uses, and
 *  restated by reference rather than re-typed, so the two can never disagree about what "mobile"
 *  means. */
export { TOUCH_PRIMARY_MEDIA_QUERY } from './mobilePwa.ts'

/** The orientation this app wants on a handheld. A constant rather than a literal at each call site
 *  so the Screen Orientation lock and the gate's own copy can never name different orientations. */
export const TARGET_ORIENTATION = 'landscape' as const

/** Inputs for `shouldLockLandscape` — every one a capability or state the caller PROBES, never
 *  something this module infers from a user-agent string. */
export interface OrientationLockInput {
  /** `(pointer: coarse) and (hover: none)` matched. Desktop must never be locked — a desktop window
   *  is not a device with an orientation, and Chrome on a touchscreen laptop would otherwise be
   *  told to rotate. */
  touchPrimary: boolean
  /** `typeof screen.orientation?.lock === 'function'`. A real capability probe: `false` on every
   *  iOS browser, and on any engine that ships `screen.orientation` without the lock half. */
  hasOrientationLockApi: boolean
  /** `document.fullscreenElement != null`. The spec REQUIRES fullscreen for the lock; calling
   *  outside it is a guaranteed rejection, so this gate exists to not make a call we know fails. */
  isFullscreen: boolean
  /** Whether a lock has already been established by this page. Locking is idempotent but not free,
   *  and re-locking on every fullscreen change would fight a user who deliberately unlocked. */
  alreadyLocked: boolean
}

/**
 * Whether to CALL `screen.orientation.lock('landscape')` right now.
 *
 * Every `false` below is a case where the call would either be wrong (desktop) or is known to fail
 * (no API, not fullscreen) — this function's whole job is that the app never issues a call it can
 * predict the rejection of, and never issues one on a device that has no business rotating.
 */
export function shouldLockLandscape(input: OrientationLockInput): boolean {
  if (!input.touchPrimary) return false
  if (!input.hasOrientationLockApi) return false
  if (!input.isFullscreen) return false
  if (input.alreadyLocked) return false
  return true
}

/** Inputs for `shouldShowRotateGate`. */
export interface RotateGateInput {
  /** `(pointer: coarse) and (hover: none)` matched — see `OrientationLockInput.touchPrimary`. */
  touchPrimary: boolean
  /** `(orientation: portrait)` matched. The CSS media feature, not `window.orientation` (deprecated
   *  and absent on Android) and not a width/height comparison (which a soft keyboard can invert). */
  portrait: boolean
}

/**
 * Whether to show the "rotate to landscape" gate.
 *
 * Deliberately NOT gated on `hasOrientationLockApi` being false. On Android the real lock normally
 * fires first and rotates the device, so the gate is never seen; but the lock only becomes possible
 * once the app is fullscreen, and fullscreen only happens on the first tap — so there is a real
 * window, before that tap, where an Android phone in portrait has no lock and needs the gate too.
 * Making the gate the universal fallback and the lock a best-effort improvement on top is what
 * keeps that window covered.
 */
export function shouldShowRotateGate(input: RotateGateInput): boolean {
  return input.touchPrimary && input.portrait
}
