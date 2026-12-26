/**
 * orientationLock.ts — pure, DOM-free decision logic for "force landscape on mobile devices"
 * (maintainer: *"can we force lock the ui-browser to landscape for mobile devices?"*).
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
 * Deliberately NOT gated on `hasOrientationLockApi` being false.
 */
export function shouldShowRotateGate(input: RotateGateInput): boolean {
  return input.touchPrimary && input.portrait
}
