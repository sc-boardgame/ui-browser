/**
 * liveGestures — the scene-facing action layer that bridges map gestures to real commands in live
 * mode (hookup Phase 3, Stream C, doc 03 §§3.2–3.6). This is the ONLY surface `src/scene/**`
 * touches: a set of stable, synchronous functions that read `useLiveStore.getState()` /
 * `useConsoleStore.getState()` at call time, consult the pure `commandBridge` matchers, and either
 * submit directly through the shared session (`sessionRegistry`) or open the shared chooser
 * popover. Rejection/error outcomes surface as a `LiveToasts` toast AND a `consoleStore.notice`.
 *
 * Everything here is a plain function (no React) so the scene's memoized `DropTarget`s and event
 * handlers can call it without pulling `sc-console/core` into `scene/**` (the import boundary
 * forbids that; `scene → live` is allowed). The hot-path `liveAcceptsUnitDrop` never fetches — it
 * only reads the already-cached legal set (doc 03 §3.2). Reactive affordance flags for the scene
 * live in `liveReact.ts`.
 *
 * Optimistic-vs-reseed choice (doc 03 §3.3): unit drags SKIP optimism in live mode — one drag =
 * one unit, submit and let the ~1-RTT re-seed move the token (the drag layer already snaps the
 * token back, an acceptable v1 feedback). On rejection the next re-seed restores truth and the
 * toast explains. The mock optimistic path (`gameStore.moveUnitGroup`) is untouched and only runs
 * when NOT live — the mode check lives here at the gesture entry point, never inside `gameStore`.
 */
import { labelCommand, topFrame, withPayment } from 'sc-console/core'
import type {
  Command,
  FmtCtx,
  LabelCtx,
  ModuleType,
  PlayerView as WirePlayerView,
  Retreat,
  UnitId,
} from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { requestConfirm } from '../state/confirmStore'
import type { Race, ResourceCost } from '../engine/types'
import { isLiveMode } from './liveMode'
import { useLiveStore } from './liveStore'
import { getLiveSession } from './sessionRegistry'
import { uiToEnginePlanetId } from './projection/planetIdMap'
import { uiRaceToWireRace } from './projection/projectCatalog'
import { collapsePaymentVariants, selectConstructionPayment, stagedToPaymentWire } from './buildPayment'
import {
  cardFundedBuildingOrModuleChoiceIn,
  cardFundedTechnologyChoiceIn,
  draggedUnitOf,
  matchBuildBase,
  matchCardFundedBuildingOrModulePurchase,
  matchCardFundedTechnologyPurchase,
  matchBuildTransport,
  matchBuildUnitDrop,
  matchBuildWorkers,
  matchChooseFaction,
  matchDeclineBase,
  matchDeclineStrategyChoice,
  matchDestroyBase,
  matchDestroyTransport,
  matchDestroyUnit,
  matchLiftBase,
  matchPassBuildStep,
  matchPassResearchStep,
  matchPlaceBase,
  matchPlaceOrder,
  matchPurchaseBuildingOrModule,
  matchPurchaseTechnology,
  matchRecallDrop,
  matchRetreatDrop,
  matchRevealOrder,
  matchRevealedFollowUp,
  revealedFollowUpNote,
  matchUnitDrop,
  matchUseIndustrialStrategy,
  sourceUiPlanetOf,
  upgradeEquals,
  viewerOwnsTopOrder,
  submitDirect,
  withResolutionPayment,
  type SubmitOutcome,
} from './commandBridge'
import { asPlayEventCard } from './cardFundedPurchase'
import { matchPsiDisruptorPlanetClick, matchPsiDisruptorRetreatDrop } from './commandBridge'
import {
  leadershipCommitCommand,
  regroupingTokenChoice,
  regroupingTokensCommand,
  type LeadershipResolutionDraft,
} from './leadershipResolution'
import type { ProjectionIndex } from './projection/projectView'
import { useChooserStore, type ChooserExtraRow } from './hud/chooserStore'
import { useRetreatPickerStore } from './hud/retreatPickerStore'
import { toastLinesForOutcome, useLiveToastStore } from './hud/liveToasts'
// [Iteration 7, Stream B, doc 03 §4/§5 — milestone B.5] Own import lines, own section at the
// BOTTOM of this file (see that section's header), added ADDITIVELY per this file's append-only
// rule while Streams A/C append their own Setup entry points concurrently. No existing import
// line is touched and nothing above is reordered.
import { useUiStore, type DragKind } from '../state/uiStore'
import {
  SETUP_FIRST_PLANET_TARGET_ID,
  setSetupPlacementGround,
  setupGhostTargetId,
  useSetupPlacementStore,
  type SetupPlacementDrag,
} from '../state/setupPlacementStore'
import { resolveSceneDropTarget } from './sceneDrop'
import { getLiveCameraController } from './cameraRegistry'
import { deriveSetupPlacementGhosts } from './setupPlacementGhosts'
import { matchPlacePlanet } from './commandBridge'
// [Iteration 7 follow-up — mousewheel rotate, requested after a live playtest] Own import line,
// added additively alongside the doc 03 §4/§5 planet-ghost machinery below. `cycleCandidateIndex`
// is the pure "which offered candidate does this wheel notch select" decision — see that module's
// header for why this is a selection among `setupPlanetCandidates`, never a computed rotation.
import { candidateGridKey, cycleCandidateIndex } from './setupPlacementCycle'
// [Iteration 7, Stream C, doc 05] Own import block, own section at the bottom of this file — added
// ADDITIVELY per this file's append-only rule while Streams A/B edit concurrently; no existing
// import line touched.
import { matchStartingForces } from './commandBridge'
import { areaAcceptsRosterUnit, basePlanetUiId, routeAcceptsTransport } from './setupForces'
import { useStartingForcesStore } from '../state/startingForcesStore'

/** Structural drag payload — typed here (not imported from `scene/dnd/types`) to keep the import
 *  boundary one-directional (`scene → live`). Matches the scene's `DragPayload` shape. */
export interface LiveDragPayload {
  kind: string
  id: string
  from?: string
  /** [Iter. 6, A1] Mirrors `scene/dnd/types.ts`'s `DragPayload.memberIndex` — see that field's
   *  doc comment. Unset outside live mode (doc 02 §2.3). */
  memberIndex?: number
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

/** Last observed pointer position — used to anchor a chooser opened from a gesture (a drop) that
 *  carries no coordinates of its own. Updated by `LiveHud`'s window listener via `notePointer`. */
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
    // Without this, a unit's label in the chooser popover loses its `a<N>` area suffix — the same
    // gap `DoMenu.tsx`'s `fetchAndBuild` had; see
    // docs/agents/tasks/iteration5/label-verification.md. `wireView` IS a `PlayerView` (just
    // `| null` here instead of `| undefined`), so this is a bare rename, not a lookup.
    view: wire ?? undefined,
  }
}

// ── submit + report ─────────────────────────────────────────────────────────────────────────

function reportOutcome(outcome: SubmitOutcome): void {
  const lines = toastLinesForOutcome(outcome, buildFmtCtx())
  if (!lines) return // success — the board moving is the feedback
  useLiveToastStore.getState().push(lines)
  // Mirror into consoleStore.notices (existing cap-20 path) so the panel's history agrees.
  useConsoleStore.getState().pushNotice(lines.join(' — '))
}

/**
 * Submit `cmd` verbatim and report the outcome — the one shared submit path every fire-and-forget
 * gesture in this file funnels through (`submitChosen` below, the unit-drop/order-stack/planet-
 * click handlers, and — Iteration 6, Stream E — `live/hud/CommandsArea.tsx`'s plain-button clicks,
 * doc 07 §7: "plain button click → submitAndReport(cmd) // verbatim; no editable aspect ⇒ direct
 * submit"). Exported for that last caller; every other caller here is already in this module.
 */
export async function submitAndReport(cmd: Command): Promise<void> {
  if (cmd['@type'] === 'Retreat') {
    // [Iter. 6, M4] `Retreat` also `needsConfirm` (`editable: ['unitList']`), so WITHOUT this
    // branch it would fall into `openConfirmFor` below and pop the console panel open on top of
    // the map — the console redirect README §5 decision 5 forbids. It goes to the in-HUD picker
    // instead (`live/hud/RetreatPicker`), which drives the SAME pure core functions the console's
    // `RetreatEditor` drives (see `retreatPickerStore.ts`'s header).
    //
    // Placed here rather than in `submitUnitDrop` deliberately: the chooser's row click also lands
    // in this function (`submitChosen`), so a retreat picked out of a Move-vs-Retreat chooser
    // takes the same hop. One interception point, not two.
    useRetreatPickerStore.getState().open(cmd as Retreat)
    return
  }
  // ⚠ CORRECTION (no console). Editable/payment-bearing commands used to be handed to the console
  // panel's confirm/editor flow here (`openConfirmFor`). The maintainer: *"We don't want to have to
  // use the console anymore."* Every surface that composes an editable field (build payments, card
  // sets, unit lists, event-card resolutions) now does so in the HUD and submits directly, so what
  // still reaches this line is a server candidate taken as offered — its editable field already
  // carries the server's canonical value — and it goes straight to the wire like any other.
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
 * `openConfirmFor` branch (Iteration 6, M11, doc 07 §4(b), README §5 decision 4). `commandsArea.ts`
 * bends the "no editable aspect" rule for exactly one command type — `UseSpecializedStrategy`,
 * after `live/hud/CommandsArea.tsx`'s in-bar card-set menu narrows `cards` via the pure
 * `withCards` — which needs a submit path that does NOT hand off to the console the way every
 * other `editable`-aspect command does. Reusing `submitAndReport` unmodified was the M9 seam's
 * original assumption and turned out to be wrong: it treats ANY editable-aspect command as a
 * console-confirm candidate, which would silently reopen the console panel this whole iteration
 * exists to close (README §5 decision 5). This mirrors the already-established precedent for
 * skipping `openConfirmFor` on a single, deliberately-scoped gesture — `submitBuildPlacement`'s
 * staging→map placement (doc 12-live-map.md §12.10's deviations table) — by calling `submitDirect`
 * + `reportOutcome` directly, the same two steps `submitAndReport` takes on its own non-editable
 * branch.
 *
 * **NARROWED by the iteration6 integration fix (two-surfaces defect, `commandsArea.ts`'s header
 * CORRECTION): `UseIndustrialStrategy` no longer goes through here.** M11 originally admitted it
 * too — a plain bar button submitting the engine's canonical payment verbatim — but that shipped
 * a SECOND, independent submit path for the same command alongside
 * `submitUseIndustrialStrategyPayment` below (the overlay Strategy page's composed-payment path),
 * and put a duplicate Decline button in the bar next to the overlay's own. `UseIndustrialStrategy`
 * carries an editable PAYMENT — unlike `UseSpecializedStrategy`'s cardSet, that belongs on the
 * overlay's Strategy page (doc 11 §2–§4) like every other payment command, not as a second bend of
 * this bar's rule. `commandsArea.ts` no longer offers it in the bar at all, so this function
 * throwing on it now is a real guard, not defensive dead code.
 *
 * Deliberately narrow: throws on any other command type rather than silently accepting one, so a
 * future caller can't casually reuse this to skip the console confirm flow for an unrelated
 * editable command (doc 07 §4(b) bends the rule for the Strategy family ONLY — not a general
 * mechanism, and specifically NOT `DiscardCombatCards`, which keeps its own console editor).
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

/**
 * The chooser fallback for a staged construction (`BuildUnit`/`BuildWorkers`/`BuildTransport`/
 * `BuildBase`/`PurchaseBuildingOrModule`/`BuildUnitOntoLeadershipCard`) that
 * `selectConstructionPayment` could not narrow to one candidate (ui-browser#136).
 *
 * This used to open the chooser and return an error at once, so the caller put the cart item back
 * straight away — and the row the player then picked was submitted verbatim, with the server's
 * representative payment instead of the staged one. Accepted, it left the built piece sitting in
 * the staging and every staged worker still marked. Now the outcome waits for the chooser: the
 * picked row is submitted with the staged payment, and an accepted pick reports `spent` like a
 * direct build does, so the caller consumes the staging and keeps the cart item gone. A rejected
 * pick, or a dismissed chooser, settles as a failure and the caller restores the item as before.
 */
function chooseConstruction(
  session: NonNullable<ReturnType<typeof getLiveSession>>,
  candidates: readonly Command[],
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
  index: ProjectionIndex,
  what: string,
): Promise<SubmitOutcome> {
  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, cost, index)
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this build — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return Promise.resolve(outcome)
  }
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

// ── unit drop: the one shared resolver (Iteration 6, M4 — doc 03 §3) ─────────────────────────
//
// A unit drop no longer means one thing. `AreaMarkers.tsx`'s single `onDrop` must be able to mean
// Move/Transport (doc 02), Retreat (doc 03) and Recall (doc 04 §2) without growing a parallel
// branch per command, so the dispatch lives HERE, in one resolver the drop target calls by its
// original name and signature. `LiftBase` (doc 04 §3) is a SEPARATE `DragKind` ('base', not
// 'unitGroup') and so is resolved outside this list entirely — see `liveAcceptsLiftBaseDrop`/
// `submitLiftBaseDrop` below. Stream F (destroy) extends the click side of the same gesture, not
// this list. Nothing in `src/scene/**` changes when a matcher is appended — that is the point of
// routing every scene gesture through `liveGestures`.

/**
 * Everything a unit-drop matcher may consult, resolved ONCE per gesture.
 *
 * `draggedUnit` and `sourceUiPlanetId` are derived here rather than inside each matcher so two
 * matchers can never disagree about which unit was picked up or where it came from. `wireView` is
 * carried for the one frame-gated matcher registered below (`matchRecallDrop`, doc 04 §2):
 * `UseRecall`'s source planet is unconstrained, so it must check the open `MobilizeFrame` the way
 * `matchBuildUnitDrop` checks the open `BuildFrame`, which `ProjectionIndex` alone can't answer.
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
 * the UNION. Appending is the whole extension mechanism — a new mover adds one entry here and one
 * pure matcher in `commandBridge.ts`, and touches nothing else.
 *
 * Two properties make the union safe, and a new entry must preserve both:
 *  1. **Disjoint by `@type`.** Each matcher selects a different command type, so no candidate can
 *     appear twice and the union needs no de-duplication.
 *  2. **Pure and presence-only.** Every matcher is a structural filter over `legal`; ordering
 *     between them is presentation, never precedence — a matcher must not assume an earlier one
 *     found nothing.
 */
const UNIT_DROP_MATCHERS: readonly UnitDropMatcher[] = [
  // Mobilize: MoveUnit (same planet) / TransportUnit (across an owned route) — doc 02.
  (g) =>
    matchUnitDrop(g.legal, g.index, {
      groupId: g.payload.id,
      toUiPlanetId: g.toUiPlanetId,
      toAreaIndex: g.toAreaIndex,
      memberIndex: g.payload.memberIndex,
    }).candidates,
  // Combat Step 9: Retreat — keyed on the DESTINATION, not on which unit was dragged, and
  // collapsed to one candidate per (route, destArea) — doc 03 §2.2/§2.3.
  (g) =>
    matchRetreatDrop(g.legal, g.index, {
      draggedUnit: g.draggedUnit,
      sourceUiPlanetId: g.sourceUiPlanetId,
      toUiPlanetId: g.toUiPlanetId,
      toAreaIndex: g.toAreaIndex,
    }).candidates,
  // Mobilize: UseRecall — frame-gated on the open MobilizeFrame, source planet UNCONSTRAINED
  // (doc 04 §2), so this is the one matcher here that reads `g.wireView` rather than `g.index`.
  // `g.wireView` is only `null` when no live view has been projected yet, in which case there is
  // no open frame either — degrades to no candidates, same as every other matcher's absent
  // precondition.
  (g) =>
    g.wireView
      ? matchRecallDrop(g.legal, g.wireView, {
          draggedUnit: g.draggedUnit,
          toUiPlanetId: g.toUiPlanetId,
          toAreaIndex: g.toAreaIndex,
        }).candidates
      : [],
  // ── M7 ── (Iteration 12, Surprise Assault, doc `.../iteration12/04-milestones.md` §2 Wave 3)
  // Fourth and LAST entry, appended per this array's own rule ("a new mover adds one entry here…
  // and touches nothing else"): a `RelocateUnitsChoice`-carrying `PlayEventCard`/
  // `ResolveDrawnEventCard`, composed with the dragged group's own units. See this file's own M7
  // section (bottom) and `commandBridge.ts`'s M7 section for the full account — in particular why
  // this needs no new scene handler of its own, unlike M2/M3.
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
 * disagree with what the drop actually does (doc 03 §3). Pure `getState()` reads, no fetch: this
 * runs during hover hit-testing.
 *
 * Exported for tests only; the scene calls the two functions below, never this.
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

/** Hot-path drop-target predicate. Mock mode: any `unitGroup` (byte-identical to the old
 *  `p.kind === 'unitGroup'`). Live mode: accept only where the bridge has ≥1 candidate from ANY
 *  matcher — read synchronously from the cached legal set, never a fetch. */
export function liveAcceptsUnitDrop(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  if (payload.kind !== 'unitGroup') return false
  if (!liveModeActive()) return true
  return unitDropCandidates(payload, toUiPlanetId, toAreaIndex).length > 0
}

/**
 * [Iter. 6] The single live resolution of a unit drop. Consults every matcher whose command could
 * explain this gesture and offers the union: Move/Transport (doc 02), Retreat (doc 03), and later
 * Recall / LiftBase (doc 04 §2/§3).
 *
 *  - **0** → no-op (the miss is reported by `useDragToken`'s own `reportUnitDropMiss` path, A2).
 *  - **1** → `submitAndReport`, which routes a `Retreat` to the in-HUD picker and any other
 *            editable command to the confirm mailbox by itself — this function stays ignorant of
 *            which is which.
 *  - **>1** → the chooser, because the alternatives are now genuinely DIFFERENT actions ("move
 *            here" vs. "retreat here"), not the near-duplicate rows Iteration 6 exists to remove.
 *            `labelCommand` prefixes each row by command type and `liveLabelCtx()` threads `view`
 *            so unit labels carry their area suffix, so the rows read distinguishably.
 *
 * The name and signature are unchanged from Phase 3 on purpose: `AreaMarkers.tsx`'s `onDrop` is
 * untouched by this stream and by the streams that extend the matcher list after it.
 */
export function submitUnitDrop(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  const candidates = unitDropCandidates(payload, toUiPlanetId, toAreaIndex)
  if (candidates.length === 0) return
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

/**
 * Submit the `Retreat` the in-HUD picker composed (Iteration 6, M4). Straight to `submitDirect`,
 * NOT through `submitAndReport` — that function intercepts every `Retreat` and hands it back to
 * the picker, which is exactly right for a gesture-originated command and exactly wrong here: this
 * IS the picker's answer, and routing it back would loop.
 *
 * The command arrives already built by core's `withRetreatUnits` over the server-offered candidate
 * (`retreatPickerStore.retreatForSelection`), so nothing is constructed on this path either — the
 * opaque `order`, the `route` and the `destAreaIndex` are the server's own values, carried through.
 */
export async function submitRetreatFromPicker(cmd: Retreat): Promise<void> {
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, cmd))
}

/**
 * Whether a `routeMarker` drag may START.
 *
 * Mock mode: unchanged since Iteration 6 — always draggable (`!liveModeActive()`), regardless of
 * `uiMarkerId`. This is the ORIGINAL, one-line body; nothing about it changes below.
 *
 * [Iteration 12, M10, doc `.../iteration12/07-implementation-seams.md` §5 pattern] Live mode: the
 * whole route→route relocate gesture already existed here and was simply switched OFF for live
 * play (the old comment: "no move-transport command; §3.6") until this milestone. It switches back
 * ON, but ONLY for a marker whose own transport an ACTIVE `relocateTransports` session (Emergency
 * Rerouting's "move" branch — this file's own `// ── M10 ──` section, appended at the bottom) still
 * has room to move. `uiMarkerId === undefined` (the pre-M10 zero-arg call site — kept optional so
 * `liveGestures.test.ts`'s own pre-existing gate test, `routeMarkerDraggable()` with no args,
 * passes unmodified), no active session, an already-picked transport, or a session already at
 * `model.max` picks all answer `false` — the acceptance criterion's own "true ONLY during an
 * active session, false the instant the selection clears" (`04-milestones.md` §2.6 M10's row),
 * pinned from both directions in this milestone's own test file.
 */
export function routeMarkerDraggable(uiMarkerId?: string): boolean {
  if (!liveModeActive()) return true
  if (uiMarkerId === undefined) return false
  return relocateTransportDraggable(uiMarkerId)
}

/** [Iter. 6, A2 — docs .../iteration6/02-mobilize-drag.md §3.2(c)] Report a unit drag's release
 *  that no drop target accepted. Live mode only — mock's `accepts` is always true for a
 *  unitGroup, so a release near any area target commits instead of missing, and this is a no-op
 *  there (also true structurally: mock never calls this at all, since `useDragToken`'s caller
 *  only resolves a miss target when live's `nearestValidTarget` found nothing).
 *
 *  Says WHAT is true ("no legal move…"), never WHY. The cause (not your turn, no Mobilize order
 *  open, the area is full, `movedThisOrder`, the order-scoped one-enemy-area allowance — doc 01
 *  §4.4) is the server's to know; guessing it here would be a client-side rulebook by the back
 *  door (hookup guide §3.1). The caller (`useDragToken.ts`'s `resolveUnitDropMiss`) has already
 *  excluded a drop back onto the drag's own starting area — that is a cancel, not a miss, and
 *  never reaches this function.
 *
 *  `_payload` is unused today (the message names only the destination) but kept in the
 *  signature — every other gesture reporter in this file takes the drag/gesture payload, and a
 *  future refinement (e.g. naming the unit) would need it without a signature change. */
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

// ── LiftBase: base-token drop (Iteration 6, Stream C, doc 04 §3) ────────────────────────────
//
// A SEPARATE `DragKind` ('base'), not a `UNIT_DROP_MATCHERS` entry — the dragged token is never a
// 'unitGroup', so it never reaches `unitDropCandidates` at all. Mirrors `liveAcceptsBuildDrop`/
// `submitBuildDrop`'s shape exactly (hot-path predicate + resolve-and-act, both reading the
// cached legal set + last projected wire view, never a fetch); `LiftBase` carries no `editable`
// aspect, so — like `MoveUnit`/`TransportUnit` — a single candidate goes straight to
// `submitAndReport`, never `openConfirmFor`.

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

// ── entity click → Destroy chooser (Iteration 6, Stream F, doc 08) ──────────────────────────
//
// Reuses the SAME `useChooserStore`/`CommandChooser` popover planets and order stacks already
// open (doc 08 §4.3) — never a second popover, never a targeting mode (README §5, decision 1).
// Each destroy candidate becomes a `ChooserExtraRow` rather than a plain `candidates` row,
// because its `onPick` must AWAIT the confirm modal (doc 09) before submitting, instead of the
// default row's fire-and-forget `submitChosen` (doc 08 §4.4): none of the three `Destroy*`
// command types carries an `editable` aspect (`commandTypeNeedsConfirm` is always `false` for
// them), so `submitAndReport` would otherwise direct-submit with NO confirmation at all. The
// confirmation here is OURS — a UI safety gate for an irreversible voluntary action (doc 08 §1.3:
// nothing in the game ever asks for this) — never the console's editor mailbox.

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

/** Open the destroy chooser for `candidates`, or do nothing at all when there are none (doc 08
 *  §4.3: an entity with no legal action has no menu — silent, exactly like clicking empty
 *  space). `candidates: []` on the request itself — every row is an `extraRows` destroy row, not
 *  a plain command row, so `CommandChooser` (unchanged) renders only the destroy list + the
 *  persistent "open in console" row. */
function openDestroyChooser(candidates: Command[], anchor?: ScreenAnchor): void {
  if (candidates.length === 0) return
  openChooser([], anchor, candidates.map(destroyRow))
}

/**
 * A unit-token CLICK — the third branch of `useDragToken.ts`'s pointer-up split (doc 08 §4.1):
 * a release within the click threshold of the press, which never reaches here for a genuine
 * commit or a genuine drag-miss. Resolves the ONE pressed instance's wire `UnitId` via per-unit
 * drag identity (doc 02/A1's `memberIndex`) and offers its destroy, if any.
 *
 * `memberIndex` is unset in mock mode (doc 02 §2.3), so the `undefined` guard below makes this a
 * silent no-op there too — mock mode never opens a chooser from a unit click (mirrors
 * `reportUnitDropMiss`'s own mode gate).
 */
export function handleUnitEntityClick(payload: LiveDragPayload, anchor?: ScreenAnchor): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index || payload.memberIndex === undefined) return
  const unit = index.unitsByGroup.get(payload.id)?.[payload.memberIndex]
  if (!unit) return // a stale index (e.g. the unit moved/died since press) — no unit to destroy
  openDestroyChooser(matchDestroyUnit(legal, unit).candidates, anchor)
}

/** A base marker CLICK (doc 08 §4.2 — a plain click, no drag involved at all). Returns true when
 *  it had a candidate to offer, mirroring `handleSetupAreaClick`/`handleOrderStackClick`'s own
 *  "did I act" return convention (the caller uses it to decide whether to `e.stopPropagation()`);
 *  per §4.3 the click itself stays silent either way when there is nothing to offer. */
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

/** A transport (route marker) CLICK (doc 08 §4.2). Same shape as `handleBaseClick` above. */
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

// ── order-stack click → RevealOrder → follow-up (§3.4) ───────────────────────────────────────

/** Whether a reveal is currently pending (top frame is an ExecutionFrame with a revealed order).
 *  Once one order is revealed the engine refuses any further reveal (`Rejection.OrderAlreadyRevealed`,
 *  `EXEC-BG-030`), so at most one order is ever pending its Execute/TakeEventCard follow-up. */
function revealPending(wireView: ReturnType<typeof useLiveStore.getState>['wireView']): boolean {
  if (!wireView) return false
  const top = topFrame(wireView)
  return top !== undefined && top['@kind'] === 'ExecutionFrame' && top.revealed !== null
}

/** What (if anything) clicking this planet's order stack would do right now (drives the scene
 *  affordance and the click handler). `reveal` = a legal RevealOrder targets THIS planet (engine
 *  commit bf6039b — `matchRevealOrder` is now a plain planet-keyed filter, see its own doc
 *  comment); `follow` = a reveal is pending and its single revealed order has legal Execute/
 *  TakeEventCard follow-ups.
 *
 *  The follow-up (unlike the reveal) is still anchored to the viewer's OWN top tokens rather than
 *  to the specific revealed planet: `ExecuteOrder`/`TakeEventCardOption` name the order by
 *  `OrderId`, not by planet, and the engine deliberately never tells a client which face-down
 *  order sits on which planet (`PLAN-BG-060`, `docs/architecture.md §6`), so the revealed order
 *  still cannot be located on the board from the redacted view. There is only ever one revealed
 *  order, and `matchRevealedFollowUp` offers its follow-ups regardless of which token the viewer
 *  clicks. */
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
    // verbatim. Two-or-more for a single planet is not expected — `legalRevealOrders` offers at
    // most one per revealable planet — but if it ever happened, guessing which to submit would be
    // irreversible, so it falls back to the plain chooser instead (never a client-side pick).
    if (candidates.length === 1) void submitAndReport(candidates[0]!)
    else openChooser(candidates, anchor)
    return true
  }
  // Follow-up (§3.4, and the reported defect "after an order has been revealed, clicking it again
  // should show a dropdown with execute or take event card options"): the revealed order's two
  // legal follow-ups. `EXEC-BG-040` normally offers BOTH `ExecuteOrder` and `TakeEventCardOption`
  // for a revealed order, which is the chooser case the report asks for; the single-candidate case
  // (only one of the two legal — e.g. an empty event deck) direct-submits, exactly as the reveal
  // branch above does for its own single candidate, rather than popping a one-row menu the player
  // must click twice through. Either way the command submitted is the server's own offer, verbatim.
  //
  // Exception (ui-browser #122): when Execute is missing from the offer (a Brood War special order
  // with a full Special Order Pool, `SPO-BW-035`), the lone Take-Event-Card candidate is NOT
  // direct-submitted. The player clicked expecting to execute, so the chooser opens with a note
  // saying why the Event card is the only option, and the player confirms it themselves.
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
 * Handle a Planning planet click. Camera-focus-on-click was removed (it overlapped with
 * click-to-place-order — a planet click is now exclusively for order placement). Not live, or no
 * legal `PlaceOrder`s for this planet ⇒ no-op. Live + candidates ⇒ a chooser listing the order
 * types only (no extra "focus planet" row).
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
          onPick: () => useDefendPlanetStore.getState().choose(uiPlanetId),
        },
      ]
    : undefined
  openChooser(candidates, anchor, extraRows)
}

// ── BuildUnit DOM→scene drop (§3.5, M4) ──────────────────────────────────────────────────────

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

// ── staging → map placement: one composed BuildUnit (Iteration 4, doc 04 §5.2) ──────────

/**
 * Submit ONE composed `BuildUnit` for a parking-space → map unit placement, and REPORT THE OUTCOME
 * TO THE CALLER — unlike every other gesture in this file, which is fire-and-forget. The caller
 * (`hud/build/placementDrag.ts`) owns the parking cart and must put the dragged item back on a
 * rejection, so it needs the answer, not just the toast.
 *
 * DEVIATION, deliberate (hookup guide §3.3, recorded in docs/design/ui-design/08-deviations.md):
 * a `BuildUnit` has an `editable: ['payment']` aspect, so the established path is `openConfirmFor`
 * → the console's own PaymentEditor (that is exactly what `submitBuildDrop` above still does for
 * the `BuildableUnits` tile drop). Here the payment has ALREADY been composed by the player, on
 * the map, by dragging workers onto resource cards while the build overlay is open — the resource
 * modal IS this gesture's payment editor. Routing it through the console would ask the same
 * question twice. No second editor is built: the composition goes through core's own pure
 * `withPayment`, so the command that reaches the wire is still the server-OFFERED candidate with
 * one field substituted — select, never construct — and every other editable command keeps using
 * the console mailbox.
 *
 * `matchBuildUnitDrop` is unchanged and does the legality work: its `topFrame(wireView)` gate
 * already requires an open `BuildFrame` ON THE DROPPED-ON PLANET, which IS the brief's "only
 * during an actual building command" restriction — there is no client-side check to write.
 *
 * `cost` (Iteration 4 live-defect fix — full story in `buildPayment.ts`'s header): the unit's
 * PRINTED cost, so `stagedToPaymentWire` composes a payment matching it exactly instead of sending
 * every staged worker (the bug reported from live play — surplus staged resources made the server
 * reject with `IncorrectResourcePayment`). Passed IN rather than looked up here because computing
 * it needs `hud/build/buildCost.ts`'s `itemCost`, and `live/**` may not import `hud/**` (the import
 * boundary is one-directional the other way) — the caller (`placementDrag.ts`) already has the
 * live-projected `BuildingTrack[]`/`RaceBuildCosts` this needs. The staged workers' TYPES, on the
 * other hand, come straight from `gameStore.localPlayer.resourceCards` (`state/**` is a boundary
 * `live/**` may read) — no extra parameter needed for those.
 */
export async function submitBuildPlacement(
  unitDefId: string,
  toUiPlanetId: string,
  toAreaIndex: number,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, wireView, index } = useLiveStore.getState()
  if (!session || !legal || !wireView || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildUnitDrop(legal, wireView, {
    unitDefId,
    toUiPlanetId,
    toAreaIndex,
  })
  // [Iteration 4 follow-up] This branch used to be reachable only for a WRONG-AREA drop (the old
  // parking-space gate already required `useBuildableNow` to be true SOMEWHERE before a drag could
  // start at all — see `stagingDraggability.ts`). Now that a parked unit is always draggable
  // (`docs/design/ui-design/08-deviations.md`'s Iteration 4 follow-up), this is also the outcome
  // for "no active Build order at all" — a much more common case in practice — so the message is
  // phrased as a fact ("no legal build"), not a guess at the cause (never "it isn't your turn" or
  // "wrong area": legality is the server's call alone, hookup guide §3.1).
  if (candidates.length === 0) {
    // [Iteration 4 follow-up bug fix] Now genuinely reachable (a parked unit is always draggable —
    // see `buildDrop.ts`'s `resolveBuildPlacementTarget`), this used to return the outcome WITHOUT
    // reporting it: every other early return in this function was silent because its target could
    // only exist if `accepts()` — the exact same legality check — had already passed, making the
    // branch belt-and-braces dead code. This one no longer is, so it must actively toast: nothing
    // downstream (`releasePlacementDrag`) calls `reportOutcome` on this path, only on the final
    // `submitDirect` outcome.
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't build this here right now — no legal build order accepts it",
    }
    reportOutcome(outcome)
    return outcome
  }
  // §5.4/(#9): `matchBuildUnitDrop` filters on unit AND areaIndex within the frame's planet, so >1
  // is reachable for two reasons now — a tech-required unit's alternative `destroys` sets
  // (Guardian/Archon), OR a special Build order's discounted/non-discounted pair of the SAME build
  // (`SPO-BG-060`, sc-boardgame/ui-browser#9). `selectConstructionPayment` (`buildPayment.ts`)
  // resolves the latter deterministically from the staged payment; `chosen === undefined` means it
  // couldn't (the former case, or any other multi-way ambiguity), so fall back to the chooser.
  // The outcome waits for the pick (`chooseConstruction`, ui-browser#136), so the cart rollback
  // still belongs to THIS call.
  const cards = useGameStore.getState().localPlayer.resourceCards
  const selection = selectConstructionPayment(candidates, staged, cards, cost, index)
  if (selection.chosen === undefined) {
    return chooseConstruction(session, candidates, staged, cost, index, 'build')
  }

  // `GestureMatch.candidates` is typed `Command[]` (the shared match shape), but `withPayment` is
  // `<T extends Command & { payment: PaymentWire }>`. Narrow EXPLICITLY — never cast: widening
  // `GestureMatch` or casting would both be worse than one guard at the single call site that
  // needs the field.
  const chosen = selection.chosen
  if (chosen['@type'] !== 'BuildUnit') return { kind: 'error', message: 'unexpected candidate' }

  const composition = selection.composition
  if (composition.kind === 'insufficient') {
    // Reported live-defect fix's OTHER half: don't fabricate a short payment the server will
    // reject anyway — this is a fact already knowable client-side (the same numbers the parking
    // modal's "Available" readout already shows), not a legality judgement, so it's honest to
    // short-circuit here rather than spend a round trip proving it.
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this build — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  // `chosen` is now narrowed to `BuildUnit` by the discriminant guard above — no cast anywhere.
  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // (#9 follow-up) Attach exactly what was spent — including a legitimately EMPTY map for a
  // fully-discounted zero-payment build — so the caller (`placementDrag.ts`) consumes the staging
  // store against what was actually submitted, never a second, independently recomputed
  // `stagedToPaymentWire` call that could diverge once a discount is in play (see
  // `SubmitOutcome.spent`'s own doc comment).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

// ── staging → map: BuildWorkers / BuildTransport (Iteration 4 follow-up, doc 04 §8) ─────
//
// Both gestures REPORT THE OUTCOME to the caller, exactly like `submitBuildPlacement` above and
// for the same reason: `hud/build/placementDrag.ts` owns the parking cart and must restore the
// dragged item on a rejection. Both also skip `openConfirmFor` for the same deliberate deviation
// `submitBuildPlacement`'s header documents — the payment was already composed on the map by
// staging workers onto resource cards, so the resource modal IS the payment editor for these
// gestures too; core's own `withPayment` substitutes the one field, never constructing a command.

/**
 * Submit the legal `BuildWorkers` for the player's currently open Build order (there is at most
 * one — the engine's `legalBuildWorkers` offers a single candidate, `count` always `1`), carrying
 * `cost`'s worth of the currently staged workers as payment. Called when a parked `worker` cart
 * item is released anywhere OUTSIDE the staging (`placementDrag.ts`'s DOM-rect check) — the
 * gesture that fires the build has no map target of its own, so unlike `submitBuildPlacement`
 * there is no `(uiPlanetId, areaIndex)` to resolve first.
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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't build a worker right now — no legal build order accepts it",
    }
    reportOutcome(outcome)
    return outcome
  }
  // >1 previously meant only a defensive belt-and-braces case (`legalBuildWorkers` offers at most
  // one candidate per open BuildFrame); it is now also reachable for a special order's discounted/
  // non-discounted pair (`SPO-BG-060`, sc-boardgame/ui-browser#9) — `selectConstructionPayment`
  // resolves that deterministically from the staged payment (see its header). `chosen ===
  // undefined` means it couldn't (a genuine, otherwise-unexplained multi-way case), so fall back
  // to the chooser exactly as before.
  const cards = useGameStore.getState().localPlayer.resourceCards
  const selection = selectConstructionPayment(candidates, staged, cards, cost, index)
  if (selection.chosen === undefined) {
    return chooseConstruction(session, candidates, staged, cost, index, 'build')
  }
  const chosen = selection.chosen
  if (chosen['@type'] !== 'BuildWorkers') return { kind: 'error', message: 'unexpected candidate' }

  const composition = selection.composition
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this build — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // (#9 follow-up) Attach exactly what was spent — including a legitimately EMPTY map for a
  // fully-discounted zero-payment build — so the caller (`placementDrag.ts`) consumes the staging
  // store against what was actually submitted, never a second, independently recomputed
  // `stagedToPaymentWire` call that could diverge once a discount is in play (see
  // `SubmitOutcome.spent`'s own doc comment).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

/**
 * Submit the legal `BuildTransport` for `uiRouteId` (a route or z-axis snappoint, resolved by
 * `live/buildDrop.ts`'s `resolveTransportPlacementTarget`), carrying `cost`'s worth of the
 * currently staged workers as payment. `uiRouteId` is translated to the wire `RouteId` via
 * `ProjectionIndex.routeIdByUiRoute` — the same map/direction `live/liveGestures.ts` and
 * `live/projection/galaxyLayout.ts` already use everywhere else a ui route id needs to become a
 * wire one.
 */
export async function submitBuildTransportPlacement(
  uiRouteId: string,
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const route = index.routeIdByUiRoute.get(uiRouteId)
  if (route === undefined) {
    const outcome: SubmitOutcome = { kind: 'error', message: 'unknown route' }
    reportOutcome(outcome)
    return outcome
  }

  const { candidates } = matchBuildTransport(legal, { route })
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't build a transport on this route right now — no legal build order accepts it",
    }
    reportOutcome(outcome)
    return outcome
  }
  // >1 previously meant only a defensive belt-and-braces case (`legalBuildTransport` filters to one
  // candidate per RouteId); it is now also reachable for a special order's discounted/non-
  // discounted pair (`SPO-BG-060`, sc-boardgame/ui-browser#9) — resolved deterministically by
  // `selectConstructionPayment` (see its header); `chosen === undefined` falls back to the chooser.
  const cards = useGameStore.getState().localPlayer.resourceCards
  const selection = selectConstructionPayment(candidates, staged, cards, cost, index)
  if (selection.chosen === undefined) {
    return chooseConstruction(session, candidates, staged, cost, index, 'build')
  }
  const chosen = selection.chosen
  if (chosen['@type'] !== 'BuildTransport')
    return { kind: 'error', message: 'unexpected candidate' }

  const composition = selection.composition
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this build — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // (#9 follow-up) Attach exactly what was spent — including a legitimately EMPTY map for a
  // fully-discounted zero-payment build — so the caller (`placementDrag.ts`) consumes the staging
  // store against what was actually submitted, never a second, independently recomputed
  // `stagedToPaymentWire` call that could diverge once a discount is in play (see
  // `SubmitOutcome.spent`'s own doc comment).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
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

// ── Build overlay Next-step button → PassBuildStep (Iteration 5, doc 09 §2) ──────────────────

/**
 * Submit the legal `PassBuildStep` for the current Build order, VERBATIM (never constructed here
 * — `matchPassBuildStep` is presence-only, doc 09 §2). Fire-and-forget, like every other map
 * gesture in this file: `PassBuildStep` has no `editable` aspect, so `submitAndReport` always takes
 * the direct-submit branch, never `openConfirmFor`.
 *
 * Deliberately does NOT touch the cart/pending/staging clear, and does NOT advance the overlay's
 * page itself — both are the derived-step effect's job (`buildStepFlow.handleBuildStepChange`,
 * wired up by `hud/build/BuildOverlay.tsx`), keyed on the NEXT re-seeded `BuildFrame.step` (or its
 * absence), never on this click. A rejection surfaces through the usual `LiveToasts`/
 * `formatRejection` path (`reportOutcome`, inside `submitAndReport`) with the page left exactly
 * where it was — there is no optimistic advance to roll back.
 */
export function submitPassBuildStep(): void {
  const { legal } = useLiveStore.getState()
  if (!legal) return
  const { candidates } = matchPassBuildStep(legal)
  if (candidates.length === 0) return // belt-and-braces: the button is disabled in this case
  // At most one `PassBuildStep` is ever legal — one open BuildFrame per acting player.
  void submitAndReport(candidates[0]!)
}

// ── Buildings/Modules page: parking → map/anywhere-outside (Iteration 5, doc 09 §3/§5/§6) ───
//
// Same shape as `submitBuildWorkersPlacement`/`submitBuildTransportPlacement` above: REPORTS THE
// OUTCOME to the caller (`hud/build/placementDrag.ts`, which owns the parking cart and must
// restore the item on rejection), skips `openConfirmFor` for the SAME deliberate deviation those
// two document (the payment was already composed on the map by staging workers onto resource
// cards before this release — the resource modal IS the payment editor here too), and submits the
// legal command VERBATIM via `withPayment` (never hand-building `PurchaseBuildingOrModule`'s field
// list — doc 09 §7's `useSpecialDiscount` sequencing hazard is a non-issue for exactly this reason).

/**
 * Submit the legal `PurchaseBuildingOrModule` for one specific upgrade (a building level or a
 * module type+race), carrying `cost`'s worth of the currently staged workers as payment. Called
 * when a parked `building`/`module` cart item is released via `isSubmitRelease` (outside the
 * parking rect AND not over another modal — `placementDrag.ts`'s `releaseBuildingPlacement`/
 * `releaseModulePlacement`).
 */
export async function submitPurchaseBuildingOrModulePlacement(
  gesture:
    | { kind: 'building'; buildingDefId: string }
    | { kind: 'module'; moduleDefId: { race: Race; type: ModuleType } },
  staged: Readonly<Record<string, number>>,
  cost: ResourceCost,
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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't purchase this right now — no legal build order offers it",
    }
    reportOutcome(outcome)
    return outcome
  }
  // >1 previously meant only a defensive belt-and-braces case (one upgrade id names exactly one
  // thing — `BLG-BG-030`/`040` allow exactly one level above the current one; a module type+race
  // is a single ModuleDefId); it is now also reachable for a special order's discounted/non-
  // discounted pair of the SAME upgrade (`SPO-BG-060`, sc-boardgame/ui-browser#9) — resolved
  // deterministically by `selectConstructionPayment` (see its header); `chosen === undefined`
  // falls back to the chooser.
  const cards = useGameStore.getState().localPlayer.resourceCards
  const selection = selectConstructionPayment(candidates, staged, cards, cost, index)
  if (selection.chosen === undefined) {
    return chooseConstruction(session, candidates, staged, cost, index, 'purchase')
  }
  const chosen = selection.chosen
  if (chosen['@type'] !== 'PurchaseBuildingOrModule')
    return { kind: 'error', message: 'unexpected candidate' }

  const composition = selection.composition
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this purchase — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // (#9 follow-up) Attach exactly what was spent — including a legitimately EMPTY map for a
  // fully-discounted zero-payment build — so the caller (`placementDrag.ts`) consumes the staging
  // store against what was actually submitted, never a second, independently recomputed
  // `stagedToPaymentWire` call that could diverge once a discount is in play (see
  // `SubmitOutcome.spent`'s own doc comment).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

// ── Technology page: staging → anywhere-outside (Iteration 6, doc 10 §6/§7) ─────────────────
//
// Structurally the `PurchaseBuildingOrModule` path one command over — no map target, a payment
// composed from staged workers before the release, the outcome REPORTED to the caller so
// `hud/build/placementDrag.ts` can roll the cart item back, and `openConfirmFor` deliberately
// skipped (`PurchaseTechnology` has `editable: ['payment']`, so `commandTypeNeedsConfirm` is true
// and `submitAndReport` would hand it to the console panel — the wrong flow AND a console redirect,
// README §5 decision 5; the same documented deviation `submitBuildPlacement`'s header records:
// "the resource modal IS this gesture's payment editor").
//
// ONE DELIBERATE DIFFERENCE from its five siblings: it does NOT go through
// `selectConstructionPayment`. That function exists solely to choose between a discounted and a
// non-discounted variant of the SAME build (`SPO-BG-060`, sc-boardgame/ui-browser#9) — and
// `PurchaseTechnology` has no `useSpecialDiscount` field at all. `ResearchDecider` calls the
// no-discount `classifyPayment` overload, so a special Research order's discount does not apply to
// a technology purchase and there is never a pair to choose between (doc 10 §5.0). Composing
// straight through `stagedToPaymentWire` keeps that fact visible instead of routing an
// inapplicable rule around it; `BuildDecider.paysCost` is an equality here, so OVERPAYING is
// rejected exactly as underpaying is, and there is nothing for a discount heuristic to help with.

/**
 * Submit the legal `PurchaseTechnology` for one specific technology (by the `techName` the offering
 * command itself carried — never re-derived), paying `cost`'s worth of the currently staged
 * workers. Called when a parked `technology` cart item is released via `isSubmitRelease` (outside
 * the Staging rect AND not over another modal — `placementDrag.ts`'s `releaseTechnologyPlacement`).
 *
 * Under-staged is answered HERE, with an honest toast and no round trip (`buildPayment.ts`'s
 * standing rule: never fabricate a short payment the server would only bounce). A successful
 * purchase ENDS the Research order — the overlay closes because the next re-seed carries no
 * `ResearchFrame`, never because this function decided it (`buildStepFlow`'s derived page).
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
  const candidates = collapsePaymentVariants(matchPurchaseTechnology(legal, { technologyId }).candidates)
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't buy this technology right now — no legal research order offers it",
    }
    reportOutcome(outcome)
    return outcome
  }
  // >1 is defensive only: one `techName` names one purchasable design, and there is no
  // discounted/non-discounted pair to disambiguate (see this section's header). Fall back to the
  // shared chooser rather than picking one silently.
  if (candidates.length > 1) {
    openChooser(candidates)
    return { kind: 'error', message: 'several legal technology purchases here — choose one' }
  }
  const chosen = candidates[0]!
  if (chosen['@type'] !== 'PurchaseTechnology')
    return { kind: 'error', message: 'unexpected candidate' }

  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, cost, index)
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this technology — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // Same `spent` contract as the five construction submits — the caller consumes the staging store
  // against what was ACTUALLY submitted, never a second recomputation (see `SubmitOutcome.spent`).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

/**
 * Submit the legal `PassResearchStep` for the current Research order, VERBATIM — the Technology
 * page's own Next-step button (doc 10 §7), the exact `submitPassBuildStep` shape one command over.
 * `PassResearchStep` carries no `editable` aspect, so `submitAndReport` always takes the
 * direct-submit branch.
 *
 * Passing at `TECHNOLOGY` ENDS the order (ordinary) or advances it to `SPECIAL_CAPABILITY`
 * (special) — either way the page vanishes because the re-seeded frame says so, never because this
 * click decided it. As with `submitPassBuildStep`, the cart/pending/staging clear is the derived-
 * step effect's job (`handleBuildStepChange`), not this function's.
 */
export function submitPassResearchStep(): void {
  const { legal } = useLiveStore.getState()
  if (!legal) return
  const { candidates } = matchPassResearchStep(legal)
  if (candidates.length === 0) return // belt-and-braces: the button is disabled in this case
  // At most one `PassResearchStep` is ever legal — one open ResearchFrame per acting player.
  void submitAndReport(candidates[0]!)
}

// ── The CARD-FUNDED technology purchase: staging → anywhere-outside (Iteration 6, Stream I-b,
//    doc `.../iteration6/11-strategy-payment.md` §5) ─────────────────────────────────────────
//
// Structurally `submitPurchaseTechnologyPlacement` directly above — same worker-shaped release,
// same compose-or-toast, same `spent` contract, same deliberate `openConfirmFor` skip. **A
// DIFFERENT COMMAND, though**, and that is the whole reason this is its own milestone: an Event
// card's grant reaches the wire as `PlayEventCard` + `EventCardResolution.PurchaseTechnologyChoice`,
// never as `PurchaseTechnology`. Three consequences, each visible below:
//
//  1. **Its own matcher**, disjoint by `@type` from the plain purchase's — so nothing here can
//     select, or be selected by, M13's path.
//  2. **Its own payment substitution.** `sc-console/core`'s `withPayment` reaches a command's
//     top-level `payment` field, which `PlayEventCard` does not have; the payment lives one level
//     down, inside a resolution entry. `withResolutionPayment` (commandBridge) is that edit, and it
//     is still selection: every other field of the offered command survives verbatim.
//  3. **The price is passed IN, never read off the offered payment here.** That payment may
//     legitimately be one resource short of the printed cost (the discount is implicit and the
//     server pre-fills it), so re-deriving a number from it at release time would silently redefine
//     the price mid-gesture. The caller captured it at drag-START from
//     `cardFundedPurchase.offeredCardFundedTechnologyPrice` and hands it over explicitly — the same
//     "capture once at start" rule every other placement cost follows, with a sharper reason.
//
// `openConfirmFor` is skipped for the third time in this file and, here, most pointedly:
// `PlayEventCard` carries `editable: ['eventCardResolution']`, so `submitAndReport` would hand the
// whole thing to the console's `ResolutionEditor` — which is exactly the surface this milestone
// exists to stop being the only way to do this (README §5, decision 5).

/**
 * Submit the legal `PlayEventCard` whose resolution buys `technologyId`, paying `price`'s worth of
 * the currently staged workers. Called when a parked `technology` cart item is released outside the
 * Staging rect during a card-funded purchase (`placementDrag.ts`'s `releaseTechnologyPlacement`,
 * which picks this submit over the plain one purely on which of the two the server is offering).
 *
 * `price` is **the price the server is offering**, not necessarily the printed cost — see
 * `cardFundedPurchase.ts`'s header. A `free: true` grant arrives here as `{crystal: 0, gas: 0}` and
 * needs no special case: `stagedToPaymentWire` composes the empty payment the engine requires, with
 * no branch and no flag read anywhere in this repo.
 *
 * Under-staged is answered HERE, with an honest toast and no round trip, exactly as its sibling
 * does. Nothing in this function subtracts from a cost or restates `BuildDecider.paysCost`.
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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't buy this technology right now — no Event card in play offers to fund it",
    }
    reportOutcome(outcome)
    return outcome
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
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this technology — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withResolutionPayment(chosen, found.card, technologyId, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // Same `spent` contract as every other composed-payment submit in this file.
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

// ── The CARD-FUNDED building/module purchase: staging → anywhere-outside (Iteration 11, M6b,
//    doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`) ────────────────
//
// `submitCardFundedTechnologyPurchase`'s exact structure, one command over: Base Construction /
// Brilliant Engineering reach the wire as `PlayEventCard` + `PurchaseBuildingOrModuleChoice`, never
// as `PurchaseBuildingOrModule`. Same worker-shaped release, same compose-or-toast, same `spent`
// contract, same deliberate `openConfirmFor` skip (`PlayEventCard` carries
// `editable: ['eventCardResolution']`).

/**
 * Submit the legal `PlayEventCard` whose resolution buys `gesture`'s upgrade (a building level or a
 * module type+race), paying `price`'s worth of the currently staged workers. Called when a parked
 * `building`/`module` cart item is released outside the parking rect during a card-funded purchase
 * (`placementDrag.ts`'s `releaseBuildingPlacement`/`releaseModulePlacement`, which pick this submit
 * over the plain one purely on which of the two the server is offering).
 *
 * `price` is **the price the server is offering**, not necessarily the printed cost — see
 * `cardFundedPurchase.ts`'s header. Brilliant Engineering's `free: true` grant arrives here as
 * `{crystal: 0, gas: 0}` and needs no special case: `stagedToPaymentWire` composes the empty
 * payment the engine requires, with no branch and no `free`-flag read anywhere in this repo.
 *
 * The wire `Upgrade` is derived ONCE, here, from the UI-shaped gesture — the same boundary crossing
 * `submitPurchaseBuildingOrModulePlacement` makes for the plain path — and reused for both the
 * matcher AND `withResolutionPayment`'s locator predicate, so the two can never disagree about
 * which upgrade this submit means.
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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't purchase this right now — no Event card in play offers to fund it",
    }
    reportOutcome(outcome)
    return outcome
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
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this purchase — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withResolutionPayment(
    chosen,
    found.card,
    (value) =>
      value['@kind'] === 'PurchaseBuildingOrModuleChoice' && upgradeEquals(value.upgrade, upgrade),
    composition.wire,
  )
  const outcome = await submitDirect(session, cmd)
  // Same `spent` contract as every other composed-payment submit in this file.
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

// ── Base page: parking → map area (Iteration 5, doc 09 §4) ──────────────────────────────────
//
// Unlike buildings/modules, a base HAS a map target — so this is the UNIT-shaped path (mirrors
// `submitBuildPlacement` above), not the worker-shaped one: the caller has already raycast the
// area under the release (`live/buildDrop.ts`'s `resolveBasePlacementTarget`, reusing
// `resolveBuildPlacementTarget`'s raycast per doc 09 §4) before calling this.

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
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, wireView, index } = useLiveStore.getState()
  if (!session || !legal || !wireView || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildBase(legal, wireView, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't build a base here right now — no legal build order accepts it",
    }
    reportOutcome(outcome)
    return outcome
  }
  // >1 previously meant only a defensive belt-and-braces case (`matchBuildBase` filters on
  // areaIndex within the frame's own planet — one Base order names at most one legal area per
  // drop); it is now also reachable for a special order's discounted/non-discounted pair of the
  // SAME area (`SPO-BG-060`, sc-boardgame/ui-browser#9) — resolved deterministically by
  // `selectConstructionPayment` (see its header); `chosen === undefined` falls back to the chooser.
  const cards = useGameStore.getState().localPlayer.resourceCards
  const selection = selectConstructionPayment(candidates, staged, cards, cost, index)
  if (selection.chosen === undefined) {
    return chooseConstruction(session, candidates, staged, cost, index, 'build')
  }
  const chosen = selection.chosen
  if (chosen['@type'] !== 'BuildBase') return { kind: 'error', message: 'unexpected candidate' }

  const composition = selection.composition
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this build — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // (#9 follow-up) Attach exactly what was spent — including a legitimately EMPTY map for a
  // fully-discounted zero-payment build — so the caller (`placementDrag.ts`) consumes the staging
  // store against what was actually submitted, never a second, independently recomputed
  // `stagedToPaymentWire` call that could diverge once a discount is in play (see
  // `SubmitOutcome.spent`'s own doc comment).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

// ── Regrouping: Industrial Strategy payment (Iteration 6, Stream I-a, doc
//    `.../iteration6/11-strategy-payment.md` §2–§4/§6) ──────────────────────────────────────
//
// Fires from the Build overlay's Strategy page (`hud/build/BuildingModal.tsx`'s `StrategyPage`).
// Same deliberate deviation `submitBuildPlacement`'s header records — `UseIndustrialStrategy`
// carries `editable: ['payment']`, so the ordinary `submitAndReport` path would hand it to
// `openConfirmFor` (the console's own payment editor). Here the payment is ALREADY composed by
// staging workers onto resource cards in the resource modal (`resourceModalPolicy.ts`'s
// `'staging'` mode, opened automatically the moment the Build overlay opens for ANY page —
// `BuildOverlay.tsx`'s existing effect is page-agnostic) — the resource modal IS this gesture's
// payment editor, exactly as it already is for `BuildUnit`/`BuildWorkers`/etc. Routing through the
// console would ask the same question twice, and README §5 decision 5 forbids it outright: this
// page exists BECAUSE Industrial Strategy has no console editor of its own to hand off to at all.
//
// Unlike every construction command in this file, there is no `selectConstructionPayment`
// discount-pair resolution here — Industrial Strategy has no discount (doc 11 §2, point 2) and at
// most one candidate is ever legal (point 1), so `stagedToPaymentWire` is called directly.

/**
 * Submit the legal `UseIndustrialStrategy` for the player's owed Strategy choice, carrying `cost`'s
 * worth of the currently staged workers as payment — `EventCardDecider` classifies this payment
 * with the NO-discount `classifyPayment` overload (doc 11 §2, point 2), so `stagedToPaymentWire`
 * must compose a payment matching `cost` EXACTLY, same as every other construction payment in this
 * file. Reports the outcome to the caller (mirrors `submitBuildWorkersPlacement`'s shape) so
 * `hud/build/BuildingModal.tsx`'s Pay handler can `consume()` exactly what was spent from
 * `buildStagingStore` on success.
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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't pay the Strategy cost right now — no legal choice is offered",
    }
    reportOutcome(outcome)
    return outcome
  }
  // At most one candidate is ever legal (doc 11 §2, point 1 — `EventCardTurnQuery.
  // activeStrategyCard` yields at most one card) — no chooser needed. `>1` is defensive only.
  const chosen = candidates[0]!
  if (chosen['@type'] !== 'UseIndustrialStrategy')
    return { kind: 'error', message: 'unexpected candidate' }

  const cards = useGameStore.getState().localPlayer.resourceCards
  const composition = stagedToPaymentWire(staged, cards, cost, index)
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay the Strategy cost — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }

  const cmd = withPayment(chosen, composition.wire)
  const outcome = await submitDirect(session, cmd)
  // Attach exactly what was spent so the caller consumes the staging store against what was
  // actually submitted (mirrors every other construction gesture's `SubmitOutcome.spent` use).
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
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

// ── Iteration 7, Stream A: the faction picker (doc 02 §6) ───────────────────────────────────
//
// APPEND-ONLY section — Streams B/C add their own Setup entry points in their own headed sections
// in this same file (doc 06 §2.1's collision map). Never edit a neighbour's handler from here.

/**
 * A faction-card click → the legal `ChooseFaction` for `faction`, submitted VERBATIM through the
 * shared `submitAndReport` (no `editable` aspect ⇒ direct submit, never `openConfirmFor` — doc 02
 * §6). Returns `true` when it had a candidate to act on, `false` otherwise — the same "did I act"
 * convention `handleSetupAreaClick`/`handleBaseClick` already use.
 *
 * The confirmation the ask wants ("Play as <Leader> (<Race>)?") is deliberately NOT built here:
 * it needs `factionCopy.ts`'s hand-authored leader name, a `hud/**`-only module `live/**` may
 * never import (hookup guide §4.1). The CALLER (`hud/setup/FactionPicker.tsx`) owns that copy and
 * the `requestConfirm()` hop (`state/confirmStore.ts`) — it calls this function only AFTER the
 * player confirms. There is never more than one legal `ChooseFaction` for a given faction, so
 * `candidates.length === 1` is the only reachable non-empty case — no chooser. A faction someone
 * else claimed between render and click (0 candidates) does nothing, silently — the ordinary
 * `FactionAlreadyClaimed` rejection path is for the rarer race where a stale confirm still reaches
 * submit, not this early exit.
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
 * Without a `draft` it is the offered bare candidate, verbatim; with one it carries the resolution
 * the card's in-card editor composed (`leadershipResolution.ts` — Storage Facilities' token split,
 * Emperor Arcturus I's optional powers). The "are you sure?" hop is the picker's own two-step
 * (select a card, then press Commit). Returns `true` when a command was sent, `false` otherwise
 * (mock mode, no legal cache yet, or nothing to send — the roster no longer awaits this seat).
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

// ── Setup staging → map placement (Iteration 7, Stream B, docs .../iteration7/03 §4-§6) ──────
//
// APPEND-ONLY section, per doc 06 §2.1's collision rule for this file. Streams A and C add their
// own Setup entry points the same way, each in its own section. Nothing above this line is edited
// by Stream B, and — per that same rule — there is deliberately NO shared `SETUP_MATCHERS` array:
// unlike `UNIT_DROP_MATCHERS` (alternative readings of ONE drag), these are different drags.
//
// The gesture, end to end (doc 03 §1):
//   pointerdown on a staging tile  -> `beginSetupPlanetDrag` / `beginSetupBaseDrag`
//   every pointermove              -> `trackSetupPlacementPointer`
//   pointerup                      -> `releaseSetupPlacementDrag`
// All three are called by `hud/setup/SetupStaging.tsx`; the scene never calls them (it only
// REGISTERS the targets they resolve against, in `scene/map/SetupPlacementLayer.tsx` and
// `scene/map/AreaMarkers.tsx`).
//
// Two boundaries this section keeps, both load-bearing:
//  - **The geometry decides WHICH offered candidate a drop meant, never whether it is legal.**
//    The submit is `setupPlanetCandidates[ghost.commandIndex]`, verbatim — never a `PlacePlanet`
//    assembled here from a planet id and two sides.
//  - **No optimistic placement** (decision D6). The provisional planet exists only while its own
//    submit is in flight and is cleared when that submit RESOLVES, not when the re-seed is
//    observed. See `setupPlacementStore.ts`'s LIFECYCLE HONESTY header.

/**
 * The candidate list captured at planet-drag START — the array every `PlacementGhost.commandIndex`
 * indexes into. A module ref for the same reason `lastPointer` above is one: it is per-gesture
 * state with no React consumer, and it must NOT live in `state/setupPlacementStore.ts`, which is
 * deliberately free of `sc-console/core` (it is read from `scene/**`, which may not import the
 * wire types at all — `importBoundary.test.ts`).
 *
 * Captured once, at drag start, rather than re-derived at release — the same "capture at start,
 * don't re-derive at release" convention every `PlacementDrag.cost` in `placementStore.ts` uses,
 * with the sharper reason doc 03 §5 gives: a mid-drag legal-cache refresh must not silently
 * redefine which command the ghost under the cursor stands for.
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
 * Begin dragging a drawn planet out of the staging area (doc 03 §1 step 3: "the moment the drag
 * starts, every legal destination lights up on the board — computed ONCE").
 *
 * Computed once, here, from the legal `PlacePlanet` candidates for THAT planet, and never
 * recomputed during the drag (see `setupPlanetCandidates` above). Outside live mode, or with no
 * legal set / projection yet, the drag still STARTS (the chip is draggable regardless — the same
 * "always draggable, legality answered at release" property `resolveBuildPlacementTarget`'s
 * parked-tile drag has, doc `.../iteration4/08-deviations.md`) but offers zero destinations, so a
 * release reports an honest miss instead of snapping back silently.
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

/** Begin dragging the base token out of the staging area (doc 03 §6). Registers no ghosts: the
 *  base's destinations are `AreaMarkers`' PRE-EXISTING per-area drop targets, extended to accept
 *  `'setupBase'`, and highlighted by `liveReact.useSetupBaseDropHighlight`. */
export function beginSetupBaseDrag(): void {
  setSetupPlacementGround(null)
  useSetupPlacementStore.getState().beginDrag({ kind: 'setupBase', id: 'base' }, [], false)
}

/**
 * Every `pointermove` during a Setup drag. Does TWO things, and neither is a per-move `setState`:
 *  1. writes the continuous ground position to the module ref `scene/map/SetupPlacementLayer.tsx`
 *     reads in `useFrame` (hookup guide §1.8 — no `setState` per pointermove, none in `useFrame`);
 *  2. resolves `hoveredIndex` **with the same nearest-target search the drop will use**, so the
 *     brightened ghost can never promise a destination the release then refuses (the property
 *     iteration 6 doc 03 established for unit drags). `setHoveredIndex` is a no-op when unchanged,
 *     and a hover crosses a boundary a handful of times per drag — a discrete change, so
 *     store-driven is fine (doc 03 §4).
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
  // [Iteration 7 follow-up, mousewheel-rotate] Several candidates can share the SAME grid cell
  // (`setupPlacementCycle.ts`'s header) and therefore the SAME registered target's `worldAnchor` —
  // the nearest-target search above always resolves ties to the SAME one of them
  // (`resolveSceneDropTarget`'s comparison is `<`, not `<=`, so the first-registered target wins
  // every time, independent of where in its snap radius the cursor sits). If this function always
  // overwrote `hoveredIndex` with that search result, a `handleSetupPlacementWheel` selection would
  // be wiped out by the very next `pointermove` — including the jitter a real scroll gesture
  // produces with a real hand. So: only reset `hoveredIndex` when the search's target names a
  // DIFFERENT grid cell than the one currently selected; moving within the current cell's group
  // (a wheel cycle) is left alone.
  const current = store.hoveredIndex !== null ? store.candidates[store.hoveredIndex] : undefined
  const hitGhost = store.candidates[index]
  if (current && hitGhost && candidateGridKey(current.grid) === candidateGridKey(hitGhost.grid)) {
    return
  }
  store.setHoveredIndex(index)
}

/**
 * Step the hovered Setup-planet candidate to the next (`direction === 1`) or previous
 * (`direction === -1`) alternative sharing its grid cell (`cycleCandidateIndex` — a SELECTION
 * among `setupPlanetCandidates`, never a computed rotation: see `setupPlacementCycle.ts`'s
 * header). The ONE walk, shared by every caller that can step it — the mousewheel
 * (`handleSetupPlacementWheel` below) and M14's two rotate buttons
 * (`hud/setup/SetupRotateButtons.tsx`) — per doc `.../iteration13/02-platform-foundations.md`
 * §5.3's "one function, so the two can never disagree". This is, by construction, the ONLY caller
 * of `cycleCandidateIndex` in this file.
 *
 * Returns whether a cycle actually happened — `false` when there is no `'setupPlanet'` drag, no
 * hovered candidate, or the hovered candidate has no sibling at its cell. **This is a DIFFERENT
 * question from `handleSetupPlacementWheel`'s return value** (doc 02 §5.3's ⚠️, hazard H15): that
 * one means "consumed for the whole drag, so suppress map zoom"; this one means "a step happened".
 * Callers that need the zoom-suppression semantics (the wheel) must NOT return this value
 * directly — see that function's own doc comment.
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
 * playtest). Each notch steps `hoveredIndex` via {@link cycleSetupPlacement}. Returns whether the
 * wheel notch was consumed by the drag — `true` for the ENTIRE duration of a `'setupPlanet'` drag,
 * regardless of whether there was anything to cycle to, so the caller (`usePanZoom.ts`'s wheel
 * handler) knows to skip the map zoom even when nothing is hovered (off-ghost, or the empty-map
 * board-wide case) or the hovered candidate has no sibling. "Disable zoom while a planet is
 * dragged" applies to the whole drag, not just the moments a cycle actually happens.
 *
 * ⚠️ **Deliberately does NOT return {@link cycleSetupPlacement}'s result** (doc 02 §5.3, hazard
 * H15): folding the two together would silently re-enable map zoom mid-drag whenever a wheel
 * notch found nothing to cycle to — a regression of a shipped fix, with no test failing. The two
 * meanings ("consumed" vs. "cycled") are computed independently and only the first is returned
 * here.
 *
 * Gated at the entry point like every other live gesture (mock mode has no Setup gesture at all —
 * mirrors `releaseSetupPlacementDrag`'s identical guard): in mock mode this returns `false`
 * unconditionally, so the wheel zooms exactly as it always has.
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
 *  - a hit (a ghost, or an area target for the base) → that target's own `onDrop`, which is the
 *    ONE place each submit is written;
 *  - no hit, but this planet has the empty-map `attachment: null` candidate → the board-wide
 *    `setup-first-planet` target (see below);
 *  - anything else → an honest miss toast. **Never a silent snap-back** (doc 03 §1 step 7, the
 *    `reportUnitDropMiss` precedent).
 *
 * **Why the board-wide target needs a second lookup.** `resolveSceneDropTarget` only ever returns
 * a target within `SCENE_DROP_RADIUS` (2.5 world units) of the release, which is exactly right for
 * a ghost and exactly wrong for "a drop ANYWHERE on the board places the first planet" (doc 03
 * §4's empty-map case). So on a proximity miss the release looks the board-wide target up BY ID
 * and invokes the same `onDrop` — one submit implementation, reached two ways, rather than a
 * second copy of it here. A release off the map entirely (no ground hit) is still a miss.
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
 * Report a Setup drop that no target accepted. Says WHAT is true, never WHY — the cause (not your
 * turn, wrong step, that connector is taken) is the server's to know, and guessing it here would
 * be a client-side rulebook by the back door (hookup guide §3.1, and `reportUnitDropMiss`'s own
 * header makes the identical argument).
 */
function reportSetupPlacementMiss(drag: SetupPlacementDrag): void {
  const what = drag.kind === 'setupBase' ? 'the base' : `planet ${drag.id}`
  reportOutcome({ kind: 'error', message: `nothing here accepts ${what} — nothing was placed` })
}

/**
 * Submit the `PlacePlanet` a ghost stands for, VERBATIM, and keep that ghost on the board as a
 * solid provisional planet until the submit RESOLVES (doc 03 §5 / decision D6).
 *
 * Called by the ghost's own registered `DropTarget.onDrop` (`SetupPlacementLayer.tsx`), keyed by
 * `PlacementGhost.key` rather than by index so it cannot be desynchronised by anything that
 * reorders the list mid-gesture.
 *
 * Goes to `submitDirect` rather than `submitAndReport` because this caller needs the OUTCOME (to
 * clear the provisional exactly when the answer lands), not just the toast — the same reason
 * `submitRetreatFromPicker` above takes the direct path. There is no behavioural difference for
 * this command type: `PlacePlanet` carries no `editable` aspect, so `submitAndReport` would take
 * its own direct-submit branch anyway; it simply wouldn't tell us when.
 *
 * On rejection the provisional disappears, the planet is still in the staging area (it is there
 * because the re-seed still lists it in the viewer's hand — nothing local to roll back), and the
 * rejection is toasted.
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
 * Submit the single `attachment: null` candidate — the empty-map placement (doc 03 §4). Called by
 * the board-wide `setup-first-planet` target's own `onDrop`.
 *
 * **No provisional planet here, deliberately.** The engine centres the first planet; the client
 * does not choose a position at all, so there is no position it could honestly draw. Rendering one
 * at a guessed cell would be exactly the optimistic placement decision D6 forbids, dressed up as
 * feedback. The board simply stays empty for the ~1 RTT until the re-seed lands.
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
  // A one-frame gap where neither the provisional nor the real planet is on the board is the
  // accepted, architecture-consistent behaviour (decision D6).
  useSetupPlacementStore.getState().setProvisional(null)
  reportOutcome(outcome)
}

// ── The base token's drop onto a planet area (doc 03 §6) ─────────────────────────────────────
//
// Purely ADDITIVE to the already-shipped `PlaceBase` path: `handleSetupAreaClick` above is
// untouched, and `DeclineBasePlacement` keeps its ONE surface (the Commands bar's Tier-1 prompted
// entry, `commandsArea.ts:126`). Deliberately NOT offered on this path: Decline. A drag onto an
// area means "put the base HERE" and nothing else; opening a chooser that also offers "decline"
// on a gesture that named a destination would be a second Decline surface in all but name (doc 03
// §6, risk R6, and the iteration-6 `commandsArea.ts` header CORRECTION as the standing precedent).
//
// ── Doc 06 §6.1's open item O6, answered ────────────────────────────────────────────────────
// O6 asks whether the base token in staging is worth building at all, "given the area click
// already works and is one gesture shorter", and asks for a plain answer rather than a defence.
// The plain answer: **the click is strictly better for the base, and this drag earns its place
// only as consistency.** Three reasons, none of which the drag can close:
//   1. The base has exactly ONE legal planet at any moment (the one `SetupFrame.pendingBaseDecision`
//      names) and 2-4 legal areas on it. There is nothing to disambiguate by aiming — which is the
//      only thing a drag buys over a click.
//   2. The click already offers `DeclineBasePlacement` in the same chooser when both are legal.
//      The drag structurally cannot (see the paragraph above), so a player who drags has to go
//      find Decline in the Commands bar, i.e. the shorter gesture is also the more complete one.
//   3. `useSetupBaseDropHighlight` lights up the legal areas on pickup, which is genuinely new
//      information the click does not surface until you have already clicked. That is the drag's
//      one real contribution, and it would be a cheaper win as a hover affordance on the click.
// Built anyway, because the ask names it and because ONE staging area whose items all behave the
// same way is worth more than a per-item optimum. If a later iteration wants to cut a surface,
// this is the one to cut — not the click.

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

// ── Setup: starting forces (Iteration 7, Stream C, doc 05 §4/§5/§6) ──────────────────────────
//
// Own section, own header, appended per this file's standing append-only rule (Streams A/B are
// editing this file concurrently in sibling worktrees — never touch a neighbour's function).
//
// Two DOM→scene drops (a roster unit, the one transport — `hud/setup/SetupStaging.tsx` starts
// them, `live/sceneDrop.ts`'s `resolveSceneDropTarget` resolves the release, `scene/map/
// AreaMarkers.tsx`/`RouteMarkers.tsx` invoke the winning target's `onDrop` directly, doc 05 §4's
// "the map gesture IS the editor"). NEITHER commits a command: every drop here only mutates
// `startingForcesStore` (`assign`/`setTransportRoute`) — the ONLY submit in the whole gesture is
// `submitStartingForces` below, fired once by the Commands-bar Confirm row.
//
// `rosterIndex` crosses the DOM→scene boundary as the drag payload's plain string `id`
// (`String(rosterIndex)`, mirroring every other DOM→scene payload's `{kind, id}` shape) —
// `Number(p.id)` recovers it at the two call sites (`AreaMarkers.tsx`).

/**
 * The player's current partial UNIT assignment as a `rosterIndex → areaIndex` map, EXCLUDING
 * `excludeRosterIndex` (the roster index currently being dragged, if any) — the shape
 * `areaAcceptsRosterUnit`/`routeAcceptsTransport` both take. Excluding the dragged index itself is
 * what lets an ALREADY-placed unit be re-dragged to a new area without its own old placement
 * blocking every candidate (doc 05 §1 step 5).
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

/** Whether area `(toUiPlanetId, toAreaIndex)` currently accepts a drop of roster index
 *  `rosterIndex` — gated on the drop planet actually BEING the viewer's own base planet (doc 05
 *  §2: the command carries no planet at all, so nothing else would catch a drop on the WRONG
 *  planet's numerically-coincident area index — the same false-positive risk
 *  `matchBuildUnitDrop`'s own doc comment names), then delegated to `areaAcceptsRosterUnit`'s
 *  partial-consistency check. */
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

/** Commit a unit drop: record `rosterIndex → toAreaIndex` in `startingForcesStore` — no command is
 *  submitted here (doc 05 §1: "compose locally, submit once"). Re-checks acceptance itself (never
 *  trusts the caller), the same defensive shape `submitLiftBaseDrop`/`submitBuildDrop` use. */
export function commitSetupUnitDrop(
  rosterIndex: number,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  if (!liveAcceptsSetupUnitDrop(rosterIndex, toUiPlanetId, toAreaIndex)) return
  useStartingForcesStore.getState().assign(rosterIndex, toAreaIndex)
}

/** The `SetupStaging.tsx` drag-release MISS branch for a unit tile: "returned to staging" (doc 05
 *  §1 step 5) is a plain `unassign` — the staging tile was never removed while placed (`hud/setup/
 *  setupStagingModel.ts`'s own header explains why), so releasing off any legal target simply
 *  drops the in-progress placement, nothing more. Harmless to call on an index that was never
 *  placed (`startingForcesStore.unassign` is a no-op then). */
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
 * The `StartingForcesConfirmRow`'s click handler (doc 05 §5): finds the ONE legal
 * `PlaceStartingForces` that exactly matches the current draft (`matchStartingForces`) and submits
 * THAT candidate, verbatim — never the draft itself (doc 05 §4's "submitting the server's own
 * object keeps the 'only ever select, never construct' property literally true").
 *
 * Deliberately bypasses `submitAndReport` — `PlaceStartingForces` declares `editable: ['areaList']`
 * so `submitAndReport` would otherwise hand it to the console's `pendingConfirm`/editor mailbox
 * (doc 05 §4/§5), exactly the "two surfaces for one command" defect `submitStrategyChoice`'s own
 * doc comment (this file, above) already explains for the Strategy family: the MAP gesture IS the
 * editor here (drags driving the same `withAreaAssignment` a console editor would drive from
 * number inputs), so routing a fully-composed assignment through the console editor so the player
 * can retype the same array would be that exact defect again.
 *
 * On `{kind:'ok'}`, clears `startingForcesStore` (doc 05 §3's "Lifecycle": a successful submit is
 * one of the two contexts that clears it). On rejection/error, the store is deliberately left
 * untouched — doc 05 §6: "keep the whole local assignment intact… the player's work is the only
 * thing they'd lose" — only the toast fires.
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

// ── Setup: PlaceZAxisRoute — two placements, one command (Iteration 7, Stream B, doc 04, milestone
// B.7) ─────────────────────────────────────────────────────────────────────────────────────────
//
// APPEND-ONLY section, per doc 06 §2.1's collision rule for this file. Own header, own imports
// immediately below — nothing above this line is touched, INCLUDING the doc 03 planet/base section
// just above (a sibling Stream-B milestone, not this one, and this file's own top-of-file rule is
// "never edit a neighbour's function"). In particular `trackSetupPlacementPointer`/
// `releaseSetupPlacementDrag` are `'setupPlanet'`/`'setupBase'`-only by construction, so the z-axis
// gesture gets its OWN pointer-tracking/release entry points below rather than growing a third
// branch into functions this milestone does not own.
//
// The gesture, end to end (doc 04 §2):
//   pointerdown on the zaxis staging tile -> beginSetupZAxisDrag
//   every pointermove                     -> trackSetupZAxisPointer
//   pointerup                             -> releaseSetupZAxisDrag
//   Escape / re-clicking the tile         -> cancelSetupZAxisChoice
//   every observed SetupFrame step        -> noteSetupStep
// All five are called by `hud/setup/SetupStaging.tsx`; the scene only REGISTERS the endpoint
// targets they resolve against (`scene/map/SetupPlacementLayer.tsx`), addressed by the EXISTING
// `zAxisSnapId` convention — doc 04 §3: "no new drop-target kind is needed for the endpoints".
//
// The #36 trap this section is most exposed to (doc 04 §1) is documented once, at the matchers it
// actually lives in (`commandBridge.ts`'s "Setup: PlaceZAxisRoute" section, and
// `live/setupZAxis.ts`'s header) — this section only ever forwards a `ZAxisEndpoint` it already
// received from one of those two, never re-derives one from an id.
import { matchPlaceZAxisRouteMajor, matchPlaceZAxisRouteMinor } from './commandBridge'
import { zAxisMajorEndpoints, zAxisMinorEndpointsFor } from './setupZAxis'
import { zAxisSnapId } from './projection/galaxyLayout'
import type { ZAxisEndpoint } from '../state/setupPlacementStore'
import type { SetupStep } from '../engine/types'

/** The captured `PlaceZAxisRoute` legal set for the CURRENT drag — mirrors `setupPlanetCandidates`
 *  above (a module ref: per-gesture bookkeeping with no direct React consumer). Re-captured at
 *  EVERY `beginSetupZAxisDrag` call: there are two drags per full gesture (major end, then minor
 *  end), and each gets the FRESHEST `legal` at ITS OWN start — "computed once" (doc 04 §2 step 2)
 *  is once per drag, the same reading `beginSetupPlanetDrag`'s doc comment gives for the planet
 *  gesture. */
let setupZAxisCandidates: Command[] = []

/** The `SetupStep` last observed by {@link noteSetupStep} — a module ref purely to answer "has the
 *  step moved on" the next time one is observed. Not store state: `setupPlacementStore.ts`'s own
 *  header says "add a field, don't reshape the store", and this is bookkeeping for ONE call site
 *  (this section), not UI state any component reads directly. `null` until the first observation,
 *  so the very first render can never look like a step CHANGE. */
let lastObservedSetupStep: SetupStep | null = null

function clearSetupZAxisDrag(): void {
  setupZAxisCandidates = []
  setSetupPlacementGround(null)
  useSetupPlacementStore.getState().endDrag()
}

/**
 * Begin dragging the z-axis staging item (doc 04 §2 steps 2/3). Computes the CURRENT highlight set
 * fresh from the live legal cache: major endpoints while no major end is chosen yet, or the minor
 * endpoints of the candidates matching the already-chosen major end otherwise —
 * `live/setupZAxis.ts`'s two pure functions decide WHAT the set is; this function only decides
 * WHICH ONE to call, off the store's own `zAxisMajorEnd`.
 *
 * Outside live mode, or with no legal set / projection yet, the drag still STARTS with an empty
 * highlight set (the same "always draggable, legality answered at release" property
 * `beginSetupPlanetDrag` documents) rather than refusing to begin.
 */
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

/** Every `pointermove` during a z-axis drag — mirrors `trackSetupPlacementPointer` exactly, over
 *  `zAxisEndpoints` instead of `candidates`, and addressing a hit by the EXISTING `zAxisSnapId`
 *  instead of minting a new target-id convention (doc 04 §3). A no-op unless a `'setupZAxis'` drag
 *  is actually running (mirrors the doc 03 function's own `drag.kind !== 'setupPlanet'` guard). */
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
 * The FIRST drop resolved (doc 04 §2 step 3): confirm `endpoint` is really a legal major end (a
 * belt-and-braces structural check — the drop target it came from wouldn't exist otherwise), then
 * record it LOCALLY. Nothing is sent: the whole point of the two-drop split is that the engine has
 * no partial-command concept, so there is nothing to submit yet.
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

/** Submit the ONE `PlaceZAxisRoute` `(major, minor)` resolves to, verbatim, keeping `zAxisMajorEnd`
 *  set (so the half-placed marker stays on the board) until the submit RESOLVES — the same
 *  lifecycle-honesty rule `submitSetupPlanetCommand` follows for the planet ghost (decision D6). */
async function submitSetupZAxisRoute(cmd: Command): Promise<void> {
  const session = getLiveSession()
  if (!session) return
  const outcome = await submitDirect(session, cmd)
  useSetupPlacementStore.getState().setZAxisMajorEnd(null)
  reportOutcome(outcome)
}

/**
 * The SECOND drop resolved (doc 04 §2 step 4): narrow to the candidates matching BOTH the
 * already-chosen major end and the just-dropped minor end.
 *  - exactly one ⇒ submit it verbatim;
 *  - more than one (shouldn't happen — `(majorEnd, minorEnd)` is the command's whole identity,
 *    doc 04 §3) ⇒ the shared chooser, never an arbitrary pick — and the half-placed state clears
 *    right away, since from here the gesture is "pick one of these fully-specified commands", not
 *    "still building the endpoint pair";
 *  - none ⇒ an honest miss (shouldn't happen either, since the drop target itself was derived from
 *    this exact candidate set — belt and braces, matching every other matcher-then-resolve path in
 *    this file). The half-placed major end is left AS IS here, so a spurious miss doesn't cost the
 *    player their already-made choice.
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
 * ghost's `key`. Which of the two drops this is comes from the store's OWN `zAxisMajorEnd` (null
 * ⇒ this is the major drop; set ⇒ this is the minor drop) — never a caller-tracked flag, and never
 * re-derived from the endpoint's id (see this section's header on the #36 trap).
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
 * `pointerup` on a z-axis drag — mirrors `releaseSetupPlacementDrag` exactly: resolve against the
 * registered scene drop targets and invoke the WINNING target's own `onDrop` (which is
 * {@link resolveSetupZAxisDrop}, closed over that target's endpoint by
 * `SetupPlacementLayer.tsx`), or report an honest miss. There is no board-wide fallback here (doc
 * 04 has no empty-board case — every endpoint is a stub on an ALREADY-placed planet).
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
 * Escape / re-clicking the staging tile while a major end is already chosen (doc 04 §2 step 5):
 * "clears the half-placed state and returns to step 2" — i.e. the NEXT drag will highlight major
 * endpoints again, because `beginSetupZAxisDrag` reads `zAxisMajorEnd` fresh each time. A no-op
 * when nothing is chosen yet (so a caller may wire this unconditionally to Escape without gating
 * on whether there is anything TO cancel).
 */
export function cancelSetupZAxisChoice(): void {
  useSetupPlacementStore.getState().setZAxisMajorEnd(null)
}

/**
 * Called by `SetupStaging.tsx` on every `useSetupFrame()` observation (doc 04 §2: the half-placed
 * major end is "cleared on any re-seed that changes the setup step"). A step change while a major
 * end is chosen means THIS player's turn to place their z-axis route is over — either the happy
 * path (they submitted and the step advanced for everyone) or `GAL-BG-120` (their route went back
 * in the box and the step advanced without them, doc 04 §5) — either way `zAxisMajorEnd` is now
 * stale: it was never sent, and must never be treated as progress the server remembers.
 *
 * No-op when nothing is chosen, or when `step` matches the one last observed — a caller may
 * therefore call this on EVERY re-seed without tracking the previous step itself, the same
 * "no-op when unchanged" convention `setHoveredIndex` documents.
 */
export function noteSetupStep(step: SetupStep): void {
  const majorEnd = useSetupPlacementStore.getState().zAxisMajorEnd
  if (majorEnd && lastObservedSetupStep !== null && lastObservedSetupStep !== step) {
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
  }
  lastObservedSetupStep = step
}

// ── Setup: the CARRIED piece's ground position for a starting-forces drag (Iteration 7, Setup
// staging rework) ───────────────────────────────────────────────────────────────────────────────
//
// APPEND-ONLY section, per doc 06 §2.1's collision rule for this file — own header, nothing above
// this line touched.
//
// Purely a RENDERING seam: `scene/map/SetupCarriedPiece.tsx` draws the real model of whatever is
// being dragged out of the Setup staging area, at the pointer's ground position, exactly as
// `scene/map/BuildPlacementLayer.tsx` draws the in-flight build placement (the repo's convention
// for a drag heading to the map is "no DOM ghost — the real 3D model in the scene layer IS the
// ghost"). The planet/base and z-axis drags already feed that ground ref through their own
// `trackSetupPlacementPointer`/`trackSetupZAxisPointer`; a starting-forces (unit/transport) drag
// never registers a `setupPlacementStore` drag at all — `trackSetupPlacementPointer` returns early
// for it by construction — so it needs its own one-line entry point rather than a fourth branch
// grown into a neighbour's function.
//
// Nothing here decides, resolves or submits anything: no candidate is matched, no drop target is
// searched, no command is constructed. The starting-forces drop path (`resolveSceneDropTarget` →
// `assign`/`setTransportRoute`, or `unassignSetupUnit`/`unassignSetupTransport` on a miss) is
// untouched.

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

// ── Combat: the eleven battle gestures (Iteration 9, milestone A.4, doc 01 §B/§C) ─────────────
//
// APPEND-ONLY section, per this file's standing rule and doc 02 §4.1's collision map. Own header,
// own import block immediately below; nothing above this line is touched.
//
// **What this section is.** The gesture entry points the combat viewport calls in LIVE mode, and
// the two `legal`-backed gate predicates that replace `combatModel.ts`'s `canDragUnit`/
// `canDropUnitOn` there (doc 01 §C.3). Every submit below is a plain structural selection from
// `legal` through one of A.2's eight matchers — nothing here constructs a `Command`, and nothing
// here evaluates a rule (doc 01 §C's one non-negotiable).
//
// **⚠⚠ The store is READ-ONLY in live mode, and this section is where that is enforced.** The
// release handler branches on live mode at the gesture entry point (`hud/combat/CombatDragContext.
// tsx`, B.2), calls one of the `submitCombat*` functions below, and mutates NOTHING: no
// `combatStore` action runs, no optimistic placement is written, no snapshot is taken. **The
// §E reseed (`useCombatLifecycle`, `liveReact.ts`) is the only writer of `combatStore` in live
// mode.** That is why there is no pending-command set here, no `viewSeq` subscription, no state
// diff, no retry, and — above all — **no rollback code, because there is nothing to roll back**
// (README E2, doc 02 §E.4). A future edit that adds an optimistic write to any function below has
// left the design; the reseed will overwrite it on the next frame anyway, and the two update paths
// are exactly what hookup guide §2.4 forbids.
//
// **Every entry point below is gated on `liveModeActive()`.** Mock mode keeps its own,
// byte-identical path through `combatStore`'s eight mutating actions and `combatModel`'s gate
// table; nothing in this section can fire there even if a caller forgets its own branch. That is
// the same "gate at the gesture entry point, never inside the store" rule the whole file follows.
//
// **Zero candidates is a real outcome, not a bug.** For the two-unit `PairSkirmish` gesture the
// user can genuinely aim a pair the server will not make (an Assist unit, a unit already on the
// front line) — doc 01 §B.3 — and that gets `reportUnitDropMiss`'s honest toast, never a silent
// snap-back. Every OTHER gesture here was already pre-checked by its own gate predicate or by a
// disabled button, so zero there means a reseed landed mid-gesture; those degrade to a silent
// no-op, exactly as `submitLiftBaseDrop` does for the same reason.
import { idKey } from 'sc-console/core'
import type { CombatCardSlot } from 'sc-console/core'
import type { CardId } from '../engine/types'
import type { CombatBattleStep } from '../state/combatTypes'
import { battleFrameOf } from './projection/projectBattle'
import {
  matchAssignSupport,
  matchBattleConfirm,
  matchPairSkirmish,
  matchPlaceCombatCard,
  matchResolveSkirmish,
  matchUnassignSupport,
  matchUnpairSkirmish,
  matchUnplaceCombatCard,
} from './commandBridge'

/**
 * The structural shape of one `hud/combat/combatTypes.ts` `CombatSlot` that {@link
 * combatAcceptsUnitDrop} reads — declared HERE rather than imported, because `live/**` may not
 * import `hud/**` (`importBoundary.test.ts`) and `CombatSlot` is declared in `hud/combat/`.
 *
 * A real `CombatSlot` is assignable to this by construction (it has both fields, and `CombatSlotKind`
 * is a subtype of `string`), so B.1's `CombatDropGate = (unitId, slot: CombatSlot) => boolean` accepts
 * `combatAcceptsUnitDrop` directly — parameter contravariance, no cast at the call site.
 *
 * ⚠ `side` is deliberately NOT read. Which screen half a slot sits on is decided by the dragged
 * unit's own owner, and a `PairSkirmish`/`AssignSupport` in `legal` already names that unit — so
 * re-deriving the side here would be restating a fact the offered command carries. The geometry
 * (which slots exist and where) stays entirely `combatDrop.ts`/`combatSceneLayout.ts`'s.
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

/** The wire `UnitId` behind an opaque `CombatUnit.id`, via `ProjectionIndex.battle` (doc 01 §A.9).
 *  `undefined` when there is no battle projected, or the id is unknown — the standing "an
 *  incomplete precondition means found nothing, never a throw" rule. The id is NEVER parsed. */
function combatWireUnit(unitId: string): UnitId | undefined {
  return useLiveStore.getState().index?.battle?.unitIdByCombatUnitId.get(unitId)
}

/**
 * Which wire skirmish index currently holds `unitId` on its front line, or `null`.
 *
 * Read off the **server's own frame** (`battleFrameOf(wireView).skirmishes`), never off the
 * projected `combatStore` mirror: a projected row list is PADDED (doc 01 §A.4) and a padded row's
 * index is meaningless to the server, so the frame is the only place a real `skirmishIndex` exists.
 * Exported because B.2's release handler needs it to turn "drag a placed front-line unit out" into
 * the one number `UnpairSkirmish` carries.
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
 * Whether a unit drag may START right now — `canDragUnit`'s live-mode replacement (doc 01 §C.3).
 * Reached from `hud/combat/**` only through `liveReact.ts`'s `useCombatUnitDraggable`, which owns
 * the mock/live branch; this half never runs in mock mode.
 *
 * A presence check over `legal`, four ways, mirroring the four unit gestures a drag can become:
 * a `PairSkirmish` naming the unit on either half (turn 1's drop), an `UnpairSkirmish` for the row
 * it currently occupies (turn 1's drag-out), an `AssignSupport` naming it (turns 2/3's drop) or an
 * `UnassignSupport` naming it (turns 2/3's drag-out). Nothing here asks whose turn it is, which
 * step is open, or whether the unit has Assist — `legal` has already answered all three, and an
 * empty `legal` correctly makes every unit inert (decision D1: "no candidates" and "not your turn"
 * are honestly indistinguishable from the client).
 *
 * The `PairSkirmish`/`AssignSupport`/`UnassignSupport` arms scan `legal` by `@type` directly rather
 * than through a matcher: `matchPairSkirmish` needs BOTH units (it answers a completed pairing, not
 * a drag start) and there is no matcher for "names this unit at all". Same shape
 * `useHasLegalZAxisRoute`/`buildableUnitDefIds` already use for their own presence checks.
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
 * ⚠⚠ **Synchronous by contract** (hookup guide §3.4: *"read `useLiveStore.getState()` synchronously
 * — never fetch, never `await`, inside `accepts`"*). This runs inside the drag's per-frame hover
 * hit test and, through B.3, drives the slot highlight; an `async` here would make the highlight
 * lag the pointer by a frame and — worse — let the highlight and the drop resolution disagree. It
 * is asserted in `liveGestures.test.ts` as a property of the function, not just of one call.
 *
 * **The same instance must drive both the highlight and the drop** (hookup guide §5.2's invariant,
 * doc 01 §C.3): `CombatSlotHighlights.tsx` and `CombatDragContext.tsx` pass this same function to
 * `candidateSlotsFor`, so a highlight can never promise a destination the drop then refuses.
 *
 * Two slot kinds answer, and no other:
 *  - **`support`** → `matchAssignSupport(legal, index, {supportingUnit, skirmishIndex: slot.row})`.
 *    A real, server-known row index, so the row IS part of the question.
 *  - **`frontline`** → any legal `PairSkirmish` naming the unit on either half, **row-independent**.
 *    That is not a shortcut: `PairSkirmish` carries no `skirmishIndex` at all (`Command.java:600` —
 *    the command CREATES the row), and the viewport's front-line rows are padded presentational
 *    buckets whose index the server has never seen (doc 01 §A.4). Asking "is this unit pairable
 *    into row 2" would be asking a question the wire cannot answer.
 *
 * A card slot (`standardCard`/`reinforcementCard`) is never a UNIT drop target, so it answers
 * `false` — as does an unknown/dangling unit id, and mock mode.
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
 * arbitrary pick. None of the eleven in-scope command types carries an `editable` aspect
 * (`commandBridge.ts`'s battle section pins that as a tripwire), so the single-candidate path is
 * always a direct submit and never `openConfirmFor`.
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
 * Turn 1's drop, once BOTH halves of a row are aimed (doc 01 §B.3's draft store): the legal
 * `PairSkirmish` naming exactly those two units, submitted verbatim. **The row index is not sent**
 * — the command creates the row (doc 01 §A.4).
 *
 * Zero candidates is a real outcome here and gets an honest toast: the player aimed two units the
 * server will not pair. Never a silent snap-back.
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

/** Turns 4/5's drop: the legal `PlaceStandardCard`/`PlaceReinforcementCard` for this row, card and
 *  slot — one matcher, both commands, picked by `slot` (doc 01 §B.2). */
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
 * The one legal `Confirm*` for `step`, or `null` — B.7's whole `disabled` contract (doc 01 §C.2:
 * an incomplete phase means the command is simply ABSENT from `legal`, so the button's enablement
 * is a presence check and the three completeness predicates are deleted). Exposed as a value, not
 * folded into the submit, so the bar can render the button disabled without guessing.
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

/** Whether row `skirmishIndex` is clickable right now — B.8's click-target affordance. A plain
 *  presence check; while a resolution decision is pending the server simply omits the command and
 *  this degrades to `false` on its own (doc 01 §C.5's stall, no `pending`-aware branch needed). */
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

// ── the reseed epoch (doc 02 §E.2's `clear()` line, relocated — see the CORRECTION in that doc) ──
//
// `useCombatLifecycle` (liveReact.ts) bumps this once per ACCEPTED reseed, immediately before it
// calls `openCombat`. Doc 02 §E.2's sketch called `useCombatPairDraftStore.getState().clear()`
// there instead, which cannot compile: the draft store lives in `hud/combat/` (doc 02 §4.1's own
// ownership row) and `live/**` may not import `hud/**`. A counter + subscription is the smallest
// thing that keeps the rule the doc actually wanted — *"clear() on EVERY accepted reseed, not on a
// diff, not on a guess about which pairing landed"* — while leaving the clearing to the store's own
// owner: B.2 watches `useCombatReseedEpoch()` (liveReact.ts) and clears on every change.
//
// A module-scope counter rather than a store, matching this file's own `lastPointer`/
// `lastObservedSetupStep` precedent: it is bookkeeping for one call site, not UI state.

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

// ── Combat: step 2's Pass, and the stall report (Iteration 10, milestones S.3/S.4) ─────────────
//
// APPEND-ONLY section, per this file's standing rule. Own header, own import block immediately
// below; nothing above this line — including Iteration 9's A.4 combat section — is touched.
//
// **Why step 2 needed a submit at all.** Re-measured against `rulesEngine` HEAD, file:line, in
// `commandBridge.ts`'s own S.2/S.4 section header: `battleInitEvents` (`BattleDecider.java:99-112`)
// opens every battle at `START_OF_BATTLE_ABILITIES` awaiting the ATTACKER and stops;
// `closeStartOfBattleTurn` (`:394-405`) hands to the DEFENDER on the attacker's act and only closes
// the step on the defender's; `autoTransition` (`:506-517`) has arms for steps 7/8/9 only, and
// `drawCombatCardsForBattle`'s claimed auto-skip call site **does not exist** (one call, `:403`).
// So **two explicit commands, one per side, in every single battle** — and until this milestone the
// viewport opened on that frame with `actingBattleSide === null` and rendered nothing at all.
//
// **The stall report reads `legal`, never `pending`.** Three of the five stalls have
// `frame.pending === null` (`commandBridge.ts`'s second box). `combatStalledOn` is a plain call
// through `undrivenBattleCommands` — a set difference over server output — and it is the ONLY thing
// this file adds beyond one more presence check and one more verbatim submit.
import {
  matchPassStartOfBattleAbilities,
  undrivenBattleCommands,
  VIEWPORT_DRIVEN_BATTLE_COMMANDS,
} from './commandBridge'
import type { UndrivenBattleCommand } from './commandBridge'

/**
 * The one legal `PassStartOfBattleAbilities` for this seat, or `null` — the step-2 Pass button's
 * whole `render`/`disabled` contract, exposed as a value the same way {@link
 * combatConfirmCandidate} is (the bar must be able to show or withhold the button without guessing
 * whose turn it is).
 *
 * `null` covers three genuinely indistinguishable cases and deliberately does not tell them apart:
 * the OTHER side is awaited, step 2 is over, or there is no battle. Decision D1 — *"no candidates"
 * and "not your turn" are honestly indistinguishable from the client* — so the bar names the
 * awaited side from `CombatState.awaiting` (server state, fresh at this step) rather than inferring
 * it from this returning `null`.
 */
export function combatBattlePassCandidate(): Command | null {
  if (!liveModeActive()) return null
  const { legal } = useLiveStore.getState()
  if (!legal) return null
  return matchPassStartOfBattleAbilities(legal).candidates[0] ?? null
}

/**
 * Step 2's Pass button: submit whichever `PassStartOfBattleAbilities` `legal` is offering, verbatim.
 *
 * Zero candidates degrades SILENTLY — no toast — matching every other gate-pre-checked gesture in
 * the A.4 section above: the button only renders when {@link combatBattlePassCandidate} is
 * non-`null`, so zero here means a reseed landed between render and click.
 */
export function submitCombatBattlePass(): void {
  const cmd = combatBattlePassCandidate()
  if (!cmd) return
  void submitAndReport(cmd)
}

/**
 * The battle commands `legal` currently holds for this seat that this viewport cannot itself issue
 * — the stall banner's entire input (doc 01 §A.4).
 *
 * A getState read wrapped around the pure {@link undrivenBattleCommands}; the bar subscribes to
 * `useLiveLegalSeq()` for the re-render trigger, exactly as every other affordance in this layer
 * does. `[]` in mock mode and with no legal set — mock's viewport is client-local and has no server
 * offers to be stalled on.
 */
export function combatStalledOn(): UndrivenBattleCommand[] {
  if (!liveModeActive()) return []
  const { legal } = useLiveStore.getState()
  if (!legal) return []
  return undrivenBattleCommands(legal)
}

/**
 * [maintainer-report fix] Whether `legal` currently holds at least one battle command this
 * viewport can itself issue — the flip side of {@link combatStalledOn}, over the SAME allowlist
 * ({@link VIEWPORT_DRIVEN_BATTLE_COMMANDS}) that function's own arm 1 already consults.
 *
 * Why this needs to exist at all: `PLACE_COMBAT_CARDS` legally offers `PlaceCombatCardFromDeck`
 * (and, with an active Adaptive Strategy card, `UseAdaptiveStrategy`) **at the same time** as the
 * card-drag `PlaceStandardCard`/`PlaceReinforcementCard` — both are genuinely optional alternatives
 * to the ordinary hand-card drag, never the only way forward (`LegalCommandGenerator.
 * legalPlaceCombatCardFromDeck`/`legalUseAdaptiveStrategy`, both offered unconditionally alongside
 * the hand-card commands whenever a skirmish still needs a card). `combatStalledOn` alone cannot
 * tell "nothing driveable exists" apart from "something driveable exists, and the server ALSO
 * offers an optional console-only extra" — both produce a non-empty list from that function, by
 * design (it is a plain set difference, not a stall verdict). Presence-only, the same discipline as
 * every other read in this file: this asks "does `legal` contain a type this viewport already has a
 * gesture for", never a rule.
 */
export function combatHasDrivableAction(): boolean {
  if (!liveModeActive()) return false
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return legal.some((c) => VIEWPORT_DRIVEN_BATTLE_COMMANDS.has(c['@type']))
}

// ── Combat: the decision panel ─────────────────────────────────────────────────────────────────
//
// Every battle command with no in-scene gesture (`PANEL_BATTLE_COMMANDS`, plus any type nothing in
// this repo has classified yet) is answered from the combat viewport's own decision panel: one
// button per candidate the server offers, labelled with the console core's `labelCommand`, submitted
// verbatim. None of these commands carries an editable field (every candidate is fully enumerated by
// `legal`), so the submit goes straight to the wire and never through `openConfirmFor`.
import { battleDecisionGroups } from './commandBridge'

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
    options: g.candidates.map((command) => ({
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

// ── Combat: the step-7/8 unit choosers (Iteration 10, milestones C.2/C.3) ──────────────────────
//
// APPEND-ONLY section, per this file's standing rule. Own header, own import block immediately
// below; nothing above this line — including Iteration 9's A.4 section and Iteration 10's S.3/S.4
// section — is touched.
//
// **Two functions, the same shape every other affordance in this file has**: a `getState()` wrapper
// around a pure `commandBridge.ts` derivation (`combatChoiceCandidateIds`) and a `getState()`
// wrapper around a pure matcher + the shared `submitCombatCandidates` (`matchCombatChoice`). All of
// the reasoning — the owner-vs-actor trap, why the facets are a union and not a switch, why the
// candidate set and the submit are the same predicate rather than two equivalent ones — lives in
// `commandBridge.ts`'s own "step-7/8 UNIT choosers" section header and is not repeated here.
//
// **The store stays read-only.** Like every submit above, {@link submitCombatChoice} runs no
// `combatStore` action, writes nothing optimistically and has nothing to roll back; the §E reseed
// is still the only writer (README E2). Asserted by spying on all eight store actions.
//
// **The 0-candidate case is a REAL user-visible outcome here, unlike most gestures above.** A
// chooser highlight is drawn from one `legal` snapshot and clicked against a later one, and the
// gap can genuinely contain a reseed that resolved the decision (the other seat acted, an
// auto-transition fired). Doc 02 §F.3's C.3 acceptance line requires the honest toast for exactly
// that — *"an over-stale pick … produces the honest toast, never a silent no-op"* — so this is the
// second gesture in this file, after `submitCombatPairSkirmish`, that reports zero rather than
// swallowing it. The message says WHAT is true and never WHY (the cause is the server's to know).
import { combatChoiceCandidateIds, matchCombatChoice } from './commandBridge'

/** Shared empty result — a stable identity, so a caller that memoises on it never re-renders for a
 *  fresh-but-equal empty set. */
const NO_COMBAT_CHOICES: ReadonlySet<string> = new Set<string>()

/**
 * Every unit this seat may currently choose as a skirmish target / end-of-destroy casualty / splash
 * casualty — the chooser overlay's entire input, by opaque `CombatUnit.id`.
 *
 * `useLiveLegalSeq()` is the caller's re-render trigger (the `combatAcceptsResolveSkirmish`
 * precedent). Empty in mock mode and with no legal/index — mock's viewport is client-local and has
 * no server offers to choose among, so the overlay is a live-only branch, never a replacement for
 * anything mock mode does.
 */
export function combatChoiceCandidates(): ReadonlySet<string> {
  if (!liveModeActive()) return NO_COMBAT_CHOICES
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return NO_COMBAT_CHOICES
  return combatChoiceCandidateIds(legal, index)
}

/**
 * Clicking a highlighted unit: submit the legal choice command naming exactly it, verbatim.
 *
 * Routes through the shared {@link submitCombatCandidates} contract — 0 → the honest toast (see
 * this section's header), 1 → `submitAndReport` with the object already in `legal`, >1 → the shared
 * chooser, because two concurrent facets naming the same unit is a real ambiguity the click does
 * not resolve and guessing would invent an answer.
 */
export function submitCombatChoice(unitId: string): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  submitCombatCandidates(matchCombatChoice(legal, index, { unit: unitId }).candidates, () =>
    reportCombatMiss('that unit is no longer a legal choice — nothing was sent'),
  )
}

// ── Combat step 9: the retreat handoff (Iteration 10, milestone R.1) ───────────────────────────
//
// APPEND-ONLY section, per this file's standing rule. Own header, own import block immediately
// below; nothing above this line is touched — in particular NOT `submitAndReport`'s `Retreat`
// interception (`:187-198`) and NOT `submitRetreatFromPicker`, both of which this section depends
// on behaving exactly as they already do.
//
// ## The problem this closes, measured
//
// Three of the five `BattleOutcome`s owe a retreat (`BattleDecider.retreatingSide:2270-2276`:
// `BOTH_SURVIVE` and `ATTACKER_WINS` ⇒ ATTACKER, `ATTACKER_WINS_BY_DEFENDER_ASSIST` ⇒ DEFENDER).
// The gesture that answers one has shipped since Iteration 6 and is a **map** drag — the unit-drop
// resolver's `matchRetreatDrop` entry (`:323` in the matcher list above) into
// `submitAndReport`'s `Retreat` branch into `live/hud/RetreatPicker.tsx`. **But the combat viewport
// is a full-screen modal over the map**, so from inside an open battle that drag is unreachable:
// no amount of z-index makes an occluded map draggable. A battle that reached a retreat outcome
// could not be finished from the viewport at all.
//
// ## What this section adds, and what it deliberately does NOT
//
// Exactly one thing: the *destination* question, asked from inside the viewport instead of by
// aiming at the map. Everything downstream of it is shipped code, unmodified:
//
//   `submitCombatRetreat()`
//      → {@link submitCombatCandidates}            (this file, shared by every combat submit)
//      → 1 candidate:  `submitAndReport`           (this file, `:187` — intercepts `Retreat`)
//        >1 candidates: `openChooser` → `CommandChooser` row → `submitChosen` → `submitAndReport`
//      → `useRetreatPickerStore.open(cmd)`         (the shipped picker's own store)
//      → `live/hud/RetreatPicker.tsx`              (the shipped checkbox list + tally — REUSED)
//      → core's `withRetreatUnits` via `retreatForSelection`
//      → `submitRetreatFromPicker` → `submitDirect`
//
// So the WHICH-UNITS half of a retreat — the half that has a real component — is answered by that
// real component, on both the map path and this one. This is **H4** taken literally: the reuse is
// named at the function, and a hand-rolled checkbox list beside the shipped one would have been a
// failed milestone. The one genuinely new question is WHERE, and it had no surface anywhere in the
// viewport (`PANEL_BATTLE_COMMANDS`'s cloak-pair note says so in as many words: *"no
// viewport surface picks an area of the battle's planet today, and the map that could is occluded
// by the modal"*).
//
// ## Why the viewport does NOT step aside, which is what doc 02 §F.4 chose
//
// §F.4 chose *"the observer stops opening the viewport until the obligation clears"*, and argued it
// costs nothing because *"`decideRetreat` calls `concludeBattle` in the same call, so the viewport
// would have nothing to come back to — stage 2's terminal state is what the player returns to
// instead."* **That argument inverted the moment the terminal latch shipped.** Re-measured:
// `decideRetreat` (`BattleDecider.java:2353-2431`) really does end in
// `Decided(concludeBattle(state, frame, events))` — a retreat is the LAST act of a battle, always —
// and `useCombatLifecycle`'s latch fires only when a frame leaves the wire **while
// `combatStore.open` was already `true`**. A viewport that stepped aside for the retreat would be
// closed at exactly that instant, so the latch would not fire, and the player would answer his
// retreat on the map and be shown *nothing at all* about how the battle ended — with the battle
// marker gone (`useBattleAreaMarker` reads live presence, so it vanishes with the frame) and
// therefore no way back in either. §F.4's option (a) is not merely worse than it was; it is
// self-defeating, and doc 02 carries the CORRECTION.
//
// ## The store stays read-only
//
// Like every submit in this file, nothing here runs a `combatStore` action, writes optimistically,
// or has anything to roll back; the §E reseed is still the only writer (README E2).
import { matchRetreatDestinations } from './commandBridge'

/**
 * Every destination this seat's retreat is currently offered to — one representative `Retreat` per
 * distinct `(route, destAreaIndex)`, selected from `legal` (see
 * {@link matchRetreatDestinations}).
 *
 * `[]` is also the "no retreat is owed" answer, and it is the server's own: `legalRetreats`
 * (`LegalCommandGenerator.java:1547-1551`) returns nothing at all to any player who is not the side
 * `frame.pendingRetreat()` names. The caller therefore needs no seat comparison — only
 * `isSpectator`, for the same reason `CombatChoiceOverlay` does.
 *
 * `[]` in mock mode and with no legal set: mock's viewport is client-local and has no server offers.
 * The caller subscribes to `useLiveLegalSeq()` for the re-render trigger, exactly as every other
 * affordance in this layer does.
 */
export function combatRetreatDestinations(): Command[] {
  if (!liveModeActive()) return []
  const { legal } = useLiveStore.getState()
  if (!legal) return []
  return matchRetreatDestinations(legal).candidates
}

// ── Combat step 9: the retreat's destination is picked ON THE MAP ── REMOVED (retreat task) ───
//
// Two whole sections stood here — *"the retreat's destination is picked ON THE MAP"* (R.2: the
// module-scope `retreatPickArmed` flag, `beginRetreatDestinationPick`/`end…`/`…Active`/
// `subscribe…`, `retreatDestinationsAt`, `combatAcceptsRetreatDestination`,
// `submitRetreatDestination`) and *"the destination click SUBMITS, when it can"*
// (`submitRetreatClick`) — together with `submitCombatRetreat` from the R.1 section above them.
// All are deleted.
//
// **The maintainer:** *"When retreating units there still is the option IN the combat ui to select
// where to retreat to — remove that! Retreating should only be happening via the map (drag and
// drop)."*
//
// Those sections WERE that option. R.1 asked the question with a chooser of destination rows, R.2
// moved it to a click on a highlighted area, and both are a second way to answer a retreat beside
// the map drag that has shipped since Iteration 6. The drag is now the only one. Note that R.2's own
// header already described itself as putting the destination question *"back onto the board, where
// it was before the viewport existed, WITHOUT reintroducing the drag"* — the drag is precisely what
// the maintainer wants, so the reason that section existed is the reason it goes.
//
// **What is deliberately NOT touched, because it IS the surviving path:**
//  - `submitAndReport`'s `Retreat` interception and `submitRetreatFromPicker` (Iteration 6) —
//    untouched, still the WHICH-UNITS half.
//  - `commandBridge.matchRetreatDrop` — the map drag's own matcher, never part of the pick flow.
//  - `combatRetreatDestinations()` (kept, immediately above): it is no longer used to OFFER
//    anything, only to ANSWER *"does this seat owe a retreat right now"* — `legalRetreats`
//    (`LegalCommandGenerator.java:1547-1551`) returns nothing at all to a player who is not the side
//    `frame.pendingRetreat()` names, so a non-empty result IS the server's own yes. `CombatViewport`
//    reads it to get the viewport out of the map's way while a retreat is owed (see that file's
//    header), and `CombatRetreatNotice` reads it to say so.
//  - The entire cloak-withdrawal section BELOW this line, which has its own independent flag and its
//    own `CloakWithdrawalDestinationMarkers`. It was built by copying R.2 and reads as its twin, but
//    nothing is shared between them — verified before deleting, not assumed.
//
// `scene/map/RetreatDestinationMarkers.tsx` (the click targets these functions drove) and
// `commandBridge.retreatDestinationCandidates` (`submitRetreatClick`'s only caller) are deleted in
// the same change; `CombatRetreatPrompt`'s button and `CombatRetreatPickBar` are replaced by a
// non-interactive notice.
//
// ⚠ This file's append-only rule is a COLLISION convention (doc 06 §2.1 — it exists so parallel
// streams can add sections to one large file without conflicting), not a prohibition on removing a
// feature. Removing one complete, self-headed section is the same unit that convention creates.

// ── Combat step 7: the cloak withdrawal handoff (this task) ────────────────────────────────────
//
// APPEND-ONLY section, per this file's standing rule. Own import line immediately below; nothing
// above this line is touched.
//
// ## What this closes, and the shape it reuses
//
// `awaitingCloakWithdrawal` had no chooser anywhere in the combat view — a real game raising it
// would show `CombatCommands.tsx`'s generic "This decision cannot be made in the combat view"
// banner. `commandBridge.ts`'s own "Combat step 7: the cloak withdrawal's destination + decline"
// section (this task) has the full derivation off `rulesEngine` HEAD; the short version: the answer
// is a PLACE (or a decline), the exact shape `Retreat`'s R.1/R.2/R.3 sections above already built a
// map-pick surface for, and — unlike `Retreat` — with no route dimension and no WHICH-UNITS step, so
// this section needs only ONE flow, not R.1's button-then-picker followed by R.2's map handoff
// followed by R.3's unambiguous fast path. A click on an offered area is ALWAYS the whole answer.
//
//   `[Withdraw the cloaked unit]`     hud/combat/CombatCloakWithdrawalPrompt.tsx
//     → beginCloakWithdrawalPick()      ARMS the pick; the viewport HIDES (never closes) — reusing
//                                        `CombatViewport.tsx`'s existing `--picking` mechanism, which
//                                        is already generic (armed by EITHER this flag or the
//                                        retreat one — the two can never be armed at once, since a
//                                        `SkirmishResolution` (step 7) and a `Retreat` (step 9) never
//                                        coexist, `combatTypes.ts`'s own header states why).
//     → scene/map/CloakWithdrawalDestinationMarkers.tsx   highlights every offered area
//     → submitCloakWithdrawalClick(planet, area)          submits the server's own `WithdrawCloakedUnit`
//                                                          DIRECTLY — selected from `legal`, `toBe`
//   `[Decline withdrawal]`           → submitCloakWithdrawalDecline()   submits `DeclineCloakWithdrawal`
//                                        directly — no destination, no map, nothing to arm
//
// ## HIDE, NEVER CLOSE — reusing the retreat section's own reasoning, not re-deriving it
//
// `CombatViewport.tsx`'s hide mechanism (`--picking`, that file's own header "THE HIDE MECHANISM")
// already generalizes over "some destination pick is running" — it does not know or care WHICH one.
// This section therefore adds its own module-scope armed flag, its own subscribe pair and its own
// begin/end functions — mirroring `retreatPickArmed`'s shape exactly, one section up — rather than
// smuggling a second meaning into the retreat flag. Two independent flags, one shared CSS class,
// `CombatViewport.tsx` ORs the two `useSyncExternalStore` reads together. Reusing the retreat flag
// itself would couple two decisions that the engine keeps genuinely separate (different steps,
// different `PendingBattleDecision` variants) for no benefit — nothing here calls into the retreat
// section's own state, and nothing there calls into this one's.
//
// The store stays read-only, exactly as every submit in this file already is: nothing here runs a
// `combatStore` action or writes optimistically; the §E reseed remains the only writer (README E2).
import {
  cloakWithdrawalDestinationCandidates,
  matchCloakWithdrawalDecline,
  matchCloakWithdrawalDestinations,
} from './commandBridge'
// [Retreat task] Re-imported HERE, into this section's own import block, because it used to arrive
// via the retreat-pick section's block one section up — which is deleted. This section always used
// it (`combatAcceptsCloakWithdrawalDestination`/`submitCloakWithdrawalClick` both call it to check
// the click landed on the battle's own planet); it just never had to say so while its neighbour did.
// Caught by `CombatCloakWithdrawalPrompt.test.tsx` failing with a bare `ReferenceError`, which is
// exactly the kind of silent cross-section coupling this file's per-section import blocks exist to
// prevent — and a reminder that "the cloak flow shares nothing with the retreat flow" was true of
// the LOGIC but not of the imports.
import { battlePresence } from './projection/battlePresence'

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

/**
 * The Decline button: submit the server's own `DeclineCloakWithdrawal` verbatim. Zero is a real
 * outcome here, for the same reason it is everywhere else in this file — the button is drawn from
 * one `legal` snapshot and clicked against a later one (the OTHER side's own answer to a concurrent
 * facet can close this one out first, `PendingBattleDecision.java:14-22`'s "not mutually exclusive"
 * warning applies across facets and across the two withdrawal commands alike) — so this reports the
 * honest toast rather than silently doing nothing.
 */
export function submitCloakWithdrawalDecline(): void {
  if (!liveModeActive()) return
  const cmd = combatCloakWithdrawalDeclineCandidate()
  if (!cmd) {
    reportCombatMiss('no cloak withdrawal is on offer any more — nothing was sent')
    return
  }
  void submitAndReport(cmd)
}

/** The one bit of state (see this section's header): whether a cloak-withdrawal destination pick is
 *  armed. `false` in every ordinary frame. Independent of `retreatPickArmed` — see the header for
 *  why the two are not merged. */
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
 * Whether a cloak-withdrawal destination pick is running RIGHT NOW — `armed AND the server is still
 * offering at least one destination`, the same "impossible to get stuck hidden" shape
 * `retreatDestinationPickActive` uses and for the same reason: the reseed that answers the
 * withdrawal (or that answers the CONCURRENT facet that resolves this skirmish some other way)
 * empties `legal` of this command in the same frame, so a stale arm cannot outlive its own offer.
 * Pure — the disarm this produces is an EFFECT in `CombatViewport`, never a side effect in here.
 */
export function cloakWithdrawalPickActive(): boolean {
  return cloakWithdrawalPickArmed && combatCloakWithdrawalDestinations().length > 0
}

/**
 * Enter destination-pick mode: hide the viewport (never close it, see this section's header) and
 * light up the map. The honest-toast-on-zero contract matches every other "begin a pick" entry point
 * in this file: the button is drawn from one `legal` snapshot and clicked against a later one.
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
 * Whether area `(uiPlanetId, areaIndex)` should light up as a cloak-withdrawal destination — armed
 * AND offered AND on the battle's own planet. The last conjunct has no counterpart in the retreat
 * section: `legalWithdrawCloakedUnits` only ever enumerates `frame.planet()`'s own areas (never a
 * route, `commandBridge.ts`'s own header), so a click on any OTHER planet can never be a candidate
 * regardless of what `legal` holds — this is a structural narrowing, not a rule evaluation, and it
 * mirrors `retreatDestinationsAt`'s own `sourceUiPlanetId` check for the same-planet branch.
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
 * `WithdrawCloakedUnit` for this area DIRECTLY — no chooser, no picker hop, ever. Unlike
 * `submitRetreatClick`'s two-tier fallback, there is only one tier here:
 * `cloakWithdrawalDestinationCandidates` can never return more than one command for a given area
 * (`commandBridge.ts`'s own header), so a non-empty result is always exactly one command and
 * `submitCombatCandidates`'s `>1` chooser branch is structurally unreachable — never invoked because
 * it cannot fire, not because it was special-cased away.
 *
 * Pick mode ends BEFORE the hand-off, matching `submitRetreatClick`'s own ordering: the viewport is
 * owed its return whether the answer lands or the toast fires.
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

// ── Event card unit gifts: the granted-unit drop (Iteration 11, M7 — doc ──────────────────────
//    `.../iteration11/03-resolution-kinds/01-gainUnits.md`) ──────────────────────────────────────
//
// Own import block, own section at the BOTTOM of this file — added ADDITIVELY per this file's
// append-only rule while sibling milestones append their own `submit*` functions concurrently. No
// existing import line or function above is touched, and in particular M3's `submitEventCardOption`
// is neither widened nor reused: this milestone adds its own narrow submit, exactly as the
// collision map requires.
//
// ONE DRAG, ONE DROP, ONE SUBMIT (decision D4). Every offered `GainUnitsChoice` candidate is
// already a complete answer — see `commandBridge.ts`'s own M7 section header for the three engine
// facts behind that. So there is no composition step here, no "N of M placed" state, and no
// Confirm row: the drop IS the answer.

import { matchGainUnitsChoice } from './commandBridge'

/** The opaque `DragPayload.id` a granted-unit drag carries: `"<uiCardId>:<optionIndex>"`. Both
 *  numbers are needed to name the offer, and `DragPayload` has exactly one string field for a
 *  payload to use — the same "encode it into `id`" convention `'setupUnit'` already follows for its
 *  roster index (`SetupStaging.tsx` mints `String(rosterIndex)`, `liveGestures` reads it back with
 *  `Number(p.id)`). Minted and parsed in ONE place, here, so the two halves cannot drift. */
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
 * highlighted area and an accepting area are the same set by construction (hookup guide §5.2).
 *
 * **No limit, capacity or ownership test lives here or anywhere downstream of it.** The engine's
 * `gainUnitsChoices` already crossed every printed option with every friendly-or-empty area and
 * re-ran each through `Decider.decide` before offering it, so "may this unit go here" is answered
 * entirely by whether a matching command is in `legal` — the same property
 * `14-setup-phase.md:532-537` records for the Setup roster drop ("neither `areaAcceptsRosterUnit`
 * nor `routeAcceptsTransport` contains a count comparison").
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
 * `liveAcceptsBuildDrop` exactly. The payload id is parsed HERE, not in the scene, so `scene/**`
 * never learns the token's shape.
 *
 * Fire-and-forget is correct here in a way it is not for a build-cart release: there is nothing to
 * roll back (see `placementDrag.releaseGrantedUnitPlacement`'s header), so no caller needs the
 * answer — the toast and the next re-seed are the whole feedback.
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
 * Submit the legal `PlayEventCard` whose `GainUnitsChoice` places THIS printed option of THIS card
 * in THIS area, and report the outcome.
 *
 * **Not `submitAndReport`.** `PlayEventCard` declares `editable: ['eventCardResolution']`
 * (`catalogOfCommands.ts`), so `submitAndReport` would hand it to `openConfirmFor` and pop the
 * console panel's `ResolutionEditor` open on top of the map — the exact redirect this iteration
 * exists to remove (`13-build-modal.md:1532-1535`). This is `submitDirect` + `reportOutcome`, the
 * same two steps `submitAndReport` takes on its own non-editable branch and the same deviation
 * `submitCardFundedTechnologyPurchase`/`submitStrategyChoice` already record — with the difference
 * that there is nothing to edit here at all: `GainUnitsChoice` carries no payment, so the command
 * goes to the wire byte-identical to the one the server offered. **Selection, not construction:
 * there is not even a field substitution.**
 *
 * Deliberately narrow, exactly as `submitStrategyChoice` was narrowed after the Industrial Strategy
 * correction: it throws on any command type other than `PlayEventCard`, so a future caller cannot
 * casually reuse it to skip the console confirm flow for an unrelated editable command. The throw
 * is a real guard rather than defensive dead code — the matcher only ever selects `PlayEventCard`,
 * so reaching it means the matcher's own contract broke.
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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: 'those units can no longer be placed there — nothing was sent',
    }
    reportOutcome(outcome)
    return outcome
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

// ── Regrouping Step 8: submitting an Event-card option from the board (Iteration 11, M3, doc
//    `.../iteration11/01-architecture.md` §4.4) ─────────────────────────────────────────────────
//
// APPEND-ONLY section — M3's sole addition to this file; M5/M7 add their OWN `submit*` beside it
// and must NOT widen this one (04-milestones.md §3's collision map: "M3 owns
// `submitEventCardOption`").

/** The three command types in iteration 11's scope. `submitEventCardOption` accepts exactly these
 *  and throws on anything else — see its doc comment for why the narrowness is the requirement. */
const EVENT_CARD_PLAY_COMMAND_TYPES: ReadonlySet<string> = new Set([
  'PlayEventCard',
  'DeclineEventCards',
  'ResolveDrawnEventCard',
])

/**
 * Submit an Event-card option verbatim, bypassing `submitAndReport`'s editable-aspect →
 * `openConfirmFor` branch (iteration 11 M3, `01-architecture.md` §4.4). Both `PlayEventCard` and
 * `ResolveDrawnEventCard` declare `editable: ['eventCardResolution']`, so the ordinary path would
 * hand the whole gesture to the console's `ResolutionEditor` — **the very surface this iteration
 * exists so the player no longer has to reach for** (`13-build-modal.md:1532-1535`). Worse, that
 * path's `candidates` is `undefined` for a mailbox-sourced confirm (`src/console/ConfirmSend.tsx:35-39`),
 * so the editor would have nothing to enumerate and every sub-form would degrade to blind manual
 * entry. `submitDirect` + `reportOutcome` instead: the same two steps `submitAndReport` takes on
 * its own non-editable branch, and the identical, already-precedented bypass
 * `submitStrategyChoice`/`submitStartingForces` above make for their own gestures.
 *
 * **The command is always one the caller SELECTED from `legal`** (`eventCardPlay.ts` carries every
 * option by reference out of the live legal set) — this function never constructs, narrows or
 * substitutes anything, unlike `submitStrategyChoice`'s `withCards` caller.
 *
 * **Deliberately narrow: throws on any other command type.** Same guard, same reason, as
 * `submitStrategyChoice`'s (`12-live-map.md:727-734, 747-749`) — "so the bypass cannot be casually
 * reused for an unrelated editable command later." `DeclineEventCards` is admitted because it is
 * one of the three in-scope types, NOT because anything in this iteration submits it here: it has
 * no board target, so the Commands bar's own `submitAndReport` row is its one surface and building
 * a second one is the defect README D2 names twice.
 */
export async function submitEventCardOption(cmd: Command): Promise<void> {
  if (!EVENT_CARD_PLAY_COMMAND_TYPES.has(cmd['@type'])) {
    throw new Error(`submitEventCardOption: not an event-card-play command: ${cmd['@type']}`)
  }
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, cmd))
}

// ── Event card area targeting (Iteration 12, M2 — doc `.../iteration12/02-architecture.md` §2.1,
//    07-implementation-seams.md §2.1) ───────────────────────────────────────────────────────────
//
// APPEND-ONLY section — this milestone's sole addition to this file. `WIRED_TARGET_KINDS` gains its
// first entry (`'area'`, `eventCardTargets.ts`) in this SAME commit as this handler — the
// load-bearing sequencing rule `04-milestones.md` §1 states. Unlocks Refinery Bombardement and Rich
// Vein. No existing import line or function above is touched, and `submitEventCardOption` (the
// iteration 11, M3 section directly above) is reused verbatim, not widened.
//
// [Iteration 12, M4b — the join with M4's multi-area composer, doc `.../iteration12/07-implementation
// -seams.md` §2.1/§3, `04-milestones.md` §5 hazards H2/H7/H10/H11] M4 gave Refinery Sabotage /
// Materials Shortage a non-null `compose` on their `target` plan (`eventCardPlay.ts`'s
// `EventCardComposeSession`), but this handler still submitted on the FIRST click regardless — a
// regression versus the honest "use the console" those cards degraded to before M4. The fix stays
// entirely inside this function: still `false`/`true` on the same "did I consume this click"
// convention, still reading `legal` synchronously (H7) through `eventCardTargetOptionForAreaClick`,
// and — H10 — `compose.confirm`/`compose.model` are read off `activeEventCardTargets()`'s widened
// type verbatim, never re-derived or reconstructed here. A composing click never calls
// `submitEventCardOption` at all; only the eventual Confirm row (`EventCardOptionsRow.tsx`'s
// `ConfirmComposeRow`, unmodified by this milestone) does.

import { activeEventCardTargets, eventCardTargetOptionForAreaClick } from './eventCardTargeting'
import { eventCardTargetKey } from './eventCardTargets'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'

/**
 * The map click half of area targeting. Mirrors `handleSetupAreaClick`'s own boolean "did I
 * consume this click" convention (this file, above) — `AreaMarkers.tsx`'s `onAreaClick` chain uses
 * that same convention to decide when to `stopPropagation` (hazard H4/H-N1): a click this function
 * declines (`false`) falls through to the Setup handler unchanged.
 *
 * **The `AreaResourceCardId`-is-matched-never-constructed seam** (07-implementation-seams.md §2.1):
 * `eventCardTargetOptionForAreaClick` maps each candidate's own wire `planet` FORWARD to a ui planet
 * id and compares it against the clicked `(uiPlanetId, areaIndex)` — never the other way round. The
 * command handed to `submitEventCardOption` is therefore the exact `legal` element that matched, by
 * reference, never constructed or narrowed here.
 *
 * [Iteration 12, M4b] A NON-composing target (`compose === null`, M2's/M3's own shipped shape,
 * Refinery Bombardement/Rich Vein/Stellar Maelstrom/…) still submits on this one click — completely
 * unchanged. A COMPOSING target (Refinery Sabotage/Materials Shortage) instead toggles the clicked
 * target into `eventCardComposeStore.picked` and submits nothing; `ConfirmComposeRow` submits later,
 * off `compose.confirm`. `compose.max` (H6: read off the model, never `candidates.length`) is
 * enforced here — a click that would ADD a target beyond `max` is consumed (so it does not fall
 * through to Setup) but refused; a click on an ALREADY-picked target always un-picks it (`toggle`'s
 * own semantics), so a misclick is recoverable regardless of `max`.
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

// ── Event card route targeting (Iteration 12, M3 — the card the maintainer actually reported:
//    "there is an event card that destroys all transports on a route — I don't want to select the
//    route in the buttonarea, I want to click the route on the map!!"; doc
//    `.../iteration12/02-architecture.md` §2.1, `07-implementation-seams.md` §2.1) ────────────────
//
// APPEND-ONLY section — this milestone's sole addition to this file. `WIRED_TARGET_KINDS` gains
// `'route'` (`eventCardTargets.ts`) in this SAME commit as this handler — the load-bearing
// sequencing rule `04-milestones.md` §1 states. Unlocks Stellar Maelstrom. No existing import line
// or function above is touched (in particular the M2 section directly above is untouched), and
// `submitEventCardOption` (the iteration 11, M3 section further up) is reused verbatim, not widened.

import { eventCardCommandForRouteClick } from './eventCardTargeting'

/**
 * The map click half of route targeting. Mirrors `handleEventCardAreaClick`'s own boolean "did I
 * consume this click" convention (this file, directly above) — `RouteMarkers.tsx`'s route-snap
 * click chain uses that same convention to decide when to `stopPropagation` (hazard H4/H-N1).
 *
 * `uiRouteId` is a route snappoint's OWN id (`RouteSnap.id`, e.g. `route-<a>-<b>`) — already a ui
 * id, never derived from it by string surgery (07-implementation-seams.md §2: a `PlayerId` may
 * itself contain a `-`, so no ui id here is delimiter-safe to parse). `eventCardCommandForRouteClick`
 * goes wire → ui via `index.uiRouteByRouteId`, so the command handed to `submitEventCardOption` is
 * the exact `legal` element that matched, by reference, never constructed or narrowed here.
 * Fire-and-forget, like every other map gesture in this file.
 */
export function handleEventCardRouteClick(uiRouteId: string): boolean {
  const command = eventCardCommandForRouteClick(uiRouteId)
  if (command === null) return false
  void submitEventCardOption(command)
  return true
}

// ── M7 ── (Iteration 12, Surprise Assault: drag ≤2 units to an area, doc
//    `.../iteration12/04-milestones.md` §2 Wave 3, `07-implementation-seams.md` §§1-3) ────────────
//
// Own import line, own section at the BOTTOM of this file per this file's established append-only
// convention — no existing import line or function above is touched. Unlike the M2/M3 sections
// directly above, this milestone adds NO new scene handler and NO new submit function: its whole
// extension is the new LAST entry of `UNIT_DROP_MATCHERS` above (§"unit drop: the one shared
// resolver") plus the one pure matcher it calls, `matchRelocateUnitsDrop` (`commandBridge.ts`, its
// own M7 section). A Surprise Assault relocation reaches the wire through the SAME generic
// `submitUnitDrop`/`liveAcceptsUnitDrop`/`unitDropCandidates` triple every other unit drag in this
// file already uses, so `AreaMarkers.tsx` needs no edit and the hover highlight can never disagree
// with the drop (hookup guide §5.2 — both read this exact matcher list).
//
// Disjoint from the three matchers already in `UNIT_DROP_MATCHERS` by `@type`
// (`PlayEventCard`/`ResolveDrawnEventCard`, never `MoveUnit`/`TransportUnit`/`Retreat`/`UseRecall`)
// — `commandBridge.test.ts` seeds a `RelocateUnitsChoice` into `legal` and asserts the other three
// matchers' candidates are byte-for-byte unchanged (`04-milestones.md` §2.6's M7 "done when" row).
//
// **A resolved candidate still reaches `submitAndReport`'s existing `commandTypeNeedsConfirm`
// branch — `openConfirmFor`, the console's pre-existing `ResolutionEditor` — exactly like an
// ordinary editable `BuildUnit`.** That is deliberately UNCHANGED: `submitAndReport` (the "submit +
// report" section far above) is not a file this milestone owns, and — unlike M2/M3's click-driven
// gestures, which needed their OWN bypass (`submitEventCardOption`) because a click has no other
// route to the wire — this gesture is already registered generically through `AreaMarkers.tsx`'s
// existing `onDrop`, with nothing here to add a bypass to. The console panel that opens is
// pre-loaded with the composed command — the dragged units already sit in its
// `RelocateUnitsChoice.units` field — so its own, already-shipped Confirm control is what finishes
// the submit ("drag ≤2 units to a destination area, Confirm submits").
import { matchRelocateUnitsDrop } from './commandBridge'

// ── M9 ── (Iteration 12, "Gain a transport onto a route" — the staging area opens with a transport
//    tile, the player drags it to a highlighted route; doc `.../iteration12/04-milestones.md` §2
//    Wave 4, `07-implementation-seams.md` §5) ──────────────────────────────────────────────────────
//
// Own import lines, own section at the BOTTOM of this file per this file's established append-only
// convention (M2/M3/M7's own sections above). Nothing above this line is touched — in particular
// `liveAcceptsSetupTransportDrop`/`commitSetupTransportDrop` (the Setup section, far above this one)
// are READ ONLY, by `RouteMarkers.tsx`'s pre-existing `RouteDropTarget` registration, exactly as
// they always were; neither is edited, neither is widened.
//
// **⚠ Hazard H12 (doc 07 §5), why this section exists at all.** An earlier plan draft said this
// milestone reuses the shipped Setup transport→route drop "almost verbatim." It does not, and the
// difference is the whole milestone: Setup is compose-locally/submit-once
// (`commitSetupTransportDrop` writes a DRAFT into `startingForcesStore` and submits nothing) —
// gated on `useStartingForcesStore.getState().draft`, which is exactly what stops it firing outside
// Setup. This milestone's gain is different: a one-route gain (Emergency Rerouting) SUBMITS ON
// DROP, and a multi-route gain (Invasion Preparation) accumulates via `eventCardComposeStore.toggle`
// (the SAME store/field M4's area composer already uses for the SAME reason) and a Confirm control
// (`EventCardStaging.tsx`'s own new section) submits it. So this section writes its OWN
// `liveAcceptsEventCardTransportDrop`/`submitEventCardTransportDrop` pair rather than widening the
// Setup one — reusing only the SHAPE: the `RouteDropTarget` registration in `RouteMarkers.tsx`, the
// `routeIdByUiRoute` resolution, and the accept/highlight pairing.
//
// **Why this bypasses `eventCardTargeting.ts`'s `activeEventCardTargets()`/`WIRED_TARGET_KINDS`
// entirely**, rather than adding `'route'`-target wiring the way M3 did for Stellar Maelstrom:
// `GainTransportsChoice` already projects to `EventCardTarget.kind: 'route'`
// (`eventCardTargets.ts`), and `'route'` has been in `WIRED_TARGET_KINDS` since M3 — so on paper
// M9 has nothing to add there. But `activeEventCardTargets()` requires `plan.kind === 'target'`, and
// NEITHER design this milestone unlocks ever produces one for its gain half:
//  - Invasion Preparation's `GainUnitsOrTransports` is claimed by `eventCardPlay.ts`'s `handoffFor`
//    BEFORE any branch/target derivation runs (`branchPlanFor`'s own header says so explicitly) —
//    its plan is `{kind:'handoff', target:'grantedUnitStaging'}`, forever.
//  - Emergency Rerouting's `RelocatesOrGrantsTransports` is a two-model split effect, so its plan is
//    `{kind:'branch'}` — and PRESSING a branch row (`EventCardOptionsRow.tsx`'s `setBranch`) only
//    writes `eventCardComposeStore.branch`/`.model`; it does not change what `eventCardPlayPlan`
//    itself returns (that function reads `legal`/`def` only, never the compose store), so the plan
//    stays `{kind:'branch'}` forever too.
// A route belonging to either design therefore never reaches `eventCardAcceptsRouteClick`/
// `eventCardCommandForRouteClick`, `WIRED_TARGET_KINDS`'s contents notwithstanding. Hence this
// section's own `gainTransportsSession()` — a second, independent resolver for the one case the
// standard board-targeting plan can never express, gated on `eventCardComposeStore.branch` for the
// branch case and on `selectedEventCardPlan()`'s `handoff` shape for the no-branch one, imported
// read-only from `eventCardTargeting.ts` (never edited — see this milestone's own scope note).
//
// **Also therefore: no `WIRED_TARGET_KINDS` edit in this commit.** `'transportMoves'` — the model
// kind `RelocateTransportsChoice`/`relocateTransports` actually projects to (`eventCardTargets.ts`'s
// own switch; `eventCardPlay.ts`'s already-shipped `branchModelKind` confirms it: `gainTransports`→
// `'route'`, `relocateTransports`→`'transportMoves'`) — belongs to M10's "move" branch, in the SAME
// commit as ITS OWN board wiring, per `04-milestones.md` §1's own rule ("each wiring milestone adds
// exactly ONE entry… never earlier"). Adding it here would be earlier, and — as this section's own
// header just established — inert for M9's own gesture either way, since that gesture never reads
// `WIRED_TARGET_KINDS` at all.

import { toResolution, withResolution } from 'sc-console/core'
import type {
  EventCardId,
  PlayEventCard,
  ResolutionBearingCommand,
  ResolutionModel,
  ResolutionSelection,
  ResolveDrawnEventCard,
  RouteId,
} from 'sc-console/core'
import { selectedEventCardPlan } from './eventCardTargeting'
import type { EventCardTarget } from './eventCardTargets'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { grantedTransportGiftModel, grantedTransportOffer } from './grantedUnits'
import type { GrantedTransportOffer } from './grantedUnits'
import { wireEventCardId } from './projection/projectCatalog'

/** Every `GainTransportsChoice` candidate `legal` currently offers for `card`, each paired with the
 *  legal command that carries it, by reference. `'PlayEventCard'` only — the same scope
 *  `commandBridge.ts`'s `grantedUnitOptionIndexesFromLegal` accepts for the unit half of this exact
 *  gesture (a `ResolveDrawnEventCard` immediate-resolution path is a known, pre-existing gap that
 *  gesture already has; this one does not widen it). */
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
 * its bounds are read off (⚠ H10 — never re-derived once a branch chose it), and the real
 * `GainTransportsChoice` candidates `legal` is offering right now. `null` when there is nothing to
 * gain: no card selected, no such offer, or a DIFFERENT branch is active (Emergency Rerouting's
 * "move" branch — M10's `transportMoves`, not this one).
 *
 * Two designs feed `model`, mirroring `EventCardStaging.tsx`'s own two cases:
 *  - Emergency Rerouting: the player already pressed the "gain" branch row
 *    (`EventCardOptionsRow.tsx`'s `setBranch`), so `eventCardComposeStore.model` already IS the
 *    `gainTransports` model — read from there, NEVER recomputed (hazard H10, doc 07 §3 step 4).
 *  - Invasion Preparation: `GainUnitsOrTransports` is a `handoff` plan forever (see this section's
 *    own header), so there is no branch step and `branch` stays `null` — the model is derived
 *    fresh, via `grantedTransportGiftModel` (`grantedUnits.ts`, the SAME `resolutionModelsFor` call
 *    that file's own unit half already makes), gated on the selected card's plan actually BEING
 *    that exact handoff so a card with an unchosen `'branch'` plan (Emergency Rerouting before the
 *    player presses "gain") never shows a tile early.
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
    // A branch WAS chosen: only the "gain" one (`'route'`, `gainTransports`) is this session's —
    // `'transportMoves'` is M10's "move" branch, a different model entirely.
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
 * The board's live hit-test half of the transport-gain gesture. `RouteMarkers.tsx` calls this
 * SAME function for both the highlight (via its own local, this-milestone hook — `liveReact.ts` is
 * outside this milestone's scope, see the "your scope" note) and the drop's `accepts` — the
 * hookup guide §5.2 one-function property, restated for a DRAG instead of a click.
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

/** Matches every picked `route` target against the real `RouteId`s `legal`'s own offered
 *  candidates printed (never constructed — `RouteId` is a plain wire scalar, so "matched, never
 *  constructed" here means every element of `routes` already came out of some candidate's own
 *  `.routes[]`, which `liveAcceptsEventCardTransportDrop` already verified at drop time), and
 *  returns the command `toResolution`/`withResolution` build from it — or `null` when `picked` is
 *  not yet exactly `model.count` targets, or names anything but a `route`. */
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
  // ⚠ H10: `session.model` is the SAME reference the bounds above were read off — never re-derived.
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
 *  - `=== 1` (Emergency Rerouting's gain branch): that one drop IS the whole answer — the matching
 *    offered `legal` candidate is submitted verbatim, `toBe`-identical (07 §3 step 5's single-click
 *    contract). Never touches `eventCardComposeStore.picked` at all.
 *  - `> 1` (Invasion Preparation's two-route case): ADDS `uiRouteId` to the compose session's
 *    `picked` (`eventCardComposeStore.toggle` — the SAME store/field M4's area composer already
 *    accumulates into) and submits NOTHING. A Confirm control (`EventCardStaging.tsx`'s own new
 *    section, reading `confirmEventCardTransportGain` below) submits once
 *    `picked.length === model.count` — "composes then confirms".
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
    // answer, so the drop submits the exact offered `legal` element, verbatim, `toBe`-identical —
    // the SAME single-click contract `handleEventCardRouteClick` uses one gesture over (07 §3 step
    // 5: "for a single-click target the submitted command IS `toBe`-identical to a `legal`
    // element"). No compose step, no `toResolution`/`withResolution` round-trip.
    const offer = session.offered.find((o) => o.routes.includes(routeId))
    if (offer) void submitEventCardOption(offer.command)
    return
  }

  // A multi-route gain (Invasion Preparation): accumulate into the compose session — the SAME
  // store/field M4's area composer already uses. A Confirm control
  // (`EventCardStaging.tsx`'s own new section, `confirmEventCardTransportGain` below) submits once
  // `picked.length === model.count` — "composes then confirms".
  const target: EventCardTarget = { kind: 'route', route: routeId }
  useEventCardComposeStore.getState().toggle(target)
}

/** The Confirm control's click handler (Invasion Preparation's two-route case) —
 *  `EventCardStaging.tsx`'s own new section calls this, never `buildGainTransportsCommand`
 *  directly, so the H10-carried `model` and the real offered candidates never leave this file. */
export function confirmEventCardTransportGain(): void {
  const session = gainTransportsSession()
  if (!session) return
  const command = buildGainTransportsCommand(session, useEventCardComposeStore.getState().picked)
  if (command) void submitEventCardOption(command)
}

/** The staging tile's own read — core-free (`hud/**` may never import `sc-console/core`; this is
 *  the crossing point, mirroring `grantedUnitOffers`'s own role one gesture over). `null` when
 *  there is nothing to gain right now (see `gainTransportsSession`). `pickedCount`/`canConfirm` are
 *  read through the SAME store `submitEventCardTransportDrop`/`confirmEventCardTransportGain`
 *  write, so the tile's own Confirm affordance can never promise a submit those functions would
 *  then refuse. */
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

// ── M10 ── (Iteration 12, "Relocate existing transports" — Emergency Rerouting's OTHER branch:
//    drag an EXISTING transport marker route→route, up to `model.max`, then Confirm; doc
//    `.../iteration12/04-milestones.md` §2 Wave 4/§2.6, `07-implementation-seams.md` §1/§2/§3) ────
//
// Appended AFTER M9's own section above — nothing above this line is touched, including
// `routeMarkerDraggable` far above, which this section only DELEGATES to (`relocateTransportDraggable`,
// defined below) rather than moving.
//
// **Own import line, own section, per this file's append-only convention** — but grepped FIRST
// (hazard: the M4b/M9 duplicate-`useEventCardComposeStore`-import merge fallout, fixed in
// `2fdd16a`): every binding this section needs except one is ALREADY imported somewhere in this
// file, and is reused here verbatim rather than re-imported —
//   `toResolution`/`withResolution`, `EventCardId`/`PlayEventCard`/`ResolutionBearingCommand`/
//   `ResolutionModel`/`ResolutionSelection`/`ResolveDrawnEventCard`/`RouteId` — M9's own
//   `sc-console/core` import block, directly above this section;
//   `EventCardTarget` — M9's own `./eventCardTargets` import, directly above this section;
//   `useEventCardPlayStore` — M9's own `./hud/eventCardPlayStore` import, directly above this
//   section;
//   `wireEventCardId` — M9's own `./projection/projectCatalog` import, directly above this section;
//   `useEventCardComposeStore` — imported once, in M3's own section far above (`activeEventCard
//   Targets`'s neighbourhood);
//   `idKey` — imported once, in the combat section far above;
//   `Command` — this file's OWN top-of-file import;
//   `useLiveStore`, `liveModeActive`, `submitEventCardOption` — plain bindings this file already
//   defines/imports at module scope.
// `TransportId` is the ONE new binding this section needs.
//
// **Why this is a SEPARATE, INDEPENDENT session from `gainTransportsSession()` just above, rather
// than a shared one:** the two are gated on DIFFERENT `eventCardComposeStore.branch` values
// (`'route'` vs. `'transportMoves'`) and speak DIFFERENT model/selection kinds
// (`gainTransports`/`GainTransportsChoice` vs. `relocateTransports`/`RelocateTransportsChoice`);
// conflating them risks exactly the H10 mismatch `toResolution` throws on. Emergency Rerouting is
// the ONLY design with `RelocatesOrGrantsTransports`, and `resolutionModelsFor` ALWAYS returns two
// models for it (`eventCardPlay.ts`'s `branchPlanFor`/`SPLIT_EFFECT_KINDS`), so — unlike
// `gainTransportsSession`'s Invasion Preparation case — there is no non-branch path here:
// `relocateTransportsSession()` below is gated on `compose.branch === 'transportMoves'` alone.
//
// **Why every drop COMPOSES and never auto-submits, unlike M9's `count === 1` shortcut:** M9's
// `gainTransports.count` is a FIXED number the server printed (one drop can BE the whole answer
// when `count === 1`). `relocateTransports.max` is an UPPER BOUND on however many of the player's
// OWN transports move — there is no "this drop is necessarily the whole answer" case, so this
// section always accumulates into `eventCardComposeStore.picked` and requires an explicit Confirm
// (`04-milestones.md` §2 Wave 4's own M10 row: "…, Confirm"), regardless of `model.max`.
//
// **On the missing Confirm BUTTON:** this milestone's own file-ownership row
// (`04-milestones.md` §2 Wave 4) lists `RouteMarkers.tsx`/`liveGestures.ts`/
// `eventCardComposeStore.ts` — no HUD component. `confirmEventCardTransportRelocate` below is
// exported, exactly like `confirmEventCardTransportGain` one section up, for a board/HUD affordance
// to call; wiring an actual button is `EventCardOptionsRow.tsx`/`EventCardStaging.tsx` territory,
// both explicitly OUT of this milestone's scope. This milestone's own tests exercise the exported
// function directly, the same way `liveGestures.eventCardTransportGain.test.ts` already tests
// `confirmEventCardTransportGain` without going through a rendered button.
import type { TransportId } from 'sc-console/core'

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
 * `ResolutionModel` its bounds are read off (⚠ H10 — read from `eventCardComposeStore.model`,
 * NEVER re-derived — the player already pressed the "move" branch row,
 * `EventCardOptionsRow.tsx`'s `setBranch`, which is what put it there), and the real
 * `RelocateTransportsChoice` candidates `legal` is offering right now. `null` when there is
 * nothing to relocate: no card selected, the "move" branch was never chosen (or a DIFFERENT one
 * was — M9's "gain" branch, `'route'`, is a different model entirely), or the server has withdrawn
 * every candidate.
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

/** Every real `{transport, route}` pairing the offered candidates actually printed, flattened
 *  across every candidate (hazard H11 — driven from the candidates, never from
 *  `model.transports.items`/`model.routes.items`, which are both CAPPED and, being separate lists,
 *  lose the pairing entirely). Mirrors `eventCardPlay.ts`'s `matchDepleteAreasSelection`'s own
 *  flattened-pool technique, one gesture over: a pick is accepted if it names a pairing SOME
 *  candidate actually offered, not necessarily one single candidate's whole combination — the same
 *  "non-exhaustive sample projected to membership" reading this repo already gives
 *  `depleteAreasChoices`. */
function relocateMovePool(
  session: RelocateTransportsSession,
): readonly { transport: TransportId; route: RouteId }[] {
  const pool: { transport: TransportId; route: RouteId }[] = []
  for (const o of session.offered) pool.push(...o.moves)
  return pool
}

/** Whether `transportKey` (an `idKey`'d `TransportId`) already has a move accumulated in `picked`
 *  — a transport may be relocated at most ONCE per session. Unlike `route`'s repeat-drop TOGGLE
 *  refusal one section up (a route can legitimately receive more than one transport), refusing a
 *  second pick outright is correct here: the SAME transport moving to two different routes at once
 *  is not a real answer. */
function relocateAlreadyPicked(picked: readonly EventCardTarget[], transportKey: string): boolean {
  return picked.some(
    (t) => t.kind === 'transportMoves' && t.moves.some((m) => idKey(m.transport) === transportKey),
  )
}

/**
 * The drag-START half of the relocate gesture — `routeMarkerDraggable`'s live-mode delegate
 * (defined far above; that function's own doc comment covers the mock-mode/undefined-marker
 * cases this one never sees). A marker is draggable iff its transport appears in the active
 * session's move pool and has not already been picked, and the session is not already at
 * `model.max` picks.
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
 * `liveAcceptsEventCardTransportDrop`, one branch over. `RouteMarkers.tsx` calls this SAME
 * function for both the drop's `accepts` (the dragged marker's own id) and the in-flight
 * highlight (the SAME id, read off the active `uiStore.drag` state) — the hookup guide §5.2
 * one-function property, restated for a drag-in-progress rather than a hover.
 *
 * Refuses once the session already has `model.max` picks, a transport already picked once, or a
 * pairing no offered candidate actually printed.
 */
/**
 * Whether an active `relocateTransports` session exists RIGHT NOW — the coarse presence check
 * `RouteMarkers.tsx`'s `RouteDropTarget` uses to decide whether a `routeMarker` payload should be
 * routed through this milestone's own per-pairing gating at all, vs. falling through to the pre-M10
 * fallback unconditional accept (`return p.kind === 'routeMarker'`) — the SAME fallback
 * `RouteMarkers.eventCardTransportGain.test.tsx`'s own "disjoint by kind" case pins, against a
 * DIFFERENT (gain) session, as unaffected by this milestone. In real play a `routeMarker` drag can
 * only ever be mid-flight in live mode because `routeMarkerDraggable` already gated its START on
 * this SAME session existing — so this answers `false` here only for a synthetic/defensive call
 * that never went through a real drag-start, never during one.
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

/**
 * The drop half: ADDS `{transport, route}` to the compose session's `picked` (via
 * `eventCardComposeStore.toggle` — the SAME store/field M4's area composer and M9's multi-route
 * gain both already accumulate into) — NEVER submits. See this section's header for why a
 * relocate always composes, regardless of `model.max`.
 */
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

/** Builds the composed command, or `null` when `picked` is out of `[1, model.max]` or names
 *  anything this session cannot compose — the `relocateTransports` sibling of
 *  `buildGainTransportsCommand`. `min` is `1`: unlike `depleteAreas`, the `relocateTransports`
 *  model carries no `optional` flag (`resolutionEditor.ts`'s own model union has none for this
 *  kind), so "move nothing" is not a distinct answer this composer offers — Cancel
 *  (`EventCardOptionsRow.tsx`'s existing `CancelTargetingRow`) is the way out of the branch
 *  instead. */
function buildRelocateTransportsCommand(
  session: RelocateTransportsSession,
  picked: readonly EventCardTarget[],
): Command | null {
  if (picked.length < 1 || picked.length > session.model.max) return null
  const selection = matchRelocateTransportsSelection(session, picked)
  if (!selection) return null
  // ⚠ H10: `session.model` is the SAME reference the bounds above were read off — never re-derived.
  const resolution = toResolution(session.model, selection)
  const carrier = session.offered[0]?.command
  if (!carrier) return null
  return withResolution(
    carrier as unknown as PlayEventCard | ResolveDrawnEventCard,
    session.card,
    resolution,
  ) as unknown as Command
}

/** The Confirm control's click handler — the `relocateTransports` sibling of
 *  `confirmEventCardTransportGain`, one branch over. See this section's header for why there is no
 *  rendered button calling this yet in this milestone's own scope. */
export function confirmEventCardTransportRelocate(): void {
  const session = relocateTransportsSession()
  if (!session) return
  const command = buildRelocateTransportsCommand(
    session,
    useEventCardComposeStore.getState().picked,
  )
  if (command) void submitEventCardOption(command)
}

/** A small read for a future Confirm affordance and for this milestone's own tests: how many moves
 *  are picked, against `model.max`, and whether Confirm would actually submit right now. `null`
 *  when there is no active session (mirrors `eventCardTransportGainInfo`'s own gate, one section
 *  up). */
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

// ── M11 ── (Iteration 12, **Navigation Error**: click one z-axis route END, then another, then
//    Confirm; doc `.../iteration12/04-milestones.md` §2 Wave 5/§2.6,
//    `07-implementation-seams.md` §1/§2/§3) ─────────────────────────────────────────────────────
//
// Appended AFTER M10's own section above — nothing above this line is touched.
//
// **Imports GREPPED FIRST**, per the merge trap this iteration already hit once (two milestones
// each adding the same import in their own headed section, merged without conflict into a
// redeclaration that broke 51 test files, fixed in `2fdd16a`). Every binding this section needs
// except one already exists in this file and is reused verbatim rather than re-imported:
//   `useEventCardComposeStore` — M2's own `./hud/eventCardComposeStore` import (this file, in the
//   area-targeting section far above);
//   `liveModeActive` — a plain function this file defines at module scope.
// `eventCardRouteEndTargetForClick` is the ONE new binding, and it is deliberately imported on its
// own line rather than folded into M2's/M3's/M9's existing `./eventCardTargeting` import lines —
// appending is what keeps two parallel milestones' edits from colliding inside one line.
//
// **Why this one DOES ride on `activeEventCardTargets()`/`WIRED_TARGET_KINDS`**, unlike M9's and
// M10's sections above (whose own headers explain at length why they bypass it): Navigation Error
// is a single-model bucket-C design, so it is neither a `handoff` (no `handoffFor` row) nor a
// `branch` (`resolutionModelsFor` returns exactly one model). `eventCardPlay.ts`'s own `// ── M11 ──`
// section turns it into a real `{kind:'target', targetKind:'routeEnd', compose:{min:2,max:2}}` plan
// — which is also what makes the tray auto-hide fire (`eventCardPlanWantsTheBoard`) and what lets
// the shipped `ConfirmComposeRow` submit it with no edit to `EventCardOptionsRow.tsx` at all.
// So `'routeEnd'` joining `WIRED_TARGET_KINDS` in this same commit is LOAD-BEARING here, not
// documentation: remove it and this whole gesture goes dark.

import { eventCardRouteEndTargetForClick } from './eventCardTargeting'

/**
 * The board's live hit-test half of the route-END pick — the click sibling of
 * `liveAcceptsEventCardTransportDrop`/`liveAcceptsRelocateTransportDrop` two sections up.
 * `RouteMarkers.tsx` calls this SAME predicate for the ring highlight (through its own local,
 * this-milestone hook — `liveReact.ts` is outside this milestone's scope, exactly as it was for
 * M9/M10) that `handleEventCardRouteEndClick` below re-reads to accept the click, so the two can
 * never disagree (hookup guide §5.2). Exported through THIS module rather than importing
 * `eventCardTargeting` into `scene/**` directly, per `07-implementation-seams.md` §6's own row:
 * *"scene handlers | `liveGestures` exports only"*.
 */
export function liveAcceptsEventCardRouteEndClick(uiSnapId: string): boolean {
  if (!liveModeActive()) return false
  return eventCardRouteEndTargetForClick(uiSnapId) !== null
}

/**
 * The map click half of z-axis route-END targeting. Mirrors `handleEventCardRouteClick`'s own
 * boolean "did I consume this click" convention (this file, far above) — `RouteMarkers.tsx`'s
 * snappoint click chain uses that same convention to decide when to `stopPropagation` (hazard
 * H4/H-N1), and a click this function declines (`false`) leaves every other gesture on that
 * snappoint exactly as it was.
 *
 * **Always composes, never submits.** A swap needs BOTH ends, so no single click can be the whole
 * answer — the pick is toggled into `eventCardComposeStore.picked` (the SAME store/field M4's area
 * composer, M9's multi-route gain and M10's relocate all accumulate into; an unordered set is
 * exactly the right shape here, see `eventCardTargeting.ts`'s own M11 header) and the shipped
 * `ConfirmComposeRow` submits once two are picked.
 *
 * `eventCardRouteEndTargetForClick` is the SAME function `RouteMarkers.tsx`'s highlight hook reads
 * through, so the ends that light up and the ends that accept a click are one set (hookup guide
 * §5.2), including the NARROWED set after the first pick. There is no `max` check here of the kind
 * `handleEventCardAreaClick` needs: at two picks that function already returns only the two picked
 * ends, so the only click it still accepts is an un-pick.
 */
export function handleEventCardRouteEndClick(uiSnapId: string): boolean {
  if (!liveAcceptsEventCardRouteEndClick(uiSnapId)) return false
  const target = eventCardRouteEndTargetForClick(uiSnapId)
  if (target === null) return false
  useEventCardComposeStore.getState().toggle(target)
  return true
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// Hand-limit discard (Regrouping Step 9, `RuleId.REGR_BG_180`) — its own APPEND-ONLY section, per
// this file's standing rule. Own imports immediately below; nothing above this line is touched.
//
// The gesture, end to end:
//   click a hand card    -> `hud/bottom/CardHand.tsx` -> `toggleHandDiscardPick` below
//   the Commands-bar row -> `live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow`
//   press it             -> `submitHandDiscard()` below
// The pure half — is a discard owed, how many, does the selection add up — is `./handDiscard.ts`;
// read its header first. Nothing in this section decides any of that.
// ══════════════════════════════════════════════════════════════════════════════════════════════

import { cardId } from '../engine/types'
import { handDiscardState } from './handDiscard'
import type { HandDiscardState } from './handDiscard'
import { useHandDiscardStore } from './hud/handDiscardStore'

/** One shared empty set for the inactive path, so the mock-mode read allocates nothing per call —
 *  this sits on the hand's click path, which runs on every card click in BOTH modes. */
const EMPTY_DISCARD_SELECTION: ReadonlySet<number> = new Set<number>()

/**
 * The whole Step-9 picture for the current seat, right now — the plain, `getState`-based read that
 * both `liveReact.ts`'s hooks and `submitHandDiscard` below go through, so a submit can never
 * resolve against a different snapshot than the button that triggered it was rendered from.
 *
 * Gated on `liveModeActive()` at the entry point (hookup guide §3.4), never inside `gameStore`: in
 * mock mode this answers `active: false` and the hand's click handler falls through to its
 * pre-existing enlarge behaviour, byte for byte.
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
 * **Deliberately NOT `submitAndReport`.** `DiscardCombatCards` carries `editable: ['cardSet']`, and
 * `submitAndReport` routes any editable-aspect command to `openConfirmFor`, i.e. into the console's
 * `CardSetEditor` — which would mean the player picks his cards on the board and is then asked to
 * pick them again in a panel. That is the same bypass, for the same reason, that
 * `submitStrategyChoice` (`UseSpecializedStrategy`) and `submitStartingForces`
 * (`PlaceStartingForces`) already document: the BOARD is the editor here, so there is nothing left
 * to edit. Read either of those two doc comments before widening this one — the bypass is
 * deliberately per-command, never a general "editable commands may skip the confirm" rule.
 *
 * A `null` `command` is belt-and-braces: the row is disabled in exactly that case. On `{kind:'ok'}`
 * the selection is cleared (the cards are gone; keeping them picked would immediately re-arm the
 * button against a hand that no longer contains them). On rejection or transport error the
 * selection is deliberately LEFT INTACT — `submitStartingForces`'s own rule, and for its reason:
 * the player's picks are the only thing they'd lose, and the toast already says what happened.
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
 * Returns whether the click was CONSUMED, mirroring `handleEventCardRouteClick`'s own boolean
 * convention (this file, above): `false` means "no discard is owed, this click is not mine", and
 * `CardHand.tsx` then does exactly what it did before this section existed (open the prominent
 * display). Re-checks `active` itself rather than trusting the caller — the same defensive shape
 * `commitSetupUnitDrop`/`submitLiftBaseDrop` use — so a stale render can never bank a pick into a
 * step that has already closed.
 */
export function toggleHandDiscardPick(id: number): boolean {
  const { active, hand } = liveHandDiscardState()
  if (!active) return false
  // Not in the viewer's own hand ⇒ not pickable, however this handler was reached.
  if (!hand.includes(id)) return false
  useHandDiscardStore.getState().toggle(cardId(id))
  return true
}

/**
 * Drop every pick — the step closing, from `CardHand.tsx`'s own effect.
 *
 * Exported from HERE rather than letting the hand import `hud/handDiscardStore` directly so
 * `hud/**`'s live surface stays the two canonical modules the import-arrow rules name
 * (`liveGestures`/`liveReact`), and so the store keeps exactly one non-test writer per operation.
 * A no-op on an already-empty selection (the store guards its own identity), so the hand may call
 * it unconditionally on every inactive frame.
 */
export function clearHandDiscardPicks(): void {
  useHandDiscardStore.getState().clear()
}

// ── Combat step 2: the card-bearing start-of-battle abilities ─────────────────────────────────
//
// APPEND-ONLY section, per this file's standing rule. Own header, own import block immediately
// below; nothing above this line is touched.
//
// **What this adds is one presence check and one verbatim submit** — the same two operations the
// S.3 Pass section above already contributes, for the four commands that share step 2 with it.
// Nothing here derives legality, an actor, a payment or a quantity: the tile list is a pure
// function of `legal` (`live/startOfBattleAbilities.ts`) and Confirm submits the object that came
// off the wire.
//
// **The three gates, and why each is here rather than in the pure module.** `liveModeActive()`
// (mock's viewport is client-local and has no server offers); `isSpectator` (a spectator gets no
// affordance at all, never a disabled one — `CombatCommands.tsx`'s standing rule for every battle
// command, applied at the source so the tiles and the buttons can never disagree about it); and
// nothing else. In particular there is **no step check**: an offer exists exactly when `legal`
// holds the command, which at step 2 is the only time the engine ever offers one
// (`LegalCommandGenerator`'s four generators all gate on `openAwaitedBattleFrame(...,
// START_OF_BATTLE_ABILITIES)`). Re-asking that question here would be this repo re-deriving a rule
// the server already answered — the exact thing `useGrantedUnitOffers`'s header forbids one phase
// over.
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

/** Stable empty result — a fresh `[]` per call would allocate on every mock-mode render, and this
 *  is read from a hook that runs on every combat re-render (H3's discipline, applied to a value). */
const NO_ABILITY_OFFERS: readonly StartOfBattleOffer[] = []

/**
 * Every start-of-battle ability the server is offering this seat right now, one entry per tile.
 *
 * `[]` in mock mode, with no `legal`, for a spectator, and — indistinguishably, decision D1 — when
 * it is simply the other side's turn or step 2 is over. The surface renders nothing in all of them,
 * which is the right answer in all of them.
 */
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
 * The selection is re-resolved against the CURRENT `legal` at click time rather than trusting the
 * key the render captured — the same defensive shape `toggleHandDiscardPick`/`commitSetupUnitDrop`
 * use. A key that no longer names an offer degrades **silently** (no toast), matching every other
 * gate-pre-checked gesture in this file: the button only renders while the offer exists, so a miss
 * here means a reseed landed between render and click, which is not something to shout about.
 *
 * ⚠ `UseStartOfBattleAbility` declares `editable: ['payment']`, so `matchStartOfBattleAbilities`
 * honestly reports `needsConfirm`. It is deliberately NOT routed through the console's confirm
 * editor — same documented reason `submitBuildPlacement`/`matchPurchaseTechnology` give: the
 * surface that asked the question is this viewport, and the payment being submitted is the
 * server's own pre-filled one, untouched.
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
// Special Research order — the purchased card picked face up (sc-boardgame/ui-browser#90). Own
// APPEND-ONLY section; the pure selection is `./specialResearch.ts`.
// ══════════════════════════════════════════════════════════════════════════════════════════════

import { specialResearchChoice, specialResearchConfirmCommand } from './specialResearch'
import type { SpecialResearchChoice } from './specialResearch'
import { useSpecialResearchPickStore } from './hud/specialResearchPickStore'

/** The SPECIAL_CAPABILITY card pick `legal` offers right now, or `null` (mock mode included). */
export function liveSpecialResearchChoice(): SpecialResearchChoice | null {
  if (!liveModeActive()) return null
  return specialResearchChoice(useLiveStore.getState().legal ?? [])
}

/** A card click on the picker: picks it, or un-picks it. Ignores a card no longer offered. */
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

// ── In-play card panels: units held on Leadership cards ────────────────────────────────────────
//
// APPEND-ONLY section. The board side of `commandBridge.ts`'s matching section of the same name:
// a held-units tile in a player's in-play panel (`hud/inplay/HeldUnitsTile.tsx`) dragged onto a
// planet area, and a build-cart unit released onto a Leadership card in the viewer's own panel.
//
// Both submits skip `submitAndReport`'s console-confirm branch, for the reason
// `submitBuildPlacement`'s header gives for its own: the drop IS the composition. A held-units
// drop carries no payment and the engine already chose the unit set (the card's whole stack), and
// an onto-card build is composed from the staged workers exactly like an onto-area one.
import {
  heldUnitIdsOnCard,
  heldUnitsMovableFromCard,
  leadershipCardKeysAcceptingBuild,
  matchBuildUnitOntoLeadershipCard,
  matchHeldUnitsDrop,
} from './commandBridge'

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
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "these units can't move from the card to there right now",
    }
    reportOutcome(outcome)
    return outcome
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
): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal, index } = useLiveStore.getState()
  if (!session || !legal || !index) return { kind: 'error', message: 'not connected' }

  const { candidates } = matchBuildUnitOntoLeadershipCard(legal, { unitDefId, cardKey })
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "can't build this onto that card right now — no legal build order accepts it",
    }
    reportOutcome(outcome)
    return outcome
  }
  const cards = useGameStore.getState().localPlayer.resourceCards
  const selection = selectConstructionPayment(candidates, staged, cards, cost, index)
  if (selection.chosen === undefined) {
    return chooseConstruction(session, candidates, staged, cost, index, 'build')
  }
  const chosen = selection.chosen
  if (chosen['@type'] !== 'BuildUnitOntoLeadershipCard')
    return { kind: 'error', message: 'unexpected candidate' }
  const composition = selection.composition
  if (composition.kind === 'insufficient') {
    const { needed, available } = composition
    const outcome: SubmitOutcome = {
      kind: 'error',
      message:
        `not enough staged workers to pay for this build — needs ${needed.crystal} minerals/` +
        `${needed.gas} gas, ${available.crystal} minerals/${available.gas} gas staged`,
    }
    reportOutcome(outcome)
    return outcome
  }
  const outcome = await submitDirect(session, withPayment(chosen, composition.wire))
  const reported: SubmitOutcome =
    outcome.kind === 'ok' ? { ...outcome, spent: composition.spent } : outcome
  reportOutcome(reported)
  return reported
}

// ── Heroes: the hero staging tile ──────────────────────────────────────────────────────────────
//
// APPEND-ONLY section. The board side of `commandBridge.ts`'s "Heroes" section: the hero tile in
// `hud/hero/HeroStaging.tsx` dragged onto a planet area submits the one legal `PlaceHero`/
// `RespawnHero` there (or opens the chooser when the engine offers a choice of unit to destroy
// for the figure, `HERO-BW-050`). Like a held-units drop, the drop IS the composition, so no
// console-confirm step.
import { matchDeclineHeroRespawn, matchHeroDrop } from './commandBridge'

/** Hot-path predicate behind `AreaMarkers`' `accepts` (and the area highlight) for a `'hero'`
 *  payload. A presence check over the cached legal set and nothing else. */
export function liveAcceptsHeroDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchHeroDrop(legal, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

/** `AreaMarkers`' `onDrop` body for a `'hero'` payload. */
export async function submitHeroDrop(toUiPlanetId: string, toAreaIndex: number): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchHeroDrop(legal, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = { kind: 'error', message: "the hero can't be placed there" }
    reportOutcome(outcome)
    return outcome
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

// ── Brood War installation tokens: `PlaceInstallation` (sc-boardgame/ui-browser#100) ───────────
//
// APPEND-ONLY section. The board side of `commandBridge.ts`'s section of the same name: the
// installation token the viewer owes (`hud/installation/InstallationStaging.tsx`) dragged onto a
// planet area, or — the touch-friendly twin — a highlighted area simply TAPPED while the placement
// is owed. Both end in the same one-candidate submit. Like the held-units drop above, the submit
// skips `submitAndReport`'s console-confirm branch: `PlaceInstallation` has no editable aspect, and
// the area IS the whole answer.
import { installationFallbackName, installationPlacementOffer, matchPlaceInstallation } from './commandBridge'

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
  return { installation: type, name: printed ?? (type ? installationFallbackName(type) : 'Installation') }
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
export async function submitInstallationDrop(toUiPlanetId: string, toAreaIndex: number): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchPlaceInstallation(legal, { toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = {
      kind: 'error',
      message: "the installation can't go there — pick a highlighted area (friendly, no base, not a flying area)",
    }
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

/**
 * Tap-to-place: a click on an area while an installation placement is owed AND this area is one the
 * engine offers submits it, with no drag at all — the iPhone-friendly path, and the "area click,
 * exactly like PlaceBase" `commandsArea.ts` always said this command would get. Returns whether it
 * consumed the click (the convention `handleSetupAreaClick` set), so an area that is not on offer
 * falls through to the other click handlers untouched.
 */
export function handleInstallationAreaClick(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveModeActive()) return false
  if (!liveAcceptsInstallationDrop(toUiPlanetId, toAreaIndex)) return false
  void submitInstallationDrop(toUiPlanetId, toAreaIndex)
  return true
}

// ── Brood War owed board tokens: Tactical Mastery's conquest-point tokens ───────────────────────
//
// APPEND-ONLY section. The board side of `commandBridge.ts`'s section of the same name, built
// exactly like the installation section above: an owed token (`hud/staging/OwedTokenStaging.tsx`)
// dragged onto a planet area, or a highlighted area simply TAPPED while the debt stands. Both end in
// the one submit for that area (the shared helper below also opens the chooser should an area ever
// carry several candidates, rather than guessing).
import { conquestPointTokenOffer, matchPlaceConquestPointToken } from './commandBridge'
import type { LeadershipCardLookup } from './commandBridge'

function leadershipLookup(): LeadershipCardLookup | null {
  return (getLiveSession()?.catalog as LeadershipCardLookup | undefined) ?? null
}

/** The shared drop/tap submit for an area-matched owed placement: 0 candidates → a toast naming
 *  `missMessage`, 1 → submitted directly, more → the chooser. */
async function submitAreaPlacement(
  matcher: (legal: readonly Command[], gesture: { toUiPlanetId: string; toAreaIndex: number }) => { candidates: Command[] },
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

export function liveAcceptsConquestPointTokenDrop(toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal } = useLiveStore.getState()
  if (!legal) return false
  return matchPlaceConquestPointToken(legal, { toUiPlanetId, toAreaIndex }).candidates.length > 0
}

export function submitConquestPointTokenDrop(toUiPlanetId: string, toAreaIndex: number): Promise<SubmitOutcome> {
  return submitAreaPlacement(
    matchPlaceConquestPointToken,
    toUiPlanetId,
    toAreaIndex,
    "the conquest-point token can't go there — pick a highlighted area (one that provides no conquest points yet)",
  )
}

/** Tap-to-place, `handleInstallationAreaClick`'s twin: consumes the click only on an offered area. */
export function handleConquestPointTokenAreaClick(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveModeActive()) return false
  if (!liveAcceptsConquestPointTokenDrop(toUiPlanetId, toAreaIndex)) return false
  void submitConquestPointTokenDrop(toUiPlanetId, toAreaIndex)
  return true
}

// ── Brood War: the Defend order & guard tokens (BW6) ─────────────────────────────────────────
//
// APPEND-ONLY section — the board side of `commandBridge.ts`'s section of the same name. Three
// gestures, all selecting a server-offered command verbatim:
//  - a planet click's "Defend order" row (`handlePlanetClick` above) picks the planet
//    (`defendPlanetStore`), then the Defend token (`hud/staging/DefendOrderStaging.tsx`) dragged
//    onto, or a tap on, one of that planet's lit areas → `UseDefendOrder`;
//  - a unit dragged into the defended area → `MoveUnitForDefend`/`TransportUnitForDefend` (the
//    `UNIT_DROP_MATCHERS` entry above);
//  - the panel's "Done" button, or automatically once no unit can move in → `PassDefendMoveUnits`,
//    which puts the guard token on the defended area (the command names no area).
import {
  defendInProgress,
  matchDefendUnitDrop,
  matchPassDefendMoveUnits,
  isOpenDefendArea,
  matchUseDefendOrder,
  matchUseDefendOrderOnPlanet,
} from './commandBridge'
import type { DefendInProgress } from './commandBridge'
import { defendOfferedOn, useDefendPlanetStore } from './defendPlanetStore'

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

export async function submitDefendOrderDrop(toUiPlanetId: string, toAreaIndex: number): Promise<SubmitOutcome> {
  if (liveDefendOrderPlanet() !== toUiPlanetId) {
    const outcome: SubmitOutcome = { kind: 'error', message: 'drop the Defend token on one of the highlighted areas' }
    reportOutcome(outcome)
    return outcome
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
  const offer = matchUseDefendOrderOnPlanet(useLiveStore.getState().legal ?? [], { uiPlanetId }).candidates[0] as
    | { planet: string }
    | undefined
  if (!offer) return uiPlanetId
  const catalog = getLiveSession()?.catalog
  return catalog ? catalog.planetName(offer.planet) : offer.planet
}

/** The Defend token tile's Cancel: back to choosing an order. */
export function cancelDefendOrderPick(): void {
  useDefendPlanetStore.getState().clear()
}

/** The viewer's open Defend order, live — the guard-token panel's gate and text. */
export interface LiveDefendInProgress extends DefendInProgress {
  /** The defended planet's printed name (the engine id when no catalog is loaded). */
  planetName: string
}

export function liveDefendInProgress(): LiveDefendInProgress | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  const progress = defendInProgress(legal, wireView)
  if (!progress) return null
  const catalog = getLiveSession()?.catalog
  return { ...progress, planetName: catalog ? catalog.planetName(progress.planet) : progress.planet }
}

/** Whether this is the viewer's own open Defend order's area (lit while the order is open). */
export function liveIsDefendedArea(toUiPlanetId: string, toAreaIndex: number): boolean {
  if (!liveDefendInProgress()) return false
  return isOpenDefendArea(useLiveStore.getState().wireView, { toUiPlanetId, toAreaIndex })
}

let autoFinishedFor: readonly Command[] | null = null

/** Once no unit can move into the defended area, there is nothing left to choose: submit
 *  `PassDefendMoveUnits` by itself, at most once per legal set (a re-render or a strict-mode double
 *  effect must not submit twice). Returns whether it submitted. */
export function autoFinishDefendOrder(): boolean {
  const progress = liveDefendInProgress()
  if (!progress || progress.canMoveMore) return false
  const { legal } = useLiveStore.getState()
  if (autoFinishedFor === legal) return false
  autoFinishedFor = legal
  void submitPassDefendMoveUnits()
  return true
}

/** The panel's "Done" button, and its automatic finish once no unit can move in: places the guard
 *  token on the defended area and ends the order (`PassDefendMoveUnits`). */
export async function submitPassDefendMoveUnits(): Promise<SubmitOutcome> {
  const session = getLiveSession()
  const { legal } = useLiveStore.getState()
  if (!session || !legal) return { kind: 'error', message: 'not connected' }
  const { candidates } = matchPassDefendMoveUnits(legal)
  if (candidates.length === 0) {
    const outcome: SubmitOutcome = { kind: 'error', message: 'no Defend order is open' }
    reportOutcome(outcome)
    return outcome
  }
  const outcome = await submitDirect(session, candidates[0]!)
  reportOutcome(outcome)
  return outcome
}
