/**
 * <MobileInstallPrompt/> — the maintainer's second ruling on this feature: "add dismissable hint on
 * IOS and use android install prompt for android". Mobile-only on both branches (see
 * `src/platform/mobilePwa.ts`'s header) — desktop renders nothing and this component never even
 * attaches a `beforeinstallprompt` listener on desktop (see `shouldCaptureInstallPrompt`'s own
 * comment on why that specifically matters: desktop Chrome/Edge fire that event too, for their own
 * separate desktop-PWA-install feature, and the non-negotiable is "desktop gets no install UI at
 * all" — not attaching the listener is what keeps this component from ever touching that event on
 * desktop, one way or the other).
 *
 * Two mutually-exclusive branches, matching the two platforms `beforeinstallprompt` does and does
 * not exist on:
 *   - **iOS Safari** never fires `beforeinstallprompt` at all — there is no programmatic install
 *     API on iOS, full stop. `IosInstallHint` is this component's answer: a small, dismissible
 *     banner explaining the manual Add-to-Home-Screen step, gated by `shouldShowIosInstallHint`.
 *   - **Android Chrome** (and any other Chromium mobile browser) fires `beforeinstallprompt` once
 *     the page meets install criteria (a manifest with the required fields — see
 *     `public/manifest.webmanifest` — served over HTTPS with a registered scope). `AndroidInstall`
 *     captures that event, suppresses the browser's own mini-infobar (`preventDefault()`), and
 *     offers its own small button that calls the captured event's `prompt()` from this click — a
 *     real user action, satisfying the API's own gesture requirement.
 *
 * Mounted once, unconditionally, in `HudOverlay.tsx` (small, `pointer-events: none` container with
 * per-branch `pointer-events: auto`, the same convention every other HUD panel in this file tree
 * uses) — renders `null` on desktop and once installed/dismissed, same "mount unconditionally, gate
 * internally" shape as `<VersionBadge/>`'s siblings in that file.
 *
 * ⚠️ This is a deliberate, mobile-only UI addition the maintainer authorised in the ruling quoted
 * above, OVERRIDING Iteration 13's own scope (`docs/agents/tasks/iteration13/
 * 02-platform-foundations.md`: make the EXISTING UI usable on a phone, not add new mobile-only UI).
 * Do not read this component as scope creep and remove it — it exists because the maintainer asked
 * for it after the platform constraints (no iOS fullscreen API) were put to them directly.
 */
import { useEffect, useState } from 'react'
import {
  STANDALONE_DISPLAY_MODE_QUERY,
  TOUCH_PRIMARY_MEDIA_QUERY,
  isIosSafari,
  isStandaloneDisplay,
  loadIosInstallHintDismissed,
  saveIosInstallHintDismissed,
  shouldCaptureInstallPrompt,
  shouldShowAndroidInstallButton,
  shouldShowIosInstallHint,
} from '../../platform/mobilePwa'
import './MobileInstallPrompt.css'

/** `navigator.standalone` is iOS-Safari-only, not in `lib.dom.d.ts` — see
 *  `FullscreenGesture.tsx`'s identical local shape (declared separately here rather than shared:
 *  `hud/**` files don't otherwise import from each other for a two-line type). */
interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean
}

/** The event `lib.dom.d.ts` doesn't type at all — Chromium-only, no W3C standard shape. Narrowed to
 *  exactly the two members this component uses. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

/** Read once, synchronously, at mount — matches `FullscreenGesture.tsx`'s own "capture the
 *  platform signals once, this feature never needs to react to them changing mid-session"
 *  reasoning. Returns `null` outside a browser (SSR/test) so this component degrades to
 *  rendering nothing rather than throwing. */
function readPlatformSignals(): { isTouchPrimary: boolean; isStandalone: boolean; isIosSafari: boolean } | null {
  if (typeof window === 'undefined') return null
  const isTouchPrimary = window.matchMedia(TOUCH_PRIMARY_MEDIA_QUERY).matches
  const isStandalone = isStandaloneDisplay(
    window.matchMedia(STANDALONE_DISPLAY_MODE_QUERY).matches,
    (navigator as NavigatorWithStandalone).standalone === true,
  )
  return { isTouchPrimary, isStandalone, isIosSafari: isIosSafari((navigator as NavigatorWithStandalone).standalone) }
}

export function MobileInstallPrompt() {
  const [signals] = useState(readPlatformSignals)
  const [iosDismissed, setIosDismissed] = useState(() => loadIosInstallHintDismissed())
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [androidInstalled, setAndroidInstalled] = useState(false)

  useEffect(() => {
    if (!signals) return undefined
    if (!shouldCaptureInstallPrompt(signals.isTouchPrimary, signals.isStandalone)) return undefined

    const onBeforeInstallPrompt = (event: Event) => {
      // Suppresses the browser's own mini-infobar so our own button is the only install
      // affordance shown — never called at all on desktop, since the listener above is never
      // attached there (see this component's header).
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }
    const onAppInstalled = () => {
      setAndroidInstalled(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [signals])

  if (!signals) return null

  if (
    shouldShowIosInstallHint({
      isIosSafari: signals.isIosSafari,
      isTouchPrimary: signals.isTouchPrimary,
      isStandalone: signals.isStandalone,
      dismissed: iosDismissed,
    })
  ) {
    const dismiss = () => {
      saveIosInstallHintDismissed()
      setIosDismissed(true) // permanent — no undo affordance in the UI (see this file's header)
    }
    return (
      <div className="mobile-install-hint" role="status">
        <span className="mobile-install-hint__text">
          Install this app: tap Share, then &ldquo;Add to Home Screen&rdquo;.
        </span>
        <button
          type="button"
          className="mobile-install-hint__dismiss"
          aria-label="Dismiss install hint"
          onClick={dismiss}
        >
          ×
        </button>
      </div>
    )
  }

  if (
    shouldShowAndroidInstallButton({
      isTouchPrimary: signals.isTouchPrimary,
      isStandalone: signals.isStandalone,
      hasDeferredPrompt: deferredPrompt !== null,
      installed: androidInstalled,
    })
  ) {
    const install = () => {
      const prompt = deferredPrompt
      if (!prompt) return
      // `beforeinstallprompt`'s own `prompt()` may only be called once per captured event — spend
      // it immediately from this click (a real user action) and drop the reference either way, so
      // a second click can't try to reuse an already-spent prompt.
      setDeferredPrompt(null)
      prompt.prompt().catch(() => {
        // Rejects if the browser revoked the prompt between capture and click (rare, e.g. install
        // criteria stopped being met) — no fallback UI, matching FullscreenGesture's own
        // silent-swallow discipline for a promise that "rejects routinely".
      })
    }
    return (
      <div className="mobile-install-hint">
        <button type="button" className="mobile-install-hint__install" onClick={install}>
          Install App
        </button>
      </div>
    )
  }

  return null
}
