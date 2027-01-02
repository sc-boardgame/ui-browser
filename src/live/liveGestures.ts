/**
 * liveGestures — the scene-facing action layer that bridges map gestures to real commands in
 * live mode. This is the ONLY surface `src/scene/` touches: a set of stable, synchronous
 * functions that read `useLiveStore.getState` / `useConsoleStore.getState` at call time, consult
 * the pure `commandBridge` matchers, and either submit directly through the shared session
 * (`sessionRegistry`) or open the shared chooser popover.
 */
import {
  idKey,
  labelCommand,
  topFrame,
  toResolution,
  withPayment,
  withResolution,
  withRetreatUnits,
} from 'sc-console/core'
import type {
  CombatCardSlot,
  Command,
  EventCardId,
  FmtCtx,
  LabelCtx,
  ModuleType,
  PlayerView as WirePlayerView,
  PlayEventCard,
  ResolutionBearingCommand,
  ResolutionModel,
  ResolutionSelection,
  ResolveDrawnEventCard,
  RouteId,
  TransportId,
  UnitId,
} from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { requestConfirm } from '../state/confirmStore'
import { cardId } from '../engine/types'
import type { CardId, Race, ResourceCost, SetupStep } from '../engine/types'
import { isLiveMode } from './liveMode'
import { useLiveStore } from './liveStore'
import { getLiveSession } from './sessionRegistry'
import { uiToEnginePlanetId } from './projection/planetIdMap'
import { uiRaceToWireRace, wireEventCardId } from './projection/projectCatalog'
import {
  collapsePaymentVariants,
  selectConstructionPayment,
  stagedToPaymentWire,
} from './buildPayment'
import {
  battleDecisionGroups,
  cardFundedBuildingOrModuleChoiceIn,
  cardFundedTechnologyChoiceIn,
  cloakWithdrawalDestinationCandidates,
  combatChoiceCandidateIds,
  conquestPointTokenOffer,
  defendInProgress,
  draggedUnitOf,
  heldUnitIdsOnCard,
  heldUnitsMovableFromCard,
  installationFallbackName,
  installationPlacementOffer,
  isOpenDefendArea,
  leadershipCardKeysAcceptingBuild,
  matchAssignSupport,
  matchBattleConfirm,
  matchBuildBase,
  matchBuildTransport,
  matchBuildUnitDrop,
  matchBuildUnitOntoLeadershipCard,
  matchBuildWorkers,
  matchCardFundedBuildingOrModulePurchase,
  matchCardFundedTechnologyPurchase,
  matchChooseFaction,
  matchCloakWithdrawalDecline,
  matchCloakWithdrawalDestinations,
  matchCombatChoice,
  matchDeclineBase,
  matchDeclineHeroRespawn,
  matchDeclineStrategyChoice,
  matchDefendUnitDrop,
  matchDestroyBase,
  matchDestroyTransport,
  matchDestroyUnit,
  giftDestroysUnits,
  matchGainUnitsChoice,
  matchHeldUnitsDrop,
  matchHeroDrop,
  matchLiftBase,
  matchPairSkirmish,
  matchPassBuildStep,
  matchPassDefendMoveUnits,
  matchPassResearchStep,
  matchPassStartOfBattleAbilities,
  matchPlaceBase,
  matchPlaceCombatCard,
  matchPlaceConquestPointToken,
  matchPlaceInstallation,
  matchPlaceOrder,
  matchPlacePlanet,
  matchPlaceZAxisRouteMajor,
  matchPlaceZAxisRouteMinor,
  matchPsiDisruptorPlanetClick,
  matchPsiDisruptorRetreatDrop,
  matchPurchaseBuildingOrModule,
  matchPurchaseTechnology,
  matchRecallDrop,
  matchRelocateUnitsDrop,
  matchResolveSkirmish,
  matchRevealedFollowUp,
  matchRevealOrder,
  matchStartingForces,
  matchUnassignSupport,
  matchUnitDrop,
  matchUnpairSkirmish,
  matchUnplaceCombatCard,
  matchUseDefendOrder,
  matchUseDefendOrderOnPlanet,
  matchUseIndustrialStrategy,
  revealedFollowUpNote,
  sourceUiPlanetOf,
  submitDirect,
  undrivenBattleCommands,
  upgradeEquals,
  viewerOwnsTopOrder,
  VIEWPORT_DRIVEN_BATTLE_COMMANDS,
  withResolutionPayment,
} from './commandBridge'
import type {
  DefendInProgress,
  LeadershipCardLookup,
  SubmitOutcome,
  UndrivenBattleCommand,
} from './commandBridge'
import { asPlayEventCard } from './cardFundedPurchase'
import {
  leadershipCommitCommand,
  regroupingTokenChoice,
  regroupingTokensCommand,
} from './leadershipResolution'
import type { LeadershipResolutionDraft } from './leadershipResolution'
import type { ProjectionIndex } from './projection/projectView'
import { useChooserStore } from './hud/chooserStore'
import type { ChooserExtraRow } from './hud/chooserStore'
import { toastLinesForOutcome, useLiveToastStore } from './hud/liveToasts'
import { useUiStore } from '../state/uiStore'
import type { DragKind } from '../state/uiStore'
import {
  setSetupPlacementGround,
  SETUP_FIRST_PLANET_TARGET_ID,
  setupGhostTargetId,
  useSetupPlacementStore,
} from '../state/setupPlacementStore'
import type { SetupPlacementDrag, ZAxisEndpoint } from '../state/setupPlacementStore'
import { resolveSceneDropTarget } from './sceneDrop'
import { getLiveCameraController } from './cameraRegistry'
import { deriveSetupPlacementGhosts } from './setupPlacementGhosts'
import { candidateGridKey, cycleCandidateIndex } from './setupPlacementCycle'
import { areaAcceptsRosterUnit, basePlanetUiId, routeAcceptsTransport } from './setupForces'
import { scenarioEventCardCommand } from './scenarioEventCards'
import { useStartingForcesStore } from '../state/startingForcesStore'
import { zAxisMajorEndpoints, zAxisMinorEndpointsFor } from './setupZAxis'
import { zAxisSnapId } from './projection/galaxyLayout'
import type { CombatBattleStep } from '../state/combatTypes'
import { battleFrameOf } from './projection/projectBattle'
import { battlePresence } from './projection/battlePresence'
import {
  clearRetreatDraft,
  draftAfterDrop,
  draftAfterUndo,
  owedRetreat,
  retreatOffer,
  useRetreatDraftStore,
} from './retreatDraft'
import type { OwedRetreat, RetreatDraft } from './retreatDraft'
import { unitTokenId } from './fx/boardPieces'
import { settleDroppedPiece } from './fx/boardFx'
import {
  activeEventCardTargets,
  eventCardCommandForRouteClick,
  eventCardRouteEndTargetForClick,
  eventCardTargetOptionForAreaClick,
  selectedEventCardPlan,
} from './eventCardTargeting'
import { eventCardTargetKey } from './eventCardTargets'
import type { EventCardTarget } from './eventCardTargets'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { grantedTransportGiftModel, grantedTransportOffer } from './grantedUnits'
import type { GrantedTransportOffer } from './grantedUnits'
import { handDiscardState } from './handDiscard'
import type { HandDiscardState } from './handDiscard'
import { useHandDiscardStore } from './hud/handDiscardStore'
import {
  offerByKey,
  projectStartOfBattleOffers,
  retreatCardCommand,
  startOfBattleOffersFromLegal,
} from './startOfBattleAbilities'
import type { StartOfBattleAbilityCard, StartOfBattleOffer } from './startOfBattleAbilities'
import { useStartOfBattleAbilityStore } from './hud/startOfBattleAbilityStore'
import { isSpectator } from '../state/combatModel'
import { useCombatStore } from '../state/combatStore'
import { specialResearchChoice, specialResearchConfirmCommand } from './specialResearch'
import type { SpecialResearchChoice } from './specialResearch'
import { useSpecialResearchPickStore } from './hud/specialResearchPickStore'
import { defendOfferedOn, useDefendPlanetStore } from './defendPlanetStore'
import { handleSacrificeUnitClick } from './ultimateSacrifice'

/** Structural drag payload — typed here (not imported from `scene/dnd/types`) to keep the import
 *  boundary one-directional (`scene → live`). Matches the scene's `DragPayload` shape. */
export interface LiveDragPayload {
  kind: string
  id: string
  from?: string
  /** Mirrors `scene/dnd/types.ts`'s `DragPayload.memberIndex`. Unset outside live mode. */
  memberIndex?: number
  /** Mirrors `scene/dnd/types.ts`'s `DragPayload.fromAreaIndex`. */
  fromAreaIndex?: number
}

/** Screen anchor for a chooser popover (clamped by the component). */
export interface ScreenAnchor {
  x: number
  y: number
}

// ── live-mode gate + pointer tracking ───────────────────────────────────────────────────────

/** True when the map is in live mode (an active seat + the `mapLive` toggle on). */
export function liveModeActive(): boolean {
  const { activeSeat, mapLive } = useConsoleStore.getState()
  return isLiveMode({ activeSeat, mapLive })
}

/**
 * Last observed pointer position — used to anchor a chooser opened from a gesture (a drop) that
 * carries no coordinates of its own. Updated by `LiveHud`'s window listener via `notePointer`.
 */
let lastPointer: ScreenAnchor = { x: 0, y: 0 }
export function notePointer(x: number, y: number): void {
  lastPointer = { x, y }
}
function anchorOr(anchor?: ScreenAnchor): ScreenAnchor {
  return anchor ?? lastPointer
}

// ── formatting contexts (built from the session + last projected wire view) ─────────────────

function buildFmtCtx(): FmtCtx {
  const session = getLiveSession()
  return { viewer: session?.activeSeat ?? null, catalog: session?.catalog }
}

/** The `LabelCtx` the chooser rows need (catalog + routes + view). A face-down `RevealOrder` is
 *  never labeled with its planet — that type↔planet binding is withheld from every viewer by
 *  design (`PLAN-BG-060`, `docs/architecture.md §6`), so no `orderStacks`/`orderLocations` is
 *  threaded. */
export function liveLabelCtx(): LabelCtx {
  const session = getLiveSession()
  const wire = useLiveStore.getState().wireView
  return {
    catalog: session?.catalog,
    routes: wire?.state.routes.map((r) => r.value),
    // `wireView` IS a `PlayerView` (just `| null` here instead of `| undefined`), so this is a
    // bare rename, not a lookup.
    view: wire ?? undefined,
  }
}

// ── submit + report ─────────────────────────────────────────────────────────────────────────

export function reportOutcome(outcome: SubmitOutcome): void {
  const lines = toastLinesForOutcome(outcome, buildFmtCtx())
  if (!lines) return // success — the board moving is the feedback
  report(lines)
}

function report(lines: string[]): void {
  useLiveToastStore.getState().push(lines)
  // Mirror into consoleStore.notices (existing cap-20 path) so the panel's history agrees.
  useConsoleStore.getState().pushNotice(lines.join(' — '))
}

/**
 * Submit `cmd` verbatim and report the outcome — the one shared submit path every
 * fire-and-forget gesture in this file funnels through. Exported for that last caller; every
 * other caller here is already in this module.
 */
export async function submitAndReport(cmd: Command): Promise<void> {
  // Every surface that composes an editable field (build payments, card sets, unit lists,
  // event-card resolutions) now does so in the HUD and submits directly, so what still reaches
  // this line is a server candidate taken as offered — its editable field already carries the
  // server's canonical value — and it goes straight to the wire like any other.
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, cmd))
}

/** Submit a command chosen from the chooser popover (closes the chooser first). */
export function submitChosen(cmd: Command): void {
  const request = useChooserStore.getState().take()
  if (request?.onPick) {
    request.onPick(cmd)
    return
  }
  void submitAndReport(cmd)
}

/**
 * Submit a Strategy-family command verbatim, bypassing `submitAndReport`'s editable-aspect →
 * `openConfirmFor` branch.
 *
 * Deliberately narrow: throws on any other command type rather than silently accepting one, so a
 * future caller can't casually reuse this to skip the console confirm flow for an unrelated
 * editable command.
 */
export async function submitStrategyChoice(cmd: Command): Promise<void> {
  if (cmd['@type'] !== 'UseSpecializedStrategy') {
    throw new Error(`submitStrategyChoice: not a Strategy-family bend command: ${cmd['@type']}`)
  }
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, cmd))
}

function openChooser(
  candidates: Command[],
  anchor?: ScreenAnchor,
  extraRows?: ChooserExtraRow[],
  note?: string,
  settle?: { onPick: (cmd: Command) => void; onDismiss: () => void },
): void {
  const a = anchorOr(anchor)
  useChooserStore
    .getState()
    .open({ candidates, screenX: a.x, screenY: a.y, extraRows, note, ...settle })
}

type LiveSession = NonNullable<ReturnType<typeof getLiveSession>>
type Composition = ReturnType<typeof stagedToPaymentWire>

/** Toasts `message` and returns it as the failed outcome. */
function fail(message: string): SubmitOutcome {
  const outcome: SubmitOutcome = { kind: 'error', message }
  reportOutcome(outcome)
  return outcome
}

function failUnderpaid(
  { needed, available }: Extract<Composition, { kind: 'insufficient' }>,
  purpose: string,
): SubmitOutcome {
  return fail(
    `not enough staged workers to pay ${purpose} — needs ${needed.crystal} minerals/` +
      `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
  )
}

/** Submits a command paid with staged workers. `spent` tells the caller what to take off the staging. */
async function submitPaid(
  session: LiveSession,
  composition: Composition,
  purpose: string,
  withStagedPayment: (payment: Extract<Composition, { spent: unknown }>['wire']) => Command,
): Promise<SubmitOutcome> {
  if (composition.kind === 'insufficient') return failUnderpaid(composition, purpose)
  const outcome = await submitDirect(session, withStagedPayment(composition.wire))
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

/**
 * Picks the discounted or plain variant from the staged payment, or asks when it can't tell.
 * `reserved`: see `selectConstructionPayment`.
 */
function submitConstruction(
  session: LiveSession,
  candidates: readonly Command[],
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  index: ProjectionIndex,
  what: 'build' | 'purchase',
  reserved?: ResourceCost,
): Promise<SubmitOutcome> {
  const cards = useGameStore.getState().localPlayer.resourceCards
  const { chosen, composition } = selectConstructionPayment(
    candidates,
    staged,
    cards,
    cost,
    index,
    reserved,
  )
  if (chosen === undefined)
    return chooseConstruction(session, candidates, staged, cost, index, what)
  if (!('payment' in chosen))
    return Promise.resolve({ kind: 'error', message: 'unexpected candidate' })
  return submitPaid(session, composition, `for this ${what}`, (payment) =>
    withPayment(chosen, payment),
  )
}

/**
 * The chooser fallback for a staged construction (`BuildUnit`/`BuildWorkers`/`BuildTransport`/
 * `BuildBase`/`PurchaseBuildingOrModule`/`BuildUnitOntoLeadershipCard`) that
 * `selectConstructionPayment` could not narrow to one candidate (ui-browser#136).
 */
function chooseConstruction(
  session: LiveSession,
  candidates: readonly Command[],
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  index: ProjectionIndex,
  what: string,
): Promise<SubmitOutcome> {
  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, cost, index)
  if (composition.kind === 'insufficient')
    return Promise.resolve(failUnderpaid(composition, 'for this build'))
  // Worker-paid/token-assisted twins become identical once the staged payment replaces theirs (#134).
  const paid = collapsePaymentVariants(candidates).map((c) =>
    'payment' in c ? { ...c, payment: composition.wire } : c,
  )
  return new Promise((resolve) => {
    openChooser(paid, undefined, undefined, undefined, {
      onPick: (cmd) => {
        void submitDirect(session, cmd).then((outcome) => {
          const reported: SubmitOutcome =
            outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
          reportOutcome(reported)
          resolve(reported)
        })
      },
      onDismiss: () => resolve({ kind: 'error', message: `${what} cancelled` }),
    })
  })
}

// ── unit drop: the one shared resolver ──
// `AreaMarkers.tsx`'s single `onDrop` must be able to mean Move/Transport and Recall
// without growing a parallel branch per command, so the dispatch lives HERE, in one resolver the
// drop target calls by its original name and signature.

/**
 * Everything a unit-drop matcher may consult, resolved ONCE per gesture.
 *
 * `draggedUnit` and `sourceUiPlanetId` are derived here rather than inside each matcher so two
 * matchers can never disagree about which unit was picked up or where it came from.
 */
export interface UnitDropGesture {
  payload: LiveDragPayload
  legal: readonly Command[]
  index: ProjectionIndex
  wireView: WirePlayerView | null
  toUiPlanetId: string
  toAreaIndex: number
  /** The one unit the drag names, or `undefined` — see `commandBridge.draggedUnitOf` for the
   *  three reasons it can be absent and why every matcher must degrade toward OFFERING. */
  draggedUnit: UnitId | undefined
  /** The ui planet the dragged group sits on, or `undefined` for an unrecognised group id. */
  sourceUiPlanetId: string | undefined
}

/** One reading of a unit drop. Returns the legal commands IT could explain — never filters or
 *  reorders another matcher's, never submits. */
type UnitDropMatcher = (g: UnitDropGesture) => readonly Command[]

/**
 * Every matcher whose command could explain a unit drop, consulted in order; the resolver offers
 * the UNION. Appending is the whole extension mechanism — a new mover adds one entry here and
 * one pure matcher in `commandBridge.ts`, and touches nothing else.
 *
 * Two properties make the union safe, and a new entry must preserve both:
 * 1. **Disjoint by `@type`.**
 * 2. **Pure and presence-only.**
 */
const UNIT_DROP_MATCHERS: readonly UnitDropMatcher[] = [
  (g) =>
    matchUnitDrop(g.legal, g.index, {
      groupId: g.payload.id,
      toUiPlanetId: g.toUiPlanetId,
      toAreaIndex: g.toAreaIndex,
      memberIndex: g.payload.memberIndex,
    }).candidates,
  // Mobilize: UseRecall — frame-gated on the open MobilizeFrame, source planet UNCONSTRAINED, so
  // this is the one matcher here that reads `g.wireView` rather than `g.index`. `g.wireView` is
  // only `null` when no live view has been projected yet, in which case there is no open frame
  // either — degrades to no candidates, same as every other matcher's absent precondition.
  (g) =>
    g.wireView
      ? matchRecallDrop(g.legal, g.wireView, {
          draggedUnit: g.draggedUnit,
          toUiPlanetId: g.toUiPlanetId,
          toAreaIndex: g.toAreaIndex,
        }).candidates
      : [],
  // Fourth and LAST entry, appended per this array's own rule ("a new mover adds one entry here…
  // and touches nothing else"): a `RelocateUnitsChoice`-carrying `PlayEventCard`/
  // `ResolveDrawnEventCard`, composed with the dragged group's own units.
  (g) =>
    matchRelocateUnitsDrop(g.legal, g.index, {
      groupId: g.payload.id,
      toUiPlanetId: g.toUiPlanetId,
      toAreaIndex: g.toAreaIndex,
      memberIndex: g.payload.memberIndex,
    }).candidates,
  // Brood War Defend order (`DEF-BW-030`): MoveUnitForDefend / TransportUnitForDefend into the open
  // DefendFrame's own area — frame-gated like UseRecall, so it reads `g.wireView`. See the Defend
  // section at the bottom of this file and of `commandBridge.ts`.
  (g) =>
    matchDefendUnitDrop(g.legal, g.index, g.wireView, {
      groupId: g.payload.id,
      toUiPlanetId: g.toUiPlanetId,
      toAreaIndex: g.toAreaIndex,
      memberIndex: g.payload.memberIndex,
    }).candidates,
  // Psi-Disruptor: the retreat off the chosen planet — the same drag as a battle Retreat, keyed on
  // the destination (`commandBridge.ts`'s Psi-Disruptor section).
  (g) =>
    matchPsiDisruptorRetreatDrop(g.legal, g.index, {
      draggedUnit: g.draggedUnit,
      sourceUiPlanetId: g.sourceUiPlanetId,
      toUiPlanetId: g.toUiPlanetId,
      toAreaIndex: g.toAreaIndex,
    }).candidates,
]

/**
 * The shared candidate computation behind BOTH `liveAcceptsUnitDrop` (the hover hit-test
 * predicate) and `submitUnitDrop` (the drop resolver) — one function, so the highlight can never
 * disagree with what the drop actually does. Pure `getState` reads, no fetch: this runs during
 * hover hit-testing.
 */
export function unitDropCandidates(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): Command[] {
  const { legal, index, wireView } = useLiveStore.getState()
  if (!legal || !index) return []
  const gesture: UnitDropGesture = {
    payload,
    legal,
    index,
    wireView,
    toUiPlanetId,
    toAreaIndex,
    draggedUnit: draggedUnitOf(index, payload.id, payload.memberIndex),
    sourceUiPlanetId: sourceUiPlanetOf(index, payload.id),
  }
  const candidates: Command[] = []
  for (const matcher of UNIT_DROP_MATCHERS) candidates.push(...matcher(gesture))
  return candidates
}

/**
 * Hot-path drop-target predicate. Live mode: accept only where the bridge has ≥1 candidate from
 * ANY matcher — read synchronously from the cached legal set, never a fetch.
 */
export function liveAcceptsUnitDrop(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  if (payload.kind !== 'unitGroup') return false
  if (!liveModeActive()) return true
  if (currentRetreat()) return retreatDraftAfterDrop(payload, toUiPlanetId, toAreaIndex) !== null
  return unitDropCandidates(payload, toUiPlanetId, toAreaIndex).length > 0
}

/**
 * The single live resolution of a unit drop. Consults every matcher whose command could explain
 * this gesture and offers the union: Move/Transport, and later Recall / LiftBase. While a retreat is
 * owed nothing else can move, and the drop adds to that.
 */
export function submitUnitDrop(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  if (currentRetreat()) {
    dropRetreatingUnit(payload, toUiPlanetId, toAreaIndex)
    return
  }
  const candidates = unitDropCandidates(payload, toUiPlanetId, toAreaIndex)
  if (candidates.length === 0) return
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

/** Whether a `routeMarker` drag may START. */
export function routeMarkerDraggable(uiMarkerId?: string): boolean {
  if (!liveModeActive()) return true
  if (uiMarkerId === undefined) return false
  return relocateTransportDraggable(uiMarkerId)
}

/**
 * Report a unit drag's release that no drop target accepted.
 *
 * Says WHAT is true ("no legal move…"), never WHY.
 */
export function reportUnitDropMiss(
  _payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  if (!liveModeActive()) return
  reportOutcome({
    kind: 'error',
    message: `no legal move for this unit into ${toUiPlanetId} area ${toAreaIndex + 1}`,
  })
}

// ── LiftBase: base-token drop ──
// A SEPARATE `DragKind` ('base'), not a `UNIT_DROP_MATCHERS` entry — the dragged token is never
// a 'unitGroup', so it never reaches `unitDropCandidates` at all.

/** Hot-path predicate for a base-token drop onto a specific area — read synchronously from the
 *  cached legal set + last projected wire view, never a fetch. Used by `AreaMarkers.tsx`'s
 *  extended `accepts` for the `'base'` kind. */
export function liveAcceptsLiftBaseDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  return matchLiftBase(legal, wireView, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

/** Resolve + act on a base-token drop onto a specific area: 0 candidates → no-op (belt and
 *  braces — the target wouldn't have accepted the drop otherwise); 1 → `submitAndReport`
 *  (direct submit, no confirm); >1 is not expected (`matchLiftBase` filters to one planet's own
 *  base) but falls back to the chooser like every other matcher here. */
export function submitLiftBaseDrop(toUiPlanetId: string, toAreaIndex: number): void {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return
  const { candidates } = matchLiftBase(legal, wireView, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) return
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

// ── entity click → Destroy chooser ──
// Reuses the SAME `useChooserStore`/`CommandChooser` popover planets and order stacks already
// open — never a second popover, never a targeting mode.

/** One destroy candidate → a chooser row that awaits `requestConfirm` before submitting. Labeled
 *  via the SAME `labelCommand` every other chooser row already uses, so a destroy row reads
 *  identically to the rest of the popover (e.g. "destroy Marine (raynor) area 1"). */
function destroyRow(cmd: Command): ChooserExtraRow {
  return {
    label: labelCommand(cmd, liveLabelCtx()),
    onPick: () => {
      void (async () => {
        const detail = labelCommand(cmd, liveLabelCtx())
        if (!(await requestConfirm({ title: 'Destroy this?', detail }))) return // Deny → nothing sent
        await submitAndReport(cmd) // Confirm → submit exactly once
      })()
    },
  }
}

/**
 * Open the destroy chooser for `candidates`, or do nothing at all when there are none.
 * `candidates: []` on the request itself — every row is an `extraRows` destroy row, not a plain
 * command row, so `CommandChooser` (unchanged) renders only the destroy list + the persistent
 * "open in console" row.
 */
function openDestroyChooser(candidates: Command[], anchor?: ScreenAnchor): void {
  if (candidates.length === 0) return
  openChooser([], anchor, candidates.map(destroyRow))
}

/**
 * A unit-token CLICK — the third branch of `useDragToken.ts`'s pointer-up split: a release
 * within the click threshold of the press, which never reaches here for a genuine commit or a
 * genuine drag-miss. Resolves the ONE pressed instance's wire `UnitId` via per-unit drag
 * identity and offers its destroy, if any. An owed Ultimate Sacrifice takes the click first.
 */
export function handleUnitEntityClick(payload: LiveDragPayload, anchor?: ScreenAnchor): void {
  if (!liveModeActive() || handleSacrificeUnitClick(payload)) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index || payload.memberIndex === undefined) return
  const unit = index.unitsByGroup.get(payload.id)?.[payload.memberIndex]
  if (!unit) return // a stale index (e.g. the unit moved/died since press) — no unit to destroy
  openDestroyChooser(matchDestroyUnit(legal, unit).candidates, anchor)
}

/**
 * A base marker CLICK. Returns true when it had a candidate to offer, mirroring
 * `handleSetupAreaClick`/`handleOrderStackClick`'s own "did I act" return convention (the caller
 * uses it to decide whether to `e.stopPropagation`); per §4.3 the click itself stays silent
 * either way when there is nothing to offer.
 */
export function handleBaseClick(uiBaseId: string, anchor?: ScreenAnchor): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  // [sc-boardgame/ui-browser#32] Keyed by the BASE, not its planet — a planet holds one base per
  // area, and a planet-keyed lookup could only ever resolve one of them.
  const base = index.baseIdByUiBase.get(uiBaseId)
  if (!base) return false
  const { candidates } = matchDestroyBase(legal, base)
  openDestroyChooser(candidates, anchor)
  return candidates.length > 0
}

/** A transport (route marker) CLICK. Same shape as `handleBaseClick` above. */
export function handleTransportClick(uiMarkerId: string, anchor?: ScreenAnchor): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  const transport = index.transportIdByUiMarker.get(uiMarkerId)
  if (!transport) return false
  const { candidates } = matchDestroyTransport(legal, transport)
  openDestroyChooser(candidates, anchor)
  return candidates.length > 0
}

// ── order-stack click → RevealOrder → follow-up ──

/** Whether a reveal is currently pending (top frame is an ExecutionFrame with a revealed order). */
function revealPending(wireView: ReturnType<typeof useLiveStore.getState>['wireView']): boolean {
  if (!wireView) return false
  const top = topFrame(wireView)
  return top !== undefined && top['@kind'] === 'ExecutionFrame' && top.revealed !== null
}

/**
 * What (if anything) clicking this planet's order stack would do right now (drives the scene
 * affordance and the click handler). `reveal` = a legal RevealOrder targets THIS planet;
 * `follow` = a reveal is pending and its single revealed order has legal Execute/ TakeEventCard
 * follow-ups.
 */
export function orderStackActionable(uiPlanetId: string): 'reveal' | 'follow' | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return null
  if (matchRevealOrder(legal, { uiPlanetId }).candidates.length > 0) return 'reveal'
  const engineId = uiToEnginePlanetId(uiPlanetId)
  if (
    revealPending(wireView) &&
    engineId !== undefined &&
    viewerOwnsTopOrder(wireView, engineId) &&
    matchRevealedFollowUp(legal).candidates.length > 0
  ) {
    return 'follow'
  }
  return null
}

/** Handle a click on the top of a planet's order stack. Returns true if it acted (so the scene
 *  can stop the click from also focusing the camera). */
export function handleOrderStackClick(uiPlanetId: string, anchor?: ScreenAnchor): boolean {
  const kind = orderStackActionable(uiPlanetId)
  if (kind === null) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  if (kind === 'reveal') {
    const { candidates } = matchRevealOrder(legal, { uiPlanetId })
    // The click named a planet, and `matchRevealOrder` now matches on planet directly (bf6039b),
    // so the common case is exactly one candidate: THIS planet's own `RevealOrder`, submitted
    // verbatim.
    if (candidates.length === 1) void submitAndReport(candidates[0]!)
    else openChooser(candidates, anchor)
    return true
  }
  // Follow-up: the revealed order's two legal follow-ups.
  //
  // Exception (ui-browser #122): when Execute is missing from the offer (a Brood War special
  // order with a full Special Order Pool, `SPO-BW-035`), the lone Take-Event-Card candidate is
  // NOT direct-submitted.
  const { candidates } = matchRevealedFollowUp(legal)
  const { wireView } = useLiveStore.getState()
  const note = wireView ? revealedFollowUpNote(legal, wireView) : null
  if (note !== null) openChooser(candidates, anchor, undefined, note)
  else if (candidates.length === 1) void submitAndReport(candidates[0]!)
  else openChooser(candidates, anchor)
  return true
}

// ── planet click → PlaceOrder (§3.5) ─────────────────────────────────────────────────────────

/**
 * Handle a Planning planet click. Not live, or no legal `PlaceOrder`s for this planet ⇒ no-op.
 * Live + candidates ⇒ a chooser listing the order types only (no extra "focus planet" row).
 */
export function handlePlanetClick(uiPlanetId: string, anchor?: ScreenAnchor): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  // Psi-Disruptor: the holder picks a planet with a click (`ChoosePsiDisruptorPlanet`).
  const psi = matchPsiDisruptorPlanetClick(legal, index, { uiPlanetId }).candidates
  if (psi.length > 0) {
    void submitAndReport(psi[0]!)
    return
  }
  // The Brood War Defend order is placed on the same Planning turn an ordinary order would be, so
  // it sits in the same chooser as one "Defend order" row. `UseDefendOrder` also names the area, so
  // the row submits nothing: it puts up the Defend token (`hud/staging/DefendOrderStaging.tsx`),
  // which the player drags onto one of this planet's lit areas.
  const candidates = matchPlaceOrder(legal, index, { uiPlanetId }).candidates
  const defend = defendOfferedOn(legal, uiPlanetId)
  if (candidates.length === 0 && !defend) return
  const extraRows = defend
    ? [
        {
          label: `place a Defend order on ${liveDefendOrderPlanetName(uiPlanetId)}`,
          order: 'defend' as const,
          onPick: () => useDefendPlanetStore.getState().choose(uiPlanetId),
        },
      ]
    : undefined
  openChooser(candidates, anchor, extraRows)
}

// ── BuildUnit DOM→scene drop ──

/** Hot-path predicate for a build-tile drop onto a specific area — read synchronously from the
 *  cached legal set + last projected wire view, never a fetch. Used both by the AreaMarkers'
 *  extended `accepts` (the actual hit-test target, via `buildDrop.ts`) and by the reactive
 *  highlight hook (`liveReact.useBuildDropHighlight`). */
export function liveAcceptsBuildDrop(
  unitDefId: string,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  return (
    matchBuildUnitDrop(legal, wireView, { unitDefId, toUiPlanetId, toAreaIndex }).candidates
      .length > 0
  )
}

/** Resolve + act on a build-tile drop onto a specific area: 0 candidates → no-op (belt and
 *  braces — the target wouldn't have accepted the drop otherwise); 1 → `submitAndReport` (which,
 *  since a `BuildUnit` always needsConfirm, routes to `openConfirmFor`); >1 → the chooser (whose
 *  row click also goes through `submitAndReport`, so it still lands on the confirm/editor flow). */
export function submitBuildDrop(
  unitDefId: string,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return
  const candidates = collapsePaymentVariants(
    matchBuildUnitDrop(legal, wireView, { unitDefId, toUiPlanetId, toAreaIndex }).candidates,
  )
  if (candidates.length === 0) return
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

// ── staging → map placement: one composed BuildUnit ──

/**
 * Submit ONE composed `BuildUnit` for a parking-space → map unit placement, and REPORT THE
 * OUTCOME TO THE CALLER — unlike every other gesture in this file, which is fire-and-forget. The
 * caller (`hud/build/placementDrag.ts`) owns the parking cart and must put the dragged item back
 * on a rejection, so it needs the answer, not just the toast.
 */
export async function submitBuildPlacement(
  unitDefId: string,
  toUiPlanetId: string,
  toAreaIndex: number,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  reserved?: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, wireView, index } = useLiveStore.getState()
  if (!session || !legal || !wireView || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildUnitDrop(legal, wireView, {
    unitDefId,
    toUiPlanetId,
    toAreaIndex,
  })
  if (candidates.length === 0) {
    return fail("You can't build that here.")
  }
  // §5.4/(#9): `matchBuildUnitDrop` filters on unit AND areaIndex within the frame's planet, so
  // >1 is reachable for two reasons now — a tech-required unit's alternative `destroys` sets
  // (Guardian/Archon), OR a special Build order's discounted/non-discounted pair of the SAME
  // build (`SPO-BG-060`, sc-boardgame/ui-browser#9).
  return submitConstruction(session, candidates, staged, cost, index, 'build', reserved)
}

// ── staging → map: BuildWorkers / BuildTransport ──
// Both gestures REPORT THE OUTCOME to the caller, exactly like `submitBuildPlacement` above and
// for the same reason: `hud/build/placementDrag.ts` owns the parking cart and must restore the
// dragged item on a rejection.

/**
 * Submit the legal `BuildWorkers` for the player's currently open Build order (there is at most
 * one — the engine's `legalBuildWorkers` offers a single candidate, `count` always `1`),
 * carrying `cost`'s worth of the currently staged workers as payment.
 */
export async function submitBuildWorkersPlacement(
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildWorkers(legal)
  if (candidates.length === 0) {
    return fail("You can't build a worker now.")
  }
  // `chosen === undefined` means it couldn't (a genuine, otherwise-unexplained multi-way case),
  // so fall back to the chooser exactly as before.
  return submitConstruction(session, candidates, staged, cost, index, 'build')
}

/**
 * Submit the legal `BuildTransport` for `uiRouteId` (a route or z-axis snappoint, resolved by
 * `live/buildDrop.ts`'s `resolveTransportPlacementTarget`), carrying `cost`'s worth of the
 * currently staged workers as payment.
 */
export async function submitBuildTransportPlacement(
  uiRouteId: string,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  reserved?: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const route = index.routeIdByUiRoute.get(uiRouteId)
  if (route === undefined) {
    return fail('unknown route')
  }

  const { candidates } = matchBuildTransport(legal, { route })
  if (candidates.length === 0) {
    return fail("You can't build a transport here.")
  }
  return submitConstruction(session, candidates, staged, cost, index, 'build', reserved)
}

// ── Setup area click → PlaceBase / DeclineBasePlacement (§3.5) ────────────────────────────────

/** Handle a Setup area-anchor click. Submits the matching `PlaceBase`; offers
 *  `DeclineBasePlacement` in the chooser when both are legal. Returns true if it acted. */
export function handleSetupAreaClick(
  uiPlanetId: string,
  areaIndex: number,
  anchor?: ScreenAnchor,
): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  const base = matchPlaceBase(legal, index, { uiPlanetId, areaIndex }).candidates
  const decline = matchDeclineBase(legal).candidates
  const candidates = [...base, ...decline]
  if (candidates.length === 0) return false
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return true
  }
  openChooser(candidates, anchor)
  return true
}

// ── Build overlay Next-step button → PassBuildStep ──

/**
 * Submit the legal `PassBuildStep` for the current Build order, VERBATIM. Fire-and-forget, like
 * every other map gesture in this file: `PassBuildStep` has no `editable` aspect, so
 * `submitAndReport` always takes the direct-submit branch, never `openConfirmFor`.
 */
export function submitPassBuildStep(): void {
  const { legal } = useLiveStore.getState()
  if (!legal) return
  const { candidates } = matchPassBuildStep(legal)
  if (candidates.length === 0) return // belt-and-braces: the button is disabled in this case
  // At most one `PassBuildStep` is ever legal — one open BuildFrame per acting player.
  void submitAndReport(candidates[0]!)
}

// ── Buildings/Modules page: parking → map/anywhere-outside ──

/**
 * Submit the legal `PurchaseBuildingOrModule` for one specific upgrade (a building level or a
 * module type+race), carrying `cost`'s worth of the currently staged workers as payment.
 */
export async function submitPurchaseBuildingOrModulePlacement(
  gesture:
    | { kind: 'building'; buildingDefId: string }
    | { kind: 'module'; moduleDefId: { race: Race; type: ModuleType } },
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  reserved?: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  // The gesture arrives in the UI-side `Race` casing (`PlacementDrag.moduleDefId`, `engine/types.
  // ts`'s lowercase enum); `matchPurchaseBuildingOrModule` compares against the WIRE upgrade shape
  // (uppercase) — convert here, the one place a UI-facing gesture crosses into the bridge.
  const wireGesture: Parameters<typeof matchPurchaseBuildingOrModule>[1] =
    gesture.kind === 'building'
      ? gesture
      : {
          kind: 'module',
          moduleDefId: {
            race: uiRaceToWireRace(gesture.moduleDefId.race),
            type: gesture.moduleDefId.type,
          },
        }
  const { candidates } = matchPurchaseBuildingOrModule(legal, wireGesture)
  if (candidates.length === 0) {
    return fail("You can't buy that now.")
  }
  return submitConstruction(session, candidates, staged, cost, index, 'purchase', reserved)
}

// ── Technology page: staging → anywhere-outside ──
// Structurally the `PurchaseBuildingOrModule` path one command over — no map target, a payment
// composed from staged workers before the release, the outcome REPORTED to the caller so
// `hud/build/placementDrag.ts` can roll the cart item back, and `openConfirmFor` deliberately
// skipped.

/**
 * Submit the legal `PurchaseTechnology` for one specific technology (by the `techName` the
 * offering command itself carried — never re-derived), paying `cost`'s worth of the currently
 * staged workers.
 */
export async function submitPurchaseTechnologyPlacement(
  technologyId: string,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  // A worker-paid/token-assisted pair is one purchase: the staged payment replaces either (#134).
  const candidates = collapsePaymentVariants(
    matchPurchaseTechnology(legal, { technologyId }).candidates,
  )
  if (candidates.length === 0) {
    return fail("You can't buy that technology now.")
  }
  // 1 is defensive only: one `techName` names one purchasable design, and there is no
  // discounted/non-discounted pair to disambiguate. Fall back to the shared chooser rather than
  // picking one silently.
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several legal technology purchases here — choose one' }
  }
  const chosen = candidates[0]!
  if (chosen['@type'] !== 'PurchaseTechnology')
    return { kind: 'error', message: 'unexpected candidate' }

  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, cost, index)
  return submitPaid(session, composition, 'for this technology', (payment) =>
    withPayment(chosen, payment),
  )
}

/**
 * Submit the legal `PassResearchStep` for the current Research order, VERBATIM — the Technology
 * page's own Next-step button, the exact `submitPassBuildStep` shape one command over.
 * `PassResearchStep` carries no `editable` aspect, so `submitAndReport` always takes the
 * direct-submit branch.
 */
export function submitPassResearchStep(): void {
  const { legal } = useLiveStore.getState()
  if (!legal) return
  const { candidates } = matchPassResearchStep(legal)
  if (candidates.length === 0) return // belt-and-braces: the button is disabled in this case
  // At most one `PassResearchStep` is ever legal — one open ResearchFrame per acting player.
  void submitAndReport(candidates[0]!)
}

// ── The CARD-FUNDED technology purchase: staging → anywhere-outside ──
// Structurally `submitPurchaseTechnologyPlacement` directly above — same worker-shaped release,
// same compose-or-toast, same `spent` contract, same deliberate `openConfirmFor` skip.

/**
 * Submit the legal `PlayEventCard` whose resolution buys `technologyId`, paying `price`'s worth
 * of the currently staged workers.
 */
export async function submitCardFundedTechnologyPurchase(
  technologyId: string,
  staged: Readonly<Record<string, number>>,
  price: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchCardFundedTechnologyPurchase(legal, { technologyId })
  if (candidates.length === 0) {
    return fail("Your event card doesn't cover that technology.")
  }
  // `PlayEventCard.cards` is a BATCH, so two distinct batches may each fund the same technology.
  // Defer to the shared chooser rather than picking a batch on the player's behalf.
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several Event cards could fund this purchase — choose one' }
  }
  const chosen = asPlayEventCard(candidates[0]!)
  const found = chosen && cardFundedTechnologyChoiceIn(chosen, technologyId)
  if (!chosen || !found) return { kind: 'error', message: 'unexpected candidate' }

  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, price, index)
  return submitPaid(session, composition, 'for this technology', (payment) =>
    withResolutionPayment(chosen, found.card, technologyId, payment),
  )
}

// ── The CARD-FUNDED building/module purchase: staging → anywhere-outside ──
// `submitCardFundedTechnologyPurchase`'s exact structure, one command over: Base Construction /
// Brilliant Engineering reach the wire as `PlayEventCard` + `PurchaseBuildingOrModuleChoice`,
// never as `PurchaseBuildingOrModule`.

/**
 * Submit the legal `PlayEventCard` whose resolution buys `gesture`'s upgrade (a building level
 * or a module type+race), paying `price`'s worth of the currently staged workers.
 */
export async function submitCardFundedBuildingOrModulePurchase(
  gesture:
    | { kind: 'building'; buildingDefId: string }
    | { kind: 'module'; moduleDefId: { race: Race; type: ModuleType } },
  staged: Readonly<Record<string, number>>,
  price: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const upgrade: Parameters<typeof matchCardFundedBuildingOrModulePurchase>[1]['upgrade'] =
    gesture.kind === 'building'
      ? { '@kind': 'Building', id: gesture.buildingDefId }
      : {
          '@kind': 'Module',
          id: { race: uiRaceToWireRace(gesture.moduleDefId.race), type: gesture.moduleDefId.type },
        }

  const { candidates } = matchCardFundedBuildingOrModulePurchase(legal, { upgrade })
  if (candidates.length === 0) {
    return fail("Your event card doesn't cover that.")
  }
  // `PlayEventCard.cards` is a BATCH, so two distinct batches may each fund the same upgrade.
  // Defer to the shared chooser rather than picking a batch on the player's behalf.
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several Event cards could fund this purchase — choose one' }
  }
  const chosen = asPlayEventCard(candidates[0]!)
  const found = chosen && cardFundedBuildingOrModuleChoiceIn(chosen, upgrade)
  if (!chosen || !found) return { kind: 'error', message: 'unexpected candidate' }

  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, price, index)
  return submitPaid(session, composition, 'for this purchase', (payment) =>
    withResolutionPayment(
      chosen,
      found.card,
      (value) =>
        value['@kind'] === 'PurchaseBuildingOrModuleChoice' &&
        upgradeEquals(value.upgrade, upgrade),
      payment,
    ),
  )
}

// ── Base page: parking → map area ──
// Unlike buildings/modules, a base HAS a map target — so this is the UNIT-shaped path, not the
// worker-shaped one: the caller has already raycast the area under the release before calling
// this.

/**
 * Submit the legal `BuildBase` for `(toUiPlanetId, toAreaIndex)`, carrying `cost`'s worth of the
 * currently staged workers as payment. The engine enforces the rest (`NoFriendlyUnitInArea`,
 * `BaseAlreadyOnPlanet`, `BaseAlreadyBuiltThisOrder`, `AreaOccupiedByEnemy`) — this only offers the
 * drag and renders whatever comes back.
 */
export async function submitBuildBasePlacement(
  toUiPlanetId: string,
  toAreaIndex: number,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  reserved?: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, wireView, index } = useLiveStore.getState()
  if (!session || !legal || !wireView || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildBase(legal, wireView, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    return fail("You can't build a base here.")
  }
  return submitConstruction(session, candidates, staged, cost, index, 'build', reserved)
}

// ── Regrouping: Industrial Strategy payment ──
// Fires from the Build overlay's Strategy page (`hud/build/BuildingModal.tsx`'s `StrategyPage`).
// Same deliberate deviation `submitBuildPlacement`'s header records — `UseIndustrialStrategy`
// carries `editable: ['payment']`, so the ordinary `submitAndReport` path would hand it to
// `openConfirmFor` (the console's own payment editor).

/**
 * Submit the legal `UseIndustrialStrategy` for the player's owed Strategy choice, carrying
 * `cost`'s worth of the currently staged workers as payment — `EventCardDecider` classifies this
 * payment with the NO-discount `classifyPayment` overload, so `stagedToPaymentWire` must compose
 * a payment matching `cost` EXACTLY, same as every other construction payment in this file.
 */
export async function submitUseIndustrialStrategyPayment(
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchUseIndustrialStrategy(legal)
  if (candidates.length === 0) {
    return fail("You can't pay for this strategy.")
  }
  // At most one candidate is ever legal — no chooser needed. `>1` is defensive only.
  const chosen = candidates[0]!
  if (chosen['@type'] !== 'UseIndustrialStrategy')
    return { kind: 'error', message: 'unexpected candidate' }

  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, cost, index)
  return submitPaid(session, composition, 'the Strategy cost', (payment) =>
    withPayment(chosen, payment),
  )
}

/**
 * Submit the legal `DeclineStrategyChoice` for the player's owed Strategy choice, VERBATIM — no
 * payment, nothing to compose. Fire-and-forget like `submitPassBuildStep`:
 * `DeclineStrategyChoice` carries no `editable` aspect, so `submitAndReport` always takes the
 * direct-submit branch, never `openConfirmFor`.
 */
export function submitDeclineStrategyChoice(): void {
  const { legal } = useLiveStore.getState()
  if (!legal) return
  const { candidates } = matchDeclineStrategyChoice(legal)
  if (candidates.length === 0) return // belt-and-braces: the button is disabled in this case
  void submitAndReport(candidates[0]!)
}

// ── the faction picker ──
// Never edit a neighbour's handler from here.

/**
 * A faction-card click → the legal `ChooseFaction` for `faction`, submitted VERBATIM through the
 * shared `submitAndReport`. Returns `true` when it had a candidate to act on, `false` otherwise
 * — the same "did I act" convention `handleSetupAreaClick`/`handleBaseClick` already use.
 */
export function handleFactionCardClick(faction: string): boolean {
  if (!liveModeActive()) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  const { candidates } = matchChooseFaction(legal, { faction })
  if (candidates.length === 0) return false
  void submitAndReport(candidates[0]!)
  return true
}

/**
 * A Leadership-card commit (`hud/setup/LeadershipSelect.tsx`'s Commit button) → the
 * `ChooseLeadershipCard` for that card, straight to `submitDirect` (never the console confirm).
 */
export function handleLeadershipCardCommit(
  card: { faction: string; stage: string; index: number },
  draft?: LeadershipResolutionDraft,
): boolean {
  if (!liveModeActive()) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  const command = leadershipCommitCommand(legal, card, draft)
  if (!command) return false
  const session = getLiveSession()
  if (!session) return false
  void submitDirect(session, command).then(reportOutcome)
  return true
}

/** Commits Desperate Alliance's choice of Event cards; false when the server offers no such set. */
export function handleScenarioEventCardCommit(cards: readonly CardId[]): boolean {
  const { legal } = useLiveStore.getState()
  const command = liveModeActive() && legal && scenarioEventCardCommand(legal, cards)
  const session = getLiveSession()
  if (!command || !session) return false
  void submitDirect(session, command).then(reportOutcome)
  return true
}

/**
 * Storage Facilities' Regrouping grant (`ChooseRegroupingResourceTokens`, `RES-BW-105`): take the
 * full offered cap as `mineral` minerals and the rest as gas. Direct submit, like the other
 * composed rows of the Commands bar (`submitHandDiscard`).
 */
export function submitRegroupingResourceTokens(mineral: number): void {
  if (!liveModeActive()) return
  const choice = regroupingTokenChoice(useLiveStore.getState().legal)
  const session = getLiveSession()
  if (!choice || !session) return
  void submitDirect(session, regroupingTokensCommand(choice, mineral)).then(reportOutcome)
}

// ── Setup staging → map placement ──
// The gesture, end to end: pointerdown on a staging tile -> `beginSetupPlanetDrag` /
// `beginSetupBaseDrag`
//
// All three are called by `hud/setup/SetupStaging.tsx`; the scene never calls them (it only
// REGISTERS the targets they resolve against, in `scene/map/SetupPlacementLayer.tsx` and
// `scene/map/AreaMarkers.tsx`).

/**
 * The candidate list captured at planet-drag START — the array every
 * `PlacementGhost.commandIndex` indexes into.
 */
let setupPlanetCandidates: Command[] = []

/** Clear the whole in-flight Setup drag: store state, the continuous ground ref, and the captured
 *  candidates. Idempotent; safe to call on a cancel, a miss or a successful drop. */
function clearSetupPlacementDrag(): void {
  setupPlanetCandidates = []
  setSetupPlacementGround(null)
  useSetupPlacementStore.getState().endDrag()
}

/**
 * Begin dragging a drawn planet out of the staging area.
 *
 * Computed once, here, from the legal `PlacePlanet` candidates for THAT planet, and never
 * recomputed during the drag.
 */
export function beginSetupPlanetDrag(uiPlanetId: string): void {
  const drag: SetupPlacementDrag = { kind: 'setupPlanet', id: uiPlanetId }
  setSetupPlacementGround(null)
  if (!liveModeActive()) {
    useSetupPlacementStore.getState().beginDrag(drag, [], false)
    return
  }
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) {
    useSetupPlacementStore.getState().beginDrag(drag, [], false)
    return
  }
  setupPlanetCandidates = matchPlacePlanet(legal, index, { uiPlanetId }).candidates
  const { ghosts, emptyMapCommandIndex, diagnostics } = deriveSetupPlacementGhosts(
    setupPlanetCandidates,
    index.layout,
    index.planetIdMap,
  )
  // Diagnostics are non-fatal by construction (a dropped candidate is one fewer place to drop, not
  // a broken gesture) — mirrored into the console's notice history, the same place every other
  // "degraded, not broken" projection message lands, rather than swallowed.
  for (const d of diagnostics) useConsoleStore.getState().pushNotice(`setup placement: ${d}`)
  useSetupPlacementStore.getState().beginDrag(drag, ghosts, emptyMapCommandIndex !== null)
}

/**
 * Begin dragging the base token out of the staging area. Registers no ghosts: the base's
 * destinations are `AreaMarkers`' PRE-EXISTING per-area drop targets, extended to accept
 * `'setupBase'`, and highlighted by `liveReact.useSetupBaseDropHighlight`.
 */
export function beginSetupBaseDrag(): void {
  setSetupPlacementGround(null)
  useSetupPlacementStore.getState().beginDrag({ kind: 'setupBase', id: 'base' }, [], false)
}

/**
 * Every `pointermove` during a Setup drag. Does TWO things, and neither is a per-move
 * `setState`:
 * 1. writes the continuous ground position to the module ref `scene/map/SetupPlacementLayer.tsx`
 *   reads in `useFrame`;
 * 2. resolves `hoveredIndex` **with the same nearest-target search the drop will use**, so the
 *   brightened ghost can never promise a destination the release then refuses.
 */
export function trackSetupPlacementPointer(clientX: number, clientY: number): void {
  const store = useSetupPlacementStore.getState()
  const drag = store.dragging
  if (!drag) return

  setSetupPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)

  if (drag.kind !== 'setupPlanet') return
  const hit = resolveSceneDropTarget({ kind: drag.kind as DragKind, id: drag.id }, clientX, clientY)
  // Match the WHOLE id we minted (`setupGhostTargetId`), never split one apart — the same
  // discipline `commandBridge.sourceUiPlanetOf` uses for the deliberately delimiter-unsafe ids.
  const index = hit
    ? store.candidates.findIndex((g) => setupGhostTargetId(g.key) === hit.target.id)
    : -1
  if (index < 0) {
    store.setHoveredIndex(null)
    return
  }
  // Several candidates can share the SAME grid cell and therefore the SAME registered target's
  // `worldAnchor` — the nearest-target search above always resolves ties to the SAME one of them
  // (`resolveSceneDropTarget`'s comparison is `<`, not `<=`, so the first-registered target wins
  // every time, independent of where in its snap radius the cursor sits).
  const current = store.hoveredIndex !== null ? store.candidates[store.hoveredIndex] : undefined
  const hitGhost = store.candidates[index]
  if (current && hitGhost && candidateGridKey(current.grid) === candidateGridKey(hitGhost.grid)) {
    return
  }
  store.setHoveredIndex(index)
}

/**
 * Step the hovered Setup-planet candidate to the next (`direction === 1`) or previous
 * (`direction === -1`) alternative sharing its grid cell. This is, by construction, the ONLY
 * caller of `cycleCandidateIndex` in this file.
 */
export function cycleSetupPlacement(direction: 1 | -1): boolean {
  const store = useSetupPlacementStore.getState()
  if (store.dragging?.kind !== 'setupPlanet') return false
  if (store.hoveredIndex === null) return false
  const current = store.hoveredIndex
  const next = cycleCandidateIndex(store.candidates, current, direction)
  if (next === current) return false
  store.setHoveredIndex(next)
  return true
}

/**
 * Wheel input during a Setup PLANET drag (the mousewheel-rotate feature, requested after a live
 * playtest). Each notch steps `hoveredIndex` via {@link cycleSetupPlacement}.
 *
 * The two meanings ("consumed" vs. "cycled") are computed independently and only the first is
 * returned here.
 */
export function handleSetupPlacementWheel(deltaY: number): boolean {
  if (!liveModeActive()) return false
  const store = useSetupPlacementStore.getState()
  if (store.dragging?.kind !== 'setupPlanet') return false
  cycleSetupPlacement(deltaY > 0 ? 1 : -1)
  return true
}

/**
 * `pointerup`. Resolves the release against the registered scene drop targets and acts:
 * - a hit (a ghost, or an area target for the base) → that target's own `onDrop`, which is the
 *   ONE place each submit is written;
 * - no hit, but this planet has the empty-map `attachment: null` candidate → the board-wide
 *   `setup-first-planet` target;
 * - anything else → an honest miss toast.
 *
 * `resolveSceneDropTarget` only ever returns a target within `SCENE_DROP_RADIUS` (2.5 world
 * units) of the release, which is exactly right for a ghost and exactly wrong for "a drop
 * ANYWHERE on the board places the first planet".
 */
export function releaseSetupPlacementDrag(clientX: number, clientY: number): void {
  const store = useSetupPlacementStore.getState()
  const drag = store.dragging
  const boardWideDrop = store.boardWideDrop
  if (!drag) {
    clearSetupPlacementDrag()
    return
  }
  // Resolve BEFORE clearing: the ghost targets are registered by a component that renders off this
  // store, and the submit below reads `setupPlanetCandidates`.
  const payload = { kind: drag.kind as DragKind, id: drag.id }
  try {
    if (!liveModeActive()) return // mock has no Setup gesture at all (gated at the entry point)

    const hit = resolveSceneDropTarget(payload, clientX, clientY)
    if (hit) {
      hit.target.onDrop(payload)
      return
    }
    if (drag.kind === 'setupPlanet' && boardWideDrop) {
      const boardWide = useUiStore.getState().dropTargets[SETUP_FIRST_PLANET_TARGET_ID]
      const ground = getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null
      if (boardWide && ground && boardWide.accepts(payload)) {
        boardWide.onDrop(payload)
        return
      }
    }
    reportSetupPlacementMiss(drag)
  } finally {
    clearSetupPlacementDrag()
  }
}

/** Abandon an in-flight Setup drag without resolving it (an unmount / a cancelled gesture).
 *  Sends nothing and reports nothing — a cancel is not a miss. */
export function cancelSetupPlacementDrag(): void {
  clearSetupPlacementDrag()
}

/**
 * Report a Setup drop that no target accepted. Says WHAT is true, never WHY — the cause (not
 * your turn, wrong step, that connector is taken) is the server's to know, and guessing it here
 * would be a client-side rulebook by the back door.
 */
function reportSetupPlacementMiss(drag: SetupPlacementDrag): void {
  const what = drag.kind === 'setupBase' ? 'the base' : `planet ${drag.id}`
  reportOutcome({ kind: 'error', message: `nothing here accepts ${what} — nothing was placed` })
}

/**
 * Submit the `PlacePlanet` a ghost stands for, VERBATIM, and keep that ghost on the board as a
 * solid provisional planet until the submit RESOLVES.
 *
 * Called by the ghost's own registered `DropTarget.onDrop` (`SetupPlacementLayer.tsx`), keyed by
 * `PlacementGhost.key` rather than by index so it cannot be desynchronised by anything that
 * reorders the list mid-gesture.
 */
export function submitSetupPlanetGhost(ghostKey: string): void {
  const store = useSetupPlacementStore.getState()
  const ghost = store.candidates.find((g) => g.key === ghostKey)
  const drag = store.dragging
  if (!ghost || !drag) return
  const cmd = setupPlanetCandidates[ghost.commandIndex]
  if (!cmd) return
  void submitSetupPlanetCommand(cmd, {
    uiPlanetId: drag.id,
    grid: ghost.grid,
    quarterTurns: ghost.quarterTurns,
    rotationY: ghost.rotationY,
  })
}

/**
 * Submit the single `attachment: null` candidate — the empty-map placement. Called by the
 * board-wide `setup-first-planet` target's own `onDrop`.
 *
 * **No provisional planet here, deliberately.**
 */
export function submitSetupFirstPlanet(): void {
  const cmd = setupPlanetCandidates.find(
    (c) => c['@type'] === 'PlacePlanet' && c.attachment === null,
  )
  if (!cmd) return
  void submitSetupPlanetCommand(cmd, null)
}

async function submitSetupPlanetCommand(
  cmd: Command,
  provisional: Parameters<ReturnType<typeof useSetupPlacementStore.getState>['setProvisional']>[0],
): Promise<void> {
  const session = getLiveSession()
  if (!session) return
  useSetupPlacementStore.getState().setProvisional(provisional)
  const outcome = await submitDirect(session, cmd)
  // Cleared when the submit RESOLVES — not when the re-seed is observed to contain the planet.
  useSetupPlacementStore.getState().setProvisional(null)
  reportOutcome(outcome)
}

// ── The base token's drop onto a planet area ──
// Deliberately NOT offered on this path: Decline. A drag onto an area means "put the base HERE"
// and nothing else; opening a chooser that also offers "decline" on a gesture that named a
// destination would be a second Decline surface in all but name.

/** Hot-path predicate for a base-token drop onto a specific area — read synchronously from the
 *  cached legal set, never a fetch. Used by `AreaMarkers.tsx`'s extended `accepts` and by the
 *  reactive highlight hook (`liveReact.useSetupBaseDropHighlight`), exactly as
 *  `liveAcceptsBuildDrop` serves the build-tile drag. */
export function liveAcceptsSetupBaseDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  return (
    matchPlaceBase(legal, index, { uiPlanetId: toUiPlanetId, areaIndex: toAreaIndex }).candidates
      .length > 0
  )
}

/** Resolve + act on a base-token drop onto a specific area: 0 candidates → no-op (belt and
 *  braces — the target wouldn't have accepted it otherwise); otherwise submit the matching
 *  `PlaceBase` verbatim. `PlaceBase` carries no `editable` aspect, so `submitAndReport` takes its
 *  direct-submit branch, exactly as the pre-existing area CLICK path already does. */
export function submitSetupBaseDrop(toUiPlanetId: string, toAreaIndex: number): void {
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  const { candidates } = matchPlaceBase(legal, index, {
    uiPlanetId: toUiPlanetId,
    areaIndex: toAreaIndex,
  })
  if (candidates.length === 0) return
  void submitAndReport(candidates[0]!)
}

// ── Setup: starting forces ──
// Two DOM→scene drops. NEITHER commits a command: every drop here only mutates
// `startingForcesStore` (`assign`/`setTransportRoute`) — the ONLY submit in the whole gesture is
// `submitStartingForces` below, fired once by the Commands-bar Confirm row.

/**
 * The player's current partial UNIT assignment as a `rosterIndex → areaIndex` map, EXCLUDING
 * `excludeRosterIndex` (the roster index currently being dragged, if any) — the shape
 * `areaAcceptsRosterUnit`/`routeAcceptsTransport` both take.
 */
function currentUnitPartial(excludeRosterIndex?: number): ReadonlyMap<number, number> {
  const { placed, draft } = useStartingForcesStore.getState()
  const partial = new Map<number, number>()
  if (!draft) return partial
  for (const i of placed) {
    if (i === excludeRosterIndex) continue
    partial.set(i, draft.unitAreaIndexes[i]!)
  }
  return partial
}

/**
 * Whether area `(toUiPlanetId, toAreaIndex)` currently accepts a drop of roster index
 * `rosterIndex` — gated on the drop planet actually BEING the viewer's own base planet, then
 * delegated to `areaAcceptsRosterUnit`'s partial-consistency check.
 */
export function liveAcceptsSetupUnitDrop(
  rosterIndex: number,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  if (!liveModeActive()) return false
  const { legal, index, wireView } = useLiveStore.getState()
  if (!legal || !index || !wireView) return false
  if (!useStartingForcesStore.getState().draft) return false
  if (basePlanetUiId(wireView) !== toUiPlanetId) return false
  const uiRoute = useStartingForcesStore.getState().transportUiRoute
  return areaAcceptsRosterUnit(
    legal,
    index,
    currentUnitPartial(rosterIndex),
    rosterIndex,
    toAreaIndex,
    uiRoute,
  )
}

/**
 * Commit a unit drop: record `rosterIndex → toAreaIndex` in `startingForcesStore` — no command
 * is submitted here. Re-checks acceptance itself (never trusts the caller), the same defensive
 * shape `submitLiftBaseDrop`/`submitBuildDrop` use.
 */
export function commitSetupUnitDrop(
  rosterIndex: number,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  if (!liveAcceptsSetupUnitDrop(rosterIndex, toUiPlanetId, toAreaIndex)) return
  useStartingForcesStore.getState().assign(rosterIndex, toAreaIndex)
}

/**
 * The `SetupStaging.tsx` drag-release MISS branch for a unit tile: "returned to staging" is a
 * plain `unassign` — the staging tile was never removed while placed, so releasing off any legal
 * target simply drops the in-progress placement, nothing more. Harmless to call on an index that
 * was never placed (`startingForcesStore.unassign` is a no-op then).
 */
export function unassignSetupUnit(rosterIndex: number): void {
  useStartingForcesStore.getState().unassign(rosterIndex)
}

/** The transport's sibling of {@link liveAcceptsSetupUnitDrop} — no planet gate needed (a route
 *  not connected to the base planet simply never appears as any candidate's `transportRoute`, doc
 *  05 §4's "free bonus", see `routeAcceptsTransport`'s own doc comment). */
export function liveAcceptsSetupTransportDrop(uiRouteId: string): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  if (!useStartingForcesStore.getState().draft) return false
  return routeAcceptsTransport(legal, index, currentUnitPartial(), uiRouteId)
}

/** Commit a transport drop: resolve the wire `RouteId` via `ProjectionIndex.routeIdByUiRoute` and
 *  record both halves in `startingForcesStore` — again, no command submitted here. */
export function commitSetupTransportDrop(uiRouteId: string): void {
  if (!liveAcceptsSetupTransportDrop(uiRouteId)) return
  const { index } = useLiveStore.getState()
  const routeId = index?.routeIdByUiRoute.get(uiRouteId) ?? null
  // A drop on a z-axis route's minor end still shows the transport on the major end, where it
  // will actually stand (`MOB-BG-110`, #28).
  const shownOn = (routeId !== null && index?.uiRouteByRouteId.get(routeId)) || uiRouteId
  useStartingForcesStore.getState().setTransportRoute(shownOn, routeId)
}

/** The transport tile's release-MISS branch — the `unassignSetupUnit` sibling. */
export function unassignSetupTransport(): void {
  useStartingForcesStore.getState().setTransportRoute(null, null)
}

/**
 * The `StartingForcesConfirmRow`'s click handler: finds the ONE legal `PlaceStartingForces` that
 * exactly matches the current draft (`matchStartingForces`) and submits THAT candidate, verbatim
 * — never the draft itself.
 */
export function submitStartingForces(): void {
  const { legal } = useLiveStore.getState()
  const draft = useStartingForcesStore.getState().draft
  if (!legal || !draft) return
  const { candidates } = matchStartingForces(legal, { draft })
  if (candidates.length !== 1) return // belt-and-braces: the row is disabled in this case
  const session = getLiveSession()
  if (!session) return
  void (async () => {
    const outcome = await submitDirect(session, candidates[0]!)
    reportOutcome(outcome)
    if (outcome.kind === 'ok') useStartingForcesStore.getState().clear()
  })()
}

// ── Setup: PlaceZAxisRoute — two placements, one command ──
// The gesture, end to end: pointerdown on the zaxis staging tile -> beginSetupZAxisDrag

/**
 * The captured `PlaceZAxisRoute` legal set for the CURRENT drag — mirrors
 * `setupPlanetCandidates` above (a module ref: per-gesture bookkeeping with no direct React
 * consumer).
 */
let setupZAxisCandidates: Command[] = []

/**
 * The `SetupStep` last observed by {@link noteSetupStep} — a module ref purely to answer "has
 * the step moved on" the next time one is observed. `null` until the first observation, so the
 * very first render can never look like a step CHANGE.
 */
let lastObservedSetupStep: SetupStep | null = null

function clearSetupZAxisDrag(): void {
  setupZAxisCandidates = []
  setSetupPlacementGround(null)
  useSetupPlacementStore.getState().endDrag()
}

/** Begin dragging the z-axis staging item. */
export function beginSetupZAxisDrag(): void {
  const drag: SetupPlacementDrag = { kind: 'setupZAxis', id: 'zaxis' }
  setSetupPlacementGround(null)
  if (!liveModeActive()) {
    useSetupPlacementStore.getState().beginZAxisDrag(drag, [])
    return
  }
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) {
    useSetupPlacementStore.getState().beginZAxisDrag(drag, [])
    return
  }
  setupZAxisCandidates = legal.filter((c) => c['@type'] === 'PlaceZAxisRoute')
  const majorEnd = useSetupPlacementStore.getState().zAxisMajorEnd
  const endpoints = majorEnd
    ? zAxisMinorEndpointsFor(setupZAxisCandidates, majorEnd, index.planetIdMap)
    : zAxisMajorEndpoints(setupZAxisCandidates, index.planetIdMap)
  useSetupPlacementStore.getState().beginZAxisDrag(drag, endpoints)
}

/**
 * Every `pointermove` during a z-axis drag — mirrors `trackSetupPlacementPointer` exactly, over
 * `zAxisEndpoints` instead of `candidates`, and addressing a hit by the EXISTING `zAxisSnapId`
 * instead of minting a new target-id convention. A no-op unless a `'setupZAxis'` drag is
 * actually running.
 */
export function trackSetupZAxisPointer(clientX: number, clientY: number): void {
  const store = useSetupPlacementStore.getState()
  const drag = store.dragging
  if (!drag || drag.kind !== 'setupZAxis') return

  setSetupPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)

  const hit = resolveSceneDropTarget({ kind: 'setupZAxis', id: 'zaxis' }, clientX, clientY)
  const index = hit
    ? store.zAxisEndpoints.findIndex(
        (e) => zAxisSnapId(e.uiPlanetId, e.direction) === hit.target.id,
      )
    : -1
  store.setHoveredIndex(index >= 0 ? index : null)
}

/** Report a z-axis drop that no target accepted. Says WHAT is true, never WHY — same discipline as
 *  `reportSetupPlacementMiss`/`reportUnitDropMiss` (the cause is the server's to know). */
function reportSetupZAxisMiss(): void {
  reportOutcome({
    kind: 'error',
    message: 'nothing here accepts the z-axis route — nothing was placed',
  })
}

/**
 * The FIRST drop resolved: confirm `endpoint` is really a legal major end (a belt-and-braces
 * structural check — the drop target it came from wouldn't exist otherwise), then record it
 * LOCALLY. Nothing is sent: the whole point of the two-drop split is that the engine has no
 * partial-command concept, so there is nothing to submit yet.
 */
function resolveZAxisMajorDrop(endpoint: ZAxisEndpoint): void {
  const { index } = useLiveStore.getState()
  if (!index) {
    reportSetupZAxisMiss()
    return
  }
  const { candidates } = matchPlaceZAxisRouteMajor(setupZAxisCandidates, index, endpoint)
  if (candidates.length === 0) {
    reportSetupZAxisMiss()
    return
  }
  useSetupPlacementStore.getState().setZAxisMajorEnd(endpoint)
}

/**
 * Submit the ONE `PlaceZAxisRoute` `(major, minor)` resolves to, verbatim, keeping
 * `zAxisMajorEnd` set (so the half-placed marker stays on the board) until the submit RESOLVES —
 * the same lifecycle-honesty rule `submitSetupPlanetCommand` follows for the planet ghost
 * (decision D6).
 */
async function submitSetupZAxisRoute(cmd: Command): Promise<void> {
  const session = getLiveSession()
  if (!session) return
  const outcome = await submitDirect(session, cmd)
  useSetupPlacementStore.getState().setZAxisMajorEnd(null)
  reportOutcome(outcome)
}

/**
 * The SECOND drop resolved: narrow to the candidates matching BOTH the already-chosen major end
 * and the just-dropped minor end.
 */
function resolveZAxisMinorDrop(major: ZAxisEndpoint, minor: ZAxisEndpoint): void {
  const { index } = useLiveStore.getState()
  if (!index) {
    reportSetupZAxisMiss()
    return
  }
  const { candidates } = matchPlaceZAxisRouteMinor(setupZAxisCandidates, index, { major, minor })
  if (candidates.length === 0) {
    reportSetupZAxisMiss()
    return
  }
  if (candidates.length > 1) {
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
    openChooser(candidates, lastPointer)
    return
  }
  void submitSetupZAxisRoute(candidates[0]!)
}

/**
 * The ONE place a z-axis endpoint drop is resolved — called by THAT endpoint's own registered
 * `DropTarget.onDrop` (`scene/map/SetupPlacementLayer.tsx`), closed over the specific
 * `ZAxisEndpoint` it was registered for, exactly as `submitSetupPlanetGhost` is closed over one
 * ghost's `key`.
 */
export function resolveSetupZAxisDrop(endpoint: ZAxisEndpoint): void {
  const majorEnd = useSetupPlacementStore.getState().zAxisMajorEnd
  if (!majorEnd) {
    resolveZAxisMajorDrop(endpoint)
  } else {
    resolveZAxisMinorDrop(majorEnd, endpoint)
  }
}

/**
 * `pointerup` on a z-axis drag — mirrors `releaseSetupPlacementDrag` exactly: resolve against
 * the registered scene drop targets and invoke the WINNING target's own `onDrop` (which is
 * {@link resolveSetupZAxisDrop}, closed over that target's endpoint by
 * `SetupPlacementLayer.tsx`), or report an honest miss. There is no board-wide fallback here.
 */
export function releaseSetupZAxisDrag(clientX: number, clientY: number): void {
  const drag = useSetupPlacementStore.getState().dragging
  if (!drag || drag.kind !== 'setupZAxis') {
    clearSetupZAxisDrag()
    return
  }
  const payload = { kind: 'setupZAxis' as const, id: 'zaxis' }
  try {
    if (!liveModeActive()) return // mock has no Setup gesture at all (gated at the entry point)

    const hit = resolveSceneDropTarget(payload, clientX, clientY)
    if (hit) {
      hit.target.onDrop(payload)
      return
    }
    reportSetupZAxisMiss()
  } finally {
    clearSetupZAxisDrag()
  }
}

/** Abandon an in-flight z-axis drag without resolving it (an unmount / a cancelled gesture) —
 *  mirrors `cancelSetupPlacementDrag`. Sends nothing, reports nothing, and leaves `zAxisMajorEnd`
 *  untouched (only the DRAG state is a cancel target here; the half-placed choice survives). */
export function cancelSetupZAxisDrag(): void {
  clearSetupZAxisDrag()
}

/**
 * Escape / re-clicking the staging tile while a major end is already chosen: "clears the
 * half-placed state and returns to step 2" — i.e. the NEXT drag will highlight major endpoints
 * again, because `beginSetupZAxisDrag` reads `zAxisMajorEnd` fresh each time.
 */
export function cancelSetupZAxisChoice(): void {
  useSetupPlacementStore.getState().setZAxisMajorEnd(null)
}

/** Called by `SetupStaging.tsx` on every `useSetupFrame` observation. */
export function noteSetupStep(step: SetupStep): void {
  const majorEnd = useSetupPlacementStore.getState().zAxisMajorEnd
  if (majorEnd && lastObservedSetupStep !== null && lastObservedSetupStep !== step) {
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
  }
  lastObservedSetupStep = step
}

// ── Setup: the CARRIED piece's ground position for a starting-forces drag ──
// Purely a RENDERING seam: `scene/map/SetupCarriedPiece.tsx` draws the real model of whatever is
// being dragged out of the Setup staging area, at the pointer's ground position, exactly as
// `scene/map/BuildPlacementLayer.tsx` draws the in-flight build placement (the repo's convention
// for a drag heading to the map is "no DOM ghost — the real 3D model in the scene layer IS the
// ghost").

/** Every `pointermove` during a starting-forces drag: write the pointer's ground position for the
 *  carried model to follow. `null` (pointer off the board / no live camera) hides that model —
 *  the same "hidden until the first ground sample lands" behaviour every other carried piece has. */
export function trackSetupForcesPointer(clientX: number, clientY: number): void {
  setSetupPlacementGround(getLiveCameraController()?.groundHitFromClient(clientX, clientY) ?? null)
}

/** Drag start/end for a starting-forces drag: forget the last ground sample, so the carried model
 *  never flashes at the previous drag's release point. Mirrors the `setSetupPlacementGround(null)`
 *  every `beginSetup*Drag` already does for its own kind. */
export function clearSetupForcesPointer(): void {
  setSetupPlacementGround(null)
}

// ── Combat: the eleven battle gestures ──
// The gesture entry points the combat viewport calls in LIVE mode, and the two `legal`-backed
// gate predicates that replace `combatModel.ts`'s `canDragUnit`/ `canDropUnitOn` there.
//
// **The §E reseed (`useCombatLifecycle`, `liveReact.ts`) is the only writer of `combatStore` in
// live mode.**

/**
 * The structural shape of one `hud/combat/combatTypes.ts` `CombatSlot` that {@link
 * combatAcceptsUnitDrop} reads — declared HERE rather than imported, because `live/**` may not
 * import `hud/**` (`importBoundary.test.ts`) and `CombatSlot` is declared in `hud/combat/`.
 *
 * ⚠ `side` is deliberately NOT read.
 */
export interface CombatSlotRef {
  /** Skirmish index — the row. */
  row: number
  /** `CombatSlotKind` widened to `string`; see this interface's doc comment. */
  kind: string
}

/** The two card-slot spellings, bridged in exactly one place. `hud/**` speaks the lowercase ui
 *  spelling (`CombatCardPlacement`'s own field names, `CombatDragPayload.from.slot`); the wire
 *  `CombatCardSlot` is uppercase. `hud/**` may not name the wire type at all, so the ui spelling is
 *  what the two submit functions below take. */
export type CombatCardSlotName = 'standard' | 'reinforcement'

const WIRE_CARD_SLOT: Record<CombatCardSlotName, CombatCardSlot> = {
  standard: 'STANDARD',
  reinforcement: 'REINFORCEMENT',
}

/**
 * The wire `UnitId` behind an opaque `CombatUnit.id`, via `ProjectionIndex.battle`. `undefined`
 * when there is no battle projected, or the id is unknown — the standing "an incomplete
 * precondition means found nothing, never a throw" rule.
 */
function combatWireUnit(unitId: string): UnitId | undefined {
  return useLiveStore.getState().index?.battle?.unitIdByCombatUnitId.get(unitId)
}

/**
 * Which wire skirmish index currently holds `unitId` on its front line, or `null`.
 *
 * Read off the **server's own frame** (`battleFrameOf(wireView).skirmishes`), never off the
 * projected `combatStore` mirror: a projected row list is PADDED and a padded row's index is
 * meaningless to the server, so the frame is the only place a real `skirmishIndex` exists.
 */
export function combatFrontLineRowOf(unitId: string): number | null {
  const wire = combatWireUnit(unitId)
  const wireView = useLiveStore.getState().wireView
  // `battleFrameOf` -> `topFrame` indexes straight into `view.state.flow.stack` with no guard of
  // its own, exactly as `safeTopFrame` (commandBridge.ts) documents for the same reason: a REAL
  // projected view always carries `flow`, and this predicate runs on a hot path where an
  // incomplete precondition must degrade to "found nothing" rather than throw mid-drag.
  if (!wire || !wireView?.state?.flow) return null
  const frame = battleFrameOf(wireView)
  if (!frame) return null
  const key = idKey(wire)
  const row = frame.skirmishes.findIndex(
    (sk) =>
      (sk.attackerUnit && idKey(sk.attackerUnit) === key) ||
      (sk.defenderUnit && idKey(sk.defenderUnit) === key),
  )
  return row === -1 ? null : row
}

/**
 * Whether a unit drag may START right now — `canDragUnit`'s live-mode replacement. Reached from
 * `hud/combat/` only through `liveReact.ts`'s `useCombatUnitDraggable`, which owns the mock/live
 * branch; this half never runs in mock mode.
 */
export function combatAcceptsUnitDrag(unitId: string): boolean {
  if (!liveModeActive()) return false
  const { legal } = useLiveStore.getState()
  const wire = combatWireUnit(unitId)
  if (!legal || !wire) return false
  const key = idKey(wire)
  const named = legal.some((c) => {
    switch (c['@type']) {
      case 'PairSkirmish':
        return idKey(c.attackerUnit) === key || idKey(c.defenderUnit) === key
      case 'AssignSupport':
      case 'UnassignSupport':
        return idKey(c.supportingUnit) === key
      default:
        return false
    }
  })
  if (named) return true
  const row = combatFrontLineRowOf(unitId)
  return row !== null && matchUnpairSkirmish(legal, { skirmishIndex: row }).candidates.length > 0
}

/**
 * Whether `slot` is a legal release point for `unitId` right now — `canDropUnitOn`'s live-mode
 * replacement, and the `CombatDropGate` B.1's `candidateSlotsFor` takes as a parameter.
 *
 * ⚠⚠ **Synchronous by contract**.
 * - **`support`** → `matchAssignSupport(legal, index, {supportingUnit, skirmishIndex:
 *   slot.row})`.
 * - **`frontline`** → any legal `PairSkirmish` naming the unit on either half,
 *   **row-independent**.
 */
export function combatAcceptsUnitDrop(unitId: string, slot: CombatSlotRef): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  const wire = combatWireUnit(unitId)
  if (!wire) return false
  if (slot.kind === 'support') {
    return (
      matchAssignSupport(legal, index, { supportingUnit: unitId, skirmishIndex: slot.row })
        .candidates.length > 0
    )
  }
  if (slot.kind !== 'frontline') return false
  const key = idKey(wire)
  return legal.some(
    (c) =>
      c['@type'] === 'PairSkirmish' &&
      (idKey(c.attackerUnit) === key || idKey(c.defenderUnit) === key),
  )
}

/** An honest toast for a combat gesture that resolved to nothing. Says WHAT is true, never WHY —
 *  the cause is the server's to know (`reportUnitDropMiss`'s own discipline, one surface over). */
function reportCombatMiss(message: string): void {
  reportOutcome({ kind: 'error', message })
}

/**
 * The one shape every `submitCombat*` function below takes: 0 candidates → `onNone` (an honest
 * toast, or nothing); 1 → `submitAndReport` verbatim; >1 → the shared chooser rather than an
 * arbitrary pick.
 */
function submitCombatCandidates(candidates: Command[], onNone?: () => void): void {
  if (candidates.length === 0) {
    onNone?.()
    return
  }
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

/**
 * Turn 1's drop, once BOTH halves of a row are aimed: the legal `PairSkirmish` naming exactly
 * those two units, submitted verbatim. **The row index is not sent** — the command creates the
 * row.
 */
export function submitCombatPairSkirmish(attackerUnitId: string, defenderUnitId: string): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  const { candidates } = matchPairSkirmish(legal, index, {
    attackerUnit: attackerUnitId,
    defenderUnit: defenderUnitId,
  })
  submitCombatCandidates(candidates, () =>
    reportCombatMiss('no legal pairing for these two units — nothing was sent'),
  )
}

/** Turn 1's drag-out: the legal `UnpairSkirmish` for a REAL row (resolve it with
 *  {@link combatFrontLineRowOf}, never from a padded viewport row index). */
export function submitCombatUnpairSkirmish(skirmishIndex: number): void {
  if (!liveModeActive()) return
  const { legal } = useLiveStore.getState()
  if (!legal) return
  submitCombatCandidates(matchUnpairSkirmish(legal, { skirmishIndex }).candidates)
}

/** Turns 2/3's drop: the legal `AssignSupport` naming this unit and this row. Pre-checked by
 *  {@link combatAcceptsUnitDrop}, so zero is a mid-gesture reseed and stays silent. */
export function submitCombatAssignSupport(unitId: string, skirmishIndex: number): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  submitCombatCandidates(
    matchAssignSupport(legal, index, { supportingUnit: unitId, skirmishIndex }).candidates,
  )
}

/** Turns 2/3's drag-out: the legal `UnassignSupport` naming this unit. The command carries no row
 *  (`Command.java:646`), so none is resolved or sent. */
export function submitCombatUnassignSupport(unitId: string): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  submitCombatCandidates(matchUnassignSupport(legal, index, { supportingUnit: unitId }).candidates)
}

/**
 * Turns 4/5's drop: the legal `PlaceStandardCard`/`PlaceReinforcementCard` for this row, card
 * and slot — one matcher, both commands, picked by `slot`.
 */
export function submitCombatPlaceCard(
  skirmishIndex: number,
  card: CardId,
  slot: CombatCardSlotName,
): void {
  if (!liveModeActive()) return
  const { legal } = useLiveStore.getState()
  if (!legal) return
  submitCombatCandidates(
    matchPlaceCombatCard(legal, { skirmishIndex, card, slot: WIRE_CARD_SLOT[slot] }).candidates,
  )
}

/** Turns 4/5's drag-back: the legal `UnplaceCombatCard` for this row and slot. */
export function submitCombatUnplaceCard(skirmishIndex: number, slot: CombatCardSlotName): void {
  if (!liveModeActive()) return
  const { legal } = useLiveStore.getState()
  if (!legal) return
  submitCombatCandidates(
    matchUnplaceCombatCard(legal, { skirmishIndex, slot: WIRE_CARD_SLOT[slot] }).candidates,
  )
}

/**
 * The one legal `Confirm*` for `step`, or `null` — B.7's whole `disabled` contract. Exposed as a
 * value, not folded into the submit, so the bar can render the button disabled without guessing.
 */
export function combatConfirmCandidate(step: CombatBattleStep): Command | null {
  if (!liveModeActive()) return null
  const { legal } = useLiveStore.getState()
  if (!legal) return null
  return matchBattleConfirm(legal, step).candidates[0] ?? null
}

/** The Confirm button: submit whichever `Confirm*` `legal` is offering for `step`, verbatim. */
export function submitCombatConfirm(step: CombatBattleStep): void {
  const cmd = combatConfirmCandidate(step)
  if (!cmd) return
  void submitAndReport(cmd)
}

/**
 * Whether row `skirmishIndex` is clickable right now — B.8's click-target affordance. A plain
 * presence check; while a resolution decision is pending the server simply omits the command and
 * this degrades to `false` on its own.
 */
export function combatAcceptsResolveSkirmish(skirmishIndex: number): boolean {
  if (!liveModeActive()) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchResolveSkirmish(legal, { skirmishIndex }).candidates.length > 0
}

/** Turn 6's click: the legal `ResolveSkirmish` for that row. */
export function submitCombatResolveSkirmish(skirmishIndex: number): void {
  if (!liveModeActive()) return
  const { legal } = useLiveStore.getState()
  if (!legal) return
  submitCombatCandidates(matchResolveSkirmish(legal, { skirmishIndex }).candidates)
}

// ── the reseed epoch ──
// `useCombatLifecycle` (liveReact.ts) bumps this once per ACCEPTED reseed, immediately before it
// calls `openCombat`.

let combatReseedEpochValue = 0
const combatReseedListeners = new Set<() => void>()

/** Bumped once per accepted reseed by `useCombatLifecycle`. Not for general use. */
export function noteCombatReseed(): void {
  combatReseedEpochValue++
  for (const listener of combatReseedListeners) listener()
}

/** The current epoch — `useSyncExternalStore`'s snapshot. */
export function combatReseedEpoch(): number {
  return combatReseedEpochValue
}

/** `useSyncExternalStore`'s subscribe half. */
export function subscribeCombatReseed(listener: () => void): () => void {
  combatReseedListeners.add(listener)
  return () => {
    combatReseedListeners.delete(listener)
  }
}

// ── Combat: step 2's Pass, and the stall report ──
// **Why step 2 needed a submit at all.**
//
// **The stall report reads `legal`, never `pending`.**

/**
 * The one legal `PassStartOfBattleAbilities` for this seat, or `null` — the step-2 Pass button's
 * whole `render`/`disabled` contract, exposed as a value the same way {@link
 * combatConfirmCandidate} is (the bar must be able to show or withhold the button without
 * guessing whose turn it is).
 */
export function combatBattlePassCandidate(): Command | null {
  if (!liveModeActive()) return null
  const { legal } = useLiveStore.getState()
  if (!legal) return null
  return matchPassStartOfBattleAbilities(legal).candidates[0] ?? null
}

/**
 * Step 2's Pass button: submit whichever `PassStartOfBattleAbilities` `legal` is offering,
 * verbatim.
 */
export function submitCombatBattlePass(): void {
  const cmd = combatBattlePassCandidate()
  if (!cmd) return
  void submitAndReport(cmd)
}

/**
 * The battle commands `legal` currently holds for this seat that this viewport cannot itself
 * issue — the stall banner's entire input.
 */
export function combatStalledOn(): UndrivenBattleCommand[] {
  if (!liveModeActive()) return []
  const { legal } = useLiveStore.getState()
  if (!legal) return []
  return undrivenBattleCommands(legal)
}

/**
 * Whether `legal` currently holds at least one battle command this viewport can itself issue —
 * the flip side of {@link combatStalledOn}, over the SAME allowlist ({@link
 * VIEWPORT_DRIVEN_BATTLE_COMMANDS}) that function's own arm 1 already consults.
 */
export function combatHasDrivableAction(): boolean {
  if (!liveModeActive()) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return legal.some((c) => VIEWPORT_DRIVEN_BATTLE_COMMANDS.has(c['@type']))
}

// ── Combat: the decision panel ──
// Every battle command with no in-scene gesture (`PANEL_BATTLE_COMMANDS`, plus any type nothing
// in this repo has classified yet) is answered from the combat viewport's own decision panel:
// one button per candidate the server offers, labelled with the console core's `labelCommand`,
// submitted verbatim.

/** One button in the decision panel. */
export interface BattleDecisionOption {
  key: string
  label: string
  command: Command
}

/** One decision in the panel: its heading and its buttons. */
export interface BattleDecision {
  title: string
  options: BattleDecisionOption[]
}

function capitalise(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1)
}

/** Excess units to lose: one row per different loss (either of two Marines is the same one), and the
 *  rows that give up a hero last. Any other decision is returned as it is. */
function withoutTwinLosses(candidates: Command[], ctx: LabelCtx): Command[] {
  const heroes = new Set(
    ctx.view?.state.units.filter((e) => e.value.heroFrom != null).map((e) => idKey(e.key)),
  )
  const seen = new Set<string>()
  const keep: Command[] = []
  const costsHero: Command[] = []
  for (const command of candidates) {
    if (command['@type'] !== 'DestroyExcessUnits') return candidates
    // Two heroes are never the same loss, so a hero counts by its own id.
    const isHero = (u: UnitId) => heroes.has(idKey(u))
    const loss = command.units
      .map((u) => (isHero(u) ? idKey(u) : u.type))
      .sort()
      .join()
    if (seen.has(loss)) continue
    seen.add(loss)
    const list = command.units.some(isHero) ? costsHero : keep
    list.push(command)
  }
  return [...keep, ...costsHero]
}

/** The decision panel's content for this seat — `[]` in mock mode, with no legal set, or when every
 *  battle command on offer already has an in-scene gesture. */
export function combatDecisions(): BattleDecision[] {
  if (!liveModeActive()) return []
  const { legal } = useLiveStore.getState()
  if (!legal) return []
  const groups = battleDecisionGroups(legal)
  if (groups.length === 0) return []
  const ctx = liveLabelCtx()
  return groups.map((g) => ({
    title: capitalise(g.title),
    options: withoutTwinLosses(g.candidates, ctx).map((command) => ({
      key: JSON.stringify(command),
      // An unknown type (a command added upstream that the console core cannot label yet) falls
      // back to its bare type name rather than an empty button.
      label: capitalise(labelCommand(command, ctx) || command['@type']),
      command,
    })),
  }))
}

/** A decision-panel button: submit the server's own command verbatim and report the outcome. */
export async function submitCombatDecision(command: Command): Promise<void> {
  if (!liveModeActive()) return
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, command))
}

// ── Combat: the step-7/8 unit choosers ──
// **Two functions, the same shape every other affordance in this file has**: a `getState`
// wrapper around a pure `commandBridge.ts` derivation (`combatChoiceCandidateIds`) and a
// `getState` wrapper around a pure matcher + the shared `submitCombatCandidates`
// (`matchCombatChoice`).

/** Shared empty result — a stable identity, so a caller that memoises on it never re-renders for a
 *  fresh-but-equal empty set. */
const NO_COMBAT_CHOICES: ReadonlySet<string> = new Set<string>()

/**
 * Every unit this seat may currently choose as a skirmish target / end-of-destroy casualty /
 * splash casualty — the chooser overlay's entire input, by opaque `CombatUnit.id`.
 */
export function combatChoiceCandidates(): ReadonlySet<string> {
  if (!liveModeActive()) return NO_COMBAT_CHOICES
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return NO_COMBAT_CHOICES
  return combatChoiceCandidateIds(legal, index)
}

/** Clicking a highlighted unit: submit the legal choice command naming exactly it, verbatim. */
export function submitCombatChoice(unitId: string): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  submitCombatCandidates(matchCombatChoice(legal, index, { unit: unitId }).candidates, () =>
    reportCombatMiss('that unit is no longer a legal choice — nothing was sent'),
  )
}

// ── Combat step 9: the retreat ──
// The battle window shows a Retreat button and closes on it. The map then takes the units by drag,
// and nothing but the drag (Timo). `retreatDraft.ts` holds what is placed so far.

function owedNow(): { owed: OwedRetreat; index: ProjectionIndex } | null {
  if (!liveModeActive()) return null
  const { legal, wireView, index } = useLiveStore.getState()
  if (!legal?.some((c) => c['@type'] === 'Retreat') || !wireView || !index) return null
  const owed = owedRetreat(legal, battlePresence(wireView))
  return owed && { owed, index }
}

/** The retreat this seat owes right now, or null. */
export function currentRetreat(): OwedRetreat | null {
  return owedNow()?.owed ?? null
}

function retreatDraftAfterDrop(
  payload: LiveDragPayload,
  uiPlanetId: string,
  areaIndex: number,
): RetreatDraft | null {
  const now = owedNow()
  const unit = now && draggedUnitOf(now.index, payload.id, payload.memberIndex)
  if (!now || !unit) return null
  const draft = useRetreatDraftStore.getState()
  return draftAfterDrop(now.owed, now.index, draft, unit, { uiPlanetId, areaIndex })
}

/** Whether the next unit may retreat to this area. */
export function retreatAcceptsArea(uiPlanetId: string, areaIndex: number): boolean {
  const now = owedNow()
  if (!now) return false
  const { to, sending } = useRetreatDraftStore.getState()
  if (sending) return false
  if (to !== null) return to.uiPlanetId === uiPlanetId && to.areaIndex === areaIndex
  if (uiPlanetId === now.owed.from.uiPlanetId && areaIndex === now.owed.from.areaIndex) return false
  return retreatOffer(now.owed, now.index, { uiPlanetId, areaIndex }) !== undefined
}

/**
 * Whether the drafted area may be too small for the units in it. Counted from the board, so it can
 * be off by the few cards that change the limit; it only decides if the player is asked first.
 */
export function retreatMayLoseUnits(): boolean {
  const { units, to } = useRetreatDraftStore.getState()
  if (to === null) return false
  const planet = useGameStore.getState().planets.find((p) => p.id === to.uiPlanetId)
  const area = planet?.areas[to.areaIndex]
  if (!planet || !area) return false
  const there = planet.unitGroups
    .filter((g) => g.areaIndex === to.areaIndex)
    .reduce((n, g) => n + g.count, 0)
  if (there + units.length > area.capacity) return true
  const catalog = getLiveSession()?.catalog
  const wirePlanet = useLiveStore.getState().index?.planetIdMap.toEngine(to.uiPlanetId)
  const only = wirePlanet && catalog?.planet(wirePlanet)?.areas?.[to.areaIndex]?.restriction
  if (only !== 'GROUND_ONLY' && only !== 'FLYING_ONLY') return false
  return units.some((u) => `${catalog?.unit(u.type)?.type}_ONLY` !== only)
}

function dropRetreatingUnit(payload: LiveDragPayload, uiPlanetId: string, areaIndex: number): void {
  const draft = retreatDraftAfterDrop(payload, uiPlanetId, areaIndex)
  const owed = currentRetreat()
  if (!draft || !owed) return
  useRetreatDraftStore.setState(draft, true)
  if (payload.memberIndex !== undefined)
    settleDroppedPiece(unitTokenId(payload.id, payload.memberIndex))
  if (draft.units.length === owed.required && !retreatMayLoseUnits()) void submitRetreat()
}

export function undoRetreatDrop(): void {
  const owed = currentRetreat()
  const draft = useRetreatDraftStore.getState()
  if (!owed || draft.sending) return
  useRetreatDraftStore.setState(draftAfterUndo(owed, draft), true)
}

/** Sends the retreat as it was dragged: the server's own offer for that area, with these units. */
export async function submitRetreat(): Promise<void> {
  const now = owedNow()
  const session = getLiveSession()
  const draft = useRetreatDraftStore.getState()
  if (!now || !session || draft.sending || draft.to === null) return
  if (draft.units.length !== now.owed.required) return
  const offer = retreatOffer(now.owed, now.index, draft.to)
  if (!offer) return
  useRetreatDraftStore.setState({ sending: true })
  const outcome = await submitDirect(session, withRetreatUnits(offer, [...draft.units]))
  reportOutcome(outcome)
  // On success the units stay where they were dropped until the new board shows them there.
  if (outcome.kind !== 'ok') clearRetreatDraft()
}

// ── Combat step 7: the cloak withdrawal handoff ──
// ## What this closes, and the shape it reuses
//
// `awaitingCloakWithdrawal` had no chooser anywhere in the combat view — a real game raising it
// would show `CombatCommands.tsx`'s generic "This decision cannot be made in the combat view"
// banner.

/** Every destination this seat's cloak withdrawal is currently offered — one representative
 *  `WithdrawCloakedUnit` per area, selected from `legal`. `[]` is also "no cloak withdrawal is owed
 *  by me right now" (see `commandBridge.ts`'s own section header). `[]` in mock mode and with no
 *  `legal` set: mock's viewport is client-local and has no server offers to withdraw with. */
export function combatCloakWithdrawalDestinations(): Command[] {
  if (!liveModeActive()) return []
  const { legal } = useLiveStore.getState()
  if (!legal) return []
  return matchCloakWithdrawalDestinations(legal).candidates
}

/** The at-most-one `DeclineCloakWithdrawal` this seat is currently offered, selected from `legal`,
 *  or `null`. */
export function combatCloakWithdrawalDeclineCandidate(): Command | null {
  if (!liveModeActive()) return null
  const { legal } = useLiveStore.getState()
  if (!legal) return null
  return matchCloakWithdrawalDecline(legal).candidates[0] ?? null
}

/** The Decline button: submit the server's own `DeclineCloakWithdrawal` verbatim. */
export function submitCloakWithdrawalDecline(): void {
  if (!liveModeActive()) return
  const cmd = combatCloakWithdrawalDeclineCandidate()
  if (!cmd) {
    reportCombatMiss('no cloak withdrawal is on offer any more — nothing was sent')
    return
  }
  void submitAndReport(cmd)
}

/**
 * The one bit of state: whether a cloak-withdrawal destination pick is armed. `false` in every
 * ordinary frame.
 */
let cloakWithdrawalPickArmed = false
const cloakWithdrawalPickListeners = new Set<() => void>()

function notifyCloakWithdrawalPick(): void {
  for (const listener of cloakWithdrawalPickListeners) listener()
}

/** `useSyncExternalStore`'s subscribe half — consumed by `CombatViewport` (which hides itself) and
 *  by `scene/map/CloakWithdrawalDestinationMarkers` (which draws the targets), the same pairing
 *  `subscribeRetreatDestinationPick` uses one section up. */
export function subscribeCloakWithdrawalPick(listener: () => void): () => void {
  cloakWithdrawalPickListeners.add(listener)
  return () => {
    cloakWithdrawalPickListeners.delete(listener)
  }
}

/**
 * Whether a cloak-withdrawal destination pick is running RIGHT NOW — `armed AND the server is
 * still offering at least one destination`, the same "impossible to get stuck hidden" shape
 * `retreatDestinationPickActive` uses and for the same reason: the reseed that answers the
 * withdrawal (or that answers the CONCURRENT facet that resolves this skirmish some other way)
 * empties `legal` of this command in the same frame, so a stale arm cannot outlive its own
 * offer.
 */
export function cloakWithdrawalPickActive(): boolean {
  return cloakWithdrawalPickArmed && combatCloakWithdrawalDestinations().length > 0
}

/**
 * Enter destination-pick mode: hide the viewport and light up the map. The honest-toast-on-zero
 * contract matches every other "begin a pick" entry point in this file: the button is drawn from
 * one `legal` snapshot and clicked against a later one.
 */
export function beginCloakWithdrawalPick(): void {
  if (!liveModeActive()) return
  if (combatCloakWithdrawalDestinations().length === 0) {
    reportCombatMiss('no cloak withdrawal destination is on offer any more — nothing was sent')
    return
  }
  if (cloakWithdrawalPickArmed) return
  cloakWithdrawalPickArmed = true
  notifyCloakWithdrawalPick()
}

/**
 * Leave destination-pick mode — the viewport comes back. Called by Cancel, by Escape, by the submit
 * below (the pick is over either way), and by `CombatViewport`'s own reconciling effect when
 * {@link cloakWithdrawalPickActive} has gone `false` underneath an armed pick. Idempotent, and a
 * no-op when nothing is armed.
 */
export function endCloakWithdrawalPick(): void {
  if (!cloakWithdrawalPickArmed) return
  cloakWithdrawalPickArmed = false
  notifyCloakWithdrawalPick()
}

/**
 * Whether area `(uiPlanetId, areaIndex)` should light up as a cloak-withdrawal destination —
 * armed AND offered AND on the battle's own planet.
 */
export function combatAcceptsCloakWithdrawalDestination(
  uiPlanetId: string,
  areaIndex: number,
): boolean {
  if (!cloakWithdrawalPickActive()) return false
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  const presence = battlePresence(wireView)
  if (!presence || presence.uiPlanetId !== uiPlanetId) return false
  return cloakWithdrawalDestinationCandidates(legal, areaIndex).length > 0
}

/**
 * The map click: leave pick mode (the viewport comes back) and submit the server's own
 * `WithdrawCloakedUnit` for this area DIRECTLY — no chooser, no picker hop, ever.
 */
export function submitCloakWithdrawalClick(uiPlanetId: string, areaIndex: number): void {
  if (!liveModeActive()) return
  const { legal, wireView } = useLiveStore.getState()
  const presence = wireView ? battlePresence(wireView) : null
  const candidates =
    legal && presence && presence.uiPlanetId === uiPlanetId
      ? cloakWithdrawalDestinationCandidates(legal, areaIndex)
      : []
  endCloakWithdrawalPick()
  submitCombatCandidates(candidates, () =>
    reportCombatMiss('that area is no longer a legal withdrawal destination — nothing was sent'),
  )
}

// ── Event card unit gifts: the granted-unit drop ──
// So there is no composition step here, no "N of M placed" state, and no Confirm row: the drop
// IS the answer.

/** The opaque `DragPayload.id` a granted-unit drag carries: `"<uiCardId>:<optionIndex>"`. */
export function grantedUnitDropId(cardId: number, optionIndex: number): string {
  return `${cardId}:${optionIndex}`
}

/** The inverse of `grantedUnitDropId` — `null` for anything that is not one of its tokens, so a
 *  malformed payload degrades to "accepts nothing" rather than to a wrong offer. */
export function parseGrantedUnitDropId(id: string): { cardId: number; optionIndex: number } | null {
  const sep = id.indexOf(':')
  if (sep <= 0) return null
  const cardId = Number(id.slice(0, sep))
  const optionIndex = Number(id.slice(sep + 1))
  if (!Number.isInteger(cardId) || !Number.isInteger(optionIndex) || optionIndex < 0) return null
  return { cardId, optionIndex }
}

/**
 * Hot-path predicate for a granted-unit tile's drop onto one specific area — read synchronously
 * from the cached legal set, never a fetch. Drives BOTH `AreaMarkers`' `accepts` (the actual
 * hit-test) and the reactive ring highlight (`liveReact.useGrantedUnitDropHighlight`), so a
 * highlighted area and an accepting area are the same set by construction.
 */
export function liveAcceptsGrantedUnitDrop(
  payloadId: string,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  const parsed = parseGrantedUnitDropId(payloadId)
  if (!parsed) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchGainUnitsChoice(legal, { ...parsed, toUiPlanetId, toAreaIndex }).candidates.length > 0
}

/**
 * `AreaMarkers`' `onDrop` body for a granted-unit payload — the fire-and-forget sibling of
 * `liveAcceptsGrantedUnitDrop`, mirroring `submitBuildDrop`'s relationship to
 * `liveAcceptsBuildDrop` exactly. The payload id is parsed HERE, not in the scene, so `scene/`
 * never learns the token's shape.
 */
export function submitGrantedUnitDrop(
  payloadId: string,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  const parsed = parseGrantedUnitDropId(payloadId)
  if (!parsed) return
  void submitGrantedUnitPlacement(parsed.cardId, parsed.optionIndex, toUiPlanetId, toAreaIndex)
}

/**
 * Submit the legal `PlayEventCard` whose `GainUnitsChoice` places THIS printed option of THIS
 * card in THIS area, and report the outcome.
 */
export async function submitGrantedUnitPlacement(
  cardId: number,
  optionIndex: number,
  toUiPlanetId: string,
  toAreaIndex: number,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchGainUnitsChoice(legal, {
    cardId,
    optionIndex,
    toUiPlanetId,
    toAreaIndex,
  })
  if (candidates.length === 0) {
    return fail('those units can no longer be placed there — nothing was sent')
  }
  // Units that only fit if some of his own are destroyed: the player picks which, and even a single
  // way is not taken without asking.
  if (candidates.some(giftDestroysUnits)) {
    openChooser(
      candidates,
      undefined,
      undefined,
      'They only fit if units of yours are destroyed.',
      {
        onPick: (cmd) => void submitDirect(session, cmd).then(reportOutcome),
        onDismiss: () => {},
      },
    )
    return { kind: 'error', message: 'choose which of your units to destroy' }
  }
  // `PlayEventCard.cards` is a BATCH, so two distinct batches may each carry this same resolution.
  // Defer to the shared chooser rather than picking one on the player's behalf — the same call
  // `submitCardFundedTechnologyPurchase` makes for the same reason.
  if (candidates.length > 1) {
    openChooser(candidates)
    return {
      kind: 'error',
      message: 'several Event card plays could place these units — choose one',
    }
  }
  const chosen = candidates[0]!
  if (chosen['@type'] !== 'PlayEventCard') {
    throw new Error(`submitGrantedUnitPlacement: not a PlayEventCard: ${chosen['@type']}`)
  }
  const outcome = await submitDirect(session, chosen)
  reportOutcome(outcome)
  return outcome
}

// ── Regrouping Step 8: submitting an Event-card option from the board ──

/** The three command types in iteration 11's scope. `submitEventCardOption` accepts exactly these
 *  and throws on anything else — see its doc comment for why the narrowness is the requirement. */
const EVENT_CARD_PLAY_COMMAND_TYPES: ReadonlySet<string> = new Set([
  'PlayEventCard',
  'DeclineEventCards',
  'ResolveDrawnEventCard',
])

/**
 * Submit an Event-card option verbatim, bypassing `submitAndReport`'s editable-aspect →
 * `openConfirmFor` branch. Worse, that path's `candidates` is `undefined` for a mailbox-sourced
 * confirm (`src/console/ConfirmSend.tsx:35-39`), so the editor would have nothing to enumerate
 * and every sub-form would degrade to blind manual entry.
 */
export async function submitEventCardOption(cmd: Command): Promise<void> {
  if (!EVENT_CARD_PLAY_COMMAND_TYPES.has(cmd['@type'])) {
    throw new Error(`submitEventCardOption: not an event-card-play command: ${cmd['@type']}`)
  }
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, cmd))
}

// ── Event card area targeting ──
// Unlocks Refinery Bombardement and Rich Vein.

/**
 * The map click half of area targeting. Mirrors `handleSetupAreaClick`'s own boolean "did I
 * consume this click" convention — `AreaMarkers.tsx`'s `onAreaClick` chain uses that same
 * convention to decide when to `stopPropagation`: a click this function declines (`false`) falls
 * through to the Setup handler unchanged.
 */
export function handleEventCardAreaClick(uiPlanetId: string, areaIndex: number): boolean {
  const option = eventCardTargetOptionForAreaClick(uiPlanetId, areaIndex)
  if (option === null) return false
  const compose = activeEventCardTargets()?.compose ?? null
  if (compose === null) {
    void submitEventCardOption(option.command)
    return true
  }
  const composeStore = useEventCardComposeStore.getState()
  const key = eventCardTargetKey(option.target)
  const alreadyPicked = composeStore.picked.some((t) => eventCardTargetKey(t) === key)
  if (!alreadyPicked && composeStore.picked.length >= compose.max) return true // refuse past max
  composeStore.toggle(option.target)
  return true
}

// ── Event card route targeting ──
// Unlocks Stellar Maelstrom.

/**
 * The map click half of route targeting. Mirrors `handleEventCardAreaClick`'s own boolean "did I
 * consume this click" convention — `RouteMarkers.tsx`'s route-snap click chain uses that same
 * convention to decide when to `stopPropagation`.
 */
export function handleEventCardRouteClick(uiRouteId: string): boolean {
  const command = eventCardCommandForRouteClick(uiRouteId)
  if (command === null) return false
  void submitEventCardOption(command)
  return true
}

// A Surprise Assault relocation reaches the wire through the SAME generic
// `submitUnitDrop`/`liveAcceptsUnitDrop`/`unitDropCandidates` triple every other unit drag in
// this file already uses, so `AreaMarkers.tsx` needs no edit and the hover highlight can never
// disagree with the drop.

// Nothing above this line is touched — in particular
// `liveAcceptsSetupTransportDrop`/`commitSetupTransportDrop` are READ ONLY, by
// `RouteMarkers.tsx`'s pre-existing `RouteDropTarget` registration, exactly as they always were;
// neither is edited, neither is widened.

/**
 * Every `GainTransportsChoice` candidate `legal` currently offers for `card`, each paired with
 * the legal command that carries it, by reference.
 */
function offeredTransportGains(
  legal: readonly Command[],
  card: EventCardId,
): { routes: readonly RouteId[]; command: Command }[] {
  const out: { routes: readonly RouteId[]; command: Command }[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PlayEventCard') continue
    for (const entry of (c as unknown as ResolutionBearingCommand).resolutions ?? []) {
      if (entry.key !== card) continue
      if (entry.value['@kind'] !== 'GainTransportsChoice') continue
      out.push({ routes: entry.value.routes, command: c })
    }
  }
  return out
}

/**
 * One live "gain a transport" session: the selected card, the `gainTransports` `ResolutionModel`
 * its bounds are read off, and the real `GainTransportsChoice` candidates `legal` is offering
 * right now. `null` when there is nothing to gain: no card selected, no such offer, or a
 * DIFFERENT branch is active.
 */
interface GainTransportsSession {
  card: EventCardId
  model: Extract<ResolutionModel, { kind: 'gainTransports' }>
  offered: { routes: readonly RouteId[]; command: Command }[]
}

function gainTransportsSession(): GainTransportsSession | null {
  if (!liveModeActive()) return null
  const { legal } = useLiveStore.getState()
  if (!legal) return null
  const selectedCardId = useEventCardPlayStore.getState().selectedCardId
  if (selectedCardId === null) return null
  const card = wireEventCardId(selectedCardId)
  if (card === undefined) return null

  const compose = useEventCardComposeStore.getState()
  let model: Extract<ResolutionModel, { kind: 'gainTransports' }> | null = null
  if (compose.branch !== null) {
    if (compose.branch !== 'route' || compose.model?.kind !== 'gainTransports') return null
    model = compose.model
  } else {
    const plan = selectedEventCardPlan()
    if (plan === null || plan.kind !== 'handoff' || plan.target !== 'grantedUnitStaging')
      return null
    const catalog = getLiveSession()?.catalog
    const found = grantedTransportGiftModel(
      selectedCardId,
      catalog,
      useLiveStore.getState().wireView ?? undefined,
    )
    if (!found || found.kind !== 'gainTransports') return null
    model = found
  }

  const offered = offeredTransportGains(legal, card)
  if (offered.length === 0) return null
  return { card, model, offered }
}

/**
 * The board's live hit-test half of the transport-gain gesture.
 *
 * Refuses once the compose session already has `model.count` picks (nothing more to gain), and
 * refuses a route already picked (a repeat drop must not silently TOGGLE it back out — see
 * `submitEventCardTransportDrop`'s own use of `eventCardComposeStore.toggle`).
 */
export function liveAcceptsEventCardTransportDrop(uiRouteId: string): boolean {
  const session = gainTransportsSession()
  if (!session) return false
  const { index } = useLiveStore.getState()
  if (!index) return false
  const routeId = index.routeIdByUiRoute.get(uiRouteId)
  if (routeId === undefined) return false
  const picked = useEventCardComposeStore.getState().picked
  if (picked.length >= session.model.count) return false
  if (picked.some((t) => t.kind === 'route' && t.route === routeId)) return false
  return session.offered.some((o) => o.routes.includes(routeId))
}

/**
 * Matches every picked `route` target against the real `RouteId`s `legal`'s own offered
 * candidates printed (never constructed — `RouteId` is a plain wire scalar, so "matched, never
 * constructed" here means every element of `routes` already came out of some candidate's own
 * `.routes[]`, which `liveAcceptsEventCardTransportDrop` already verified at drop time), and
 * returns the command `toResolution`/`withResolution` build from it — or `null` when `picked` is
 * not yet exactly `model.count` targets, or names anything but a `route`.
 */
function buildGainTransportsCommand(
  session: GainTransportsSession,
  picked: readonly EventCardTarget[],
): Command | null {
  if (picked.length !== session.model.count) return null
  const routes: RouteId[] = []
  for (const t of picked) {
    if (t.kind !== 'route') return null
    routes.push(t.route)
  }
  const selection: ResolutionSelection = { kind: 'gainTransports', routes }
  const resolution = toResolution(session.model, selection)
  const carrier = session.offered[0]?.command
  if (!carrier) return null
  return withResolution(
    carrier as unknown as PlayEventCard | ResolveDrawnEventCard,
    session.card,
    resolution,
  ) as unknown as Command
}

/**
 * The drop half, branching on `model.count`:
 * - `=== 1` (Emergency Rerouting's gain branch): that one drop IS the whole answer — the
 *   matching offered `legal` candidate is submitted verbatim, `toBe`-identical.
 * - `> 1` (Invasion Preparation's two-route case): ADDS `uiRouteId` to the compose session's
 *   `picked` and submits NOTHING.
 */
export function submitEventCardTransportDrop(uiRouteId: string): void {
  if (!liveAcceptsEventCardTransportDrop(uiRouteId)) return
  const session = gainTransportsSession()
  if (!session) return
  const { index } = useLiveStore.getState()
  const routeId = index?.routeIdByUiRoute.get(uiRouteId)
  if (routeId === undefined) return

  if (session.model.count === 1) {
    // A one-route gain: every offered `GainTransportsChoice` candidate already IS a complete
    // answer, so the drop submits the exact offered `legal` element, verbatim, `toBe`-identical
    // — the SAME single-click contract `handleEventCardRouteClick` uses one gesture over. No
    // compose step, no `toResolution`/`withResolution` round-trip.
    const offer = session.offered.find((o) => o.routes.includes(routeId))
    if (offer) void submitEventCardOption(offer.command)
    return
  }

  // A Confirm control submits once `picked.length === model.count` — "composes then confirms".
  const target: EventCardTarget = { kind: 'route', route: routeId }
  useEventCardComposeStore.getState().toggle(target)
}

/**
 * The Confirm control's click handler (Invasion Preparation's two-route case) —
 * `EventCardStaging.tsx`'s own new section calls this, never `buildGainTransportsCommand`
 * directly, so the H10-carried `model` and the real offered candidates never leave this file.
 */
export function confirmEventCardTransportGain(): void {
  const session = gainTransportsSession()
  if (!session) return
  const command = buildGainTransportsCommand(session, useEventCardComposeStore.getState().picked)
  if (command) void submitEventCardOption(command)
}

/**
 * The staging tile's own read — core-free (`hud/` may never import `sc-console/core`; this is
 * the crossing point, mirroring `grantedUnitOffers`'s own role one gesture over). `null` when
 * there is nothing to gain right now (see `gainTransportsSession`).
 */
export interface EventCardTransportGainInfo {
  offer: GrantedTransportOffer
  pickedCount: number
  canConfirm: boolean
}

export function eventCardTransportGainInfo(): EventCardTransportGainInfo | null {
  const session = gainTransportsSession()
  if (!session) return null
  const selectedCardId = useEventCardPlayStore.getState().selectedCardId
  if (selectedCardId === null) return null
  const pickedCount = useEventCardComposeStore
    .getState()
    .picked.filter((t) => t.kind === 'route').length
  return {
    offer: grantedTransportOffer(selectedCardId, session.model),
    pickedCount,
    canConfirm: session.model.count > 1 && pickedCount === session.model.count,
  }
}

// Emergency Rerouting is the ONLY design with `RelocatesOrGrantsTransports`, and
// `resolutionModelsFor` ALWAYS returns two models for it (`eventCardPlay.ts`'s
// `branchPlanFor`/`SPLIT_EFFECT_KINDS`), so — unlike `gainTransportsSession`'s Invasion
// Preparation case — there is no non-branch path here: `relocateTransportsSession` below is
// gated on `compose.branch === 'transportMoves'` alone.

/** Every `RelocateTransportsChoice` candidate `legal` currently offers for `card`, each paired with
 *  the legal command that carries it, by reference — the `relocateTransports` sibling of
 *  `offeredTransportGains` above, one wire `@kind` over. */
function offeredRelocateTransports(
  legal: readonly Command[],
  card: EventCardId,
): { moves: readonly { transport: TransportId; route: RouteId }[]; command: Command }[] {
  const out: { moves: readonly { transport: TransportId; route: RouteId }[]; command: Command }[] =
    []
  for (const c of legal) {
    if (c['@type'] !== 'PlayEventCard') continue
    for (const entry of (c as unknown as ResolutionBearingCommand).resolutions ?? []) {
      if (entry.key !== card) continue
      if (entry.value['@kind'] !== 'RelocateTransportsChoice') continue
      out.push({
        moves: entry.value.moves.map((m) => ({ transport: m.key, route: m.value })),
        command: c,
      })
    }
  }
  return out
}

/**
 * One live "relocate transports" session: the selected card, the `relocateTransports`
 * `ResolutionModel` its bounds are read off, and the real `RelocateTransportsChoice` candidates
 * `legal` is offering right now. `null` when there is nothing to relocate: no card selected, the
 * "move" branch was never chosen, or the server has withdrawn every candidate.
 */
interface RelocateTransportsSession {
  card: EventCardId
  model: Extract<ResolutionModel, { kind: 'relocateTransports' }>
  offered: { moves: readonly { transport: TransportId; route: RouteId }[]; command: Command }[]
}

function relocateTransportsSession(): RelocateTransportsSession | null {
  if (!liveModeActive()) return null
  const { legal } = useLiveStore.getState()
  if (!legal) return null
  const selectedCardId = useEventCardPlayStore.getState().selectedCardId
  if (selectedCardId === null) return null
  const card = wireEventCardId(selectedCardId)
  if (card === undefined) return null

  const compose = useEventCardComposeStore.getState()
  // Only the "move" branch (`'transportMoves'`, `relocateTransports`) is this session's — the
  // "gain" branch (`'route'`, `gainTransports`) is `gainTransportsSession`'s, one section up.
  if (compose.branch !== 'transportMoves' || compose.model?.kind !== 'relocateTransports')
    return null

  const offered = offeredRelocateTransports(legal, card)
  if (offered.length === 0) return null
  return { card, model: compose.model, offered }
}

/**
 * Every real `{transport, route}` pairing the offered candidates actually printed, flattened
 * across every candidate.
 */
function relocateMovePool(
  session: RelocateTransportsSession,
): readonly { transport: TransportId; route: RouteId }[] {
  const pool: { transport: TransportId; route: RouteId }[] = []
  for (const o of session.offered) pool.push(...o.moves)
  return pool
}

/**
 * Whether `transportKey` (an `idKey`'d `TransportId`) already has a move accumulated in `picked`
 * — a transport may be relocated at most ONCE per session.
 */
function relocateAlreadyPicked(picked: readonly EventCardTarget[], transportKey: string): boolean {
  return picked.some(
    (t) => t.kind === 'transportMoves' && t.moves.some((m) => idKey(m.transport) === transportKey),
  )
}

/**
 * The drag-START half of the relocate gesture — `routeMarkerDraggable`'s live-mode delegate. A
 * marker is draggable iff its transport appears in the active session's move pool and has not
 * already been picked, and the session is not already at `model.max` picks.
 */
function relocateTransportDraggable(uiMarkerId: string): boolean {
  const session = relocateTransportsSession()
  if (!session) return false
  const { index } = useLiveStore.getState()
  if (!index) return false
  const transportId = index.transportIdByUiMarker.get(uiMarkerId)
  if (transportId === undefined) return false
  const picked = useEventCardComposeStore.getState().picked
  if (picked.length >= session.model.max) return false
  const transportKey = idKey(transportId)
  if (relocateAlreadyPicked(picked, transportKey)) return false
  return relocateMovePool(session).some((m) => idKey(m.transport) === transportKey)
}

/**
 * The board's live hit-test for ONE `{transport, route}` pairing — the drag sibling of
 * `liveAcceptsEventCardTransportDrop`, one branch over.
 */
/**
 * Whether an active `relocateTransports` session exists RIGHT NOW — the coarse presence check
 * `RouteMarkers.tsx`'s `RouteDropTarget` uses to decide whether a `routeMarker` payload should
 * be routed through this milestone's own per-pairing gating at all, vs. falling through to the
 * pre-M10 fallback unconditional accept (`return p.kind === 'routeMarker'`) — the SAME fallback
 * `RouteMarkers.eventCardTransportGain.test.tsx`'s own "disjoint by kind" case pins, against a
 * DIFFERENT (gain) session, as unaffected by this milestone.
 */
export function relocateTransportSessionActive(): boolean {
  return relocateTransportsSession() !== null
}

export function liveAcceptsRelocateTransportDrop(uiMarkerId: string, uiRouteId: string): boolean {
  const session = relocateTransportsSession()
  if (!session) return false
  const { index } = useLiveStore.getState()
  if (!index) return false
  const transportId = index.transportIdByUiMarker.get(uiMarkerId)
  if (transportId === undefined) return false
  const routeId = index.routeIdByUiRoute.get(uiRouteId)
  if (routeId === undefined) return false
  const picked = useEventCardComposeStore.getState().picked
  if (picked.length >= session.model.max) return false
  const transportKey = idKey(transportId)
  if (relocateAlreadyPicked(picked, transportKey)) return false
  return relocateMovePool(session).some(
    (m) => idKey(m.transport) === transportKey && m.route === routeId,
  )
}

/** The drop half: ADDS `{transport, route}` to the compose session's `picked` — NEVER submits. */
export function commitRelocateTransportDrop(uiMarkerId: string, uiRouteId: string): void {
  if (!liveAcceptsRelocateTransportDrop(uiMarkerId, uiRouteId)) return
  const { index } = useLiveStore.getState()
  const transportId = index?.transportIdByUiMarker.get(uiMarkerId)
  const routeId = index?.routeIdByUiRoute.get(uiRouteId)
  if (transportId === undefined || routeId === undefined) return
  const target: EventCardTarget = {
    kind: 'transportMoves',
    moves: [{ transport: transportId, route: routeId }],
  }
  useEventCardComposeStore.getState().toggle(target)
}

/** Matches every picked move against the REAL pairings the offered candidates printed (07 §2.1:
 *  matched, never constructed) and returns the `ResolutionSelection` `toResolution` wants, or
 *  `null` when a pick names no such pairing — mirrors `eventCardPlay.ts`'s
 *  `matchDepleteAreasSelection`, one gesture over. */
function matchRelocateTransportsSelection(
  session: RelocateTransportsSession,
  picked: readonly EventCardTarget[],
): ResolutionSelection | null {
  const pool = relocateMovePool(session)
  const moves: { transport: TransportId; route: RouteId }[] = []
  for (const target of picked) {
    if (target.kind !== 'transportMoves') return null
    for (const m of target.moves) {
      const found = pool.find(
        (p) => idKey(p.transport) === idKey(m.transport) && p.route === m.route,
      )
      if (!found) return null // a pick that names no real candidate pairing — refuse, never invent
      moves.push(found)
    }
  }
  return { kind: 'relocateTransports', moves }
}

/**
 * Builds the composed command, or `null` when `picked` is out of `[1, model.max]` or names
 * anything this session cannot compose — the `relocateTransports` sibling of
 * `buildGainTransportsCommand`.
 */
function buildRelocateTransportsCommand(
  session: RelocateTransportsSession,
  picked: readonly EventCardTarget[],
): Command | null {
  if (picked.length < 1 || picked.length > session.model.max) return null
  const selection = matchRelocateTransportsSelection(session, picked)
  if (!selection) return null
  const resolution = toResolution(session.model, selection)
  const carrier = session.offered[0]?.command
  if (!carrier) return null
  return withResolution(
    carrier as unknown as PlayEventCard | ResolveDrawnEventCard,
    session.card,
    resolution,
  ) as unknown as Command
}

/**
 * The Confirm control's click handler — the `relocateTransports` sibling of
 * `confirmEventCardTransportGain`, one branch over.
 */
export function confirmEventCardTransportRelocate(): void {
  const session = relocateTransportsSession()
  if (!session) return
  const command = buildRelocateTransportsCommand(
    session,
    useEventCardComposeStore.getState().picked,
  )
  if (command) void submitEventCardOption(command)
}

/**
 * A small read for a future Confirm affordance and for this milestone's own tests: how many
 * moves are picked, against `model.max`, and whether Confirm would actually submit right now.
 * `null` when there is no active session (mirrors `eventCardTransportGainInfo`'s own gate, one
 * section up).
 */
export interface EventCardTransportRelocateInfo {
  pickedCount: number
  max: number
  canConfirm: boolean
}

export function eventCardTransportRelocateInfo(): EventCardTransportRelocateInfo | null {
  const session = relocateTransportsSession()
  if (!session) return null
  const pickedCount = useEventCardComposeStore
    .getState()
    .picked.filter((t) => t.kind === 'transportMoves').length
  return {
    pickedCount,
    max: session.model.max,
    canConfirm: pickedCount >= 1 && pickedCount <= session.model.max,
  }
}

// So `'routeEnd'` joining `WIRED_TARGET_KINDS` in this same commit is LOAD-BEARING here, not
// documentation: remove it and this whole gesture goes dark.

/**
 * The board's live hit-test half of the route-END pick — the click sibling of
 * `liveAcceptsEventCardTransportDrop`/`liveAcceptsRelocateTransportDrop` two sections up.
 * `RouteMarkers.tsx` calls this SAME predicate for the ring highlight that
 * `handleEventCardRouteEndClick` below re-reads to accept the click, so the two can never
 * disagree.
 */
export function liveAcceptsEventCardRouteEndClick(uiSnapId: string): boolean {
  if (!liveModeActive()) return false
  return eventCardRouteEndTargetForClick(uiSnapId) !== null
}

/**
 * The map click half of z-axis route-END targeting. Mirrors `handleEventCardRouteClick`'s own
 * boolean "did I consume this click" convention — `RouteMarkers.tsx`'s snappoint click chain
 * uses that same convention to decide when to `stopPropagation`, and a click this function
 * declines (`false`) leaves every other gesture on that snappoint exactly as it was.
 */
export function handleEventCardRouteEndClick(uiSnapId: string): boolean {
  if (!liveAcceptsEventCardRouteEndClick(uiSnapId)) return false
  const target = eventCardRouteEndTargetForClick(uiSnapId)
  if (target === null) return false
  useEventCardComposeStore.getState().toggle(target)
  return true
}

// The gesture, end to end:
//   click a hand card    -> `hud/bottom/CardHand.tsx` -> `toggleHandDiscardPick` below
//   press it             -> `submitHandDiscard()` below

/** One shared empty set for the inactive path, so the mock-mode read allocates nothing per call —
 *  this sits on the hand's click path, which runs on every card click in BOTH modes. */
const EMPTY_DISCARD_SELECTION: ReadonlySet<number> = new Set<number>()

/**
 * The whole Step-9 picture for the current seat, right now — the plain, `getState`-based read
 * that both `liveReact.ts`'s hooks and `submitHandDiscard` below go through, so a submit can
 * never resolve against a different snapshot than the button that triggered it was rendered
 * from.
 */
export function liveHandDiscardState(): HandDiscardState {
  if (!liveModeActive()) return handDiscardState([], undefined, EMPTY_DISCARD_SELECTION)
  const { legal, wireView } = useLiveStore.getState()
  return handDiscardState(
    legal ?? [],
    wireView ?? undefined,
    useHandDiscardStore.getState().selected,
  )
}

/**
 * Submit the composed discard — the Commands-bar row's only action.
 *
 * Read either of those two doc comments before widening this one — the bypass is deliberately
 * per-command, never a general "editable commands may skip the confirm" rule.
 */
export function submitHandDiscard(): void {
  const { command } = liveHandDiscardState()
  if (!command) return
  const session = getLiveSession()
  if (!session) return
  void (async () => {
    const outcome = await submitDirect(session, command)
    reportOutcome(outcome)
    if (outcome.kind === 'ok') useHandDiscardStore.getState().clear()
  })()
}

/**
 * Toggle one hand card's discard pick — the hand's click entry point.
 *
 * Re-checks `active` itself rather than trusting the caller — the same defensive shape
 * `commitSetupUnitDrop`/`submitLiftBaseDrop` use — so a stale render can never bank a pick into
 * a step that has already closed.
 */
export function toggleHandDiscardPick(id: number): boolean {
  const { active, hand } = liveHandDiscardState()
  if (!active) return false
  // Not in the viewer's own hand ⇒ not pickable, however this handler was reached.
  if (!hand.includes(id)) return false
  useHandDiscardStore.getState().toggle(cardId(id))
  return true
}

/** Drop every pick — the step closing, from `CardHand.tsx`'s own effect. */
export function clearHandDiscardPicks(): void {
  useHandDiscardStore.getState().clear()
}

// ── Combat step 2: the card-bearing start-of-battle abilities ──
// Nothing here derives legality, an actor, a payment or a quantity: the tile list is a pure
// function of `legal` (`live/startOfBattleAbilities.ts`) and Confirm submits the object that
// came off the wire.

/**
 * Stable empty result — a fresh `[]` per call would allocate on every mock-mode render, and this
 * is read from a hook that runs on every combat re-render.
 */
const NO_ABILITY_OFFERS: readonly StartOfBattleOffer[] = []

/** Every start-of-battle ability the server is offering this seat right now, one entry per tile. */
export function combatStartOfBattleOffers(): readonly StartOfBattleOffer[] {
  if (!liveModeActive()) return NO_ABILITY_OFFERS
  const { legal } = useLiveStore.getState()
  if (!legal) return NO_ABILITY_OFFERS
  // A spectator is neither the attacker nor the defender (`state/combatModel.ts`). The server would
  // never offer him one of these anyway — every generator is `openAwaitedBattleFrame`-gated — so
  // this is belt-and-braces at the one place both readers share, not a legality re-derivation.
  if (isSpectator(useCombatStore.getState())) return NO_ABILITY_OFFERS
  return startOfBattleOffersFromLegal(legal, liveLabelCtx())
}

/** The `hud/**`-facing projection of {@link combatStartOfBattleOffers} — the `Command` dropped, so
 *  the card surface never sees one (the phase-wide `hud/**` never names `sc-console/core` rule). */
export function combatStartOfBattleAbilities(): readonly StartOfBattleAbilityCard[] {
  const offers = combatStartOfBattleOffers()
  return offers.length === 0 ? EMPTY_ABILITY_CARDS : projectStartOfBattleOffers(offers)
}

const EMPTY_ABILITY_CARDS: readonly StartOfBattleAbilityCard[] = []

/**
 * Confirm: submit the offer the surface currently has selected, verbatim.
 *
 * ⚠ `UseStartOfBattleAbility` declares `editable: ['payment']`, so `matchStartOfBattleAbilities`
 * honestly reports `needsConfirm`.
 */
export function submitCombatStartOfBattleAbility(): void {
  const { selectedKey: key, retreatDest, retreatOrder } = useStartOfBattleAbilityStore.getState()
  const offer = offerByKey(combatStartOfBattleOffers(), key)
  if (!offer) return
  if (offer.retreat) {
    // A Retreat card submits only once the player has picked a destination (ui-browser#97) —
    // never the first candidate by default.
    const command = retreatCardCommand(offer.retreat, retreatDest, retreatOrder)
    if (command) void submitAndReport(command)
    return
  }
  void submitAndReport(offer.command)
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Special Research order — the purchased card picked face up (sc-boardgame/ui-browser#90).

/** The SPECIAL_CAPABILITY card pick `legal` offers right now, or `null` (mock mode included). */
export function liveSpecialResearchChoice(): SpecialResearchChoice | null {
  if (!liveModeActive()) return null
  return specialResearchChoice(useLiveStore.getState().legal ?? [])
}

/** A card click on the picker: picks it, or un-picks it. */
export function toggleSpecialResearchPick(card: number): void {
  const choice = liveSpecialResearchChoice()
  if (!choice?.cards.some((c) => c.card === card)) return
  useSpecialResearchPickStore.getState().toggle(card)
}

/** Confirm: take the picked card to hand. Straight to `submitDirect`, like the other pick-then-confirm
 *  rows (`submitHandDiscard`); the pick stays on a rejection so nothing is lost. */
export function confirmSpecialResearchCard(): void {
  const command = specialResearchConfirmCommand(
    liveSpecialResearchChoice(),
    useSpecialResearchPickStore.getState().picked,
  )
  if (command) void submitSpecialResearch(command)
}

/** Decline: the rule's other option, draw an Event card instead (`SPO-BG-090`). */
export function declineSpecialResearchCard(): void {
  const command = liveSpecialResearchChoice()?.drawEventCard
  if (command) void submitSpecialResearch(command)
}

async function submitSpecialResearch(command: Command): Promise<void> {
  const session = getLiveSession()
  if (!session) return
  const outcome = await submitDirect(session, command)
  reportOutcome(outcome)
  if (outcome.kind === 'ok') useSpecialResearchPickStore.getState().clear()
}

/** Drops the pick — the picker calls this when the step closes. */
export function clearSpecialResearchPick(): void {
  useSpecialResearchPickStore.getState().clear()
}

// ── In-play card panels: units held on Leadership cards ──
// The board side of `commandBridge.ts`'s matching section of the same name: a held-units tile in
// a player's in-play panel (`hud/inplay/HeldUnitsTile.tsx`) dragged onto a planet area, and a
// build-cart unit released onto a Leadership card in the viewer's own panel.

/** Hot-path predicate behind `AreaMarkers`' `accepts` (and the area highlight) for a `'heldUnits'`
 *  payload, whose `id` is the card's `leadershipCardKey`. A presence check over the cached legal set
 *  and nothing else. */
export function liveAcceptsHeldUnitsDrop(
  cardKey: string,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  return (
    matchHeldUnitsDrop(legal, wireView, { cardKey, toUiPlanetId, toAreaIndex }).candidates.length >
    0
  )
}

/** Whether the held stack on `cardKey` can leave the card anywhere right now (the tile's drag gate). */
export function liveHeldUnitsMovable(cardKey: string): boolean {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  return heldUnitsMovableFromCard(legal, wireView, cardKey)
}

/** How many units `wireView` holds on `cardKey` — 0 when not connected. */
export function liveHeldUnitCount(cardKey: string): number {
  const { wireView } = useLiveStore.getState()
  return wireView ? heldUnitIdsOnCard(wireView, cardKey).length : 0
}

/** `AreaMarkers`' `onDrop` body for a `'heldUnits'` payload: submit the one legal move of this
 *  card's stack into this area, or the chooser when the engine offers more than one. */
export async function submitHeldUnitsDrop(
  cardKey: string,
  toUiPlanetId: string,
  toAreaIndex: number,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, wireView } = useLiveStore.getState()
  if (!session || !legal || !wireView) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchHeldUnitsDrop(legal, wireView, { cardKey, toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    return fail("these units can't move from the card to there right now")
  }
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several moves fit this drop — choose one' }
  }
  const outcome = await submitDirect(session, candidates[0]!)
  reportOutcome(outcome)
  return outcome
}

/** The Leadership cards (by `leadershipCardKey`) a build-cart `unitDefId` could be built onto now. */
export function liveLeadershipCardsAcceptingBuild(unitDefId: string): ReadonlySet<string> {
  const { legal } = useLiveStore.getState()
  return legal ? leadershipCardKeysAcceptingBuild(legal, unitDefId) : new Set()
}

/**
 * `submitBuildPlacement`'s exact sibling with a card in place of an area: compose the staged
 * workers into the payment of the legal `BuildUnitOntoLeadershipCard` for this unit and card,
 * choosing between a special order's discounted/plain pair the same way, and report the outcome.
 * `spent` rides on an accepted outcome so the caller consumes exactly what was paid.
 */
export async function submitBuildUnitOntoCardPlacement(
  unitDefId: string,
  cardKey: string,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  reserved?: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildUnitOntoLeadershipCard(legal, { unitDefId, cardKey })
  if (candidates.length === 0) {
    return fail("You can't build that on this card.")
  }
  return submitConstruction(session, candidates, staged, cost, index, 'build', reserved)
}

// ── Heroes: the hero staging tile ──
// The board side of `commandBridge.ts`'s "Heroes" section: the hero tile in
// `hud/hero/HeroStaging.tsx` dragged onto a planet area submits the one legal `PlaceHero`/
// `RespawnHero` there (or opens the chooser when the engine offers a choice of unit to destroy
// for the figure, `HERO-BW-050`).

/** Hot-path predicate behind `AreaMarkers`' `accepts` (and the area highlight) for a `'hero'`
 *  payload. A presence check over the cached legal set and nothing else. */
export function liveAcceptsHeroDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchHeroDrop(legal, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

/** `AreaMarkers`' `onDrop` body for a `'hero'` payload. */
export async function submitHeroDrop(
  toUiPlanetId: string,
  toAreaIndex: number,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchHeroDrop(legal, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    return fail("the hero can't be placed there")
  }
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'choose which unit to destroy to free the figure' }
  }
  const outcome = await submitDirect(session, candidates[0]!)
  reportOutcome(outcome)
  return outcome
}

/** The hero tile's Decline button (Torrasque's respawn, `HERO-BW-030`). */
export async function submitDeclineHeroRespawn(): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const decline = matchDeclineHeroRespawn(legal).candidates[0]
  if (!decline) return { kind: 'error', message: 'the respawn can no longer be declined' }
  const outcome = await submitDirect(session, decline)
  reportOutcome(outcome)
  return outcome
}

// ── Brood War installation tokens: `PlaceInstallation` (sc-boardgame/ui-browser#100) ──
// The board side of `commandBridge.ts`'s section of the same name: the installation token the
// viewer owes (`hud/installation/InstallationStaging.tsx`) dragged onto a planet area, or — the
// touch-friendly twin — a highlighted area simply TAPPED while the placement is owed. Both end
// in the same one-candidate submit.

/** `installationPlacementOffer`, resolved to the plain, `sc-console/core`-free shape `hud/**` can
 *  hold: the token's type (for its art) and its printed name (for the label). */
export interface LiveInstallationPlacement {
  /** The wire `InstallationDefId`, or `null` when no frame names it (see the bridge's own note). */
  installation: string | null
  /** The catalog's printed name (`Cerebrate`, `Overmind`, `Warp Gate`), or a readable fallback. */
  name: string
}

/** The installation placement the viewer owes right now, or `null` — the staging tile's gate. */
export function liveInstallationPlacement(): LiveInstallationPlacement | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  const offer = installationPlacementOffer(legal, wireView)
  if (!offer) return null
  const type = offer.installation
  const printed = type ? getLiveSession()?.catalog?.installation(type)?.printedName : undefined
  return {
    installation: type,
    name: printed ?? (type ? installationFallbackName(type) : 'Installation'),
  }
}

/** Hot-path predicate behind `AreaMarkers`' `accepts` and its ring highlight for an
 *  `'installation'` payload. A presence check over the cached legal set and nothing else. */
export function liveAcceptsInstallationDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchPlaceInstallation(legal, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

/** `AreaMarkers`' `onDrop` body for an `'installation'` payload (and the area tap below): submit the
 *  one legal `PlaceInstallation` into this area, reporting a rejection — or a miss on an area the
 *  engine does not offer — through the usual toast path. */
export async function submitInstallationDrop(
  toUiPlanetId: string,
  toAreaIndex: number,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchPlaceInstallation(legal, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    return fail(
      "the installation can't go there — pick a highlighted area (friendly, no base, not a flying area)",
    )
  }
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several placements fit this area — choose one' }
  }
  const outcome = await submitDirect(session, candidates[0]!)
  reportOutcome(outcome)
  return outcome
}

/**
 * Tap-to-place: a click on an area while an installation placement is owed AND this area is one
 * the engine offers submits it, with no drag at all — the iPhone-friendly path, and the "area
 * click, exactly like PlaceBase" `commandsArea.ts` always said this command would get.
 */
export function handleInstallationAreaClick(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveModeActive()) return false
  if (!liveAcceptsInstallationDrop(toUiPlanetId, toAreaIndex)) return false
  void submitInstallationDrop(toUiPlanetId, toAreaIndex)
  return true
}

// ── Brood War owed board tokens: Tactical Mastery's conquest-point tokens ──
// Both end in the one submit for that area.

function leadershipLookup(): LeadershipCardLookup | null {
  return (getLiveSession()?.catalog as LeadershipCardLookup | undefined) ?? null
}

/** The shared drop/tap submit for an area-matched owed placement: 0 candidates → a toast naming
 *  `missMessage`, 1 → submitted directly, more → the chooser. */
async function submitAreaPlacement(
  matcher: (
    legal: readonly Command[],
    gesture: { toUiPlanetId: string; toAreaIndex: number },
  ) => { candidates: Command[] },
  toUiPlanetId: string,
  toAreaIndex: number,
  missMessage: string,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matcher(legal, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = { kind: 'error', message: missMessage }
    reportOutcome(outcome)
    return outcome
  }
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several placements fit this area — choose one' }
  }
  const outcome = await submitDirect(session, candidates[0]!)
  reportOutcome(outcome)
  return outcome
}

// ── conquest-point tokens (Tactical Mastery) ──

/** `conquestPointTokenOffer`, live — the staging tile's gate and its "still owed" count. */
export interface LiveConquestPointTokenPlacement {
  /** Tokens still owed, or `null` when the count is not readable (the tile then shows none). */
  owed: number | null
}

export function liveConquestPointTokenPlacement(): LiveConquestPointTokenPlacement | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  const offer = conquestPointTokenOffer(legal, wireView, leadershipLookup())
  return offer ? { owed: offer.owed } : null
}

export function liveAcceptsConquestPointTokenDrop(
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchPlaceConquestPointToken(legal, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

export function submitConquestPointTokenDrop(
  toUiPlanetId: string,
  toAreaIndex: number,
): Promise<SubmitOutcome> {
  return submitAreaPlacement(
    matchPlaceConquestPointToken,
    toUiPlanetId,
    toAreaIndex,
    "the conquest-point token can't go there — pick a highlighted area (one that provides no conquest points yet)",
  )
}

/** Tap-to-place, `handleInstallationAreaClick`'s twin: consumes the click only on an offered area. */
export function handleConquestPointTokenAreaClick(
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  if (!liveModeActive()) return false
  if (!liveAcceptsConquestPointTokenDrop(toUiPlanetId, toAreaIndex)) return false
  void submitConquestPointTokenDrop(toUiPlanetId, toAreaIndex)
  return true
}

// ── Brood War: the Defend order & guard tokens (BW6) ──
// Three gestures, all selecting a server-offered command verbatim.

/** The planet the viewer picked the Defend order for, while it is still offered there — the Defend
 *  token tile's gate. `null` otherwise. */
export function liveDefendOrderPlanet(): string | null {
  if (!liveModeActive()) return null
  const planet = useDefendPlanetStore.getState().planet
  if (planet === null || !defendOfferedOn(useLiveStore.getState().legal, planet)) return null
  return planet
}

/** Only the picked planet's offered areas take the Defend token. */
export function liveAcceptsDefendOrderDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal } = useLiveStore.getState()
  if (!legal || liveDefendOrderPlanet() !== toUiPlanetId) return false
  return matchUseDefendOrder(legal, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

export async function submitDefendOrderDrop(
  toUiPlanetId: string,
  toAreaIndex: number,
): Promise<SubmitOutcome> {
  if (liveDefendOrderPlanet() !== toUiPlanetId) {
    return fail('drop the Defend token on one of the highlighted areas')
  }
  const outcome = await submitAreaPlacement(
    matchUseDefendOrder,
    toUiPlanetId,
    toAreaIndex,
    "the Defend order can't go there — drop it on one of the highlighted areas",
  )
  if (outcome.kind !== 'error') useDefendPlanetStore.getState().clear()
  return outcome
}

/** Tap-to-place the Defend token on a lit area; consumes the click only there. */
export function handleDefendOrderAreaClick(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveAcceptsDefendOrderDrop(toUiPlanetId, toAreaIndex)) return false
  void submitDefendOrderDrop(toUiPlanetId, toAreaIndex)
  return true
}

/** The picked planet's printed name, for the Defend token tile (the engine id without a catalog). */
export function liveDefendOrderPlanetName(uiPlanetId: string): string {
  const offer = matchUseDefendOrderOnPlanet(useLiveStore.getState().legal ?? [], { uiPlanetId })
    .candidates[0] as { planet: string } | undefined
  if (!offer) return uiPlanetId
  const catalog = getLiveSession()?.catalog
  return catalog ? catalog.planetName(offer.planet) : offer.planet
}

/** The Defend token tile's Cancel: back to choosing an order. */
export function cancelDefendOrderPick(): void {
  useDefendPlanetStore.getState().clear()
}

/** The viewer's open Defend order, live. */
export function liveDefendInProgress(): DefendInProgress | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  return defendInProgress(legal, wireView)
}

/** Whether this is the viewer's own open Defend order's area (lit while the order is open). */
export function liveIsDefendedArea(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveDefendInProgress()) return false
  return isOpenDefendArea(useLiveStore.getState().wireView, { toUiPlanetId, toAreaIndex })
}

/** Without it, a Defend order that no unit can follow looks like one that forgot the moves. */
export const DEFEND_NOTHING_MOVED =
  'No unit can move into this area: it is full, or no other unit can reach it. Only the guard token was placed.'

let autoFinishedFor: readonly Command[] | null = null

/** Once no unit can move into the defended area, there is nothing left to choose: submit
 *  `PassDefendMoveUnits` by itself, at most once per legal set (a re-render or a strict-mode double
 *  effect must not submit twice). `movesOffered` says whether this order let a unit move in before:
 *  the legal set can arrive ahead of the view, so `moved` alone may still miss the last unit.
 *  Returns whether it submitted. */
export function autoFinishDefendOrder(movesOffered: boolean): boolean {
  const progress = liveDefendInProgress()
  if (!progress || progress.canMoveMore) return false
  const { legal } = useLiveStore.getState()
  if (autoFinishedFor === legal) return false
  autoFinishedFor = legal
  void submitPassDefendMoveUnits().then((outcome) => {
    if (outcome.kind === 'ok' && !movesOffered && progress.moved === 0)
      report([DEFEND_NOTHING_MOVED])
  })
  return true
}

/** The phase strip's "Done" button, and its automatic finish once no unit can move in: places the guard
 *  token on the defended area and ends the order (`PassDefendMoveUnits`). */
export async function submitPassDefendMoveUnits(): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchPassDefendMoveUnits(legal)
  if (candidates.length === 0) {
    return fail('no Defend order is open')
  }
  const outcome = await submitDirect(session, candidates[0]!)
  reportOutcome(outcome)
  return outcome
}
