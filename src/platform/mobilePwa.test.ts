/**
 * mobilePwa.test.ts — pins every branch of `mobilePwa.ts`'s decision functions directly, with no
 * jsdom `window`/`matchMedia` involved at all (see that file's header for why: jsdom cannot
 * evaluate media queries, so every gate takes plain booleans and every test here just supplies
 * them).
 */
import { describe, expect, it } from 'vitest'
import {
  type AndroidInstallGateInput,
  type FullscreenGateInput,
  type FullscreenGesture,
  type IosHintGateInput,
  type KeyValueStore,
  IOS_INSTALL_HINT_DISMISSED_KEY,
  isIosSafari,
  isStandaloneDisplay,
  loadIosInstallHintDismissed,
  saveIosInstallHintDismissed,
  shouldCaptureInstallPrompt,
  shouldRequestFullscreen,
  shouldShowAndroidInstallButton,
  shouldShowIosInstallHint,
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

const IOS_HINT_OK: IosHintGateInput = {
  isIosSafari: true,
  isTouchPrimary: true,
  isStandalone: false,
  dismissed: false,
}

const ANDROID_INSTALL_OK: AndroidInstallGateInput = {
  isTouchPrimary: true,
  isStandalone: false,
  hasDeferredPrompt: true,
  installed: false,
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

describe('isIosSafari', () => {
  it('is true whenever navigator.standalone is defined, regardless of its value', () => {
    expect(isIosSafari(true)).toBe(true)
    expect(isIosSafari(false)).toBe(true)
  })
  it('is false when navigator.standalone is undefined (every non-iOS-Safari browser)', () => {
    expect(isIosSafari(undefined)).toBe(false)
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

describe('shouldShowIosInstallHint', () => {
  it('shows on a qualifying iOS Safari phone that has not dismissed it', () => {
    expect(shouldShowIosInstallHint(IOS_HINT_OK)).toBe(true)
  })

  it('never shows on non-iOS-Safari (e.g. Android Chrome, desktop Safari)', () => {
    expect(shouldShowIosInstallHint({ ...IOS_HINT_OK, isIosSafari: false })).toBe(false)
  })

  it('never shows on desktop (not touch-primary) — an iPad-with-trackpad-only session included', () => {
    expect(shouldShowIosInstallHint({ ...IOS_HINT_OK, isTouchPrimary: false })).toBe(false)
  })

  it('never shows once already standalone/installed', () => {
    expect(shouldShowIosInstallHint({ ...IOS_HINT_OK, isStandalone: true })).toBe(false)
  })

  it('never shows once dismissed, permanently', () => {
    expect(shouldShowIosInstallHint({ ...IOS_HINT_OK, dismissed: true })).toBe(false)
  })
})

describe('shouldShowAndroidInstallButton', () => {
  it('shows once a deferred prompt is captured on a qualifying mobile device', () => {
    expect(shouldShowAndroidInstallButton(ANDROID_INSTALL_OK)).toBe(true)
  })

  it('never shows on desktop Chrome/Edge even though beforeinstallprompt fires there too', () => {
    expect(shouldShowAndroidInstallButton({ ...ANDROID_INSTALL_OK, isTouchPrimary: false })).toBe(false)
  })

  it('never shows once already standalone/installed', () => {
    expect(shouldShowAndroidInstallButton({ ...ANDROID_INSTALL_OK, isStandalone: true })).toBe(false)
  })

  it('never shows once appinstalled has already fired', () => {
    expect(shouldShowAndroidInstallButton({ ...ANDROID_INSTALL_OK, installed: true })).toBe(false)
  })

  it('never shows before any beforeinstallprompt has been captured', () => {
    expect(shouldShowAndroidInstallButton({ ...ANDROID_INSTALL_OK, hasDeferredPrompt: false })).toBe(false)
  })
})

describe('shouldCaptureInstallPrompt', () => {
  it('attaches on a qualifying mobile device', () => {
    expect(shouldCaptureInstallPrompt(true, false)).toBe(true)
  })
  it('never attaches on desktop — this is what keeps desktop\'s own native install affordance untouched', () => {
    expect(shouldCaptureInstallPrompt(false, false)).toBe(false)
  })
  it('never attaches once already standalone', () => {
    expect(shouldCaptureInstallPrompt(true, true)).toBe(false)
  })
})

// ── Persistence: in-memory KeyValueStore stand-in, same idiom as connectionConfig.test.ts ──────

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('iOS install hint dismissal persistence', () => {
  it('defaults to not-dismissed with no ambient store', () => {
    expect(loadIosInstallHintDismissed(null)).toBe(false)
  })

  it('defaults to not-dismissed on a fresh store', () => {
    expect(loadIosInstallHintDismissed(memoryStore())).toBe(false)
  })

  it('round-trips a dismissal', () => {
    const store = memoryStore()
    saveIosInstallHintDismissed(store)
    expect(loadIosInstallHintDismissed(store)).toBe(true)
  })

  it('save is a no-op with no ambient store (does not throw)', () => {
    expect(() => saveIosInstallHintDismissed(null)).not.toThrow()
  })

  it('tolerates a store that throws on access (private mode / disabled storage)', () => {
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadIosInstallHintDismissed(throwing)).toBe(false)
    expect(() => saveIosInstallHintDismissed(throwing)).not.toThrow()
  })

  it('treats any other stored value as not-dismissed (tolerant of garbage)', () => {
    expect(
      loadIosInstallHintDismissed(memoryStore({ [IOS_INSTALL_HINT_DISMISSED_KEY]: 'garbage' })),
    ).toBe(false)
  })
})
