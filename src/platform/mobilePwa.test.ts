/**
 * mobilePwa.test.ts — pins every branch of `mobilePwa.ts`'s decision functions directly, with no
 * jsdom `window`/`matchMedia` involved at all (see that file's header for why: jsdom cannot
 * evaluate media queries, so every gate takes plain booleans and every test here just supplies
 * them).
 */
import { describe, expect, it } from 'vitest'
import {
  type FullscreenGateInput,
  type FullscreenGesture,
  isStandaloneDisplay,
  shouldRequestFullscreen,
} from './mobilePwa'

// A fully-qualifying baseline for each gate — every test below flips exactly ONE field off its
// baseline so a failure points straight at the one branch that broke.
const FULLSCREEN_OK: FullscreenGateInput = {
  isTouchPrimary: true,
  isStandalone: false,
  hasFullscreenApi: true,
  alreadyRequested: false,
  dragActive: false,
  gesture: 'click',
}

describe('isStandaloneDisplay', () => {
  it('is false when neither signal is set', () => {
    expect(isStandaloneDisplay(false, false)).toBe(false)
  })
  it('is true from display-mode: standalone alone (Android/desktop Chrome)', () => {
    expect(isStandaloneDisplay(true, false)).toBe(true)
  })
  it('is true from navigator.standalone alone (iOS Safari)', () => {
    expect(isStandaloneDisplay(false, true)).toBe(true)
  })
  it('is true when both are set', () => {
    expect(isStandaloneDisplay(true, true)).toBe(true)
  })
})


describe('shouldRequestFullscreen', () => {
  it('fires on a qualifying, completed mobile gesture', () => {
    expect(shouldRequestFullscreen(FULLSCREEN_OK)).toBe(true)
  })

  it('never fires on desktop (not touch-primary) — the maintainer ruling, stated twice', () => {
    expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, isTouchPrimary: false })).toBe(false)
  })

  it('never fires once already standalone/installed', () => {
    expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, isStandalone: true })).toBe(false)
  })

  it('never fires where the Fullscreen API does not exist (iPhone Safari)', () => {
    expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, hasFullscreenApi: false })).toBe(false)
  })

  it('never fires a second time once already requested', () => {
    expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, alreadyRequested: true })).toBe(false)
  })

  it('never fires while a drag is active (uiStore.drag / placementStore.drag) — hazard H6/H7 guard 2', () => {
    expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, dragActive: true })).toBe(false)
  })

  it('never fires on a pointerdown — hazard H6/H7 guard 1 (a pointerdown may be the start of a drag)', () => {
    expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, gesture: 'pointerdown' })).toBe(false)
  })

  it('does fire on the other completed, non-drag-starting gesture kinds', () => {
    const gestures: FullscreenGesture[] = ['click', 'pointerup', 'keydown']
    for (const gesture of gestures) {
      expect(shouldRequestFullscreen({ ...FULLSCREEN_OK, gesture })).toBe(true)
    }
  })

  it('a pointerdown mid-drag still resolves false via the pointerdown guard even if dragActive is (incorrectly) false', () => {
    // Defense in depth check: the pointerdown refusal does not depend on dragActive being wired
    // correctly at the call site — it is refused on its own.
    expect(
      shouldRequestFullscreen({ ...FULLSCREEN_OK, gesture: 'pointerdown', dragActive: false }),
    ).toBe(false)
  })
})



/**
 * ⚠ THE INSTALL / ADD-TO-HOME-SCREEN SUITES WERE HERE AND ARE DELETED, not skipped — maintainer:
 * *"remove again the option to save the website as app locally (both ios and android) / for ios
 * remove the info message to save it to the homescreen."*
 *
 * They covered `isIosSafari`, `shouldShowIosInstallHint`, `shouldShowAndroidInstallButton`,
 * `shouldCaptureInstallPrompt` and the dismissed-flag storage — every one of which is gone from
 * `mobilePwa.ts`. A test for a deleted function has nothing to protect, and keeping them skipped
 * would advertise a feature that no longer exists.
 *
 * The FULLSCREEN suites above are untouched, deliberately: that was a separate ruling and a
 * separate feature, and the removal did not name it. (A first pass cut them too — `isIosSafari`'s
 * block sat ABOVE `shouldRequestFullscreen`'s, so "delete from the first install-related block
 * onward" took the wrong half. Caught by the suite count dropping from 34 to 4.)
 */
