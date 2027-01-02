/**
 * liveReact — the small set of REACTIVE hooks `src/scene/` uses to reflect live state. Kept
 * separate from `liveGestures.ts` (whose functions are plain, getState-reading actions) so the
 * scene can subscribe narrowly to just what drives an affordance, and so this file exports only
 * hooks (Fast-Refresh clean). The actual matching still happens in the pure bridge via
 * `liveGestures`' getState-based predicates — these hooks only provide the re-render trigger +
 * the mode gate.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useConsoleStore } from '../console/consoleStore'
import { useLiveStore } from './liveStore'
import { useUiStore } from '../state/uiStore'
import { isLiveMode } from './liveMode'
import { startingForcesRows, topFrame } from 'sc-console/core'
import type {
  CommandType,
  Frame,
  LoggedEvent,
  ModuleType,
  PlaceStartingForces,
} from 'sc-console/core'
import { cardId, leadershipCardKey } from '../engine/types'
import type {
  UnitGroup,
  CardId,
  Faction,
  PlayerId,
  Race,
  ResourceCost,
  SetupStep,
  ScenarioEventCardChoice,
  StartingForcesRosterRow,
} from '../engine/types'
import {
  combatAcceptsUnitDrag,
  combatReseedEpoch,
  combatStartOfBattleAbilities,
  eventCardTransportGainInfo,
  grantedUnitDropId,
  liveAcceptsBuildDrop,
  liveAcceptsConquestPointTokenDrop,
  liveAcceptsDefendOrderDrop,
  liveAcceptsGrantedUnitDrop,
  liveAcceptsHeldUnitsDrop,
  liveAcceptsHeroDrop,
  liveAcceptsInstallationDrop,
  liveAcceptsSetupBaseDrop,
  liveAcceptsSetupTransportDrop,
  liveAcceptsSetupUnitDrop,
  liveAcceptsUnitDrop,
  cloakWithdrawalPickActive,
  currentRetreat,
  retreatAcceptsArea,
  retreatMayLoseUnits,
  subscribeCloakWithdrawalPick,
  liveConquestPointTokenPlacement,
  liveDefendInProgress,
  liveDefendOrderPlanet,
  liveHandDiscardState,
  liveInstallationPlacement,
  liveIsDefendedArea,
  liveLabelCtx,
  liveSpecialResearchChoice,
  noteCombatReseed,
  orderStackActionable,
  subscribeCombatReseed,
} from './liveGestures'
import type {
  EventCardTransportGainInfo,
  LiveConquestPointTokenPlacement,
  LiveInstallationPlacement,
} from './liveGestures'
import {
  buildableTransportRoutesNow,
  buildableUnitDefIds,
  buildableWorkersNow,
  grantedUnitOptionIndexesFromLegal,
  matchChooseFaction,
  matchDeclineStrategyChoice,
  matchPassBuildStep,
  matchPassResearchStep,
  matchStartingForces,
  matchUseIndustrialStrategy,
  purchasableBuildingsFromLegal,
  purchasableModulesFromLegal,
} from './commandBridge'
import type { DefendInProgress } from './commandBridge'
import { technologyCostMap, technologyOffersFromLegal } from './technologyCost'
import type { TechnologyOffer } from './technologyCost'
import {
  cardFundedBuildingOrModuleOffersFromLegal,
  cardFundedBuildingOrModulePriceMaps,
  cardFundedTechnologyOffersFromLegal,
  cardFundedTechnologyPriceMap,
} from './cardFundedPurchase'
import type {
  CardFundedBuildingOrModuleOffer,
  CardFundedTechnologyOffer,
} from './cardFundedPurchase'
import { useGameStore } from '../state/gameStore'
import { wireEventCardId, wireRaceToUiRace } from './projection/projectCatalog'
import { buildSpecialOrderInfo, overlayPageForFrame } from './buildStepFlow'
import type { BuildSpecialOrderInfo, OverlayPage } from './buildStepFlow'
import { industrialStrategyCost } from './strategyPayment'
import type { IndustrialStrategyCost } from './strategyPayment'
import { getLiveSession } from './sessionRegistry'
import { useBuildDragStore } from './buildDragStore'
import { liveOrderRevealSignals, pendingRevealFromView } from './projection/orderRevealSignal'
import type { OrderRevealSignal, PendingOrderReveal } from './projection/orderRevealSignal'
import {
  boardGestureHints,
  type BoardGestureHint,
  commandsAreaEntries,
  decisionPanelGroups,
  itemPickUps,
  promptedCommandTypes,
} from './commandsArea'
import type { CommandsAreaEntries, DecisionPanelGroup, ItemPickUp } from './commandsArea'
import { setupFrameInfo } from './setupFrameFlow'
import type { SetupFrameInfo } from './setupFrameFlow'
import {
  CHOOSE_STAGE_I_LEADERSHIP_CARDS,
  isBroodWarRuleset,
  leadershipChoiceInfo,
  localFaction,
  pendingLeadershipChoice,
} from './setupLeadership'
import type { LeadershipChoiceInfo } from './setupLeadership'
import {
  eventCardPlanUsesAnotherSurface,
  eventCardPlanWantsTheBoard,
  eventCardPlayPlan,
} from './eventCardPlay'
import type { EventCardPlayPlan } from './eventCardPlay'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { scenarioEventCardChoice } from './scenarioEventCards'
import { basePlanetUiId, scenarioForceNow } from './setupForces'
import { clearRetreatDraft, tokenOfUnit, useRetreatDraftStore } from './retreatDraft'
import { useStartingForcesStore } from '../state/startingForcesStore'
import { useSetupForcesDragStore } from './setupForcesDragStore'
import { battlePresence } from './projection/battlePresence'
import { useCombatStore } from '../state/combatStore'
import { projectBattle, withConcludedTombstones } from './projection/projectBattle'
import type { BattleUnitCarryOver } from './projection/projectBattle'
import { canDragUnit, isSpectator } from '../state/combatModel'
import { usePlacementStore } from '../state/placementStore'
import { useReplayMode } from '../state/replayMode'
import { grantedUnitOffers, NO_GRANTED_UNIT_OFFERS } from './grantedUnits'
import type { GrantedUnitOffer } from './grantedUnits'
import {
  activeEventCardTargets,
  eventCardAcceptsAreaClick,
  eventCardAcceptsInPlayCard,
  eventCardAcceptsRouteClick,
} from './eventCardTargeting'
import { useHandDiscardStore } from './hud/handDiscardStore'
import { handDiscardLabel } from './handDiscard'
import { setupAwaitingOtherPlayer, setupConsoleOnlyNotice } from './setupTurn'
import type { StartOfBattleAbilityCard } from './startOfBattleAbilities'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'
import { specialResearchConfirmCommand } from './specialResearch'
import { useSpecialResearchPickStore } from './hud/specialResearchPickStore'
import {
  arcturusOptions,
  type RegroupingTokenChoice,
  offeredResolutionChoices,
  regroupingTokenChoice,
} from './leadershipResolution'
import type { ArcturusOptions, OfferedResolutionChoice } from './leadershipResolution'
import { heroPlacementOffer } from './heroPlacement'
import type { HeroPlacementOffer } from './heroPlacement'
import { useDefendPlanetStore } from './defendPlanetStore'
import {
  sacrificeAcceptsArea,
  sacrificeOffers,
  sacrificeTokens,
  useSacrificePickStore,
} from './ultimateSacrifice'

/** True when the map is in live mode — a reactive subscription for scene components that need to
 *  switch behavior/affordances (mock renders identically when this is false). */
export function useIsLiveMode(): boolean {
  return useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
}

/** The legal-cache sequence — a cheap re-render trigger for affordances that depend on legality. */
export function useLiveLegalSeq(): number {
  return useLiveStore((s) => s.legalSeq)
}

/**
 * Whether this planet's order stack is currently clickable (a legal reveal or follow-up exists).
 * Recomputes whenever the legal cache refreshes.
 */
export function useOrderStackClickable(uiPlanetId: string): boolean {
  const live = useIsLiveMode()
  useLiveLegalSeq() // subscribe: recompute on each legal-cache refresh
  return live && orderStackActionable(uiPlanetId) !== null
}

/**
 * Whether `unitDefId` currently has ANY legal `BuildUnit` (any area) — the draggable-vs-inert
 * affordance for a `BuildableUnits` tile. Presence-check only, per the phase's one
 * non-negotiable — no client-side rulebook.
 */
export function useBuildableNow(unitDefId: string): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return buildableUnitDefIds(legal).has(unitDefId)
}

/**
 * Whether at least one legal `BuildWorkers` currently exists — the inert/warning-tint presence
 * check for a parked `worker` cart item, mirroring `useBuildableNow`'s role for `kind: 'unit'`
 * items. Never gates the drag itself — see `hud/build/stagingDraggability.ts`.
 */
export function useBuildableWorkersNow(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return buildableWorkersNow(legal)
}

/**
 * Whether at least one legal `BuildTransport` currently exists, on ANY route — the
 * inert/warning- tint presence check for a parked `transport` cart item.
 */
export function useBuildableTransportNow(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return buildableTransportRoutesNow(legal).size > 0
}

/**
 * Whether this planet area should ring-highlight during an in-progress live build-tile drag —
 * legal-driven, exactly like the unit-drop `accepts` highlight, but keyed off `buildDragStore`
 * (a DOM drag, never `useUiStore.drag`) instead of the scene's own drag state. Recomputes on the
 * drag starting/ending AND on a legal-cache refresh mid-drag.
 */
export function useBuildDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const activeUnitDefId = useBuildDragStore((s) => s.activeUnitDefId)
  useLiveLegalSeq()
  if (!activeUnitDefId) return false
  return liveAcceptsBuildDrop(activeUnitDefId, uiPlanetId, areaIndex)
}

/**
 * Whether this planet area should ring-highlight during an in-progress live UNIT drag — the
 * `useUiStore.drag`-native sibling of `useBuildDropHighlight` above (that one is keyed off
 * `buildDragStore`, a DOM->scene build-tile drag; this one off the scene's own `DragState`, a
 * `'unitGroup'` token drag).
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

// ── The retreat after a battle ──

const isRetreatStep = (frame: Frame | undefined): boolean =>
  frame?.['@kind'] === 'BattleFrame' && frame.step === 'RESOLVE_RETREATS'

/** Whether the player is picking on the map where their cloaked unit withdraws to. The battle window
 *  stays open meanwhile, only hidden. */
export function useCloakWithdrawalPick(): boolean {
  // The offers can end the pick too, not only the player.
  useLiveLegalSeq()
  return useSyncExternalStore(
    subscribeCloakWithdrawalPick,
    cloakWithdrawalPickActive,
    cloakWithdrawalPickActive,
  )
}

/** Whether the map lights this area up as a place to retreat to. */
export function useRetreatAreaHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const live = useIsLiveMode()
  useLiveLegalSeq()
  useRetreatDraftStore()
  const battleOpen = useCombatStore((s) => s.open)
  return live && !battleOpen && retreatAcceptsArea(uiPlanetId, areaIndex)
}

export interface RetreatPrompt {
  title: string
  sub: string
  /** Something is placed that can be taken back. */
  canUndo: boolean
  /** All are placed, but the area may be too small, so the player decides. */
  mustConfirm: boolean
}

/** What the map says while this player owes a retreat; null while the battle window is open. */
export function useRetreatPrompt(): RetreatPrompt | null {
  const live = useIsLiveMode()
  useLiveLegalSeq()
  const { units, sending } = useRetreatDraftStore()
  const battleOpen = useCombatStore((s) => s.open)
  const owed = live && !battleOpen ? currentRetreat() : null
  if (!owed) return null
  const { required } = owed
  const all = owed.units.length === required
  const placed = units.length
  const title = all
    ? `Retreat ${required} unit${required === 1 ? '' : 's'}`
    : `Retreat ${required} of ${owed.units.length} units`
  const canUndo = placed > 0 && !sending
  if (placed === required && !sending && retreatMayLoseUnits())
    return {
      title: 'Too little room',
      sub: placed === 1 ? 'It may die.' : 'Last may die.',
      canUndo,
      mustConfirm: true,
    }
  const sub =
    placed > 0
      ? `${placed}/${required} placed`
      : required === 1
        ? 'Drag it to a lit area.'
        : all
          ? 'Drag one, all go with it.'
          : `Drag ${required} to one lit area.`
  return { title, sub, canUndo, mustConfirm: false }
}

/** A unit the player has already dragged to where it retreats to. */
export interface RetreatingUnit {
  /** The group it still belongs to on the server's board, and its place in it. */
  group: UnitGroup
  memberIndex: number
  planetId: string
  areaIndex: number
}

const NOBODY: readonly RetreatingUnit[] = []

export function useRetreatingUnits(): readonly RetreatingUnit[] {
  const { units, to } = useRetreatDraftStore()
  const index = useLiveStore((s) => s.index)
  const retreating = useLiveStore((s) =>
    isRetreatStep(s.wireView ? topFrame(s.wireView) : undefined),
  )
  const planets = useGameStore((s) => s.planets)
  return useMemo(() => {
    if (!retreating || to === null || !index) return NOBODY
    const groups = new Map(planets.flatMap((p) => p.unitGroups).map((g) => [g.id as string, g]))
    return units.flatMap((unit) => {
      const token = tokenOfUnit(index, unit)
      const group = token && groups.get(token.groupId)
      if (!token || !group) return []
      const { memberIndex } = token
      return [{ group, memberIndex, planetId: to.uiPlanetId, areaIndex: to.areaIndex }]
    })
  }, [retreating, units, to, index, planets])
}

// ── Overlay step flow ──

/**
 * The overlay's current page, derived from the live wire view (`buildStepFlow.
 * overlayPageForFrame` — the pure derivation, generalized in from a Build-only
 * `buildPageForStep` to also read a Research order's own `TECHNOLOGY` step).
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
 * same `null`-in-mock-mode contract as `useOverlayPage`.
 */
export function useBuildSpecialOrderInfo(): BuildSpecialOrderInfo | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return null
  return buildSpecialOrderInfo(wireView, getLiveSession()?.catalog)
}

/**
 * Whether the Build overlay's Next-step button may be clicked right now — a presence-check over
 * `matchPassBuildStep`, mirroring `useBuildableNow`'s role for the unit-drop affordance. `false`
 * unconditionally in mock mode.
 */
export function useCanPassBuildStep(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return matchPassBuildStep(legal).candidates.length > 0
}

/**
 * The Buildings page's entire tile list: distinct `BuildingDefId`s currently on offer, straight
 * off `legal` — never the catalog, never client-filtered. Empty (`[]`) in mock mode — there is
 * no `legal` list to enumerate there.
 */
export function useBuildingsOnOffer(): string[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return []
  return purchasableBuildingsFromLegal(legal)
}

/**
 * The Modules page's entire tile list — the `purchasableModulesFromLegal` mirror of
 * `useBuildingsOnOffer` above.
 */
export function useModulesOnOffer(): { race: Race; type: ModuleType }[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return []
  return purchasableModulesFromLegal(legal).map((o) => ({
    race: wireRaceToUiRace(o.race),
    type: o.type,
  }))
}

/**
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
    () =>
      !live || !legal || !index
        ? []
        : cardFundedBuildingOrModuleOffersFromLegal(legal, cards, index),
    [live, legal, index, cards],
  )
}

// ── Strategy page ──

/**
 * The Strategy page's whole cost readout: the offered `UseIndustrialStrategy` candidate's own
 * `card` id, plus the cost/conquestPoints read straight off that card's typed catalog effect
 * (`strategyPayment.industrialStrategyCost` — never a literal, never a name→cost lookup).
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

// ── Technology page ──

/**
 * The Technology page's entire tile list AND its price column: every technology currently
 * offered by a legal `PurchaseTechnology`, with the cost read off that same offer's own payment.
 * `[]` in mock mode, so the page renders empty there and never crashes.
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
 * The card-funded page's tile list and price column: every technology a legal `PlayEventCard` is
 * offering to fund, with the price read off that same offer's own resolution payment.
 */
export function useCardFundedTechnologiesOnOffer(): CardFundedTechnologyOffer[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const index = useLiveStore((s) => s.index)
  const cards = useGameStore((s) => s.localPlayer.resourceCards)
  return useMemo(
    () =>
      !live || !legal || !index ? [] : cardFundedTechnologyOffersFromLegal(legal, cards, index),
    [live, legal, index, cards],
  )
}

/**
 * The offers flattened to the `techName → ResourceCost` map `hud/build/buildCost.ts`'s
 * `itemCost`/`totalCost` take for a parked `kind: 'technology'` item — so the Staging modal's
 * Requested total and per-item chip price a technology from the SAME offered payment the submit
 * will pay with, never from a second source. `{}` in mock mode.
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
 * `useTechnologyCosts`'s sibling for the card-funded Buildings/Modules page:
 * `hud/build/buildCost.ts`'s `itemCost`/`totalCost` take these two maps so a PARKED
 * `'building'`/ `'module'` item prices from the offered card-funded payment (which may be
 * discounted, or genuinely free) rather than the flat catalog cost — the same reason
 * `useTechnologyCosts` exists, one command over.
 */
export function useBuildingOrModuleCosts(): {
  buildings: Readonly<Record<string, ResourceCost>>
  modules: Readonly<Record<string, ResourceCost>>
} {
  const cardFunded = useCardFundedBuildingOrModulesOnOffer()
  return useMemo(() => cardFundedBuildingOrModulePriceMaps(cardFunded), [cardFunded])
}

/**
 * Whether the Technology page's Next-step button may be clicked right now — the
 * `useCanPassBuildStep` mirror over `matchPassResearchStep`. `false` unconditionally in mock
 * mode, same gate and same reason.
 */
export function useCanPassResearchStep(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return matchPassResearchStep(legal).candidates.length > 0
}

/** Whether the player's open order has done nothing yet, so that ending it draws an Event card. */
export function useEndingDrawsEventCard(): boolean {
  const live = useIsLiveMode()
  return useLiveStore((s) => s.wireView?.endingOrderDrawsEventCard === true) && live
}

/**
 * The whole-map reveal-signal map, memoized ONCE per `eventTail` identity across every planet
 * that asks for it. `useLiveOrderReveal` is called from every `OrderMarkerStack` on the board (a
 * dozen or more), and a per-component `useMemo` would rescan the entire event tail once per
 * stack per re-seed.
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
 */
export function useLiveOrderReveal(uiPlanetId: string): OrderRevealSignal | undefined {
  const events = useConsoleStore((s) => s.eventTail)
  return revealSignalsFor(events).get(uiPlanetId)
}

/** The reveal the wire VIEW currently reports as open (`ExecutionFrame.revealed`), or `null`. */
export function usePendingOrderReveal(): PendingOrderReveal | null {
  const view = useConsoleStore((s) => s.view)
  return useMemo(() => pendingRevealFromView(view), [view])
}

// ── Commands area ──

const EMPTY_COMMANDS_AREA_ENTRIES: CommandsAreaEntries = { prompted: [], common: [] }
const EMPTY_PROMPTED_TYPES: ReadonlySet<CommandType> = new Set()

/**
 * The Commands area's current `{prompted, common}` entries — unconditionally empty outside live
 * mode, the same `null`/empty-in-mock contract every other live-only hook in this file uses
 * (e.g. `useBuildPage`), so mock mode needs no gating of its own anywhere downstream.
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
export function useBoardGestureHints(): BoardGestureHint[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => (live && legal ? boardGestureHints(legal) : []), [live, legal])
}

// ── Ultimate Sacrifice (`ultimateSacrifice.ts`) ──

/** Which step the player is at, or null when the card asks nothing of them. */
export function useSacrificeStep(): 'unit' | 'area' | null {
  useIsLiveMode()
  useLiveLegalSeq()
  const picked = useSacrificePickStore((s) => s.unit !== null)
  if (sacrificeOffers().length === 0) return null
  return picked ? 'area' : 'unit'
}

/** The tokens to mark on the map, by `unitTokenId`. */
export function useSacrificeTokens(): ReadonlyMap<string, 'offered' | 'picked'> {
  useIsLiveMode()
  useLiveLegalSeq()
  useLiveStore((s) => s.index)
  useSacrificePickStore()
  return sacrificeTokens()
}

export function useSacrificeAreaHighlight(uiPlanetId: string, areaIndex: number): boolean {
  useIsLiveMode()
  useLiveLegalSeq()
  useSacrificePickStore()
  return sacrificeAcceptsArea(uiPlanetId, areaIndex)
}

/** The Commands area's decision panel (`commandsArea.ts` §1b) for this seat — `[]` in mock mode
 *  and before `legal` is fetched. */
export function useDecisionPanelGroups(): DecisionPanelGroup[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => (live && legal ? decisionPanelGroups(legal) : []), [live, legal])
}

/** The scenario items this seat may pick up now, `[]` in mock mode. */
export function useItemPickUps(): ItemPickUp[] {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const units = useLiveStore((s) => s.wireView?.state.units)
  return useMemo(() => {
    if (!live || !legal) return []
    const heroes = new Set(
      (units ?? []).filter(({ value }) => value.heroFrom).map(({ key }) => JSON.stringify(key)),
    )
    return itemPickUps(legal, (unit) => heroes.has(JSON.stringify(unit)))
  }, [live, legal, units])
}

// ── Setup staging ──

/**
 * The current `SetupFrame`'s UI-local summary (`setupFrameFlow.ts`'s `setupFrameInfo`) — `null`
 * unconditionally in mock mode and whenever the top frame isn't a `SetupFrame` right now.
 */
export function useSetupFrame(): SetupFrameInfo | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return null
  return setupFrameInfo(wireView)
}

// ── the faction picker ──
// Never edit a neighbour's hook from here.

/** The six base-game `Faction` identifiers, hand-typed (matches this repo's own established style
 *  for a small, fixed, six-entry table — see `state/factions.ts`'s `SLUG_BY_FACTION`/
 *  `FACTION_COLOR_BY_FACTION`, `projectCatalog.ts`'s `WIRE_FACTIONS`). Used ONLY to enumerate every
 *  candidate `matchChooseFaction` might match — `useChoosableFactions` below. */
const ALL_FACTIONS: readonly Faction[] = [
  'RAYNOR',
  'MENGSK',
  'KERRIGAN',
  'OVERMIND',
  'ALDARIS',
  'TASSADAR',
]

const EMPTY_CHOOSABLE_FACTIONS: ReadonlySet<Faction> = new Set()

/**
 * `SetupStep`'s own declaration order (`engine/types.ts`) mirrors the REAL step order — that
 * file's doc comment says so and keeps it hand-verified against the wire enum. Copied here (not
 * derived — a `type` has no runtime form to derive from) so "at or before `CHOOSE_FACTIONS`" can
 * be a single index comparison instead of a hand-enumerated set of step names.
 */
const SETUP_STEP_ORDER: readonly SetupStep[] = [
  'DETERMINE_FIRST_PLAYER',
  'CHOOSE_FACTIONS',
  'ASSEMBLE_EVENT_DECK',
  'CHOOSE_STAGE_I_LEADERSHIP_CARDS',
  'DRAW_PLANETS',
  'PLACE_PLANETS_ROUND_1',
  'PLACE_PLANETS_ROUND_2',
  'PLACE_PLANETS_ROUND_3',
  'PLACE_Z_AXIS_ROUTES',
  'PLACE_STARTING_FORCES',
  'SPLIT_DECKS',
  'DRAW_STARTING_HANDS',
  'CHOOSE_SCENARIO_EVENT_CARDS',
]

/** The LAST step the Setup picker owns: `CHOOSE_STAGE_I_LEADERSHIP_CARDS` (`SET-BW-075`). */
const SETUP_PICKER_LAST_STEP_ORDER = SETUP_STEP_ORDER.indexOf(CHOOSE_STAGE_I_LEADERSHIP_CARDS)

/**
 * Whether the Setup picker (`hud/setup/FactionPicker.tsx` — faction choice AND, under Brood War,
 * the Stage I Leadership-card choice) should be mounted-and-visible right now: live mode AND the
 * top frame is a `SetupFrame` at or before `CHOOSE_STAGE_I_LEADERSHIP_CARDS` in step order, OR
 * that frame carries an open Stage I roster, OR the server is offering this seat a
 * `ChooseFaction`/ `ChooseLeadershipCard` right now.
 */
export function useFactionPickerActive(): boolean {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  if (!live || !wireView) return false
  const top = topFrame(wireView)
  // That left a residual: a seat with no `ChooseFaction` of its own sees NOTHING while the frame
  // still reads a step that precedes `CHOOSE_FACTIONS` (today, only `DETERMINE_FIRST_PLAYER` —
  // one of the five zero-player-agency Setup steps the engine folds automatically,
  // `SetupDecider.java:125`) — it has to wait for the first pick to land and the fold to move
  // the frame on.
  const stepOrder = top?.['@kind'] === 'SetupFrame' ? SETUP_STEP_ORDER.indexOf(top.step) : -1
  if (stepOrder !== -1 && stepOrder <= SETUP_PICKER_LAST_STEP_ORDER) return true
  if (top?.['@kind'] === 'SetupFrame' && top.step === 'CHOOSE_SCENARIO_EVENT_CARDS') return true
  // …OR the top frame carries an open Leadership roster.
  if (pendingLeadershipChoice(wireView) !== null) return true
  // The fully-correct fix is an upstream wire field (e.g. a `currentFactionChooser`, or the
  // engine folding `DETERMINE_FIRST_PLAYER` eagerly instead of lazily) that names the current
  // chooser or removes the lag entirely; this client-side step-order widening is a deliberate
  // approximation until that lands, not a replacement for it.
  return (
    legal?.some((c) => c['@type'] === 'ChooseFaction' || c['@type'] === 'ChooseLeadershipCard') ??
    false
  )
}

/** Desperate Alliance's choice of Event cards at the end of Setup; `null` outside that step. */
export function useScenarioEventCardChoice(): ScenarioEventCardChoice | null {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  return useMemo(() => {
    if (!live || !wireView) return null
    if (setupFrameInfo(wireView)?.step !== 'CHOOSE_SCENARIO_EVENT_CARDS') return null
    return scenarioEventCardChoice(wireView, legal ?? [])
  }, [live, wireView, legal])
}

/**
 * The set of factions with a legal `ChooseFaction` right now — built from `matchChooseFaction`,
 * one presence-check per faction, so `factionPickerModel.ts`'s `choosable` parameter never needs
 * a fake legal set of its own and `hud/` never has to touch `legal` directly.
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
 * (`SET-BW-075`), Stage II/III at Regrouping (`REGR-BW-107`).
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
 * The open Leadership-card roster, summarized for `hud/` (`live/setupLeadership.ts`'s
 * `leadershipChoiceInfo`), or `null` — no live view, a top frame that carries no roster, or no
 * roster open on the one that does. Covers all three choices: Stage I on the `SetupFrame`
 * (`SET-BW-075`) and Stage II/III on the `RegroupingFrame` (`REGR-BW-107`).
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

/** Whether the Setup base may go to this area: lit for as long as the base is owed, since it can be
 *  tapped into place as well as dragged. */
export function useSetupBaseDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  useIsLiveMode()
  useLiveLegalSeq()
  return liveAcceptsSetupBaseDrop(uiPlanetId, areaIndex)
}

// ── Setup: starting forces ──

const EMPTY_ROSTER: readonly StartingForcesRosterRow[] = []

/**
 * Placeholder command used ONLY to drive `startingForcesRows`' `unitAreaIndexes[index] ?? 0`
 * read when no real draft/candidate exists yet — every field but `unitAreaIndexes`' LENGTH is
 * irrelevant to a roster LISTING (the area assignment it would report per row is discarded; only
 * `unitDef`/`label` are read here), and an empty array degrades safely through the `??
 */
function rosterListingStub(player: string): PlaceStartingForces {
  return {
    '@type': 'PlaceStartingForces',
    player,
    unitAreaIndexes: [],
    transportRoute: 0,
  } as unknown as PlaceStartingForces
}

/**
 * The viewer's own faction's starting-unit roster, in the catalog's own order — the ui-local
 * `StartingForcesRosterRow[]` `hud/setup/setupStagingModel.ts`'s `setupStagingItems` needs. `[]`
 * outside live mode or before the first projection — mirrors every other live-only hook in this
 * file's empty-in-mock contract.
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
  return rows.map((r, i) => ({
    rosterIndex: i,
    unitDefId: r.unitDef,
    label: r.label,
    ...(r.hero ? { hero: true } : {}),
  }))
}

/**
 * The ui planet id of the viewer's own base, or `undefined` when they have none yet. `undefined`
 * outside live mode too.
 */
export function useBasePlanetUiId(): string | undefined {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  if (!live || !wireView) return undefined
  return basePlanetUiId(wireView)
}

/**
 * `startingForcesStore`'s lifecycle effects: `clear` on any OBSERVED change of
 * `SetupFrame.step` or, in a scenario, of the force to place, and `seed` once `PLACE_STARTING_FORCES` opens with no draft yet and a legal
 * `PlaceStartingForces` candidate exists to seed from.
 */
export function useStartingForcesLifecycle(): void {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const legal = useLiveStore((s) => s.legal)
  const draft = useStartingForcesStore((s) => s.draft)
  const frame = live && wireView ? setupFrameInfo(wireView) : null
  const step = frame?.step ?? null
  const forcesLeft = frame?.scenarioForce?.left ?? 0
  const force = live && wireView ? scenarioForceNow(wireView)?.force : undefined
  const forceUnits = force?.units.length
  const forceTransport = force?.transport

  const prevStepRef = useRef<string>('unset')
  useEffect(() => {
    // Seeded with the sentinel 'unset' (never a real step) so the FIRST observed step never reads
    // as "changed from nothing" and clears a store that was already empty — mirrors
    // `BuildOverlay.tsx`'s own `prevPageRef` seeding note for the identical reason.
    const now = `${step} ${forcesLeft}`
    if (prevStepRef.current !== 'unset' && prevStepRef.current !== now) {
      useStartingForcesStore.getState().clear()
    }
    prevStepRef.current = now
  }, [step, forcesLeft])

  useEffect(() => {
    if (step !== 'PLACE_STARTING_FORCES' || !legal) return
    if (draft) return
    // `legal` can still be the one for the force placed last, so its shape has to fit this one.
    const candidate = legal.find(
      (c): c is PlaceStartingForces =>
        c['@type'] === 'PlaceStartingForces' &&
        (forceUnits === undefined || c.unitAreaIndexes.length === forceUnits) &&
        (forceTransport === undefined || (c.transportRoute !== null) === forceTransport),
    )
    if (candidate) useStartingForcesStore.getState().seed(candidate)
  }, [step, legal, draft, forceUnits, forceTransport])
}

/**
 * Whether area `(uiPlanetId, areaIndex)` should ring-highlight during an in-progress starting-
 * unit drag — the `useBuildDropHighlight` shape, keyed off `setupForcesDragStore` (a DOM drag)
 * instead of `buildDragStore`. Recomputes on the drag starting/ending, on a legal-cache refresh,
 * and on any `startingForcesStore` change.
 */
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

/**
 * The Commands-bar `StartingForcesConfirmRow`'s whole display/enablement contract: whether the
 * row should render at all, the "N of M placed" count, and the ONE legal candidate to submit
 * once `matchStartingForces` narrows to exactly one — `null` until then, which is what keeps the
 * row disabled.
 */
export interface StartingForcesConfirmInfo {
  visible: boolean
  placedCount: number
  totalCount: number
  candidate: PlaceStartingForces | null
}

const NOT_VISIBLE: StartingForcesConfirmInfo = {
  visible: false,
  placedCount: 0,
  totalCount: 0,
  candidate: null,
}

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
  // Require every roster index actually PLACED and the transport actually CHOSEN BEFORE even
  // asking whether the draft matches a legal candidate.
  const everythingLocallyAssigned =
    placed.size === totalCount && (transportUiRoute !== null || draft.transportRoute === null)
  let candidate: PlaceStartingForces | null = null
  if (everythingLocallyAssigned) {
    const { candidates } = matchStartingForces(legal, { draft })
    if (candidates.length === 1) candidate = candidates[0] as PlaceStartingForces
  }
  return { visible: true, placedCount: placed.size, totalCount, candidate }
}

/**
 * Whether at least one `PlaceZAxisRoute` is legal for me right now — `setupStagingModel.ts`'s
 * `SetupStagingContext.hasLegalZAxisRoute`, computed here (never inside `hud/`, which may not
 * import `sc-console/core`).
 */
export function useHasLegalZAxisRoute(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live || !legal) return false
  return legal.some((c) => c['@type'] === 'PlaceZAxisRoute')
}

// ── Battle marker ──

/**
 * Is there a battle happening at exactly this area — `AreaMarkers`'/`BattleAreaMarker`'s (MK.5)
 * per-area presence check for the spinning marker.
 *
 * **Live branch**: derives fresh, every render, from `battlePresence(wireView)` — never cached,
 * the same "derive, don't cache" discipline `useOverlayPage`/`useBuildSpecialOrderInfo` already
 * follow above.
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

// ── Combat: the lifecycle and the drag-source gate ──

/**
 * The splash fix's memory. A unit killed by splash while standing unassigned is named by no
 * skirmish row, so the only way to know it was ever there is to have seen it — `projectBattle`
 * stays pure and {@link useCombatLifecycle}, which already runs exactly once per accepted frame,
 * holds the memory.
 */
let battleUnits: BattleUnitCarryOver | null = null

/** The battle on the board as of the last frame. Unlike `battleUnits` it outlives a replay's jump. */
let currentBattle: string | null = null

/** A replay jumped: what was seen of a battle until now may still lie ahead. */
export function forgetBattleUnits(): void {
  battleUnits = null
}

/** **The hook that makes the combat viewport live**. */
export function useCombatLifecycle(): boolean {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const catalog = useGameStore((s) => s.catalog)

  // `false` until a battle this hook was showing leaves the stack; cleared the instant a fresh
  // `BattleFrame` arrives.
  const [concluded, setConcluded] = useState(false)

  useEffect(
    () => () => {
      forgetBattleUnits()
      currentBattle = null
    },
    [],
  )

  useEffect(() => {
    // `wireView.state?.flow` guards `projectBattle` -> `topFrame`, which indexes straight into
    // `view.state.flow.stack` — the same degrade `commandBridge.ts`'s `safeTopFrame` documents. A
    // real projected view always carries it; an incomplete one must read as "no battle" (and
    // therefore never open/latch), never throw inside an effect.
    const projection =
      live && wireView?.state?.flow
        ? projectBattle(wireView, catalog, battleUnits, getLiveSession()?.catalog)
        : null
    if (!projection || projection.state.step !== 'RESOLVE_RETREATS') clearRetreatDraft()
    if (projection) {
      // Remembered BEFORE the store write, and taken from the projection's own output so the next
      // frame inherits this frame's wrecks along with its living units — see `battleUnits`.
      const known = currentBattle === projection.battleKey
      currentBattle = projection.battleKey
      battleUnits = { battleKey: projection.battleKey, units: projection.state.units }
      noteCombatReseed()
      setConcluded(false) // a real frame landing always clears any previous latch
      // `open` is forced here, not projected: a frame says a battle exists, and the viewport
      // showing it is this hook's decision, not the projection's.
      // The exceptions: who only watches may leave for the map and stays there until the next
      // battle, and while units retreat the player is on the map. Neither is pulled back by a frame.
      const shown = useCombatStore.getState()
      const watching =
        useReplayMode.getState().on || isSpectator({ ...projection.state, open: shown.open })
      const retreating =
        shown.step === 'RESOLVE_RETREATS' &&
        projection.state.step === 'RESOLVE_RETREATS' &&
        // These are answered in the battle window.
        projection.state.pending?.['@kind'] !== 'InstallationSwapOffer' &&
        projection.state.pending?.['@kind'] !== 'ExcessUnitLoss'
      const onTheMap = known && !shown.open && (watching || retreating)
      if (onTheMap) useCombatStore.setState({ ...projection.state, open: false })
      else shown.openCombat({ ...projection.state, open: true })
      return
    }
    // No `BattleFrame` on the wire right now. If the viewport was never open, there is genuinely
    // nothing to do (the ordinary steady state).
    battleUnits = null
    currentBattle = null
    if (live && useCombatStore.getState().open) {
      // Latching "the store exactly as its last reseed wrote it" is right, and it was also the
      // defect: when the FINAL skirmish resolves, the destruction and the battle's conclusion
      // land in the same reduce, so the `BattleFrame` carrying the post-destruction board never
      // exists.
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
 * {@link useCombatLifecycle}'s "the pair draft" note).
 */
export function useCombatReseedEpoch(): number {
  return useSyncExternalStore(subscribeCombatReseed, combatReseedEpoch, combatReseedEpoch)
}

/**
 * Whether `unitId` may be picked up right now — the ONE gate `CombatStagingArea.tsx` and
 * `CombatUnitSlots.tsx` (B.4) call, so neither ever names `sc-console/core` (`hud/** → live/**`
 * is the allowed arrow) and neither has to know which mode it is in.
 */
export function useCombatUnitDraggable(unitId: string): boolean {
  const live = useIsLiveMode()
  const combat = useCombatStore()
  useLiveLegalSeq()
  if (!live) return canDragUnit(combat, unitId)
  return combatAcceptsUnitDrag(unitId)
}

// ── Event card tray ──

/** `hud/event/EventCardTray.tsx`'s plain, `sc-console/core`-FREE read. */
export interface EventCardHand {
  /**
   * The M1 projection field `eventCardsInHand` — DISPLAY ONLY, unconditionally empty outside
   * live mode.
   */
  cards: readonly CardId[]
  /** The M1 projection field `pendingEventCardResolution` — same DISPLAY-ONLY contract as above. */
  pending: CardId | null
  /**
   * Whether Regrouping's `PLAY_EVENT_CARDS` step is open right now — a WIRE-VIEW read
   * (`topFrame`), deliberately never a `legal` read: M2 is "display + selection only," gating no
   * clickability on `legal` at all.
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
  const splitsTokens = useRegroupingTokens() !== null
  if (!live) return EMPTY_EVENT_CARD_HAND
  const top = wireView ? topFrame(wireView) : undefined
  // One question at a time: the tokens to split come first. With no card there is nothing to show.
  const phaseOpen =
    (cards.length > 0 || pending !== null) &&
    top !== undefined &&
    top['@kind'] === 'RegroupingFrame' &&
    top.step === 'PLAY_EVENT_CARDS' &&
    !splitsTokens
  return { cards, pending, phaseOpen }
}

// ── Event card options row ──

/**
 * `live/hud/EventCardOptionsRow.tsx`'s whole input. Unlike `useEventCardHand` (which feeds a
 * `hud/` component and is therefore `sc-console/core`-FREE by necessity), this shape carries
 * real `Command`s: its consumer lives in `src/live/hud/`, where importing `sc-console/core` is
 * legal — the same reason `CommandsArea.tsx` may.
 */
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
 * and the re-render trigger.
 * - **which `@type` to classify against.**
 * - **the selection must still be real.**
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

// ── Event card unit gifts ──

/**
 * `hud/event/EventCardStaging.tsx`'s plain, `sc-console/core`-FREE read — the same `hud/ →
 * live/` edge `useEventCardHand`/`useTechnologiesOnOffer` already use, and the reason that
 * component can live in `hud/` (where `StagingTile`'s `<Canvas>` is reachable) while the legal
 * set and the catalog stay behind this boundary.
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
 * `liveAcceptsGrantedUnitDrop`'s presence check over the cached `legal` set.
 */
export function useGrantedUnitDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = usePlacementStore((s) => s.drag)
  useLiveLegalSeq()
  if (drag?.kind !== 'grantedUnit') return false
  return liveAcceptsGrantedUnitDrop(
    grantedUnitDropId(drag.cardId, drag.optionIndex),
    uiPlanetId,
    areaIndex,
  )
}

// ── Event card targeting ──

/**
 * Whether the selected card's own plan puts the board in play — the ONE bit `hud/event/
 * EventCardTray.tsx` needs in order to get the cards out of the way (R2: *"When clicking that
 * event card I want the event cards to be hidden and then have a free view on the map"*).
 */
export function useSelectedEventCardWantsTheBoard(): boolean {
  const { visible, plan } = useEventCardPlayOptions()
  if (!visible || plan === null) return false
  return eventCardPlanWantsTheBoard(plan)
}

/**
 * The core-free sibling of the hook above, for the one bit `EventCardTray` needs in order to
 * stop drawing the selected card ENLARGED once acting on it happens somewhere else — the board,
 * the Build overlay, or the staging panel.
 */
export function useSelectedEventCardUsesAnotherSurface(): boolean {
  const { visible, plan } = useEventCardPlayOptions()
  if (!visible || plan === null) return false
  return eventCardPlanUsesAnotherSurface(plan)
}

// ── Event card area targeting ──

/**
 * Whether this planet area should ring-highlight because the selected event card currently
 * offers it as a target (Refinery Bombardement, Rich Vein).
 */
export function useEventCardAreaTargetHighlight(uiPlanetId: string, areaIndex: number): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  return eventCardAcceptsAreaClick(uiPlanetId, areaIndex)
}

// ── Event card route targeting ──

/**
 * Whether this route snappoint should ring-highlight because the selected event card currently
 * offers it as a target (Stellar Maelstrom).
 *
 * Subscribes to `useLiveLegalSeq` and to the tray's `selectedCardId` directly, for the same
 * reason that hook does: a bare selection change (no drag, no legal-cache bump) must still
 * re-render this ring.
 */
export function useEventCardRouteTargetHighlight(uiRouteId: string): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  return eventCardAcceptsRouteClick(uiRouteId)
}

// ── Opponents' play-area picker ──

/** One opponent's row in `OpponentPlayAreaPicker.tsx`: their name, and every card THIS PLAYER'S
 *  own `PlayerSummary.eventCardsInPlay` carries, each paired with whether `legal` is offering it
 *  as a target for the card currently selected in the tray. */
export interface OpponentEventCardBlock {
  playerId: PlayerId
  name: string
  cards: { id: CardId; enabled: boolean }[]
}

/**
 * The stable "nothing to show" sentinel — a module-level `const`, never a fresh `[]` per call,
 * so a consumer that reads this hook's identity (e.g. in an effect dependency) never sees a "new
 * array" on every render while there is genuinely nothing to render.
 */
const EMPTY_OPPONENT_EVENT_CARD_TARGETS: readonly OpponentEventCardBlock[] = []

/**
 * `hud/event/OpponentPlayAreaPicker.tsx`'s whole input — plain strings/`CardId`s/booleans only,
 * never a `Command` or an `EventCardResolution`.
 *
 * The player roster is small and this runs only while a `target`/`inPlayCard` session is open,
 * so the extra allocation is not worth risking a stale array behind a wrong dependency list.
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

// TWO hooks over ONE state, on purpose. They differ only in SHAPE: `useHandDiscardSelection`
// returns a `sc-console/core`-free value because its consumer lives in `hud/`, which may never
// import `core`; `useHandDiscardRow` may speak whatever it likes, since its consumer is
// `live/hud/CommandsArea.tsx`, already inside the boundary.

// `CardId` (the TYPE) is already imported far above by an earlier section; only the branding
// constructor is new here — the numbers coming back out of the pure module are plain `number`s
// (see `handDiscard.ts`'s header on why no id conversion is involved, only re-branding).

/** The `hud/**`-facing shape: no `Command`, no wire type, nothing from `sc-console/core`. */
export interface HandDiscardSelection {
  /** Whether a click on a hand card means "pick for discard" right now. `false` in mock mode. */
  active: boolean
  /** The picked cards, already pruned to the cards actually in hand — mark exactly these. */
  selected: ReadonlySet<CardId>
}

const NO_HAND_DISCARD: HandDiscardSelection = { active: false, selected: new Set<CardId>() }

/**
 * `hud/bottom/CardHand.tsx`'s read — the permitted `hud/** → live/**` edge, the same one
 * `useEventCardHand`/`useTechnologiesOnOffer` already use.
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
 * `live/hud/CommandsArea.tsx`'s read for the gesture-owned `DiscardHandCardsRow` — the THIRD row
 * of that kind, after `StartingForcesConfirmRow` and `EventCardOptionsRow`, and sourced the same
 * way both of those are: from its own pure module, never from `commandsAreaEntries`/`legal`.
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
// Setup — the staging area's "waiting for another player" veil.

/**
 * Whether the Setup staging area should veil itself because this seat cannot act right now — the
 * `sc-console/core`-free boolean `hud/setup/SetupStaging.tsx` consumes over the permitted
 * `hud/** → live/**` edge, exactly as `useHasLegalZAxisRoute` (its nearest sibling, and the same
 * decision-D1 turn signal one command narrower) already does.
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

/**
 * The tiles the combat viewport's step-2 card surface should render right now — a plain,
 * `sc-console/core`-FREE list over the permitted `hud/** → live/**` edge, exactly as
 * `useEventCardHand`/`useSetupAwaitingOtherPlayer` already are.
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

/**
 * The transport-gift session for the selected event card, or `null` — the `useGrantedUnitOffers`
 * sibling for the OTHER thing `hud/event/EventCardStaging.tsx` can stage
 * (`GainTransportsChoice`: Invasion Preparation's transport branch, and Emergency Rerouting's
 * "gain" branch once that branch has been chosen).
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
 * - the panel itself, deciding whether to render;
 * - `hud/event/EventCardTray.tsx`, which hides the card row so the panel is not drawn over it;
 * - `live/hud/CommandsArea.tsx`, which hides the event-card options row because once the panel
 *   is up, the INPUT SURFACE is that panel — the player drags a tile out of it onto the map.
 *
 * **Issue #53** is what happens when they disagree.
 */
export function useEventCardStagingOpen(): boolean {
  const offers = useGrantedUnitOffers()
  const transport = useEventCardTransportGainInfo()
  return offers.length > 0 || transport !== null
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Special Research order — the purchased card picked face up (sc-boardgame/ui-browser#90).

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
  canConfirm: boolean
  canDecline: boolean
}

const NO_SPECIAL_RESEARCH_ROW: SpecialResearchRow = {
  visible: false,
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
    canConfirm: command !== null,
    canDecline: choice.drawEventCard !== null,
  }
}

// ── In-play card panels: a Leadership card's held units in flight ─────────────────────────────
// The area ring highlight for a `'heldUnits'` placement drag — the same presence check
// `AreaMarkers`' `accepts` runs, so a lit area and an accepting area are one set.

export function useHeldUnitsDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = usePlacementStore((s) => s.drag)
  useLiveLegalSeq()
  if (drag?.kind !== 'heldUnits') return false
  return liveAcceptsHeldUnitsDrop(drag.cardKey, uiPlanetId, areaIndex)
}

// ── Leadership-card resolutions composed on the board (Storage Facilities, Emperor Arcturus I) ──

const NO_ARCTURUS_OPTIONS: ArcturusOptions = { planets: [], seats: [], picks: 2, firstPlayer: null }

/** What Emperor Arcturus I's planet screen offers (`leadershipResolution.ts`'s `arcturusOptions`):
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
export function useRegroupingTokens(): Pick<RegroupingTokenChoice, 'cap' | 'source'> | null {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  if (!live) return null
  return regroupingTokenChoice(legal)
}

// ── Heroes: the hero staging tile ──────────────────────────────────────────────────────────────
// The tile's content (`heroPlacement.ts`, a presence check over `legal`) and the area ring
// highlight while it is in flight — the same check `AreaMarkers`' `accepts` runs, so a lit area
// and an accepting area are one set.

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

// ── Brood War installation tokens: `PlaceInstallation` (sc-boardgame/ui-browser#100) ──
// The staging tile's gate, and the area ring highlight for an owed installation. The highlight
// is NOT drag-gated — like the Event-card transport gift's route highlight, it lights the
// instant the placement is owed, so the player sees where the token may go before grabbing it,
// and can simply TAP a lit area instead of dragging (`AreaMarkers`' click path).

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
// The reactive halves of `liveGestures.ts`'s Defend section: the staging panel's gates and the
// area highlights for the Defend token and the defended area.

/** The planet the viewer picked the Defend order for (planet-click chooser), while still offered. */
export function useDefendOrderPlanet(): string | null {
  useIsLiveMode()
  useLiveLegalSeq()
  useDefendPlanetStore((s) => s.planet)
  return liveDefendOrderPlanet()
}

/** The viewer's own open Defend order, or `null`. */
export function useDefendInProgress(): DefendInProgress | null {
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
