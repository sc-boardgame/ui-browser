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
import { orderStackActionable, liveAcceptsBuildDrop } from './liveGestures'
import { buildableUnitDefIds, buildableWorkersNow, buildableTransportRoutesNow } from './commandBridge'
import { useBuildDragStore } from './buildDragStore'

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

/**
 * Whether `unitDefId` currently has ANY legal `BuildUnit` (any area) — the draggable-vs-inert
 * affordance for a `BuildableUnits` tile (doc 04 §4.4). Presence-check only, per the phase's one
 * non-negotiable — no client-side rulebook. Recomputes whenever the legal cache refreshes.
 */
export function useBuildableNow(unitDefId: string): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return buildableUnitDefIds(legal).has(unitDefId)
}

/**
 * Whether at least one legal `BuildWorkers` currently exists — the inert/warning-tint presence
 * check for a parked `worker` cart item (Iteration 4 follow-up, doc 04 §8), mirroring
 * `useBuildableNow`'s role for `kind: 'unit'` items. Never gates the drag itself — see
 * `hud/build/parkingDraggability.ts`.
 */
export function useBuildableWorkersNow(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return buildableWorkersNow(legal)
}

/**
 * Whether at least one legal `BuildTransport` currently exists, on ANY route — the inert/warning-
 * tint presence check for a parked `transport` cart item (Iteration 4 follow-up, doc 04 §8). A
 * per-route highlight would need the specific target route, which isn't known until release, so —
 * like `useBuildableNow`'s "any area" check for units — this only answers "is a build offered
 * somewhere", not "is it legal HERE".
 */
export function useBuildableTransportNow(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return buildableTransportRoutesNow(legal).size > 0
}

/**
 * Whether this planet area should ring-highlight during an in-progress live build-tile drag (doc
 * 03 §3.5 / doc 04 §4.1) — legal-driven, exactly like the unit-drop `accepts` highlight, but keyed
 * off `buildDragStore` (a DOM drag, never `useUiStore.drag`) instead of the scene's own drag state.
 * Recomputes on the drag starting/ending AND on a legal-cache refresh mid-drag.
 */
export function useBuildDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const activeUnitDefId = useBuildDragStore((s) => s.activeUnitDefId)
  useLiveLegalSeq()
  if (!activeUnitDefId) return false
  return liveAcceptsBuildDrop(activeUnitDefId, uiPlanetId, areaIndex)
}
