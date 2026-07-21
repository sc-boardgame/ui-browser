/**
 * liveReact — the small set of REACTIVE hooks `src/scene/**` uses to reflect live state (hookup
 * Phase 3, Stream C). Kept separate from `liveGestures.ts` (whose functions are plain,
 * getState-reading actions) so the scene can subscribe narrowly to just what drives an affordance,
 * and so this file exports only hooks (Fast-Refresh clean). The actual matching still happens in
 * the pure bridge via `liveGestures`' getState-based predicates — these hooks only provide the
 * re-render trigger + the mode gate.
 */
import { useConsoleStore } from '../console/consoleStore'
import { useLiveStore } from './liveStore'
import { isLiveMode } from './liveMode'
import { orderStackActionable } from './liveGestures'

/** True when the map is in live mode — a reactive subscription for scene components that need to
 *  switch behavior/affordances (mock renders identically when this is false). */
export function useIsLiveMode(): boolean {
  return useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
}

/** The legal-cache sequence — a cheap re-render trigger for affordances that depend on legality. */
export function useLiveLegalSeq(): number {
  return useLiveStore((s) => s.legalSeq)
}

/** Whether this planet's order stack is currently clickable (a legal reveal or follow-up exists).
 *  Recomputes whenever the legal cache refreshes. */
export function useOrderStackClickable(uiPlanetId: string): boolean {
  const live = useIsLiveMode()
  useLiveLegalSeq() // subscribe: recompute on each legal-cache refresh
  return live && orderStackActionable(uiPlanetId) !== null
}
