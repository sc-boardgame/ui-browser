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
import type { LoggedEvent, ModuleType } from 'sc-console/core'
import type { Race, ResourceCost } from '../engine/types'
import { orderStackActionable, liveAcceptsBuildDrop } from './liveGestures'
import {
  buildableUnitDefIds,
  buildableWorkersNow,
  buildableTransportRoutesNow,
  matchPassBuildStep,
  matchPassResearchStep,
  purchasableBuildingsFromLegal,
  purchasableModulesFromLegal,
} from './commandBridge'
import { technologyCostMap, technologyOffersFromLegal } from './technologyCost'
import type { TechnologyOffer } from './technologyCost'
import { useGameStore } from '../state/gameStore'
import { wireRaceToUiRace } from './projection/projectCatalog'
import {
  overlayPageForFrame,
  buildSpecialOrderInfo,
  type OverlayPage,
  type BuildSpecialOrderInfo,
} from './buildStepFlow'
import { useBuildDragStore } from './buildDragStore'
import { liveOrderRevealSignals, pendingRevealFromView } from './projection/orderRevealSignal'
import type { OrderRevealSignal, PendingOrderReveal } from './projection/orderRevealSignal'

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

// ── Overlay step flow (Iteration 5, doc 09 §1/§2/§8; widened Iteration 6, doc
//    .../iteration6/10-technology-purchase.md §2) ─────────────────────────────────────────────

/**
 * The overlay's current page, derived from the live wire view (`buildStepFlow.
 * overlayPageForFrame` — the pure derivation, generalized in Iteration 6 Stream H1 from a
 * Build-only `buildPageForStep` to also read a Research order's own `TECHNOLOGY` step). `null` in
 * mock mode UNCONDITIONALLY (the `useIsLiveMode()` gate here, not an absent `wireView`) — doc 09
 * §8's live-only decision: there is no `BuildFrame`/`ResearchFrame` and no `legal` list without a
 * seat, and gating on data-presence alone would be fooled by a STALE `wireView` left over from a
 * previous live session (`liveStore.clear()` is not yet called on every live-mode exit — see
 * `liveStore.ts`'s own header). Gating at this hook's entry, rather than inside `liveStore`,
 * follows the hookup guide §3.4 rule.
 */
export function useOverlayPage(): OverlayPage | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return null
  return overlayPageForFrame(wireView)
}

/**
 * Whether the Build overlay's currently open `BuildFrame` is a SPECIAL order, and whether its
 * one-resource discount is still available (sc-boardgame/ui-browser#9) — same live-mode gate and
 * same `null`-in-mock-mode contract as `useOverlayPage` (see that hook's own doc comment for why
 * the gate lives here rather than being inferred from data presence). **Non-null only when the
 * current page came from a `BuildFrame`** — see `buildSpecialOrderInfo`'s own doc comment
 * (`buildStepFlow.ts`) for the invariant this no longer shares with `useOverlayPage` after the
 * Iteration 6 widening.
 */
export function useBuildSpecialOrderInfo(): BuildSpecialOrderInfo | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return null
  return buildSpecialOrderInfo(wireView)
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

// ── Technology page (Iteration 6, Stream H2 — doc 10 §3.1/§5) ───────────────────────────────

/**
 * The Technology page's entire tile list AND its price column: every technology currently offered
 * by a legal `PurchaseTechnology`, with the cost read off that same offer's own payment
 * (`technologyCost.ts` — never a `techName → cost` catalog lookup; see that module's header for
 * why such a lookup is *wrong* rather than merely indirect). `[]` in mock mode (doc 10 §10, the
 * same live-only rule the Buildings/Modules pages already follow: there is no `legal` list and no
 * `ResearchFrame` without a seat), so the page renders empty there and never crashes.
 *
 * Subscribes to `localPlayer.resourceCards` as well as `legal`, because typing an offered payment's
 * entries needs the viewer's own cards (again, see `technologyCost.ts`'s header) — a card list that
 * changes mid-order (a depleted card leaving) must re-derive the readout rather than keep a stale
 * one.
 */
export function useTechnologiesOnOffer(): TechnologyOffer[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const index = useLiveStore((s) => s.index)
  const cards = useGameStore((s) => s.localPlayer.resourceCards)
  // Memoized on the four inputs (unlike `useBuildingsOnOffer`'s plain re-derivation) because the
  // RESULT is itself a `useMemo` dependency downstream — `ParkingSpaceModal` feeds the derived cost
  // map into `totalCost`'s memo, and a fresh array identity every render would silently defeat it.
  return useMemo(
    () => (!live || !legal || !index ? [] : technologyOffersFromLegal(legal, cards, index)),
    [live, legal, index, cards],
  )
}

/** The same offers flattened to the `techName → ResourceCost` map `hud/build/buildCost.ts`'s
 *  `itemCost`/`totalCost` take for a parked `kind: 'technology'` item — so the Staging modal's
 *  Requested total and per-item chip price a technology from the SAME offered payment the submit
 *  will pay with, never from a second source. `{}` in mock mode. */
export function useTechnologyCosts(): Readonly<Record<string, ResourceCost>> {
  const offers = useTechnologiesOnOffer()
  return useMemo(() => technologyCostMap(offers), [offers])
}

/** Whether the Technology page's Next-step button may be clicked right now — the
 *  `useCanPassBuildStep` mirror over `matchPassResearchStep` (doc 10 §7). `false` unconditionally
 *  in mock mode, same gate and same reason. */
export function useCanPassResearchStep(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return matchPassResearchStep(legal).candidates.length > 0
}

/**
 * The whole-map reveal-signal map, memoized ONCE per `eventTail` identity across every planet that
 * asks for it. `useLiveOrderReveal` is called from every `OrderMarkerStack` on the board (a dozen
 * or more), and a per-component `useMemo` would rescan the entire event tail once per stack per
 * re-seed. The tail is append-mostly and replaced by identity on every change, so a single-entry
 * identity cache collapses that to one scan per change.
 */
let revealSignalCache: {
  events: readonly LoggedEvent[]
  signals: ReadonlyMap<string, OrderRevealSignal>
} | null = null

function revealSignalsFor(events: readonly LoggedEvent[]): ReadonlyMap<string, OrderRevealSignal> {
  if (revealSignalCache?.events === events) return revealSignalCache.signals
  const signals = liveOrderRevealSignals(events)
  revealSignalCache = { events, signals }
  return signals
}

/**
 * The LIVE (non-retired) `OrderRevealed` redacted-event signal for `uiPlanetId`, if any — see
 * `projection/orderRevealSignal.ts`'s header. Reads `consoleStore.eventTail` (populated by
 * `sessionWiring.ts`'s SSE/command-response event feed); mock mode's `eventTail` is always `[]`,
 * so this is always `undefined` there.
 *
 * On its own this signal means NOTHING — it can never assert that an order is revealed. It is only
 * ever combined, via `effectiveOrderKind`, with `usePendingOrderReveal()` below, which is the view
 * saying a reveal is genuinely open right now; the signal's sole job is to say WHICH PLANET that
 * view-reported reveal belongs to (the one fact `ExecutionFrame.revealed` cannot carry).
 */
export function useLiveOrderReveal(uiPlanetId: string): OrderRevealSignal | undefined {
  const events = useConsoleStore((s) => s.eventTail)
  return revealSignalsFor(events).get(uiPlanetId)
}

/**
 * The reveal the wire VIEW currently reports as open (`ExecutionFrame.revealed`), or `null`.
 *
 * This is the authority for *whether* anything is revealed — `null` throughout Setup, Planning and
 * Regrouping, so no order can ever render revealed outside the Execution Phase. Mock mode has no
 * `consoleStore.view` at all, so it is `null` there too and mock rendering is unchanged (mock
 * slots carry their kind on the fixture directly).
 */
export function usePendingOrderReveal(): PendingOrderReveal | null {
  const view = useConsoleStore((s) => s.view)
  return useMemo(() => pendingRevealFromView(view), [view])
}
