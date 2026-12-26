/**
 * <UiScale/> — keeps `:root`'s `--ui-scale`/`--ui-font-scale` (and `state/uiScale.ts`'s store)
 * in sync with the LIVE viewport.
 *
 * Mounted in `App.tsx` beside `<FactionTheme/>` — same "one render-nothing effect owns one
 * `:root` custom property" shape as `useFactionTheme.ts`, which this deliberately mirrors.
 *
 * ⚠️ Debounced: an iOS address-bar slide or a drag-resize on desktop fires many events in a
 * burst.
 */
import { useEffect } from 'react'
import { computeUiScale, useUiScaleStore } from '../state/uiScale'

/** Matches doc 03 §2.2's "~100 ms trailing debounce with a leading call". Exported for the test. */
export const UI_SCALE_DEBOUNCE_MS = 100

function applyUiScale(): void {
  const scale = computeUiScale(window.innerWidth, window.innerHeight)
  const root = document.documentElement
  root.style.setProperty('--ui-scale', String(scale))
  root.style.setProperty('--ui-font-scale', String(Math.max(0.85, scale)))
  useUiScaleStore.setState({ scale })
}

/** Leading-plus-trailing debounce, scoped to this one effect. A plain trailing-only debounce would
 *  make the FIRST resize of a session feel laggy; leading-only would miss the final size of a
 *  burst. Returns the debounced function and a `cancel` to clear any pending trailing call. */
function debounceLeadingTrailing(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let trailingPending = false

  const run = () => {
    if (timer !== null) {
      trailingPending = true
      return
    }
    fn()
    timer = setTimeout(() => {
      timer = null
      if (trailingPending) {
        trailingPending = false
        run()
      }
    }, ms)
  }

  const cancel = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    trailingPending = false
  }

  return { run, cancel }
}

export function UiScale() {
  useEffect(() => {
    // The leading edge of the FIRST resize burst applies immediately, which also covers "mount
    // without a prior resize" (index.html's script already painted the right value, so this is a
    // cheap, idempotent re-confirmation — not a second source of truth).
    const { run, cancel } = debounceLeadingTrailing(applyUiScale, UI_SCALE_DEBOUNCE_MS)
    run()

    window.addEventListener('resize', run)
    window.addEventListener('orientationchange', run)
    window.visualViewport?.addEventListener('resize', run)

    return () => {
      cancel()
      window.removeEventListener('resize', run)
      window.removeEventListener('orientationchange', run)
      window.visualViewport?.removeEventListener('resize', run)
    }
  }, [])

  return null
}
