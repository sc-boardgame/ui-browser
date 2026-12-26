/**
 * `useHoverCapable` — does this pointer have a real hover?
 *
 * The ask's *"on mobile, the 'hover over specific card' effect is not needed"*, expressed the
 * only way this repo allows it to be expressed: as a **capability gate, not a device branch**. A
 * hybrid touchscreen laptop keeps the per-card hover for its mouse; a phone never reaches it.
 */
import { useEffect, useState } from 'react'

/** The `@media (hover: hover)` capability idiom, spelled once so it is greppable across CSS and TS
 *  alike. `(hover: hover)` is true when the primary pointing device can hover — a mouse, a trackpad,
 *  a stylus with hover — and false for a finger. */
export const HOVER_CAPABLE_MEDIA_QUERY = '(hover: hover)'

/** True when `matchMedia` is unavailable — jsdom (which implements no media-feature matching at
 *  all) and any SSR pass. See property 2 in the header: the default is `true`, i.e. "assume a
 *  desktop-shaped pointer", so a hover affordance is never silently removed from an environment
 *  that simply cannot answer the question. */
function hoverCapableNow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia(HOVER_CAPABLE_MEDIA_QUERY).matches
}

/** Subscribes to `(hover: hover)` and returns its current answer. Re-renders the caller when the
 *  answer changes (a mouse being plugged in or unplugged). */
export function useHoverCapable(): boolean {
  const [capable, setCapable] = useState(hoverCapableNow)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const mql = window.matchMedia(HOVER_CAPABLE_MEDIA_QUERY)
    // Re-read on mount: the initial `useState` ran during render, and between that render and this
    // effect the media query could already have flipped (or, in a test, been stubbed).
    setCapable(mql.matches)
    const onChange = (e: MediaQueryListEvent) => setCapable(e.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  return capable
}
