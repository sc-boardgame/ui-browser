/**
 * liveReact — the small set of REACTIVE hooks `src/scene/**` uses to reflect live state (hookup
 * Phase 3, Stream C). Kept separate from `liveGestures.ts` (whose functions are plain,
 * getState-reading actions) so the scene can subscribe narrowly to just what drives an affordance,
 * and so this file exports only hooks (Fast-Refresh clean). The actual matching still happens in
 * the pure bridge via `liveGestures`' getState-based predicates — these hooks only provide the
 * re-render trigger + the mode gate.
 */
import { useMemo } from 'react'
import { useConsoleStore } from '../console/consoleStore'
import { useLiveStore } from './liveStore'
import { isLiveMode } from './liveMode'
import type { ModuleType } from 'sc-console/core'
import type { Race } from '../engine/types'
import { orderStackActionable, liveAcceptsBuildDrop } from './liveGestures'
import {
  buildableUnitDefIds,
  buildableWorkersNow,
  buildableTransportRoutesNow,
  matchPassBuildStep,
  purchasableBuildingsFromLegal,
  purchasableModulesFromLegal,
} from './commandBridge'
import { wireRaceToUiRace } from './projection/projectCatalog'
import { buildPageForStep, type BuildPage } from './buildStepFlow'
import { useBuildDragStore } from './buildDragStore'
import { latestOrderRevealByUiPlanet } from './projection/orderRevealSignal'
import type { OrderRevealSignal } from './projection/orderRevealSignal'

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

// ── Build overlay step flow (Iteration 5, doc 09 §1/§2/§8) ──────────────────────────────────

/**
 * The Build overlay's current page, derived from the live wire view (`buildStepFlow.
 * buildPageForStep` — the pure §1 derivation). `null` in mock mode UNCONDITIONALLY (the
 * `useIsLiveMode()` gate here, not an absent `wireView`) — doc 09 §8's live-only decision: there is
 * no `BuildFrame` and no `legal` list without a seat, and gating on data-presence alone would be
 * fooled by a STALE `wireView` left over from a previous live session (`liveStore.clear()` is not
 * yet called on every live-mode exit — see `liveStore.ts`'s own header). Gating at this hook's
 * entry, rather than inside `liveStore`, follows the hookup guide §3.4 rule.
 */
export function useBuildPage(): BuildPage | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return null
  return buildPageForStep(wireView)
}

/** Whether the Build overlay's Next-step button may be clicked right now — a presence-check over
 *  `matchPassBuildStep`, mirroring `useBuildableNow`'s role for the unit-drop affordance. `false`
 *  unconditionally in mock mode (doc 09 §8 — the button doesn't exist there at all; the component
 *  still calls this hook so mock/live share one code path, but its component-level `live` check is
 *  what actually removes the button from the DOM, not this returning `false`). */
export function useCanPassBuildStep(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return matchPassBuildStep(legal).candidates.length > 0
}

/**
 * The Buildings page's entire tile list (doc 09 §3.1): distinct `BuildingDefId`s currently on
 * offer, straight off `legal` — never the catalog, never client-filtered. Empty (`[]`) in mock
 * mode (doc 09 §8) — there is no `legal` list to enumerate there.
 */
export function useBuildingsOnOffer(): string[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return []
  return purchasableBuildingsFromLegal(legal)
}

/** The Modules page's entire tile list — the `purchasableModulesFromLegal` mirror of
 *  `useBuildingsOnOffer` above. Converts each offer's WIRE-shaped race (uppercase, matching what
 *  `legal`'s `Upgrade.Module.id` carries) to the UI-shaped `Race` (`engine/types.ts`, lowercase)
 *  `hud/build/**` compares against — the one boundary crossing from `live/**`'s wire types into
 *  the UI-facing shape, mirroring `projectCatalog.ts`'s own wire<->UI race conversion. */
export function useModulesOnOffer(): { race: Race; type: ModuleType }[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return []
  return purchasableModulesFromLegal(legal).map((o) => ({ race: wireRaceToUiRace(o.race), type: o.type }))
}

/**
 * The newest `OrderRevealed` redacted-event signal for `uiPlanetId`, if any — the authoritative
 * per-planet reveal signal `projection/orderRevealSignal.ts`'s header describes in full. Reads
 * `consoleStore.eventTail` (populated by `sessionWiring.ts`'s SSE/command-response event feed) —
 * mock mode's `eventTail` is always `[]` (no live session), so this is always `undefined` there,
 * unchanged from before. `OrderSlots.tsx` combines this with the wire *view*'s own `kind` via
 * `effectiveOrderKind` so the reveal-FLIP animation plays at the real reveal moment rather than
 * waiting for execute in the (ordinary, not edge-case) situation where the view alone can't tell
 * WHICH of a player's several order stacks was just revealed.
 */
export function useLatestOrderReveal(uiPlanetId: string): OrderRevealSignal | undefined {
  const events = useConsoleStore((s) => s.eventTail)
  const byPlanet = useMemo(() => latestOrderRevealByUiPlanet(events), [events])
  return byPlanet.get(uiPlanetId)
}
