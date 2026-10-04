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
import { useUiStore } from '../state/uiStore'
import { isLiveMode } from './liveMode'
import type { CommandType, LoggedEvent, ModuleType } from 'sc-console/core'
import { topFrame } from 'sc-console/core'
import type { Race, ResourceCost } from '../engine/types'
import type { Faction } from '../engine/types'
import { orderStackActionable, liveAcceptsBuildDrop, liveAcceptsUnitDrop } from './liveGestures'
import {
  buildableUnitDefIds,
  buildableWorkersNow,
  buildableTransportRoutesNow,
  matchChooseFaction,
  matchDeclineStrategyChoice,
  matchPassBuildStep,
  matchPassResearchStep,
  matchUseIndustrialStrategy,
  purchasableBuildingsFromLegal,
  purchasableModulesFromLegal,
} from './commandBridge'
import { technologyCostMap, technologyOffersFromLegal } from './technologyCost'
import type { TechnologyOffer } from './technologyCost'
import {
  cardFundedBuildingOrModuleOffersFromLegal,
  cardFundedBuildingOrModulePriceMaps,
  cardFundedTechnologyOffersFromLegal,
  cardFundedTechnologyPriceMap,
} from './cardFundedPurchase'
import type { CardFundedBuildingOrModuleOffer, CardFundedTechnologyOffer } from './cardFundedPurchase'
import { useGameStore } from '../state/gameStore'
import { wireRaceToUiRace } from './projection/projectCatalog'
import {
  overlayPageForFrame,
  buildSpecialOrderInfo,
  type OverlayPage,
  type BuildSpecialOrderInfo,
} from './buildStepFlow'
import { industrialStrategyCost, type IndustrialStrategyCost } from './strategyPayment'
import { getLiveSession } from './sessionRegistry'
import { useBuildDragStore } from './buildDragStore'
import { liveOrderRevealSignals, pendingRevealFromView } from './projection/orderRevealSignal'
import type { OrderRevealSignal, PendingOrderReveal } from './projection/orderRevealSignal'
import {
  commandsAreaEntries,
  boardGestureHints,
  decisionPanelGroups,
  promptedCommandTypes,
  type CommandsAreaEntries,
  type DecisionPanelGroup,
} from './commandsArea'
// [Iteration 7, Stream B, doc 03 §3] Own import, own section at the bottom of this file (see the
// section header below) — added ADDITIVELY per this file's append-only rule while Stream A edits
// concurrently; no existing import line touched.
import { setupFrameInfo, type SetupFrameInfo } from './setupFrameFlow'
import {
  CHOOSE_STAGE_I_LEADERSHIP_CARDS,
  isBroodWarRuleset,
  leadershipChoiceInfo,
  localFaction,
  pendingLeadershipChoice,
} from './setupLeadership'
import type { LeadershipChoiceInfo } from './setupLeadership'
import { liveAcceptsSetupBaseDrop } from './liveGestures'
import { useSetupPlacementStore } from '../state/setupPlacementStore'

// [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2] Own import, own section at the
// bottom of this file (see the section header below) — added ADDITIVELY per this file's
// append-only rule; no existing import line touched.
import type { CardId } from '../engine/types'

// [Iteration 11, M3 — doc `.../iteration11/04-milestones.md` §2 M3] Own import block, own section
// at the BOTTOM of this file — added ADDITIVELY per this file's append-only rule while a sibling
// milestone edits this file concurrently; no existing import line touched.
import { liveLabelCtx } from './liveGestures'
import { eventCardPlayPlan, type EventCardPlayPlan } from './eventCardPlay'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { wireEventCardId } from './projection/projectCatalog'

// [Iteration 7, Stream C, doc 05 §3/§4/§5] Own import block, own section at the bottom of this
// file — added ADDITIVELY per this file's append-only rule while Streams A/B edit concurrently.
import { useEffect, useRef } from 'react'
import { startingForcesRows } from 'sc-console/core'
import type { PlaceStartingForces } from 'sc-console/core'
import { matchStartingForces } from './commandBridge'
import { basePlanetUiId } from './setupForces'
import { liveAcceptsSetupUnitDrop, liveAcceptsSetupTransportDrop } from './liveGestures'
import { useStartingForcesStore } from '../state/startingForcesStore'
import { useSetupForcesDragStore } from './setupForcesDragStore'
import type { SetupStep, StartingForcesRosterRow } from '../engine/types'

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
 * `hud/build/stagingDraggability.ts`.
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

/**
 * [Iter. 6, A3 — docs .../iteration6/02-mobilize-drag.md §4] Whether this planet area should
 * ring-highlight during an in-progress live UNIT drag — the `useUiStore.drag`-native sibling of
 * `useBuildDropHighlight` above (that one is keyed off `buildDragStore`, a DOM->scene build-tile
 * drag; this one off the scene's own `DragState`, a `'unitGroup'` token drag). Legal-driven only:
 * the whole answer is `liveAcceptsUnitDrop`'s presence-check over the cached `legal` set for the
 * SPECIFIC dragged member (`drag.memberIndex`) — never a movement-range or capacity calculation
 * (hookup guide §3.1). `AreaMarkers.tsx` ORs this with `useBuildDropHighlight` and shares
 * `DROP_HIGHLIGHT_COLOR` between them — safe, because a DOM build drag and a scene unit drag can
 * never be in progress at the same time.
 *
 * `false` unconditionally in mock mode (`!live`) and whenever no `'unitGroup'` drag is active —
 * mock keeps rendering byte-identically to before this hook existed (it never sets `memberIndex`,
 * so even if this hook were reached it would fall to `matchUnitDrop`'s whole-group path; the mode
 * gate makes that moot by never calling the bridge from mock at all).
 *
 * Recomputes on drag start/end (a `useUiStore.drag` change) AND on a legal-cache refresh mid-drag
 * — the `useLiveLegalSeq()` subscription is load-bearing, not decorative. That second trigger is
 * what makes the highlight track `movedThisOrder`: after a `MoveUnit` lands, the re-seed advances
 * `legalSeq`, `legal` no longer offers a move for that unit, and picking the SAME marine up again
 * highlights nothing anywhere — the single strongest proof this is legality-driven, not cosmetic
 * (doc 05 §4 step 4). `movedThisOrder` itself is not readable client-side at all (`sc-console/
 * core`'s `MobilizeFrame` mirror omits it, doc 02 §4) — which is exactly why the affordance reads
 * `legal` instead of trying to reconstruct the rule.
 */
export function useUnitDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = useUiStore((s) => s.drag)
  const live = useIsLiveMode()
  useLiveLegalSeq()
  if (!live || drag?.kind !== 'unitGroup') return false
  return liveAcceptsUnitDrop(
    { kind: drag.kind, id: drag.entityId, memberIndex: drag.memberIndex },
    uiPlanetId,
    areaIndex,
  )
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
 *
 * **Integration-fix correction** (`buildStepFlow.ts`'s own header): `overlayPageForFrame` now also
 * takes `legal`, because the `'STRATEGY'` page's gate needs a presence-check over it (roster
 * membership on `pendingStrategyChoices` alone can't distinguish an Industrial-Strategy choice from
 * a Specialized/Progressive one). This hook always has the real `legal` list, so it always passes it.
 */
export function useOverlayPage(): OverlayPage | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  if (!live || !wireView) return null
  return overlayPageForFrame(wireView, legal ?? [])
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

/**
 * [Iteration 11, M6b — doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`]
 * The card-funded Buildings/Modules page's tile list and price column: every upgrade a legal
 * `PlayEventCard` is currently offering to fund, with the price read off that same offer's own
 * resolution payment — `useCardFundedTechnologiesOnOffer`'s exact shape and gating, one command
 * over. `[]` in mock mode.
 */
export function useCardFundedBuildingOrModulesOnOffer(): CardFundedBuildingOrModuleOffer[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const index = useLiveStore((s) => s.index)
  const cards = useGameStore((s) => s.localPlayer.resourceCards)
  return useMemo(
    () => (!live || !legal || !index ? [] : cardFundedBuildingOrModuleOffersFromLegal(legal, cards, index)),
    [live, legal, index, cards],
  )
}

// ── Strategy page (Iteration 6, Stream I-a, doc `.../iteration6/11-strategy-payment.md` §2–§4) ──

/**
 * The Strategy page's whole cost readout: the offered `UseIndustrialStrategy` candidate's own
 * `card` id, plus the cost/conquestPoints read straight off that card's typed catalog effect
 * (`strategyPayment.industrialStrategyCost` — never a literal, never a name→cost lookup). `null`
 * in mock mode (the same `useIsLiveMode()` gate every overlay hook in this file uses) and whenever
 * no Strategy choice is currently owed (no legal `UseIndustrialStrategy`, or the catalog hasn't
 * resolved the offered card yet).
 */
export function useIndustrialStrategyPayment(): (IndustrialStrategyCost & { card: number }) | null {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return null
  const { candidates } = matchUseIndustrialStrategy(legal)
  const offered = candidates[0]
  if (!offered || offered['@type'] !== 'UseIndustrialStrategy') return null
  const resolved = industrialStrategyCost(getLiveSession()?.catalog, offered.card)
  return resolved ? { ...resolved, card: offered.card } : null
}

/** Whether the Strategy page's Decline button may be clicked right now — a presence-check over
 *  `matchDeclineStrategyChoice`, mirroring `useCanPassBuildStep`'s role for the Next-step button. */
export function useCanDeclineStrategyChoice(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return matchDeclineStrategyChoice(legal).candidates.length > 0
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
  // RESULT is itself a `useMemo` dependency downstream — `StagingModal` feeds the derived cost
  // map into `totalCost`'s memo, and a fresh array identity every render would silently defeat it.
  return useMemo(
    () => (!live || !legal || !index ? [] : technologyOffersFromLegal(legal, cards, index)),
    [live, legal, index, cards],
  )
}

/**
 * The card-funded page's tile list and price column (Iteration 6, Stream I-b, doc 11 §5): every
 * technology a legal `PlayEventCard` is offering to fund, with the price read off that same
 * offer's own resolution payment. Exactly `useTechnologiesOnOffer`'s shape and gating, over a
 * DIFFERENT command — see `cardFundedPurchase.ts` for why the number is called a price rather than
 * a cost, and why nothing anywhere subtracts a discount to arrive at it. `[]` in mock mode.
 */
export function useCardFundedTechnologiesOnOffer(): CardFundedTechnologyOffer[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const index = useLiveStore((s) => s.index)
  const cards = useGameStore((s) => s.localPlayer.resourceCards)
  return useMemo(
    () => (!live || !legal || !index ? [] : cardFundedTechnologyOffersFromLegal(legal, cards, index)),
    [live, legal, index, cards],
  )
}

/**
 * The offers flattened to the `techName → ResourceCost` map `hud/build/buildCost.ts`'s
 * `itemCost`/`totalCost` take for a parked `kind: 'technology'` item — so the Staging modal's
 * Requested total and per-item chip price a technology from the SAME offered payment the submit
 * will pay with, never from a second source. `{}` in mock mode.
 *
 * [Iteration 6, Stream I-b] Both technology purchase paths feed this one map, because both park the
 * same `kind: 'technology'` cart item and the Staging modal must price whichever one is actually in
 * flight. The two are never on offer at the same time (one needs an open Research order, the other
 * a Regrouping Event-card step), so the merge is not a precedence question in practice — but the
 * plain `PurchaseTechnology` offers are applied LAST regardless, so M13's page prices identically
 * to before this addition under every input.
 */
export function useTechnologyCosts(): Readonly<Record<string, ResourceCost>> {
  const offers = useTechnologiesOnOffer()
  const cardFunded = useCardFundedTechnologiesOnOffer()
  return useMemo(
    () => ({ ...cardFundedTechnologyPriceMap(cardFunded), ...technologyCostMap(offers) }),
    [offers, cardFunded],
  )
}

/**
 * [Iteration 11, M6b] `useTechnologyCosts`'s sibling for the card-funded Buildings/Modules page:
 * `hud/build/buildCost.ts`'s `itemCost`/`totalCost` take these two maps so a PARKED `'building'`/
 * `'module'` item prices from the offered card-funded payment (which may be discounted, or
 * genuinely free) rather than the flat catalog cost — the same reason `useTechnologyCosts` exists,
 * one command over. Unlike that sibling there is no PLAIN-purchase offered-cost map to merge with:
 * the ordinary `PurchaseBuildingOrModule` path has never priced itself off an offered command
 * (`buildingCost`/`moduleCost` always read the catalog directly), so these maps are exactly the
 * card-funded contribution, with no precedence question to resolve. `{}` in mock mode.
 */
export function useBuildingOrModuleCosts(): {
  buildings: Readonly<Record<string, ResourceCost>>
  modules: Readonly<Record<string, ResourceCost>>
} {
  const cardFunded = useCardFundedBuildingOrModulesOnOffer()
  return useMemo(() => cardFundedBuildingOrModulePriceMaps(cardFunded), [cardFunded])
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

// ── Commands area (Iteration 6, Stream E, doc 07) ────────────────────────────────────────────

const EMPTY_COMMANDS_AREA_ENTRIES: CommandsAreaEntries = { prompted: [], common: [] }
const EMPTY_PROMPTED_TYPES: ReadonlySet<CommandType> = new Set()

/**
 * The Commands area's current `{prompted, common}` entries (doc 07 §5/§6) — unconditionally empty
 * outside live mode, the same `null`/empty-in-mock contract every other live-only hook in this
 * file uses (e.g. `useBuildPage`), so mock mode needs no gating of its own anywhere downstream.
 * Recomputes on every `legal`/`wireView`/`activeSeat` change via the narrow-selector convention —
 * no caching, no fetch (doc 07 §5).
 */
export function useCommandsAreaEntries(): CommandsAreaEntries {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const wireView = useLiveStore((s) => s.wireView)
  const seat = useConsoleStore((s) => s.activeSeat)
  if (!live || !legal) return EMPTY_COMMANDS_AREA_ENTRIES
  const prompted = wireView && seat ? promptedCommandTypes(wireView, seat) : EMPTY_PROMPTED_TYPES
  return commandsAreaEntries(legal, prompted)
}

/** The Commands area's board-gesture hints (`commandsArea.ts`'s `BOARD_GESTURE_HINTS`). */
export function useBoardGestureHints(): string[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => (live && legal ? boardGestureHints(legal) : []), [live, legal])
}

/** The Commands area's decision panel (`commandsArea.ts` §1b) for this seat — `[]` in mock mode
 *  and before `legal` is fetched. */
export function useDecisionPanelGroups(): DecisionPanelGroup[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => (live && legal ? decisionPanelGroups(legal) : []), [live, legal])
}

// ── Setup staging (Iteration 7, Stream B, doc 03 §3) ─────────────────────────────────────────
// APPEND-ONLY section — this hook and its own import above are Stream B's sole addition to this
// file; Streams A/C add their own hooks the same way, each in its own section. Never edit a
// neighbouring hook or reorder an existing import to make room for one of these.

/**
 * The current `SetupFrame`'s UI-local summary (`setupFrameFlow.ts`'s `setupFrameInfo`) — `null`
 * unconditionally in mock mode (the same `useIsLiveMode()` gate every overlay hook in this file
 * uses; mock has no `SetupFrame` at all, doc 01 README's scope note) and whenever the top frame
 * isn't a `SetupFrame` right now. `hud/setup/SetupStaging.tsx` is the one consumer: it renders
 * `null` unless this returns non-null AND the step has a row in decision D5's table
 * (`setupStagingModel.ts`'s `setupStepHasStagingRow`).
 */
export function useSetupFrame(): SetupFrameInfo | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return null
  return setupFrameInfo(wireView)
}

// ── Iteration 7, Stream A: the faction picker (doc 02 §7) ───────────────────────────────────
//
// APPEND-ONLY section — Streams B/C add their own Setup hooks in their own headed sections in
// this same file (doc 06 §2.1's collision map). Never edit a neighbour's hook from here.

/** The six base-game `Faction` identifiers, hand-typed (matches this repo's own established style
 *  for a small, fixed, six-entry table — see `state/factions.ts`'s `SLUG_BY_FACTION`/
 *  `FACTION_COLOR_BY_FACTION`, `projectCatalog.ts`'s `WIRE_FACTIONS`). Used ONLY to enumerate every
 *  candidate `matchChooseFaction` might match — `useChoosableFactions` below. */
const ALL_FACTIONS: readonly Faction[] = ['RAYNOR', 'MENGSK', 'KERRIGAN', 'OVERMIND', 'ALDARIS', 'TASSADAR']

const EMPTY_CHOOSABLE_FACTIONS: ReadonlySet<Faction> = new Set()

/**
 * `SetupStep`'s own declaration order (`engine/types.ts`) mirrors the REAL step order — that
 * file's doc comment says so and keeps it hand-verified against the wire enum. Copied here (not
 * derived — a `type` has no runtime form to derive from) so "at or before `CHOOSE_FACTIONS`" can
 * be a single index comparison instead of a hand-enumerated set of step names. See
 * `useFactionPickerActive`'s own comment for why this shape was chosen over enumerating
 * `DETERMINE_FIRST_PLAYER` by name.
 */
const SETUP_STEP_ORDER: readonly SetupStep[] = [
  'DETERMINE_FIRST_PLAYER',
  'CHOOSE_FACTIONS',
  'ASSEMBLE_EVENT_DECK',
  'CHOOSE_STAGE_I_LEADERSHIP_CARDS',
  'DRAW_PLANETS',
  'PLACE_PLANETS_ROUND_1',
  'PLACE_PLANETS_ROUND_2',
  'PLACE_Z_AXIS_ROUTES',
  'PLACE_STARTING_FORCES',
  'SPLIT_DECKS',
  'DRAW_STARTING_HANDS',
]

/** The LAST step the Setup picker owns: `CHOOSE_STAGE_I_LEADERSHIP_CARDS` (`SET-BW-075`). Every
 *  step at or before it in engine order is the picker's — the two player-agency steps
 *  (`CHOOSE_FACTIONS`, the Stage I choice) and the zero-agency steps folded between/ahead of them
 *  (`DETERMINE_FIRST_PLAYER`, `ASSEMBLE_EVENT_DECK`), which flash past inside a single re-seed and
 *  must not un-mount and re-mount the surface as they do. In a BASE game the engine folds straight
 *  from `ASSEMBLE_EVENT_DECK` to `DRAW_PLANETS`, so the picker's `'leadership'` mode is never
 *  entered there — `hud/setup/factionPickerFlow.ts`'s `pickerMode` gates on the step/roster, not
 *  on this index. */
const SETUP_PICKER_LAST_STEP_ORDER = SETUP_STEP_ORDER.indexOf(CHOOSE_STAGE_I_LEADERSHIP_CARDS)

/**
 * Whether the Setup picker (`hud/setup/FactionPicker.tsx` — faction choice AND, under Brood War,
 * the Stage I Leadership-card choice) should be mounted-and-visible right now: live mode AND the
 * top frame is a `SetupFrame` at or before `CHOOSE_STAGE_I_LEADERSHIP_CARDS` in step order (doc 02
 * §7, widened per iteration7 live feedback and again for `SET-BW-075` — see below), OR that frame
 * carries an open Stage I roster, OR the server is offering this seat a `ChooseFaction`/
 * `ChooseLeadershipCard` right now. `false` unconditionally in mock mode (doc 02 §7 — mock mode
 * has no `SetupFrame` at all, and no mock fixture gains a setup state), the same
 * gate-at-the-hook-entry rule every other live-only hook in this file follows (`useOverlayPage`
 * etc.) — never gated inside `gameStore`.
 */
export function useFactionPickerActive(): boolean {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  if (!live || !wireView) return false
  const top = topFrame(wireView)
  // The step says so — the "not my turn, but the step is running" half, where `legal` is empty for
  // this seat and only the frame can answer (the ask's "visible the whole time, not only on your
  // turn").
  //
  // [Live-feedback widening] Originally `top.step === 'CHOOSE_FACTIONS'` alone. That left a
  // residual: a seat with no `ChooseFaction` of its own sees NOTHING while the frame still reads a
  // step that precedes `CHOOSE_FACTIONS` (today, only `DETERMINE_FIRST_PLAYER` — one of the five
  // zero-player-agency Setup steps the engine folds automatically, `SetupDecider.java:125`) — it
  // has to wait for the first pick to land and the fold to move the frame on. Widened to "at or
  // before `CHOOSE_FACTIONS`" via `SETUP_STEP_ORDER`'s index, rather than hand-listing
  // `DETERMINE_FIRST_PLAYER` by name: an index comparison says exactly what is INTENDED ("every
  // step that can't yet have reached the real choice"), so a future zero-agency step inserted
  // ahead of `CHOOSE_FACTIONS` is covered by construction — a hand-enumerated set of step names
  // would need a second, easy-to-forget edit at that point and would otherwise silently under-show
  // the picker again, the exact defect this widening exists to close.
  const stepOrder = top?.['@kind'] === 'SetupFrame' ? SETUP_STEP_ORDER.indexOf(top.step) : -1
  if (stepOrder !== -1 && stepOrder <= SETUP_PICKER_LAST_STEP_ORDER) return true
  // …OR the top frame carries an open Leadership roster. For Stage I (`SET-BW-075`) that is the
  // same `SetupFrame` the step check above already covers, and this branch is redundant with it —
  // kept for the same reason the legal-offer branch below is: the roster is the engine's OWN
  // statement that the choice is open, and it cannot go stale the way a hand-copied step table
  // can. For Stage II/III (`REGR-BW-107`) it is the ONLY branch that fires from the frame at all:
  // the roster sits on a `RegroupingFrame` then, there is no `SetupStep` to compare, and without
  // this the picker would only ever be mounted by the legal-offer fallback below — showing the
  // FACTION surface, since `pickerMode` would have no roster to switch it.
  if (pendingLeadershipChoice(wireView) !== null) return true
  // …OR the server is actually offering me a `ChooseFaction` right now (decision D1: presence in
  // the legal set is the authority, and it outranks a frame field that disagrees with it). Kept as
  // a second, independent branch (not folded into the step check above) because it is what makes
  // the picker appear on the very FIRST frame of a new game even if a future engine change ever
  // reordered steps in a way this file's hand-copied `SETUP_STEP_ORDER` hasn't caught up to yet —
  // decision D1 never depends on this table being current.
  //
  // Honest residual (hookup guide §2.5), narrowed but not eliminated by the widening above: this
  // is display-only, never a legality claim (D1 is untouched — a card is clickable only when a
  // matching `ChooseFaction` is actually offered, never inferred). The fully-correct fix is an
  // upstream wire field (e.g. a `currentFactionChooser`, or the engine folding
  // `DETERMINE_FIRST_PLAYER` eagerly instead of lazily) that names the current chooser or removes
  // the lag entirely; this client-side step-order widening is a deliberate approximation until
  // that lands, not a replacement for it.
  return legal?.some((c) => c['@type'] === 'ChooseFaction' || c['@type'] === 'ChooseLeadershipCard') ?? false
}

/**
 * The set of factions with a legal `ChooseFaction` right now — built from `matchChooseFaction`
 * (doc 02 §4/§6), one presence-check per faction, so `factionPickerModel.ts`'s `choosable`
 * parameter never needs a fake legal set of its own and `hud/**` never has to touch `legal`
 * directly. Empty in mock mode and whenever no `legal` cache exists yet — a picker rendered before
 * the first live fetch resolves shows every card inert, exactly like "not my turn" (doc 02 §4).
 */
export function useChoosableFactions(): ReadonlySet<Faction> {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return EMPTY_CHOOSABLE_FACTIONS
  const result = new Set<Faction>()
  for (const faction of ALL_FACTIONS) {
    if (matchChooseFaction(legal, { faction }).candidates.length > 0) result.add(faction)
  }
  return result
}

const EMPTY_CHOOSABLE_CARDS: ReadonlySet<string> = new Set()

/**
 * The Leadership cards with a legal `ChooseLeadershipCard` right now, as `leadershipCardKey`s —
 * the `useChoosableFactions` sibling for the Leadership choice — Stage I at Setup
 * (`SET-BW-075`), Stage II/III at Regrouping (`REGR-BW-107`). Every key carries the card's own
 * stage, so nothing here filters by one: the server offers cards of the stage it has opened and no
 * other. Built by walking the
 * cached `legal` set once and keying every offered card, so `hud/**` never touches `legal` or the
 * wire `LeadershipCardId` shape directly. Empty in mock mode, before the first live fetch, whenever
 * the roster no longer awaits this seat, and in every base game. A card whose commit needs a
 * mandatory resolution (Storage Facilities) is never in this set — the server never offers it bare
 * — so `hud/setup/leadershipChoiceModel.ts` makes it choosable from its own `extraChoice` and the
 * picker composes the resolution (`leadershipResolution.ts`).
 */
export function useChoosableLeadershipCards(): ReadonlySet<string> {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => {
    if (!live || !legal) return EMPTY_CHOOSABLE_CARDS
    const result = new Set<string>()
    for (const c of legal) {
      if (c['@type'] === 'ChooseLeadershipCard') result.add(leadershipCardKey(c.card))
    }
    return result
  }, [live, legal])
}

/**
 * The open Leadership-card roster, summarized for `hud/**` (`live/setupLeadership.ts`'s
 * `leadershipChoiceInfo`), or `null` — no live view, a top frame that carries no roster, or no
 * roster open on the one that does. Covers all three choices: Stage I on the `SetupFrame`
 * (`SET-BW-075`) and Stage II/III on the `RegroupingFrame` (`REGR-BW-107`).
 * `LeadershipChoiceInfo.stage` says which is open, and it is the only thing that does — the frame
 * kind says WHEN, never WHAT. `null` for every base game.
 */
export function useLeadershipChoice(): LeadershipChoiceInfo | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  return useMemo(() => (live && wireView ? leadershipChoiceInfo(wireView) : null), [live, wireView])
}

/** Whether the running game uses the Brood War expansion (`GameState.ruleset.broodWar`) — the
 *  picker's switch between a faction sheet's starting forces and a Stage I Leadership deck.
 *  `false` in mock mode and before the first live view (a base-game reading of an unknown). */
export function useBroodWarRuleset(): boolean {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  return live && wireView !== null && isBroodWarRuleset(wireView)
}

/** The viewer's own chosen faction, or `null` until they have chosen one (or in mock mode). */
export function useLocalFaction(): Faction | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  return live && wireView ? localFaction(wireView) : null
}

/**
 * [Iteration 7, Stream B, doc 03 §6 step 3 — milestone B.6] Whether this planet area should
 * ring-highlight while the Setup BASE token is being dragged out of the staging area: the
 * `useBuildDropHighlight`/`useUnitDropHighlight` sibling for the fourth drag kind that lights up
 * areas. Legal-driven only — the whole answer is `liveAcceptsSetupBaseDrop`'s presence check over
 * the cached `legal` set (`matchPlaceBase`), never a re-derivation of which planet the pending base
 * decision names (that rule is the engine's; `legalPlaceBases` already applies it, doc 01 §3).
 *
 * Keyed off `setupPlacementStore.dragging` (a DOM→scene drag started in `hud/setup/SetupStaging.
 * tsx`, so it never touches `useUiStore.drag`) — the same relationship `useBuildDropHighlight` has
 * to `buildDragStore`. Recomputes on the drag starting/ending AND on a legal-cache refresh
 * mid-drag, so a base that becomes illegal mid-gesture stops highlighting.
 *
 * `false` unconditionally when no `'setupBase'` drag is running, which in mock mode is always: the
 * Setup staging area renders `null` there (`useSetupFrame()` is `null` in mock), so no such drag
 * can exist and `AreaMarkers.tsx` keeps rendering byte-identically to before this hook.
 */
export function useSetupBaseDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const dragging = useSetupPlacementStore((s) => s.dragging)
  useLiveLegalSeq()
  if (dragging?.kind !== 'setupBase') return false
  return liveAcceptsSetupBaseDrop(uiPlanetId, areaIndex)
}

// ── Setup: starting forces (Iteration 7, Stream C, doc 05 §2/§3/§4/§5) ───────────────────────
// APPEND-ONLY section — this file's standing rule; own imports above, own hooks below. Never edit
// a neighbouring hook (Streams A/B add their own the same way).

const EMPTY_ROSTER: readonly StartingForcesRosterRow[] = []

/** Placeholder command used ONLY to drive `startingForcesRows`' `unitAreaIndexes[index] ?? 0` read
 *  (see that function's own doc comment) when no real draft/candidate exists yet — every field but
 *  `unitAreaIndexes`' LENGTH is irrelevant to a roster LISTING (the area assignment it would report
 *  per row is discarded; only `unitDef`/`label` are read here), and an empty array degrades safely
 *  through the `?? 0` fallback. Never used for anything that reads `areaIndex`. */
function rosterListingStub(player: string): PlaceStartingForces {
  return { '@type': 'PlaceStartingForces', player, unitAreaIndexes: [], transportRoute: 0 } as unknown as PlaceStartingForces
}

/**
 * The viewer's own faction's starting-unit roster, in the catalog's own order — the ui-local
 * `StartingForcesRosterRow[]` `hud/setup/setupStagingModel.ts`'s `setupStagingItems` needs (doc 05
 * §2, milestone C.1). Reads `sc-console/core`'s `startingForcesRows` directly (never a bespoke
 * roster read — doc 01 §3.5), using the store's own seeded `draft` when one exists (so the SAME
 * roster identity is reported before/after seeding) and an inert listing-only stub otherwise (see
 * {@link rosterListingStub}). `[]` outside live mode or before the first projection — mirrors every
 * other live-only hook in this file's empty-in-mock contract.
 */
export function useStartingForcesRoster(): readonly StartingForcesRosterRow[] {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const draft = useStartingForcesStore((s) => s.draft)
  if (!live || !wireView) return EMPTY_ROSTER
  const catalog = getLiveSession()?.catalog
  const cmd = draft ?? rosterListingStub(wireView.player)
  const rows = startingForcesRows(cmd, wireView, catalog)
  if (rows.length === 0) return EMPTY_ROSTER
  return rows.map((r, i) => ({ rosterIndex: i, unitDefId: r.unitDef, label: r.label }))
}

/** The ui planet id of the viewer's own base, or `undefined` when they have none yet (doc 05 §2's
 *  "no base yet ⇒ no candidates ⇒ the staging shows nothing" — this is the presence check that
 *  drives it). `undefined` outside live mode too. */
export function useBasePlanetUiId(): string | undefined {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return undefined
  return basePlanetUiId(wireView)
}

/**
 * `startingForcesStore`'s lifecycle effects (doc 05 §3's "Lifecycle"): `clear()` on any OBSERVED
 * change of `SetupFrame.step`, and `seed()` once `PLACE_STARTING_FORCES` opens with no draft yet
 * and a legal `PlaceStartingForces` candidate exists to seed from. Mounted from `hud/setup/
 * SetupStaging.tsx` (alongside its existing `useSetupFrame()` call) — that component is mounted
 * UNCONDITIONALLY whenever live mode is active (`HudOverlay`'s own contract, doc 03 §3's header),
 * so this effect is alive for every step transition without needing its own mount point.
 *
 * Returns nothing — this hook exists purely for its effects, exactly like `BuildOverlay.tsx`'s own
 * `handleBuildStepChange` effect (that file's header is the precedent for "clear on step change,
 * not on button click").
 */
export function useStartingForcesLifecycle(): void {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  const step = live && wireView ? (setupFrameInfo(wireView)?.step ?? null) : null

  const prevStepRef = useRef<SetupStep | null | 'unset'>('unset')
  useEffect(() => {
    // Seeded with the sentinel 'unset' (never a real step) so the FIRST observed step never reads
    // as "changed from nothing" and clears a store that was already empty — mirrors
    // `BuildOverlay.tsx`'s own `prevPageRef` seeding note for the identical reason.
    if (prevStepRef.current !== 'unset' && prevStepRef.current !== step) {
      useStartingForcesStore.getState().clear()
    }
    prevStepRef.current = step
  }, [step])

  useEffect(() => {
    if (step !== 'PLACE_STARTING_FORCES' || !legal) return
    if (useStartingForcesStore.getState().draft) return
    const candidate = legal.find((c): c is PlaceStartingForces => c['@type'] === 'PlaceStartingForces')
    if (candidate) useStartingForcesStore.getState().seed(candidate)
  }, [step, legal])
}

/** Whether area `(uiPlanetId, areaIndex)` should ring-highlight during an in-progress starting-
 *  unit drag — the `useBuildDropHighlight` shape, keyed off `setupForcesDragStore` (a DOM drag)
 *  instead of `buildDragStore`. Recomputes on the drag starting/ending, on a legal-cache refresh,
 *  and on any `startingForcesStore` change (assigning/unassigning a SIBLING roster index tightens
 *  or loosens every other area's highlight — doc 05 §4's "partial-consistency filter"). */
export function useSetupUnitDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const active = useSetupForcesDragStore((s) => s.active)
  useLiveLegalSeq()
  useStartingForcesStore((s) => s.placed)
  useStartingForcesStore((s) => s.transportUiRoute)
  if (!active || active.kind !== 'unit') return false
  return liveAcceptsSetupUnitDrop(active.rosterIndex, uiPlanetId, areaIndex)
}

/** The transport's sibling of {@link useSetupUnitDropHighlight}, over a route snappoint. */
export function useSetupTransportDropHighlight(uiRouteId: string): boolean {
  const active = useSetupForcesDragStore((s) => s.active)
  useLiveLegalSeq()
  useStartingForcesStore((s) => s.placed)
  if (!active || active.kind !== 'transport') return false
  return liveAcceptsSetupTransportDrop(uiRouteId)
}

/** The Commands-bar `StartingForcesConfirmRow`'s whole display/enablement contract (doc 05 §5):
 *  whether the row should render at all, the "N of M placed" count, and the ONE legal candidate to
 *  submit once `matchStartingForces` narrows to exactly one — `null` until then, which is what
 *  keeps the row disabled. `visible` is a presence check over `legal` (D1), mirroring every other
 *  Setup affordance in this repo: "this seat has candidates" is the turn/readiness signal, never a
 *  guess about whose turn it is. */
export interface StartingForcesConfirmInfo {
  visible: boolean
  placedCount: number
  totalCount: number
  candidate: PlaceStartingForces | null
}

const NOT_VISIBLE: StartingForcesConfirmInfo = { visible: false, placedCount: 0, totalCount: 0, candidate: null }

export function useStartingForcesConfirm(): StartingForcesConfirmInfo {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  const draft = useStartingForcesStore((s) => s.draft)
  const placed = useStartingForcesStore((s) => s.placed)
  const transportUiRoute = useStartingForcesStore((s) => s.transportUiRoute)
  if (!live || !wireView || !legal) return NOT_VISIBLE
  const step = setupFrameInfo(wireView)?.step
  if (step !== 'PLACE_STARTING_FORCES') return NOT_VISIBLE
  const hasCandidates = legal.some((c) => c['@type'] === 'PlaceStartingForces')
  if (!hasCandidates) return NOT_VISIBLE
  if (!draft) return { visible: true, placedCount: 0, totalCount: 0, candidate: null }
  const totalCount = draft.unitAreaIndexes.length
  // Require every roster index actually PLACED and the transport actually CHOSEN (this store's own
  // local truth — doc 05 §3) BEFORE even asking whether the draft matches a legal candidate. The
  // seeded draft's `transportRoute` is itself a real, legal value (it came from an offered
  // candidate) — without this guard, a player who has placed every unit but never touched the
  // transport tile could see Confirm enable on the strength of a route they never chose, which
  // would silently disagree with the staging area's own "transport still unplaced" tile.
  const everythingLocallyAssigned = placed.size === totalCount && transportUiRoute !== null
  let candidate: PlaceStartingForces | null = null
  if (everythingLocallyAssigned) {
    const { candidates } = matchStartingForces(legal, { draft })
    if (candidates.length === 1) candidate = candidates[0] as PlaceStartingForces
  }
  return { visible: true, placedCount: placed.size, totalCount, candidate }
}

/**
 * [Doc 04 §5, milestone B.7] Whether at least one `PlaceZAxisRoute` is legal for me right now —
 * `setupStagingModel.ts`'s `SetupStagingContext.hasLegalZAxisRoute`, computed here (never inside
 * `hud/**`, which may not import `sc-console/core`). A plain presence-check over the cached
 * `legal` set, the same shape `useChoosableFactions` uses per faction — see that hook for why an
 * empty set can never be told apart from "not my turn" from the client (decision D1), which is
 * exactly the property this hook needs: `GAL-BG-120`'s "route returned to the box" and "it isn't
 * my turn yet" both resolve to `false` here, honestly, with no guess in between.
 */
export function useHasLegalZAxisRoute(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return legal.some((c) => c['@type'] === 'PlaceZAxisRoute')
}

// ── Battle marker (iteration9 doc 03 §3/§6, milestone MK.3) ─────────────────────────────────
// APPEND-ONLY section — this file's standing rule (see the Iteration 7 sections above). Own
// import block, own hook, nothing else in this file touched.

import { battlePresence } from './projection/battlePresence'
import { useCombatStore } from '../state/combatStore'

/**
 * Is there a battle happening at exactly this area — `AreaMarkers`'/`BattleAreaMarker`'s (MK.5)
 * per-area presence check for the spinning marker (doc 03 §3).
 *
 * **Mock branch**: `combatStore.planetId === uiPlanetId && combatStore.areaIndex === areaIndex`.
 * `close()` only clears `open` (`combatStore.ts:154-158`), so this stays `true` after the debug
 * viewport is dismissed — the "minimized, still there" signal doc 03 §3/§9 wants. `false` for
 * `EMPTY_COMBAT_STATE`'s untouched sentinel (`planetId: ''`), since no real `uiPlanetId` is ever
 * the empty string.
 *
 * **Live branch**: derives fresh, every render, from `battlePresence(wireView)` — never cached,
 * the same "derive, don't cache" discipline `useOverlayPage`/`useBuildSpecialOrderInfo` already
 * follow above. `false` when `wireView` is `null` (no live projection yet) or when
 * `battlePresence` returns `null` (no open `BattleFrame`, or an unmapped planet id — degrade,
 * don't crash, `battlePresence`'s own contract) or when the resolved pair names a DIFFERENT area
 * on the SAME planet — an exact-pair match, not a planet-only match (doc 03 MK.3 acceptance's
 * asymmetric non-identity case).
 *
 * **H3, applied preemptively**: this hook reads `combatStore.planetId` and `combatStore.areaIndex`
 * as two SEPARATE primitive selectors, never `useCombatStore((s) => ({ planetId: s.planetId,
 * areaIndex: s.areaIndex }))` — that shape allocates a fresh object on every `getSnapshot` call,
 * which is the exact selector class that produced a blank page on every load in a previous
 * iteration (doc 03 §Hazards H3). The hook itself also always returns a plain `boolean`, never an
 * object, for the same reason.
 */
export function useBattleAreaMarker(uiPlanetId: string, areaIndex: number): boolean {
  const live = useIsLiveMode()
  const mockPlanetId = useCombatStore((s) => s.planetId)
  const mockAreaIndex = useCombatStore((s) => s.areaIndex)
  const wireView = useLiveStore((s) => s.wireView)
  if (!live) return mockPlanetId === uiPlanetId && mockAreaIndex === areaIndex
  if (!wireView) return false
  const presence = battlePresence(wireView)
  return presence !== null && presence.uiPlanetId === uiPlanetId && presence.areaIndex === areaIndex
}

// ── Combat: the lifecycle and the drag-source gate (Iteration 9, milestone A.4, doc 02 §E) ────
// APPEND-ONLY section — this file's standing rule. Own import block, own hooks, nothing above this
// line touched (including the battle-marker section immediately above, a sibling milestone's).

import { useState, useSyncExternalStore } from 'react'
import { projectBattle, withConcludedTombstones } from './projection/projectBattle'
import type { BattleUnitCarryOver } from './projection/projectBattle'
import { canDragUnit } from '../state/combatModel'
import {
  combatAcceptsUnitDrag,
  combatReseedEpoch,
  noteCombatReseed,
  subscribeCombatReseed,
} from './liveGestures'

/**
 * **The hook that makes the combat viewport live** (doc 02 §E.2). Exists mostly for its effects —
 * the `useStartingForcesLifecycle` shape above, one surface up — but see the CORRECTION below for
 * why it now also returns a value.
 *
 * Open when `topFrame(wireView)` is a `BattleFrame`. That is the engine's own definition of "a
 * battle is in progress" (there is no battle id and no nullable battle object — the frame's
 * presence at stack position 0 IS the state), and `projectBattle` returning non-`null` **is** the
 * predicate (doc 01 §A.1), so there is no second "is there a battle" function to drift out of
 * agreement with it.
 *
 * ## The three original properties, each still true
 *
 * - **It RESEEDS on every accepted frame, without closing.** `openCombat` is *"a full reseed, not a
 *   merge"* by contract (`combatStore.ts`), which is exactly right here: hookup guide §2.4's reseed
 *   loop is the ONLY update path in live mode, so the opponent acting produces a new frame, a new
 *   projection and a new board — in place, with `open` never passing through `false`. There is no
 *   `prevRef` and no change detection: `BuildOverlay`'s and `useStartingForcesLifecycle`'s
 *   `prevRef`s exist to detect a *change*; this hook wants the *current* state on every frame, and
 *   a `prevRef` here would be the optimization that reintroduces the second update path.
 * - **The latch branch (see below) is gated on `live`.** A debug-opened (mock) viewport is never
 *   touched by a hook that has no opinion about it.
 * - **It is a no-op in mock mode.** `live` false ⇒ no projection ⇒ `openCombat` is never called,
 *   and the latch branch cannot fire either. `HudOverlay` therefore renders byte-identically with
 *   no session connected.
 *
 * ## ⚠⚠⚠ CORRECTION — the terminal latch: a concluded battle no longer CLOSES
 *
 * This hook used to close the viewport the instant a reseed carried no open `BattleFrame`
 * (`if (live && useCombatStore.getState().open) useCombatStore.getState().close()`). That is a
 * confirmed live-battle-ending defect, not a hypothesis: `Decider.runAutoTransitions`
 * (`rulesEngine/.../Decider.java:116-130`) folds `fireAutoTransition` to a fixed point **inside one
 * command's response**, and `BattleDecider` has auto-transition arms for steps 7-9 — so resolving
 * the LAST skirmish can cascade `RESOLVE_SKIRMISHES → RESOLVE_SPLASH_DAMAGE → RESOLVE_RETREATS →
 * concludeBattle` with **no intermediate view emitted**. The very next reseed this hook ever sees
 * for that battle already has no `BattleFrame` at all — so the old code closed the viewport on the
 * player's own resolve click, showing them nothing of how the battle ended.
 *
 * The fix distinguishes two cases that used to collapse into the same branch:
 *
 *  - **No battle, and none was ever open** (`useCombatStore.getState().open` is already `false`):
 *    genuinely nothing to do. No open, no latch, no `concluded` flip — this is the ordinary "not in
 *    a battle" steady state every other player's frame is in almost all the time.
 *  - **No battle, but the viewport WAS open** (a battle just left the stack): the store is **not**
 *    touched — `close()` is never called, so `open` stays `true` and every field the last real
 *    reseed wrote (`attacker`, `skirmishes`, `units`, …) is left exactly as it was. Only the local
 *    `concluded` flag below flips to `true`, which is this hook's honest, minimal signal that the
 *    battle just shown has ended — `CombatViewport` reads it to add a "this is the final position"
 *    indication, never a fabricated outcome (`BattleOutcome`/revealed cards live only on the event
 *    stream — `BattleApplier.applySkirmishCardsRevealed`/`applyBattleOutcomeDetermined` are both
 *    literally `return state;` — so there is nothing truthful this hook COULD show beyond "it's
 *    over").
 *
 * `concluded` cannot live on `combatStore` (this task's owned-files list is `liveReact.ts` +
 * `CombatViewport.tsx` only, not `state/combatStore.ts`/`state/combatTypes.ts`), so it is a plain
 * `useState` on this hook itself. That is enough: `CombatViewport` is this hook's ONE call site
 * (`grep useCombatLifecycle` — nothing else calls it), so hook-local state and "the viewport's own
 * memory of what it just showed" are the same thing. A **fresh `BattleFrame` landing always clears
 * it** (`setConcluded(false)` on the `projection` branch, unconditionally) — that is what stops the
 * latch from swallowing the NEXT battle: the moment a real frame arrives, the hook reseeds exactly
 * as before and the "concluded" indication for the PREVIOUS battle disappears with it.
 *
 * **Dismissing stays dismissed.** The player's existing exit path — `CombatViewport`'s Escape/×
 * button, both wired to `combatStore.close()` — still just sets `open: false` and touches nothing
 * else. This hook never re-opens on its own: the only thing that ever flips `open` back to `true` is
 * a genuine new `projection` (a real frame), so a dismissed, concluded battle stays dismissed through
 * any number of further no-battle reseeds. (`BattleAreaMarker.tsx`'s live click is a SEPARATE reopen
 * path this hook does not own — see that file / this task's report for what "concluded" means there.)
 *
 * ## ⚠⚠ Why the effect depends on `wireView`, not on the projection object (a CORRECTION)
 *
 * Doc 02 §E.2 sketches `const projection = live && wireView ? projectBattle(...) : null` at the
 * hook's top level with `[projection, live]` as the effect's deps. **That is an infinite render
 * loop**, and it is not subtle: `projectBattle` allocates a fresh object every render, so the deps
 * change every render; the effect calls `openCombat`, which `set()`s a brand-new `combatStore`
 * state; `CombatViewport` subscribes to that store wholesale (its own header says why), so it
 * re-renders; the hook re-runs, allocates another projection, and the effect fires again — forever.
 *
 * The projection is therefore computed **inside** the effect, keyed on the three inputs that
 * actually change when a frame lands: `wireView` (a fresh object per `setProjection`, i.e. once per
 * accepted seed), `catalog`, and `live`. Nothing the effect writes appears in its own deps — not
 * even the new `concluded` state, whose setter is read but never listed — so the loop cannot exist,
 * and the reseed-on-every-frame property is *unchanged*, because a new frame is precisely a new
 * `wireView` identity. This is not a `prevRef`: no dep is compared against a previous value, and
 * every run reseeds unconditionally.
 *
 * ## The pair draft
 *
 * Doc 02 §E.2's sketch also calls `useCombatPairDraftStore.getState().clear()` here. That store
 * lives in `hud/combat/` (doc 02 §4.1) and `live/**` may not import `hud/**`
 * (`importBoundary.test.ts`), so the clear cannot happen in this file. `noteCombatReseed()` below
 * bumps the epoch instead, immediately before `openCombat` — B.2 subscribes via
 * {@link useCombatReseedEpoch} and clears there. Same rule, same instant, correct layering. Only
 * called on the `projection` branch, unchanged by the latch fix: nothing reseeds when the hook
 * merely latches, so there is nothing for the epoch to announce.
 */
export function useCombatLifecycle(): boolean {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const catalog = useGameStore((s) => s.catalog)

  // The terminal latch's own memory — see the CORRECTION above. `false` until a battle this hook
  // was showing leaves the stack; cleared the instant a fresh `BattleFrame` arrives.
  const [concluded, setConcluded] = useState(false)

  /**
   * The splash fix's memory (`projection/projectBattle.ts`'s header, "⚠⚠ Splash: the frame does not
   * name every unit that dies"). A unit killed by splash while standing unassigned is named by no
   * skirmish row, so the only way to know it was ever there is to have seen it — `projectBattle`
   * stays pure and this hook, which already runs exactly once per accepted frame, holds the memory.
   *
   * **This is not the `prevRef` the CORRECTION above rules out, and the distinction is the whole
   * reason it is safe.** That warning is about a *dependency* compared against its previous value —
   * the thing that would make the effect conditional and reintroduce the loop. Nothing here is a
   * dep, nothing is compared to decide whether to reseed, and every run still reseeds
   * unconditionally. The ref is written on the way OUT of a run and read on the way IN to the next
   * one; `projectBattle` ignores it outright unless its `battleKey` matches, and re-projecting the
   * same frame twice (React StrictMode's double-invoke) is idempotent, because tombstoning a
   * tombstone re-emits the identical entry.
   */
  const battleUnitsRef = useRef<BattleUnitCarryOver | null>(null)

  useEffect(() => {
    // `wireView.state?.flow` guards `projectBattle` -> `topFrame`, which indexes straight into
    // `view.state.flow.stack` — the same degrade `commandBridge.ts`'s `safeTopFrame` documents. A
    // real projected view always carries it; an incomplete one must read as "no battle" (and
    // therefore never open/latch), never throw inside an effect.
    const projection =
      live && wireView?.state?.flow ? projectBattle(wireView, catalog, battleUnitsRef.current) : null
    if (projection) {
      // Remembered BEFORE the store write, and taken from the projection's own output so the next
      // frame inherits this frame's wrecks along with its living units — see the ref's own comment.
      battleUnitsRef.current = { battleKey: projection.battleKey, units: projection.state.units }
      noteCombatReseed()
      setConcluded(false) // a real frame landing always clears any previous latch
      // `open` is forced here, not projected (doc 01 §A.2): a frame says a battle exists, and the
      // viewport showing it is this hook's decision, not the projection's. The two extra fields
      // `ProjectedCombatState` carries until X.1 lands ride along the spread untouched.
      useCombatStore.getState().openCombat({ ...projection.state, open: true })
      return
    }
    // No `BattleFrame` on the wire right now. If the viewport was never open, there is genuinely
    // nothing to do (the ordinary steady state). If it WAS open, the battle just concluded — LATCH
    // rather than close: leave the store exactly as its last reseed wrote it, and record the
    // conclusion locally so `CombatViewport` can show an honest "this is the final position"
    // indication. `close()` is never called from here any more.
    //
    // The carry-over IS dropped here, though, and it has to be: the store latching its last state
    // is what keeps the final position on screen, but those units belong to a battle that is over.
    // (`battleKey` would refuse them to a different battle anyway — this is the belt to that
    // braces, and it also stops a concluded battle's units being held alive indefinitely.)
    battleUnitsRef.current = null
    if (live && useCombatStore.getState().open) {
      // ⚠ ONE LAST TOMBSTONE PASS BEFORE LATCHING — maintainer: *"on the last skirmish that's
      // resolved, no destroyed unit flips on the side."*
      //
      // Latching "the store exactly as its last reseed wrote it" is right, and it was also the
      // defect: when the FINAL skirmish resolves, the destruction and the battle's conclusion land
      // in the same reduce, so the `BattleFrame` carrying the post-destruction board never exists.
      // The last reseed is therefore the one taken while those units were still standing, and the
      // viewport settles showing them alive.
      //
      // `wireView` is still here — it is the frame that is missing, not the board — so the same
      // rule the projection applies every frame ("seen in this battle before, absent from the whole
      // board now") is applied once more against `wireView.state.units`. See
      // `withConcludedTombstones`. It returns the same object when nothing changed, so the ordinary
      // conclusion (nobody died on the last exchange) writes nothing and re-renders nothing.
      const held = useCombatStore.getState().units
      const settled = wireView ? withConcludedTombstones(held, wireView) : held
      if (settled !== held) useCombatStore.setState({ units: settled })
      setConcluded(true)
    }
  }, [live, wireView, catalog])

  return concluded
}

/**
 * The reseed counter, as a React subscription — the seam B.2's pair draft store clears on (see
 * {@link useCombatLifecycle}'s "the pair draft" note). Also the mid-drag reseed signal doc 02 §E.4
 * describes: a consumer that needs to know a full overwrite just landed watches this rather than
 * diffing `CombatState`.
 */
export function useCombatReseedEpoch(): number {
  return useSyncExternalStore(subscribeCombatReseed, combatReseedEpoch, combatReseedEpoch)
}

/**
 * Whether `unitId` may be picked up right now — the ONE gate `CombatStagingArea.tsx` and
 * `CombatUnitSlots.tsx` (B.4) call, so neither ever names `sc-console/core` (`hud/** → live/**` is
 * the allowed arrow) and neither has to know which mode it is in.
 *
 * **Live**: `combatAcceptsUnitDrag` — a presence check over the server's `legal` set (doc 01 §C.3).
 * **Mock**: `canDragUnit` — `combatModel`'s ported gate table, byte-identical to today, which is
 * what keeps `EXAMPLE_BATTLE` a driveable demo (doc 02 §D.4).
 *
 * Subscribes to the legal cache (`useLiveLegalSeq`) so the affordance tracks a reseed, and to
 * `combatStore` wholesale for the mock branch — `canDragUnit` reads `units`, `staging`,
 * `skirmishes`, `step`, `awaiting`, `viewer`, `attacker` and `defender`, i.e. essentially the whole
 * state, so there is no narrower snapshot to take (the same argument `CombatViewport`'s own header
 * makes for its whole-store subscription). Both hooks run unconditionally, in the same order, every
 * render; only the ANSWER branches.
 */
export function useCombatUnitDraggable(unitId: string): boolean {
  const live = useIsLiveMode()
  const combat = useCombatStore()
  useLiveLegalSeq()
  if (!live) return canDragUnit(combat, unitId)
  return combatAcceptsUnitDrag(unitId)
}

// ── Event card tray (Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2) ─────────────
// APPEND-ONLY section — this hook and its own import above are this milestone's sole addition to
// this file; do not edit a neighbouring hook or reorder an existing import to make room for it.

/** `hud/event/EventCardTray.tsx`'s plain, `sc-console/core`-FREE read (`01-architecture.md` §2.4's
 *  own requirement for a `hud/**`-resident consumer, extended here from `EventCardStaging.tsx` to
 *  this component — see `eventCardPlayStore.ts`'s header CORRECTION for why the component, unlike
 *  this hook, moved out of `live/hud/`). */
export interface EventCardHand {
  /** The M1 projection field `eventCardsInHand` — DISPLAY ONLY (never a legality signal; see that
   *  field's own doc comment in `engine/types.ts`), unconditionally empty outside live mode. */
  cards: readonly CardId[]
  /** The M1 projection field `pendingEventCardResolution` — same DISPLAY-ONLY contract as above.
   *  Unused by M2 (no consumer yet; M4 renders it) but threaded through now so M4 needs no new
   *  hook. */
  pending: CardId | null
  /**
   * Whether Regrouping's `PLAY_EVENT_CARDS` step is open right now — a WIRE-VIEW read
   * (`topFrame`), deliberately never a `legal` read: M2 is "display + selection only," gating no
   * clickability on `legal` at all (that is M3's job, once the classifier exists). This mirrors
   * `promptedCommandTypes`'s own `RegroupingFrame`/`PLAY_EVENT_CARDS` check
   * (`commandsArea.ts:307-311`) for the SAME reason that check gives for `DeclineEventCards`: the
   * step is open for every seat simultaneously, with no roster naming who owes a decision
   * (`hud/build/BuildingModal.tsx`'s own header: *"the Regrouping step that offers this
   * (PLAY_EVENT_CARDS) is open for every player every round whether or not anyone holds a
   * card"*) — so the wire view alone can answer "is the step open," while "does THIS seat have
   * anything to do" is answered honestly by `cards`/`pending` above being empty/null, never by
   * gating `phaseOpen` itself on a per-seat legal read.
   */
  phaseOpen: boolean
}

const EMPTY_EVENT_CARDS_IN_HAND: readonly CardId[] = []
const EMPTY_EVENT_CARD_HAND: EventCardHand = {
  cards: EMPTY_EVENT_CARDS_IN_HAND,
  pending: null,
  phaseOpen: false,
}

export function useEventCardHand(): EventCardHand {
  const live = useIsLiveMode()
  const cards = useGameStore((s) => s.localPlayer.eventCardsInHand ?? EMPTY_EVENT_CARDS_IN_HAND)
  const pending = useGameStore((s) => s.localPlayer.pendingEventCardResolution ?? null)
  const wireView = useLiveStore((s) => s.wireView)
  if (!live) return EMPTY_EVENT_CARD_HAND
  const top = wireView ? topFrame(wireView) : undefined
  const phaseOpen = top !== undefined && top['@kind'] === 'RegroupingFrame' && top.step === 'PLAY_EVENT_CARDS'
  return { cards, pending, phaseOpen }
}

// ── Event card options row (Iteration 11, M3, doc `.../iteration11/04-milestones.md` §2 M3) ──
// APPEND-ONLY section — this hook and its own import block above are M3's sole addition to this
// file; do not edit a neighbouring hook or reorder an existing import to make room for it.

/** `live/hud/EventCardOptionsRow.tsx`'s whole input. Unlike `useEventCardHand` (which feeds a
 *  `hud/**` component and is therefore `sc-console/core`-FREE by necessity), this shape carries
 *  real `Command`s: its consumer lives in `src/live/hud/`, where importing `sc-console/core` is
 *  legal — the same reason `CommandsArea.tsx` may (`01-architecture.md` §2.1/§8). */
export interface EventCardPlayOptions {
  /** Whether the options row renders at all: live mode, the step open, a card selected, and that
   *  card still in this seat's hand (or the pending drawn card). */
  visible: boolean
  /** The plan for the selected card — `null` exactly when `visible` is `false`. */
  plan: EventCardPlayPlan | null
}

const EMPTY_EVENT_CARD_PLAY_OPTIONS: EventCardPlayOptions = { visible: false, plan: null }

/**
 * The R4a/R4b plan for whichever card the tray currently has selected.
 *
 * All the deciding lives in the pure `eventCardPlay.ts`; this hook only supplies its four inputs
 * and the re-render trigger. Two of those inputs deserve a note:
 *
 *  - **which `@type` to classify against.** While the engine has parked a drawn card at
 *    `DrawnForImmediateExecution(me)`, the ONLY legal continuation is `ResolveDrawnEventCard`
 *    naming that exact card (`EventCardLocation.java:33-42`), and an ordinary `PlayEventCard` is
 *    refused outright (`Rejection.RecursiveEventCardResolutionMustBeResolvedFirst`). So a
 *    selection ON the pending card classifies as `ResolveDrawnEventCard` and everything else as
 *    `PlayEventCard`. **This is not a client-side pre-empt of that rejection**: nothing here
 *    blocks a submit or hides a command — the classifier still asks `legal`, and if `legal` offers
 *    nothing the row says so in the server's own terms.
 *  - **the selection must still be real.** A card that has left the hand (played, or the round
 *    moved on) leaves a stale `selectedCardId` behind for one re-seed; the row hides rather than
 *    reporting "not on offer" about a card that is no longer even displayed.
 */
export function useEventCardPlayOptions(): EventCardPlayOptions {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const { cards, pending, phaseOpen } = useEventCardHand()
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  if (!live || !legal || !phaseOpen || selectedCardId === null) return EMPTY_EVENT_CARD_PLAY_OPTIONS
  const isPending = pending !== null && pending === selectedCardId
  if (!isPending && !cards.includes(selectedCardId)) return EMPTY_EVENT_CARD_PLAY_OPTIONS
  const card = wireEventCardId(selectedCardId)
  if (card === undefined) return EMPTY_EVENT_CARD_PLAY_OPTIONS
  const labelCtx = liveLabelCtx()
  const plan = eventCardPlayPlan({
    legal,
    card,
    type: isPending ? 'ResolveDrawnEventCard' : 'PlayEventCard',
    def: labelCtx.catalog?.eventCardDef(card),
    labelCtx,
  })
  return { visible: true, plan }
}

// ── Event card unit gifts (Iteration 11, M7 — doc ─────────────────────────────────────────────
//    `.../iteration11/03-resolution-kinds/01-gainUnits.md`) ──────────────────────────────────────
// APPEND-ONLY section — these two hooks and their own imports below are this milestone's sole
// addition to this file; no neighbouring hook is edited and no existing import is reordered.

import { usePlacementStore } from '../state/placementStore'
import { grantedUnitOffers, NO_GRANTED_UNIT_OFFERS } from './grantedUnits'
import type { GrantedUnitOffer } from './grantedUnits'
import { grantedUnitOptionIndexesFromLegal } from './commandBridge'
import { grantedUnitDropId, liveAcceptsGrantedUnitDrop } from './liveGestures'
// `useEventCardPlayStore` is deliberately NOT re-imported here: M3's own import block near the top
// of this file already brings it in. Both milestones read the tray's selection — which is exactly
// why that store has one home — so the M3↔M7 merge deduped this line and kept M3's, untouched.

/**
 * `hud/event/EventCardStaging.tsx`'s plain, `sc-console/core`-FREE read — the same
 * `hud/** → live/**` edge `useEventCardHand`/`useTechnologiesOnOffer` already use, and the reason
 * that component can live in `hud/**` (where `StagingTile`'s `<Canvas>` is reachable) while the
 * legal set and the catalog stay behind this boundary (`01-architecture.md` §2.4/§8).
 *
 * **The gate is a presence check over `legal`, never a frame field** (`SetupStaging`'s own
 * discipline, one command over): a tile exists for exactly those printed options
 * `grantedUnitOptionIndexesFromLegal` reports right now, for the card the tray has selected. No
 * selection, or no offer, ⇒ an empty list ⇒ the staging area renders nothing. So a re-seed that
 * withdraws an offer removes its tile in the same frame the map stops accepting its drop.
 *
 * Subscribes to the legal ARRAY rather than to `legalSeq` — unlike the boolean affordances above,
 * which recompute from `getState()` on a bare seq bump, this one derives a value that must be
 * memoized (it calls `core`'s `resolutionModelsFor`), so its dependency has to be the thing it
 * actually reads. `legal`'s identity changes exactly when `setLegal` runs, i.e. on the same
 * refreshes `legalSeq` marks.
 */
export function useGrantedUnitOffers(): readonly GrantedUnitOffer[] {
  const live = useIsLiveMode()
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const legal = useLiveStore((s) => s.legal)
  const wireView = useLiveStore((s) => s.wireView)
  const catalog = getLiveSession()?.catalog
  return useMemo(() => {
    if (!live || selectedCardId === null || !legal) return NO_GRANTED_UNIT_OFFERS
    const optionIndexes = grantedUnitOptionIndexesFromLegal(legal, selectedCardId)
    if (optionIndexes.length === 0) return NO_GRANTED_UNIT_OFFERS
    return grantedUnitOffers(selectedCardId, optionIndexes, catalog, wireView ?? undefined)
  }, [live, selectedCardId, legal, wireView, catalog])
}

/**
 * Whether this planet area should ring-highlight during an in-progress granted-unit drag — the
 * fifth sibling of `useBuildDropHighlight`/`useUnitDropHighlight`/`useSetupBaseDropHighlight`/
 * `useSetupUnitDropHighlight`, and legal-driven in exactly the same way: the whole answer is
 * `liveAcceptsGrantedUnitDrop`'s presence check over the cached `legal` set. No capacity or
 * ownership rule is restated anywhere in it.
 *
 * Keyed off `placementStore.drag` (the shared in-flight placement descriptor
 * `hud/event/EventCardStaging.tsx` writes at drag-start), so it lights up the moment the tile is
 * picked up and goes dark on release — and recomputes on a legal-cache refresh mid-drag, so an
 * offer withdrawn under the player's hand stops highlighting rather than promising a drop the map
 * would then refuse.
 *
 * `false` unconditionally when no `'grantedUnit'` drag is running, which in mock mode is always
 * (the staging area renders nothing there — `useGrantedUnitOffers` is empty outside live mode), so
 * `AreaMarkers.tsx` keeps rendering byte-identically to before this hook existed.
 */
export function useGrantedUnitDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = usePlacementStore((s) => s.drag)
  useLiveLegalSeq()
  if (drag?.kind !== 'grantedUnit') return false
  return liveAcceptsGrantedUnitDrop(grantedUnitDropId(drag.cardId, drag.optionIndex), uiPlanetId, areaIndex)
}

// ── Event card targeting (Iteration 12, M1 — doc `.../iteration12/02-architecture.md` §4) ──────
// APPEND-ONLY section — this hook and its own import below are M1's sole addition to this file; no
// neighbouring hook is edited and no existing import is reordered.

import { eventCardPlanUsesAnotherSurface, eventCardPlanWantsTheBoard } from './eventCardPlay'

/**
 * Whether the selected card's own plan puts the board in play — the ONE bit `hud/event/
 * EventCardTray.tsx` needs in order to get the cards out of the way (R2: *"When clicking that event
 * card I want the event cards to be hidden and then have a free view on the map"*).
 *
 * **Deliberately a boolean and not the plan.** `EventCardTray.tsx` lives in `src/hud/`, and
 * `src/hud/**` may never import `sc-console/core` — enforced mechanically by
 * `src/live/importBoundary.test.ts`. `EventCardPlayPlan` references `Command`, a core type, so the
 * tray structurally cannot consume the plan to make this decision. The resolution is the pattern
 * this repo already uses twice for exactly this problem (`useEventCardHand`, `useGrantedUnitOffers`):
 * a hook here returning a plain, core-free value. **Any milestone that finds itself wanting to hand
 * a `Command`, an `EventCardPlayPlan` or an `EventCardResolution` into `src/hud/**` has taken a
 * wrong turn — add a core-free hook instead** (hazard H3).
 *
 * Built on `useEventCardPlayOptions` rather than on a second derivation, so the bit the tray hides
 * itself for and the plan the options row renders can never disagree about the same card.
 *
 * `false` unconditionally while `WIRED_TARGET_KINDS` is empty (M1) and `false` unconditionally
 * outside live mode, so the tray renders byte-identically to before this hook existed.
 */
export function useSelectedEventCardWantsTheBoard(): boolean {
  const { visible, plan } = useEventCardPlayOptions()
  if (!visible || plan === null) return false
  return eventCardPlanWantsTheBoard(plan)
}

/**
 * [Defect fix, live play] The core-free sibling of the hook above, for the one bit `EventCardTray`
 * needs in order to stop drawing the selected card ENLARGED once acting on it happens somewhere
 * else — the board, the Build overlay, or the staging panel. See
 * `eventCardPlay.eventCardPlanUsesAnotherSurface` for why this is a second predicate rather than a
 * widening of `wantsTheBoard`, and why `confirm`/`pick` are deliberately excluded.
 *
 * Built on the SAME `useEventCardPlayOptions` as its sibling, so the enlarge, the tray's hide and
 * the options row can never disagree about the same card's plan.
 */
export function useSelectedEventCardUsesAnotherSurface(): boolean {
  const { visible, plan } = useEventCardPlayOptions()
  if (!visible || plan === null) return false
  return eventCardPlanUsesAnotherSurface(plan)
}

// ── Event card area targeting (Iteration 12, M2 — doc `.../iteration12/02-architecture.md` §2.1)
// APPEND-ONLY section — this hook and its own import below are M2's sole addition to this file; no
// neighbouring hook is edited and no existing import is reordered.

import { eventCardAcceptsAreaClick } from './eventCardTargeting'

/**
 * Whether this planet area should ring-highlight because the selected event card currently offers
 * it as a target (Refinery Bombardement, Rich Vein). Drives `AreaMarkers.tsx`'s existing `highlight`
 * disjunct with the SAME presence check (`eventCardAcceptsAreaClick`) `liveGestures
 * .handleEventCardAreaClick` uses to decide whether to accept the click — the hookup guide §5.2
 * one-function property, so the ring can never promise a destination the click then refuses.
 *
 * Subscribes to `useLiveLegalSeq()` (every sibling highlight hook in this file's own re-render
 * trigger for a legal-cache refresh) AND to the tray's `selectedCardId` directly — unlike a drag
 * highlight, which only matters while a drag is in flight and is keyed off the drag store, this one
 * answers for a SELECTED card with no drag at all, so a plain `legalSeq` bump (which does not fire
 * on a bare selection change) is not enough on its own to catch "the player picked a different
 * card." `eventCardAcceptsAreaClick` itself reads both `legal` and the selection synchronously
 * (hazard H7) — this hook only supplies the re-render triggers, never a cached answer.
 *
 * `false` unconditionally outside live mode and whenever `'area'` is not the active target kind, so
 * the board renders byte-identically to before this milestone for every other selection.
 */
export function useEventCardAreaTargetHighlight(uiPlanetId: string, areaIndex: number): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  return eventCardAcceptsAreaClick(uiPlanetId, areaIndex)
}

// ── Event card route targeting (Iteration 12, M3 — the card the maintainer actually reported;
//    doc `.../iteration12/02-architecture.md` §2.1) ────────────────────────────────────────────
// APPEND-ONLY section — this hook and its own import below are M3's sole addition to this file; no
// neighbouring hook is edited (in particular the M2 section directly above) and no existing import
// is reordered.

import { eventCardAcceptsRouteClick } from './eventCardTargeting'

/**
 * Whether this route snappoint should ring-highlight because the selected event card currently
 * offers it as a target (Stellar Maelstrom). Drives `RouteMarkers.tsx`'s `RouteSnapRing` highlight
 * with the SAME presence check (`eventCardAcceptsRouteClick`) `liveGestures.handleEventCardRouteClick`
 * uses to decide whether to accept the click — the hookup guide §5.2 one-function property, exactly
 * mirroring `useEventCardAreaTargetHighlight` (directly above) for routes instead of areas.
 *
 * Subscribes to `useLiveLegalSeq()` and to the tray's `selectedCardId` directly, for the same
 * reason that hook does: a bare selection change (no drag, no legal-cache bump) must still
 * re-render this ring. `eventCardAcceptsRouteClick` itself reads both `legal` and the selection
 * synchronously (hazard H7) — this hook only supplies the re-render triggers, never a cached
 * answer.
 *
 * `uiRouteId` is a route snappoint's own id (`RouteSnap.id`) — never derived from it, per this
 * file's standing ids convention. `false` unconditionally outside live mode and whenever `'route'`
 * is not the active target kind, so the board renders byte-identically to before this milestone
 * for every other selection.
 */
export function useEventCardRouteTargetHighlight(uiRouteId: string): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  return eventCardAcceptsRouteClick(uiRouteId)
}

// ── Opponents' play-area picker (Iteration 12, M5, R-A — doc
//    `.../iteration12/03-new-surfaces.md` §1) ────────────────────────────────────────────────────
// APPEND-ONLY section — this hook, its own types and its own import below are M5's sole addition
// to this file; no neighbouring hook is edited (in particular the M2/M3 sections directly above)
// and no existing import is reordered or widened.

import type { PlayerId } from '../engine/types'
import { activeEventCardTargets, eventCardAcceptsInPlayCard } from './eventCardTargeting'

/** One opponent's row in `OpponentPlayAreaPicker.tsx`: their name, and every card THIS PLAYER'S
 *  own `PlayerSummary.eventCardsInPlay` carries, each paired with whether `legal` is offering it
 *  as a target for the card currently selected in the tray. */
export interface OpponentEventCardBlock {
  playerId: PlayerId
  name: string
  cards: { id: CardId; enabled: boolean }[]
}

/** The stable "nothing to show" sentinel — a module-level `const`, never a fresh `[]` per call, so
 *  a consumer that reads this hook's identity (e.g. in an effect dependency) never sees a "new
 *  array" on every render while there is genuinely nothing to render. The exact discipline
 *  `hud/event/CommonPlayArea.tsx`'s own `EMPTY_COMMON_PLAY_CARDS` documents and this file's own
 *  `EMPTY_EVENT_CARDS_IN_HAND` above already follows. */
const EMPTY_OPPONENT_EVENT_CARD_TARGETS: readonly OpponentEventCardBlock[] = []

/**
 * `hud/event/OpponentPlayAreaPicker.tsx`'s whole input (`07-implementation-seams.md` §6) — plain
 * strings/`CardId`s/booleans only, never a `Command` or an `EventCardResolution`. That component
 * lives in `hud/**`, which may never import `sc-console/core` (`importBoundary.test.ts`), so this
 * is the core-free hook that lets it exist at all — the same resolution `useEventCardHand`/
 * `useGrantedUnitOffers`/`useSelectedEventCardWantsTheBoard` already use for the same problem
 * (hazard H3).
 *
 * **Gated on `targetKind === 'inPlayCard'`, not on "does any opponent have a card in play."** An
 * opponent's `InPlayArea` cards (played technologies, "keep in play area" designs) sit on the
 * table for the REST OF THE GAME, entirely unrelated to whatever the tray currently has selected —
 * showing this picker whenever one exists would occupy the board's centre for every card, which is
 * hazard H2's two-surfaces defect in its display form. So the empty sentinel is returned unless the
 * CURRENTLY selected card's plan is actually `{kind:'target', targetKind:'inPlayCard'}` — read
 * through `activeEventCardTargets()`, the SAME synchronous read layer `eventCardAcceptsAreaClick`/
 * `eventCardAcceptsRouteClick`'s sibling hooks above key off, so this can never disagree with
 * whether the tray itself thinks the board is the input surface
 * (`useSelectedEventCardWantsTheBoard`).
 *
 * **Every one of that player's `eventCardsInPlay` renders, not just the legal ones** (R-A: *"show
 * all of the opponents in play area event cards"*) — `enabled` is `eventCardAcceptsInPlayCard`'s
 * own presence check, so the component can dim the non-targets rather than omitting them (honest
 * degradation, `EventCardTray.tsx`'s own discipline for the pending-card case). A player with an
 * empty `eventCardsInPlay` is dropped from the result entirely — an empty heading with nothing
 * under it would be noise, the same argument `CommonPlayArea.tsx`'s empty gate makes one level up.
 *
 * No `useMemo`: every sibling hook in this file's M2/M3 sections above recomputes its (cheaper,
 * boolean) answer directly off `getState()` on every render rather than memoizing, specifically so
 * a withdrawn offer goes dark in the SAME frame `legal` changes (hazard H7 — a memoized array is a
 * cached target list by another name). The player roster is small and this runs only while a
 * `target`/`inPlayCard` session is open, so the extra allocation is not worth risking a stale array
 * behind a wrong dependency list.
 */
export function useOpponentEventCardTargets(): readonly OpponentEventCardBlock[] {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)

  const active = activeEventCardTargets()
  if (!active || active.targetKind !== 'inPlayCard') return EMPTY_OPPONENT_EVENT_CARD_TARGETS

  const blocks: OpponentEventCardBlock[] = []
  for (const p of players) {
    if (p.id === localPlayerId) continue
    const cards = p.eventCardsInPlay ?? []
    if (cards.length === 0) continue
    blocks.push({
      playerId: p.id,
      name: p.name,
      cards: cards.map((id) => ({ id, enabled: eventCardAcceptsInPlayCard(id) })),
    })
  }
  return blocks.length === 0 ? EMPTY_OPPONENT_EVENT_CARD_TARGETS : blocks
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Hand-limit discard (Regrouping Step 9) — its own APPEND-ONLY section, per this file's standing
// rule. Own imports below; no neighbouring hook is edited and no existing import is reordered.
//
// TWO hooks over ONE state, on purpose. Both call the same `liveHandDiscardState()`, so the hand's
// marking and the button's counts are literally the same numbers (hookup guide §5.2, and
// `handDiscard.ts`'s own header on why this module is that rule's sixth instance). They differ only
// in SHAPE: `useHandDiscardSelection` returns a `sc-console/core`-free value because its consumer
// lives in `hud/**`, which may never import `core` (§4.1); `useHandDiscardRow` may speak whatever it
// likes, since its consumer is `live/hud/CommandsArea.tsx`, already inside the boundary.
// ══════════════════════════════════════════════════════════════════════════════════════════════

// `CardId` (the TYPE) is already imported far above by an earlier section; only the branding
// constructor is new here — the numbers coming back out of the pure module are plain `number`s
// (see `handDiscard.ts`'s header on why no id conversion is involved, only re-branding).
import { cardId, leadershipCardKey } from '../engine/types'
import { useHandDiscardStore } from './hud/handDiscardStore'
import { liveHandDiscardState } from './liveGestures'
import { handDiscardLabel } from './handDiscard'

/** The `hud/**`-facing shape: no `Command`, no wire type, nothing from `sc-console/core`. */
export interface HandDiscardSelection {
  /** Whether a click on a hand card means "pick for discard" right now. `false` in mock mode. */
  active: boolean
  /** The picked cards, already pruned to the cards actually in hand — mark exactly these. */
  selected: ReadonlySet<CardId>
}

const NO_HAND_DISCARD: HandDiscardSelection = { active: false, selected: new Set<CardId>() }

/**
 * `hud/bottom/CardHand.tsx`'s read — the permitted `hud/** → live/**` edge (§4.2), the same one
 * `useEventCardHand`/`useTechnologiesOnOffer` already use.
 *
 * Subscribes to `legal`/`wireView` (the offer, and the hand it is measured against) and to the
 * store's `selected` — the three inputs `liveHandDiscardState` actually reads — rather than to
 * `useLiveLegalSeq()`, because this hook derives a VALUE that must change identity when its inputs
 * do, not merely a boolean recomputed off `getState()`. Same reasoning `useEventCardStagingTiles`
 * gives for subscribing to the legal array itself.
 *
 * The returned `Set` is rebuilt only when one of those three changes; `NO_HAND_DISCARD` is one
 * shared constant so the overwhelmingly common inactive case is referentially stable and the hand
 * does not re-render on every unrelated re-seed.
 */
export function useHandDiscardSelection(): HandDiscardSelection {
  const live = useIsLiveMode()
  useLiveStore((s) => s.legal)
  useLiveStore((s) => s.wireView)
  useHandDiscardStore((s) => s.selected)
  if (!live) return NO_HAND_DISCARD
  const { active, selected } = liveHandDiscardState()
  if (!active) return NO_HAND_DISCARD
  return { active: true, selected: new Set(selected.map((id) => cardId(id))) }
}

/** The Commands-bar row's read. `visible` is the row's own mount gate — see `useHandDiscardRow`. */
export interface HandDiscardRow {
  /** Whether the row renders at all. `false` ⇒ no discard is owed by this seat right now. */
  visible: boolean
  /** The finished button text, from the pure `handDiscardLabel` — never assembled in the component. */
  label: string
  /** Whether pressing it would submit — i.e. exactly `requiredCount` cards are picked. */
  canSubmit: boolean
}

const NO_HAND_DISCARD_ROW: HandDiscardRow = { visible: false, label: '', canSubmit: false }

/**
 * `live/hud/CommandsArea.tsx`'s read for the gesture-owned `DiscardHandCardsRow` — the THIRD row of
 * that kind, after `StartingForcesConfirmRow` (Iteration 7) and `EventCardOptionsRow` (Iteration
 * 11), and sourced the same way both of those are: from its own pure module, never from
 * `commandsAreaEntries`/`legal`. `DiscardCombatCards` stays in `commandsArea.ts`'s
 * `EXCLUDED_COMMAND_TYPES` with a reason string naming this row, exactly as its two predecessors'
 * command types do — a flat `legal` entry there would mean "submit the server's canonical card set
 * verbatim as a plain button", which is precisely the thing this hookup exists to replace.
 */
export function useHandDiscardRow(): HandDiscardRow {
  const live = useIsLiveMode()
  useLiveStore((s) => s.legal)
  useLiveStore((s) => s.wireView)
  useHandDiscardStore((s) => s.selected)
  if (!live) return NO_HAND_DISCARD_ROW
  const { active, selectedCount, requiredCount, command } = liveHandDiscardState()
  if (!active) return NO_HAND_DISCARD_ROW
  return {
    visible: true,
    label: handDiscardLabel(selectedCount, requiredCount),
    canSubmit: command !== null,
  }
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Setup — the staging area's "waiting for another player" veil. Its own APPEND-ONLY section, per
// this file's standing rule; own import below, no neighbouring hook edited.
// ══════════════════════════════════════════════════════════════════════════════════════════════

import { setupAwaitingOtherPlayer, setupConsoleOnlyNotice } from './setupTurn'

/**
 * Whether the Setup staging area should veil itself because this seat cannot act right now — the
 * `sc-console/core`-free boolean `hud/setup/SetupStaging.tsx` consumes over the permitted
 * `hud/** → live/**` edge, exactly as `useHasLegalZAxisRoute` (its nearest sibling, and the same
 * decision-D1 turn signal one command narrower) already does.
 *
 * All of the judgement is in the pure `./setupTurn.ts` — read its header for why this is a `legal`
 * presence check and not a turn-cursor read, and for the two fail-open cases. This hook only
 * supplies the two inputs and the mock-mode gate.
 *
 * `false` in mock mode and whenever the top frame is not a `SetupFrame`, so the staging area
 * renders byte-identically to before this hook existed in both cases.
 *
 * Subscribes to `legal` (the array itself, not `useLiveLegalSeq()`) because the answer changes
 * exactly when the legal set is replaced — the same dependency choice `useEventCardStagingTiles`
 * documents for a value-returning hook.
 */
export function useSetupAwaitingOtherPlayer(): boolean {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  if (!live || !wireView) return false
  const info = setupFrameInfo(wireView)
  if (!info) return false
  return setupAwaitingOtherPlayer(info.step, legal)
}

/**
 * The veil's copy when the thing blocking this seat is a console-only Setup command it is being
 * OFFERED — `null` whenever the ordinary "Waiting for other player…" reading is the honest one.
 * All of the judgement is in `./setupTurn.ts`'s `setupConsoleOnlyNotice`; this hook only supplies
 * the two inputs and the mock-mode gate, exactly as its sibling above does.
 */
export function useSetupConsoleOnlyNotice(): string | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  if (!live || !wireView) return null
  const info = setupFrameInfo(wireView)
  if (!info) return null
  return setupConsoleOnlyNotice(info.step, legal)
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// ── Combat step 2: the card-bearing start-of-battle abilities ─────────────────────────────────
// APPEND-ONLY section — this hook and its own imports below are this task's sole addition to this
// file; no neighbouring hook is edited and no existing import is reordered.
// ══════════════════════════════════════════════════════════════════════════════════════════════

import { combatStartOfBattleAbilities } from './liveGestures'
import type { StartOfBattleAbilityCard } from './startOfBattleAbilities'

/**
 * The tiles the combat viewport's step-2 card surface should render right now — a plain,
 * `sc-console/core`-FREE list over the permitted `hud/** → live/**` edge, exactly as
 * `useEventCardHand`/`useSetupAwaitingOtherPlayer` already are.
 *
 * **A presence check over `legal`, never a frame field** — `useGrantedUnitOffers`'s own rule, and
 * the same reason: a tile exists for exactly those commands the server is offering right now, so a
 * reseed that withdraws an offer removes its tile in the same frame the Confirm button stops being
 * able to submit it. Empty in mock mode, for a spectator, off step 2, and when it is the other
 * side's turn — see `combatStartOfBattleOffers`'s own header for why those are one answer.
 *
 * Subscribes to the legal ARRAY rather than to `useLiveLegalSeq()`: like `useGrantedUnitOffers`
 * this derives a VALUE (it labels each offer through `sc-console/core`) rather than recomputing a
 * boolean from `getState()`, so its dependency has to be the thing it actually reads. It also
 * subscribes to `combatStore` for the spectator gate, which changes only on a reseed.
 */
export function useStartOfBattleAbilities(): readonly StartOfBattleAbilityCard[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const combat = useCombatStore()
  // Both `legal` and `combat` are read through subscriptions above purely for the re-render
  // trigger; the ANSWER comes from the one function both this hook and the submit path call, so
  // the tiles on screen and the command Confirm sends can never be derived two different ways.
  void legal
  void combat
  if (!live) return EMPTY_START_OF_BATTLE_ABILITIES
  return combatStartOfBattleAbilities()
}

const EMPTY_START_OF_BATTLE_ABILITIES: readonly StartOfBattleAbilityCard[] = []

// ══════════════════════════════════════════════════════════════════════════════════════════════
// ── The event-card staging area's own "is it open?" — issue #53 ───────────────────────────────
// APPEND-ONLY section — these two hooks and their own imports below are this fix's sole addition
// to this file; no neighbouring hook is edited and no existing import is reordered.
// ══════════════════════════════════════════════════════════════════════════════════════════════

import { eventCardTransportGainInfo } from './liveGestures'
import type { EventCardTransportGainInfo } from './liveGestures'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'

/**
 * The transport-gift session for the selected event card, or `null` — the `useGrantedUnitOffers`
 * sibling for the OTHER thing `hud/event/EventCardStaging.tsx` can stage (`GainTransportsChoice`:
 * Invasion Preparation's transport branch, and Emergency Rerouting's "gain" branch once that branch
 * has been chosen).
 *
 * Lived as a private hook inside `EventCardStaging.tsx` until this fix, for a scope reason its own
 * comment records ("`live/liveReact.ts` is not a file this milestone owns"). It is here now because
 * a SECOND surface has to ask the same question — see {@link useEventCardStagingOpen}.
 *
 * Subscribes to every fact that can change the answer, then reads it SYNCHRONOUSLY through
 * `live/liveGestures.ts`'s `eventCardTransportGainInfo()` (hazard H7 — never cache the session
 * itself in React state).
 */
export function useEventCardTransportGainInfo(): EventCardTransportGainInfo | null {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  return eventCardTransportGainInfo()
}

/**
 * Whether the event-card staging panel is on screen right now — the exact condition
 * `hud/event/EventCardStaging.tsx` self-gates on, and the one fact three surfaces have to agree
 * about:
 *
 *  - the panel itself, deciding whether to render;
 *  - `hud/event/EventCardTray.tsx`, which hides the card row so the panel is not drawn over it;
 *  - `live/hud/CommandsArea.tsx`, which hides the event-card options row because once the panel is
 *    up, the INPUT SURFACE is that panel — the player drags a tile out of it onto the map.
 *
 * **Issue #53** is what happens when they disagree. The other two asked
 * `useGrantedUnitOffers().length > 0` — the UNIT half of the gate — while the panel itself also
 * opens for a transport gift. So Emergency Rerouting's "gain a transport" branch opened the staging
 * area with the branch buttons and Cancel still sitting in the button area beneath it: *"the
 * buttonarea should not be shown."* Both halves live here now, so a surface reading this hook
 * cannot be right about one kind of gift and wrong about the other.
 *
 * `false` unconditionally in mock mode, where both underlying hooks are empty by construction.
 */
export function useEventCardStagingOpen(): boolean {
  const offers = useGrantedUnitOffers()
  const transport = useEventCardTransportGainInfo()
  return offers.length > 0 || transport !== null
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Special Research order — the purchased card picked face up (sc-boardgame/ui-browser#90). Own
// APPEND-ONLY section.
// ══════════════════════════════════════════════════════════════════════════════════════════════

import { labelCommand } from 'sc-console/core'
import { liveSpecialResearchChoice } from './liveGestures'
import { specialResearchConfirmCommand } from './specialResearch'
import { useSpecialResearchPickStore } from './hud/specialResearchPickStore'

/** The purchased cards `hud/research/ResearchCardPicker.tsx` shows, each with whether it is the
 *  current pick — `null` while no `TECH_CARD_TO_HAND` is offered. Core-free, for `hud/**`. */
export function useSpecialResearchCards(): { id: CardId; picked: boolean }[] | null {
  useIsLiveMode()
  useLiveStore((s) => s.legal)
  const picked = useSpecialResearchPickStore((s) => s.picked)
  const choice = liveSpecialResearchChoice()
  if (!choice) return null
  return choice.cards.map((c) => ({ id: cardId(c.card), picked: c.card === picked }))
}

export interface SpecialResearchRow {
  visible: boolean
  /** Confirm's label: the picked card's own command label, or a prompt to pick one. */
  confirmLabel: string
  canConfirm: boolean
  canDecline: boolean
}

const NO_SPECIAL_RESEARCH_ROW: SpecialResearchRow = {
  visible: false,
  confirmLabel: '',
  canConfirm: false,
  canDecline: false,
}

/** The Commands bar's Confirm/Decline row for the same pick. */
export function useSpecialResearchRow(): SpecialResearchRow {
  useIsLiveMode()
  useLiveStore((s) => s.legal)
  const picked = useSpecialResearchPickStore((s) => s.picked)
  const choice = liveSpecialResearchChoice()
  if (!choice) return NO_SPECIAL_RESEARCH_ROW
  const command = specialResearchConfirmCommand(choice, picked)
  return {
    visible: true,
    confirmLabel: command ? labelCommand(command, liveLabelCtx()) : 'pick a card to take to hand',
    canConfirm: command !== null,
    canDecline: choice.drawEventCard !== null,
  }
}

// ── In-play card panels: a Leadership card's held units in flight ─────────────────────────────
// APPEND-ONLY section. The area ring highlight for a `'heldUnits'` placement drag — the same
// presence check `AreaMarkers`' `accepts` runs, so a lit area and an accepting area are one set.
import { liveAcceptsHeldUnitsDrop } from './liveGestures'

export function useHeldUnitsDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = usePlacementStore((s) => s.drag)
  useLiveLegalSeq()
  if (drag?.kind !== 'heldUnits') return false
  return liveAcceptsHeldUnitsDrop(drag.cardKey, uiPlanetId, areaIndex)
}

// ── Leadership-card resolutions composed on the board (Storage Facilities, Emperor Arcturus I) ──
import {
  arcturusOptions,
  offeredResolutionChoices,
  regroupingTokenChoice,
  type ArcturusOptions,
  type OfferedResolutionChoice,
} from './leadershipResolution'

const NO_ARCTURUS_OPTIONS: ArcturusOptions = { planets: [], seats: [], firstPlayer: null }

/** What Emperor Arcturus I's in-card editor offers (`leadershipResolution.ts`'s `arcturusOptions`):
 *  the reachable planets from the session catalog, and the seats. Empty in mock mode. */
export function useArcturusOptions(): ArcturusOptions {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  return useMemo(
    () =>
      live && wireView
        ? arcturusOptions(wireView, getLiveSession()?.catalog?.raw.planets)
        : NO_ARCTURUS_OPTIONS,
    [live, wireView],
  )
}

const NO_OFFERED_CHOICES: ReadonlyMap<string, OfferedResolutionChoice[]> = new Map()

/** Per Leadership card key, the targets `legal` offers for it (Teeming Spawn's and Subtle
 *  Influence's planet, The Swarm Flies' transports) — the picker's in-card target list. Cards
 *  committed bare or composed on the card have no entry. Empty in mock mode. */
export function useLeadershipOfferedChoices(): ReadonlyMap<string, OfferedResolutionChoice[]> {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => {
    if (!live || !legal) return NO_OFFERED_CHOICES
    const planetNames = new Map(
      (getLiveSession()?.catalog?.raw.planets ?? []).map((p) => [p.id, p.printedName] as const),
    )
    const result = new Map<string, OfferedResolutionChoice[]>()
    for (const c of legal) {
      if (c['@type'] !== 'ChooseLeadershipCard') continue
      const key = leadershipCardKey(c.card)
      if (result.has(key)) continue
      const choices = offeredResolutionChoices(legal, c.card, planetNames)
      if (choices) result.set(key, choices)
    }
    return result
  }, [live, legal])
}

/** The token cap of Storage Facilities' open Regrouping grant for this seat, or `null` when
 *  `legal` offers none — the Commands bar's token-split row shows exactly while this is non-null. */
export function useRegroupingTokenCap(): number | null {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live) return null
  return regroupingTokenChoice(legal)?.cap ?? null
}

// ── Heroes: the hero staging tile ──────────────────────────────────────────────────────────────
// APPEND-ONLY section. The tile's content (`heroPlacement.ts`, a presence check over `legal`) and
// the area ring highlight while it is in flight — the same check `AreaMarkers`' `accepts` runs, so
// a lit area and an accepting area are one set.
import { liveAcceptsHeroDrop } from './liveGestures'
import { heroPlacementOffer } from './heroPlacement'
import type { HeroPlacementOffer } from './heroPlacement'

export function useHeroPlacementOffer(): HeroPlacementOffer | null {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const wireView = useLiveStore((s) => s.wireView)
  const catalog = getLiveSession()?.catalog
  return useMemo(() => {
    if (!live || !legal) return null
    return heroPlacementOffer(legal, catalog, wireView ?? undefined)
  }, [live, legal, wireView, catalog])
}

export function useHeroDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = usePlacementStore((s) => s.drag)
  useLiveLegalSeq()
  if (drag?.kind !== 'hero') return false
  return liveAcceptsHeroDrop(uiPlanetId, areaIndex)
}

// ── Brood War installation tokens: `PlaceInstallation` (sc-boardgame/ui-browser#100) ──────────
// APPEND-ONLY section. The staging tile's gate, and the area ring highlight for an owed
// installation. The highlight is NOT drag-gated — like the Event-card transport gift's route
// highlight, it lights the instant the placement is owed, so the player sees where the token may go
// before grabbing it, and can simply TAP a lit area instead of dragging (`AreaMarkers`' click path).
// One presence check behind both the ring and `accepts`, so a lit area and an accepting area are one
// set.
import { liveAcceptsInstallationDrop, liveInstallationPlacement } from './liveGestures'
import type { LiveInstallationPlacement } from './liveGestures'

/** The installation placement the viewer owes, or `null` — recomputed on every legal refresh and
 *  every re-seed (the token's type is read off the frame). */
export function useInstallationPlacement(): LiveInstallationPlacement | null {
  useIsLiveMode()
  useLiveLegalSeq()
  useLiveStore((s) => s.wireView)
  return liveInstallationPlacement()
}

export function useInstallationDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const placement = useInstallationPlacement()
  if (!placement) return false
  return liveAcceptsInstallationDrop(uiPlanetId, areaIndex)
}

// ── Brood War owed board tokens: Tactical Mastery's conquest-point tokens ──────────────────────
// APPEND-ONLY section — the installation section's sibling, same shape: a gate for the
// staging tile, and an always-on (not drag-gated) area ring for every area the engine offers, so
// the player sees where the piece may go before grabbing it and can simply tap a lit area instead.
import { liveAcceptsConquestPointTokenDrop, liveConquestPointTokenPlacement } from './liveGestures'
import type { LiveConquestPointTokenPlacement } from './liveGestures'

export function useConquestPointTokenPlacement(): LiveConquestPointTokenPlacement | null {
  useIsLiveMode()
  useLiveLegalSeq()
  useLiveStore((s) => s.wireView)
  return liveConquestPointTokenPlacement()
}

export function useConquestPointTokenDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const placement = useConquestPointTokenPlacement()
  if (!placement) return false
  return liveAcceptsConquestPointTokenDrop(uiPlanetId, areaIndex)
}

// ── Brood War: the Defend order & guard tokens (BW6) ───────────────────────────────────────────
// The reactive halves of `liveGestures.ts`'s Defend section: the staging panel's two gates and the
// area highlights for the Defend token and the defended area.
import {
  liveAcceptsDefendOrderDrop,
  liveDefendInProgress,
  liveDefendOrderPlanet,
  liveIsDefendedArea,
} from './liveGestures'
import type { LiveDefendInProgress } from './liveGestures'
import { useDefendPlanetStore } from './defendPlanetStore'

/** The planet the viewer picked the Defend order for (planet-click chooser), while still offered. */
export function useDefendOrderPlanet(): string | null {
  useIsLiveMode()
  useLiveLegalSeq()
  useDefendPlanetStore((s) => s.planet)
  return liveDefendOrderPlanet()
}

/** The viewer's own open Defend order, or `null`. */
export function useDefendInProgress(): LiveDefendInProgress | null {
  useIsLiveMode()
  useLiveLegalSeq()
  useLiveStore((s) => s.wireView)
  return liveDefendInProgress()
}

/** Lit while the Defend token is up: the picked planet's areas the server offers it for. */
export function useDefendOrderDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const planet = useDefendOrderPlanet()
  if (planet !== uiPlanetId) return false
  return liveAcceptsDefendOrderDrop(uiPlanetId, areaIndex)
}

/** Lit for as long as the viewer's Defend order is open: the defended area, where units go and
 *  where its guard token is put. */
export function useDefendedAreaHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const progress = useDefendInProgress()
  if (!progress) return false
  return liveIsDefendedArea(uiPlanetId, areaIndex)
}
