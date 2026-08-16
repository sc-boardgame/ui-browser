/**
 * <OrientationGate/> — the DOM/React half of "force landscape on mobile" (maintainer: *"can we force
 * lock the ui-browser to landscape for mobile devices?"*). Every decision it makes is
 * `src/platform/orientationLock.ts`'s; read that module's header first — in particular for WHY this
 * cannot be a real lock on an iPhone, and why the gate and the lock are complementary rather than
 * redundant.
 *
 * Two jobs, in order of preference:
 *
 *  1. **Ask for the real lock** whenever it becomes possible — i.e. whenever the document enters
 *     fullscreen on a touch-primary device that implements `screen.orientation.lock`. Listened for
 *     rather than done once on mount, because fullscreen arrives asynchronously and by user gesture
 *     (`<FullscreenGesture/>`, first tap). The promise's rejection is swallowed exactly the way that
 *     component swallows its own: a refusal here is a normal outcome on several platforms, not an
 *     error worth surfacing.
 *  2. **Show a rotate-me gate** while a touch device is held in portrait. This is the only half that
 *     works on iOS, and it is also what covers the window on Android before the first tap has made
 *     fullscreen (and therefore the lock) possible.
 *
 * Mounted in `App.tsx` beside `<UiScale/>`/`<FullscreenGesture/>` — but unlike those two this one
 * does render something, so it is mounted where its overlay can cover the app.
 */
import { useEffect, useState } from 'react'
import {
  TARGET_ORIENTATION,
  TOUCH_PRIMARY_MEDIA_QUERY,
  shouldLockLandscape,
  shouldShowRotateGate,
} from '../platform/orientationLock'
import './OrientationGate.css'

/** The CSS media feature the gate watches. `(orientation: portrait)` — not `window.orientation`
 *  (deprecated, absent on Android) and not a `innerWidth < innerHeight` comparison, which a soft
 *  keyboard or a URL bar animation can invert mid-gesture. */
const PORTRAIT_MEDIA_QUERY = '(orientation: portrait)'

/** Subscribes to one media query and reports its current match. `false` where `matchMedia` does not
 *  exist at all (SSR, older jsdom) — the same never-pretend-a-capability rule `mobilePwa.ts`
 *  follows, and it makes both features inert rather than wrong there. */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia(query).matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])

  return matches
}

export function OrientationGate() {
  const touchPrimary = useMediaQuery(TOUCH_PRIMARY_MEDIA_QUERY)
  const portrait = useMediaQuery(PORTRAIT_MEDIA_QUERY)

  // --- 1. the real lock, whenever fullscreen makes it possible ---
  useEffect(() => {
    if (typeof document === 'undefined') return
    let locked = false

    const attempt = () => {
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
        | undefined
      const decision = shouldLockLandscape({
        touchPrimary,
        hasOrientationLockApi: typeof orientation?.lock === 'function',
        isFullscreen: document.fullscreenElement != null,
        alreadyLocked: locked,
      })
      if (!decision) return
      locked = true
      // Swallowed on purpose: a rejection here is a normal platform outcome (a device that reports
      // the API but refuses the lock, a browser that requires a different fullscreen element), not
      // a fault. The gate below is the fallback either way, so there is nothing to recover.
      orientation?.lock?.(TARGET_ORIENTATION).catch(() => {
        locked = false
      })
    }

    attempt()
    document.addEventListener('fullscreenchange', attempt)
    return () => document.removeEventListener('fullscreenchange', attempt)
  }, [touchPrimary])

  // --- 2. the gate ---
  if (!shouldShowRotateGate({ touchPrimary, portrait })) return null

  return (
    <div className="orientation-gate" role="alertdialog" aria-label="Rotate your device">
      <div className="orientation-gate__inner">
        <div className="orientation-gate__icon" aria-hidden="true" />
        <p className="orientation-gate__title">Rotate your device</p>
        <p className="orientation-gate__body">This game is played in landscape.</p>
      </div>
    </div>
  )
}
