/**
 * `useHoverCapable` — does this pointer have a real hover? (Iteration 14, **M9**; docs
 * `.../iteration14/05-prominent-display-and-touch.md` §4.4, `06-milestones.md` M9, hazard H6.)
 *
 * The ask's *"on mobile, the 'hover over specific card' effect is not needed"*, expressed the only
 * way this repo allows it to be expressed: as a **capability gate, not a device branch**. A hybrid
 * touchscreen laptop keeps the per-card hover for its mouse; a phone never reaches it. That rule is
 * `phoneViewport.ts`'s own header's, and this iteration sets it aside for exactly one thing — the
 * layout compaction block in `02-architecture.md` §5, which uses `PHONE_MEDIA_QUERY` and is not
 * this. **Never gate a touch behaviour on a viewport width** (H6).
 *
 * ## Why a hook and not the existing `hoverMediaQuery.test.ts`
 *
 * There is no `hud/common/hoverMediaQuery.ts` on `main` — only `hoverMediaQuery.test.ts`, which is
 * a **grep test over stylesheets** asserting every `:hover` rule sits behind an
 * `@media (hover: hover)` guard. That test is about CSS; this hook is the same question asked from
 * TypeScript, for the one effect that cannot be expressed as a `:hover` rule (`CardHand`'s
 * `'cardHover'` overflow tier is a computed inline `transform`, not a stylesheet rule).
 *
 * ## Three properties, each of them load-bearing
 *
 *  1. **Subscribed, not sampled once.** A laptop docked to a mouse — or a tablet with a keyboard
 *     case attached — changes its answer at runtime, and the `MediaQueryList`'s `change` event is
 *     how that arrives. (05 §4.4 names this explicitly.)
 *  2. **Defaults to `true` when `matchMedia` is absent** (jsdom, SSR). M9 done-when #4: no existing
 *     component test changes behaviour just because this hook now exists — a test that wants the
 *     other answer stubs `matchMedia` explicitly, as `CardHand.test.tsx` already does in both
 *     directions.
 *  3. **One spelling of the query.** `HOVER_CAPABLE_MEDIA_QUERY` is exported so the stylesheets'
 *     `@media (hover: hover)` guards, this hook, and any future consumer can never disagree about
 *     it — the same shape as `platform/mobilePwa.ts`'s `TOUCH_PRIMARY_MEDIA_QUERY`.
 *
 * This file is the real home of the local copy `CardHand.tsx` carried between M6 and M9 (M6 could
 * not import a file that did not exist yet, and said so in a seam comment). That copy is deleted;
 * this is its one implementation.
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
