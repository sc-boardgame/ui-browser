/**
 * useScreenAutoSelect — split out of ScreenView.tsx into its own file so that file only exports
 * components (oxlint `react/only-export-components`, Fast Refresh) — same reasoning as
 * `hud/common/popLayerContext.ts` being split from `PopLayer.tsx`.
 *
 * Tracks whether the user has manually picked a screen tab yet. While they haven't, every view
 * refresh re-applies the context-aware `defaultScreen` (doc 03 §3.3). Once `markManual()` fires
 * (a `ScreenTabs` click), auto-selection stops for the rest of the panel's lifetime.
 */
import { useEffect, useRef } from 'react'
import { useConsoleStore } from './consoleStore'
import { defaultScreen } from './screenSelection'

export function useScreenAutoSelect(): { markManual: () => void } {
  const manualRef = useRef(false)
  const view = useConsoleStore((s) => s.view)
  const viewSeq = useConsoleStore((s) => s.viewSeq)

  useEffect(() => {
    if (manualRef.current) return
    const next = defaultScreen(view)
    const { screen, setScreen } = useConsoleStore.getState()
    if (next !== screen) setScreen(next)
    // Re-run only when the view identity actually changes (a fresh fetch) — `view` itself is
    // read directly above (not stale), `screen`/`setScreen` are read fresh via getState().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewSeq])

  return {
    markManual: () => {
      manualRef.current = true
    },
  }
}
