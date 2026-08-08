/**
 * <FullscreenGesture/> — requests fullscreen on the first qualifying tap, mobile-only (maintainer
 * ruling: "manifest + first tap fullscreen but only on mobile devices - not on desktop!" — see
 * `src/platform/mobilePwa.ts`'s header for the full request/ruling quote and the platform reality
 * this is built against).
 *
 * Mounted in `App.tsx` beside `<UiScale/>`/`<FactionTheme/>` — same render-nothing-effect shape,
 * but unlike those two this component intentionally does NOT subscribe to any store: it reads
 * `useUiStore.getState().drag` / `usePlacementStore.getState().drag` imperatively, once, at the
 * moment of the candidate gesture, rather than via a hook — a hook subscription would re-render
 * this component on every drag-frame update for a value it only ever needs once, and (more
 * importantly) once `requestedRef` is set the whole listener is torn down, so there is nothing left
 * to keep in sync afterward.
 *
 * All the actual GATING logic — mobile-only, not-already-standalone, capability-probed (not
 * pretended) fullscreen API, once-only, never on a `pointerdown`, never mid-drag — is
 * `shouldRequestFullscreen` (`src/platform/mobilePwa.ts`), unit-tested there with no jsdom/DOM
 * involved. This component is only the DOM/store wiring around that pure decision: read the
 * platform signals once, listen for a `click`, ask the pure function, call the API, swallow the
 * rejection.
 *
 * ⚠️ Why `click`, not `pointerdown`/`pointerup` (the hazard the maintainer's plan called out
 * explicitly — see `shouldRequestFullscreen`'s own header for the full H6/H7 reasoning): a `click`
 * is a browser-SYNTHESIZED event that only fires after a complete press-and-release with no
 * intervening drag-cancelling pointer movement — it is never dispatched for "the first frame of a
 * drag" the way `pointerdown` is. `shouldRequestFullscreen` additionally refuses `'pointerdown'`
 * outright and independently checks live drag-store state as a second guard, so even a future call
 * site that swapped this listener for something more permissive would still be caught.
 */
import { useEffect, useRef } from 'react'
import { useUiStore } from '../state/uiStore'
import { usePlacementStore } from '../state/placementStore'
import {
  STANDALONE_DISPLAY_MODE_QUERY,
  TOUCH_PRIMARY_MEDIA_QUERY,
  isStandaloneDisplay,
  shouldRequestFullscreen,
} from '../platform/mobilePwa'

/** `navigator.standalone` is iOS-Safari-only and not in `lib.dom.d.ts` — narrow, local shape,
 *  matching `isIosSafari`'s own doc comment on why reading it is feature detection, not UA
 *  sniffing. (Irrelevant to this component's own gate — `hasFullscreenApi` already excludes
 *  iPhone Safari architecturally — but `isStandaloneDisplay` needs the same signal every mobile
 *  PWA decision in this file tree reads, so the shape is declared once here rather than per file.) */
interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean
}

export function FullscreenGesture() {
  const requestedRef = useRef(false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined

    const isTouchPrimary = window.matchMedia(TOUCH_PRIMARY_MEDIA_QUERY).matches
    const isStandalone = isStandaloneDisplay(
      window.matchMedia(STANDALONE_DISPLAY_MODE_QUERY).matches,
      (navigator as NavigatorWithStandalone).standalone === true,
    )
    const hasFullscreenApi = typeof document.documentElement.requestFullscreen === 'function'

    // Skip entirely on desktop / already-standalone / no Fullscreen API: no listener is ever
    // attached, so this is a true no-op on every one of those paths — nothing to remove on
    // unmount, nothing to swallow, nothing desktop can observe at all.
    if (!isTouchPrimary || isStandalone || !hasFullscreenApi) return undefined

    const onClick = () => {
      if (requestedRef.current) return
      // Live read at the moment of the gesture — see this component's header for why this is
      // `.getState()`, not a hook subscription.
      const dragActive = useUiStore.getState().drag !== null || usePlacementStore.getState().drag !== null
      const ok = shouldRequestFullscreen({
        isTouchPrimary,
        isStandalone,
        hasFullscreenApi,
        alreadyRequested: requestedRef.current,
        dragActive,
        gesture: 'click',
      })
      if (!ok) return
      requestedRef.current = true
      document.removeEventListener('click', onClick)
      document.documentElement.requestFullscreen().catch(() => {
        // Rejects routinely — not a genuine user-activation context by the API's own stricter
        // rules, already fullscreen some other way, or denied by policy. There is no fallback UI
        // for a promise that rejects; the maintainer's ask was "first tap fullscreen", not "retry
        // until it works", so this stays a single, silent best-effort attempt (see
        // `shouldRequestFullscreen`'s "fire at most once" contract).
      })
    }

    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  return null
}
