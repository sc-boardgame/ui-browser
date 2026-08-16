import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TARGET_ORIENTATION,
  TOUCH_PRIMARY_MEDIA_QUERY,
  shouldLockLandscape,
  shouldShowRotateGate,
} from './orientationLock'

/**
 * [Iteration 16 follow-up] `orientationLock.ts` — the two pure decisions behind "force landscape on
 * mobile devices".
 *
 * The reason this is a test file and not just a component: BOTH decisions are about platform
 * capabilities that jsdom cannot model (media queries, the Screen Orientation API), and the
 * consequences of getting them wrong are invisible in development. Locking on desktop would tell a
 * touchscreen laptop to rotate; calling `lock()` outside fullscreen is a guaranteed rejection;
 * gating the rotate-me cover on "no lock API" would leave Android phones uncovered for the whole
 * window before the first tap makes fullscreen possible. Each of those is a `false`/`true` in the
 * tables below.
 */
const BASE_LOCK = {
  touchPrimary: true,
  hasOrientationLockApi: true,
  isFullscreen: true,
  alreadyLocked: false,
}

describe('shouldLockLandscape — never issue a call we can predict the rejection of', () => {
  it('locks on a touch device that has the API and is already fullscreen', () => {
    expect(shouldLockLandscape(BASE_LOCK)).toBe(true)
  })

  it('never on desktop — a window is not a device with an orientation, and a touchscreen laptop must not be told to rotate', () => {
    expect(shouldLockLandscape({ ...BASE_LOCK, touchPrimary: false })).toBe(false)
  })

  // Safari ships no `screen.orientation.lock` at all, on any iOS version. This is a capability
  // probe, never a user-agent guess — the same rule `mobilePwa.ts` follows for the Fullscreen API.
  it('never without the API — the iOS case, where there is simply nothing to call', () => {
    expect(shouldLockLandscape({ ...BASE_LOCK, hasOrientationLockApi: false })).toBe(false)
  })

  // The spec requires fullscreen; Chrome rejects with NotSupportedError otherwise. The app reaches
  // fullscreen only by user gesture (`<FullscreenGesture/>`), so "not yet" is the normal state on
  // load, not an error.
  it('never outside fullscreen — the spec requires it, so the call would certainly fail', () => {
    expect(shouldLockLandscape({ ...BASE_LOCK, isFullscreen: false })).toBe(false)
  })

  it('never twice — re-locking on every fullscreen change would fight a user who unlocked deliberately', () => {
    expect(shouldLockLandscape({ ...BASE_LOCK, alreadyLocked: true })).toBe(false)
  })

  it('every gate is independent — any single false is enough to withhold the call', () => {
    for (const key of ['touchPrimary', 'hasOrientationLockApi', 'isFullscreen'] as const) {
      expect(shouldLockLandscape({ ...BASE_LOCK, [key]: false }), key).toBe(false)
    }
  })
})

describe('shouldShowRotateGate — the universal fallback, because the lock is not universal', () => {
  it('shows on a touch device held in portrait', () => {
    expect(shouldShowRotateGate({ touchPrimary: true, portrait: true })).toBe(true)
  })

  it('hides the moment it is landscape — the gate is the ask, not a permanent banner', () => {
    expect(shouldShowRotateGate({ touchPrimary: true, portrait: false })).toBe(false)
  })

  it('never on desktop, in either orientation — a tall desktop window is not a phone', () => {
    expect(shouldShowRotateGate({ touchPrimary: false, portrait: true })).toBe(false)
    expect(shouldShowRotateGate({ touchPrimary: false, portrait: false })).toBe(false)
  })

  // The load-bearing one. On Android the real lock normally fires and the gate is never seen — but
  // the lock needs fullscreen, and fullscreen needs the first tap. Gating the cover on "no lock API"
  // would leave exactly that window uncovered on the platform that DOES support locking.
  it('does NOT depend on whether a lock is available — Android needs it too, before the first tap makes fullscreen possible', () => {
    const inputs = Object.keys(shouldShowRotateGate as unknown as object)
    expect(inputs).not.toContain('hasOrientationLockApi')
    expect(shouldShowRotateGate({ touchPrimary: true, portrait: true })).toBe(true)
  })
})

describe('the constants are shared, not retyped', () => {
  it('"mobile" means the same media query here as it does for the fullscreen gesture', () => {
    const mobilePwa = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), 'mobilePwa.ts'),
      'utf8',
    )
    expect(mobilePwa).toContain(`export const TOUCH_PRIMARY_MEDIA_QUERY = '${TOUCH_PRIMARY_MEDIA_QUERY}'`)
  })

  it('the orientation named is the one the gate asks for', () => {
    expect(TARGET_ORIENTATION).toBe('landscape')
    const gate = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../hud/OrientationGate.tsx'),
      'utf8',
    )
    expect(gate).toContain('TARGET_ORIENTATION')
    expect(gate).toContain("'(orientation: portrait)'")
  })
})
