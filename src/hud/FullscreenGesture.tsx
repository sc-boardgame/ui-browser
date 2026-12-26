/**
 * <FullscreenGesture/> — requests fullscreen on the first qualifying tap, mobile-only.
 *
 * All the actual GATING logic — mobile-only, not-already-standalone, capability-probed (not
 * pretended) fullscreen API, once-only, never on a `pointerdown`, never mid-drag — is
 * `shouldRequestFullscreen` (`src/platform/mobilePwa.ts`), unit-tested there with no jsdom/DOM
 * involved. This component is only the DOM/store wiring around that pure decision: read the
 * platform signals once, listen for a `click`, ask the pure function, call the API, swallow the
 * rejection.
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

/**
 * `navigator.standalone` is iOS-Safari-only and not in `lib.dom.d.ts` — narrow, local shape,
 * matching `isIosSafari`'s own doc comment on why reading it is feature detection, not UA
 * sniffing.
 */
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
      const dragActive =
        useUiStore.getState().drag !== null || usePlacementStore.getState().drag !== null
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
        // rules, already fullscreen some other way, or denied by policy.
      })
    }

    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  return null
}
