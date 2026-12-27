/**
 * commandBridge — the gesture→command bridge.
 *
 * The matchers turn a map gesture (a unit-group drop, a planet click, an order-stack click, a
 * Setup area click) into the set of legal wire `Command`s that gesture could mean, by
 * STRUCTURALLY selecting from the server-offered legal set — never by constructing field values
 * the server didn't offer, and never by evaluating a rule.
 */
import { isRepeatSubmit, trackSubmit } from './submitGuard'
import {
  ApiVersionError,
  AuthError,
  BadRequestError,
  COMMAND_SPECS,
  findFrame,
  ForbiddenError,
  HttpStatusError,
  idKey,
  resolvedCardsOf,
  ServerUnreachableError,
  topFrame,
  withResolution,
} from 'sc-console/core'
import type {
  AssignSupport,
  BaseId,
  BuildBase,
  BuildTransport,
  BuildUnit,
  BuildUnitOntoLeadershipCard,
  BuildWorkers,
  CardId,
  ChooseEndOfDestroyUnitsCasualty,
  ChooseFaction,
  ChooseLeadershipCard,
  ChoosePsiDisruptorPlanet,
  ChooseSkirmishTarget,
  ChooseSplashCasualty,
  CombatCardSlot,
  Command,
  CommandType,
  ConfirmArrangement,
  ConfirmCardPlacement,
  ConfirmSupport,
  DeclineBasePlacement,
  DeclineCloakWithdrawal,
  DeclineHeroRespawn,
  DeclineStrategyChoice,
  DefendFrame,
  DestroyBase,
  DestroyTransport,
  DestroyUnit,
  EventCardId,
  EventCardResolution,
  ExecuteOrder,
  LabelCtx,
  LeadershipCardId,
  LiftBase,
  ModuleType,
  MoveUnit,
  MoveUnitForDefend,
  MoveUnitsFromLeadershipCard,
  PairSkirmish,
  PassBuildStep,
  PassDefendMoveUnits,
  PassResearchStep,
  PassStartOfBattleAbilities,
  PaymentWire,
  PlaceBase,
  PlaceConquestPointToken,
  PlaceHero,
  PlaceInstallation,
  PlaceOrder,
  PlacePlanet,
  PlaceReinforcementCard,
  PlaceStandardCard,
  PlaceStartingForces,
  PlaceZAxisRoute,
  PlayerView as WirePlayerView,
  PlayEventCard,
  PurchaseBuildingOrModule,
  PurchaseTechnology,
  Race,
  Rejection,
  ResolutionBearingCommand,
  ResolveDrawnEventCard,
  ResolveSkirmish,
  RespawnHero,
  Retreat,
  RetreatFromPsiDisruptor,
  RevealOrder,
  RouteId,
  Side,
  SubmitResult,
  TakeEventCardOption,
  TransportId,
  TransportUnit,
  TransportUnitForDefend,
  UnassignSupport,
  UnitId,
  UnpairSkirmish,
  UnplaceCombatCard,
  Upgrade,
  UseConclaveFleetReaction,
  UseDefendOrder,
  UseIndustrialStrategy,
  UseRecall,
  WithdrawCloakedUnit,
} from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { engineToUiPlanetId, uiToEnginePlanetId } from './projection/planetIdMap'
import { uiEventCardId } from './projection/projectCatalog'
import { leadershipCardKey } from '../engine/types'
import type { Direction } from '../engine/types'
import { SIDE_TO_DIR } from './projection/galaxyLayout'
import type { CombatBattleStep } from '../state/combatTypes'
import { COMMANDS_AREA_TIERS, EXCLUDED_COMMAND_TYPES } from './commandsArea'
import { startOfBattleOffersFromLegal } from './startOfBattleAbilities'

/** The result of a gesture→command match. */
export interface GestureMatch {
  /** All legal commands this gesture could mean (0 = inert, 1 = direct submit, >1 = chooser). */
  candidates: Command[]
  /**
   * True when at least one candidate's command type carries `editable` aspects (payment /
   * cardSet / …) per `COMMAND_SPECS` — meaning it must route through the console confirm/editor
   * flow rather than a direct submit.
   */
  needsConfirm: boolean
}

/** True when a command type declares any `editable` aspect in `COMMAND_SPECS`. */
export function commandTypeNeedsConfirm(type: CommandType): boolean {
  const spec = COMMAND_SPECS[type]
  return !!spec && Array.isArray(spec.editable) && spec.editable.length > 0
}

function match(candidates: Command[]): GestureMatch {
  return { candidates, needsConfirm: candidates.some((c) => commandTypeNeedsConfirm(c['@type'])) }
}

/**
 * Recover the ui planet a unit-group id sits on from `ug-<uiPlanet>-a<areaIndex>-<controller>`
 * (the id format `projectView` emits). Rather than parse the delimiter-ambiguous id, match it
 * against the known ui planet ids — robust regardless of what a controller/player id contains.
 */
export function sourceUiPlanetOf(index: ProjectionIndex, groupId: string): string | undefined {
  for (const uiId of index.planetIdMap.uiIds) {
    if (groupId.startsWith(`ug-${uiId}-a`)) return uiId
  }
  return undefined
}

/**
 * The ONE unit a `(groupId, memberIndex)` drag names, when it can be resolved —
 * `index.unitsByGroup.get(groupId)![memberIndex]`. Exported because the shared unit-drop
 * resolver (`liveGestures.submitUnitDrop`) resolves it ONCE and hands the same value to every
 * matcher, so two matchers can never disagree about which unit was picked up.
 */
export function draggedUnitOf(
  index: ProjectionIndex,
  groupId: string,
  memberIndex: number | undefined,
): UnitId | undefined {
  if (memberIndex === undefined) return undefined
  return index.unitsByGroup.get(groupId)?.[memberIndex]
}

/**
 * Whether the wire route `routeId` has `uiPlanetId` as one of its two endpoints.
 *
 * A NormalRoute's ui id (`route-<a>-<b>`) names both endpoints, so a segment split answers it —
 * ui planet ids never contain a `-`, so the split is unambiguous.
 */
function routeTouchesPlanet(index: ProjectionIndex, routeId: number, uiPlanetId: string): boolean {
  const zAxis = index.layout?.zAxisRoutes?.find((r) => r.id === routeId)
  if (zAxis) return zAxis.ends.some((e) => e.uiPlanetId === uiPlanetId)
  const uiRouteId = index.uiRouteByRouteId.get(routeId)
  return uiRouteId !== undefined && uiRouteId.split('-').slice(1).includes(uiPlanetId)
}

/**
 * A unit-group drop → the legal `MoveUnit`/`TransportUnit` commands it could mean.
 * - same planet as the group's source ⇒ `MoveUnit` candidates (one per group member the server
 *   offers a move for, into `toAreaIndex`).
 * - a different planet ⇒ `TransportUnit` candidates whose route actually reaches the drop planet
 *   (several legal routes for one unit ⇒ several candidates → the chooser). The Offensive module's
 *   version only counts where the plain move is refused: see `withoutNeedlessOffensiveModule`.
 */
export function matchUnitDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { groupId: string; toUiPlanetId: string; toAreaIndex: number; memberIndex?: number },
): GestureMatch {
  const members = index.unitsByGroup.get(gesture.groupId) ?? []
  if (members.length === 0) return match([])
  const dragged = gesture.memberIndex !== undefined ? members[gesture.memberIndex] : undefined
  const memberKeys = new Set((dragged ? [dragged] : members).map((u) => idKey(u)))
  const source = sourceUiPlanetOf(index, gesture.groupId)

  if (source !== undefined && source === gesture.toUiPlanetId) {
    const candidates = legal.filter(
      (c): c is MoveUnit =>
        c['@type'] === 'MoveUnit' &&
        memberKeys.has(idKey(c.unit)) &&
        c.destAreaIndex === gesture.toAreaIndex,
    )
    return match(candidates)
  }

  const candidates = legal.filter((c): c is TransportUnit => {
    if (c['@type'] !== 'TransportUnit') return false
    if (!memberKeys.has(idKey(c.unit))) return false
    if (c.destAreaIndex !== gesture.toAreaIndex) return false
    return routeTouchesPlanet(index, c.route, gesture.toUiPlanetId)
  })
  return match(withoutNeedlessOffensiveModule(candidates))
}

/**
 * The engine offers every transport move with and without the Offensive module once the player owns
 * one. The module only evades an opponent's Air Support (`MOD-BW-140`), which refuses the plain
 * move, so where the plain move is legal the module gains nothing and can cost the transport.
 * All of `moves` share one destination area.
 */
function withoutNeedlessOffensiveModule(moves: readonly TransportUnit[]): TransportUnit[] {
  const moveKey = (c: TransportUnit) => `${idKey(c.unit)}|${c.route}`
  const plain = new Set(moves.filter((c) => !c.useOffensiveModule).map(moveKey))
  return moves.filter((c) => !c.useOffensiveModule || !plain.has(moveKey(c)))
}

// ── Retreat ──

/**
 * A unit drop during a pending retreat → the legal `Retreat` commands it could mean.
 * - `route` absent (wire `null`) ⇒ a same-planet retreat: the drop planet must BE the dragged
 *   unit's own planet.
 * - `route` present ⇒ a cross-route retreat: the route must actually reach the drop planet (same
 *   `routeTouchesPlanet` helper, so a z-axis route's minor end resolves here too — see #36).
 *
 * Both are deliberate; a reader who assumes `matchUnitDrop`'s shape here will read each of them
 * as a bug.
 *
 * So *which* unit the player grabbed does not determine what is submitted — it only expresses
 * "retreat, that way".
 */
export function matchRetreatDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: {
    /** Resolved from `(groupId, memberIndex)` by the caller via `draggedUnitOf`. */
    draggedUnit: UnitId | undefined
    sourceUiPlanetId: string | undefined
    toUiPlanetId: string
    toAreaIndex: number
  },
): GestureMatch {
  const draggedKey = gesture.draggedUnit ? idKey(gesture.draggedUnit) : undefined

  const matching = legal.filter((c): c is Retreat => {
    if (c['@type'] !== 'Retreat') return false
    if (c.destAreaIndex !== gesture.toAreaIndex) return false
    // Difference 1 — membership, not identity: skipped entirely when the drag names no unit.
    if (draggedKey !== undefined && !c.units.some((u) => idKey(u) === draggedKey)) return false
    if (c.route === null || c.route === undefined) {
      return (
        gesture.sourceUiPlanetId !== undefined && gesture.sourceUiPlanetId === gesture.toUiPlanetId
      )
    }
    return routeTouchesPlanet(index, c.route, gesture.toUiPlanetId)
  })

  // Difference 2 — the collapse. `RouteId` is a bare integer on the wire, so `route`
  // interpolates as a scalar and this key is safe; a composite/object route would silently
  // stringify to `[object Object]` and collapse EVERY route into one row.
  const byDest = new Map<string, Retreat>()
  for (const c of matching) {
    const key = `${c.route ?? 'same'}|${c.destAreaIndex}`
    if (!byDest.has(key)) byDest.set(key, c)
  }
  return match([...byDest.values()])
}

// ── Psi-Disruptor (Brood War Stage III Leadership card) ──
// `ChoosePsiDisruptorPlanet` is a planet click; `RetreatFromPsiDisruptor` is a unit drag off the
// chosen planet, the same gesture as a battle `Retreat`. Its `units` are fixed by the engine
// (every unit the player controls on that planet), so the drag only names the destination: the
// route must reach the drop planet and `destAreaIndex` must be the drop area.

/** A planet click → the `ChoosePsiDisruptorPlanet` naming that planet, if offered. */
export function matchPsiDisruptorPlanetClick(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { uiPlanetId: string },
): GestureMatch {
  const engineId = index.planetIdMap.toEngine(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  return match(
    legal.filter(
      (c): c is ChoosePsiDisruptorPlanet =>
        c['@type'] === 'ChoosePsiDisruptorPlanet' && c.planet === engineId,
    ),
  )
}

/** A unit drop → the `RetreatFromPsiDisruptor` candidates it could mean, one per (route, area). */
export function matchPsiDisruptorRetreatDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: {
    draggedUnit: UnitId | undefined
    sourceUiPlanetId: string | undefined
    toUiPlanetId: string
    toAreaIndex: number
  },
): GestureMatch {
  // The retreat always leaves the planet: a drop back onto the source planet means nothing.
  if (gesture.sourceUiPlanetId !== undefined && gesture.sourceUiPlanetId === gesture.toUiPlanetId) {
    return match([])
  }
  const draggedKey = gesture.draggedUnit ? idKey(gesture.draggedUnit) : undefined
  const byDest = new Map<string, RetreatFromPsiDisruptor>()
  for (const c of legal) {
    if (c['@type'] !== 'RetreatFromPsiDisruptor') continue
    if (c.destAreaIndex !== gesture.toAreaIndex) continue
    if (draggedKey !== undefined && !c.units.some((u) => idKey(u) === draggedKey)) continue
    if (!routeTouchesPlanet(index, c.route, gesture.toUiPlanetId)) continue
    const key = `${c.route}|${c.destAreaIndex}`
    if (!byDest.has(key)) byDest.set(key, c)
  }
  return match([...byDest.values()])
}

// ── Recall / LiftBase ──
// Both frame-gated on the open `MobilizeFrame`, exactly like `matchBuildUnitDrop` gates on the
// open `BuildFrame` — NOT `matchUnitDrop`'s same-planet-as-source shape.

/**
 * `topFrame(wireView)`, but tolerant of a `wireView` whose `state.flow` isn't populated —
 * `topFrame` itself indexes straight into `view.state.flow.stack` with no guard.
 */
function safeTopFrame(wireView: WirePlayerView) {
  return wireView.state?.flow ? topFrame(wireView) : undefined
}

/**
 * A unit drop while a `MobilizeFrame` is open → the legal `UseRecall` for that unit + area, if
 * any. Takes `WirePlayerView` (not `ProjectionIndex`) for the same reason `matchBuildUnitDrop`
 * does: only the open frame knows which planet a `destAreaIndex` is an index INTO.
 */
export function matchRecallDrop(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { draggedUnit: UnitId | undefined; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = safeTopFrame(wireView)
  const framePlanet = top && top['@kind'] === 'MobilizeFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId)
    return match([])
  if (!gesture.draggedUnit) return match([])
  const key = idKey(gesture.draggedUnit)
  return match(
    legal.filter(
      (c): c is UseRecall =>
        c['@type'] === 'UseRecall' &&
        idKey(c.unit) === key &&
        c.destAreaIndex === gesture.toAreaIndex,
    ),
  )
}

/**
 * A `'base'` token drop while a `MobilizeFrame` is open → the legal `LiftBase` for that area, if
 * any.
 */
export function matchLiftBase(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = safeTopFrame(wireView)
  const framePlanet = top && top['@kind'] === 'MobilizeFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId)
    return match([])
  return match(
    legal.filter(
      (c): c is LiftBase => c['@type'] === 'LiftBase' && c.destAreaIndex === gesture.toAreaIndex,
    ),
  )
}

/** A Planning planet click → the legal `PlaceOrder` variants (≤3 order types) for that planet. */
export function matchPlaceOrder(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { uiPlanetId: string },
): GestureMatch {
  const engineId = index.planetIdMap.toEngine(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is PlaceOrder => c['@type'] === 'PlaceOrder' && c.planet === engineId,
  )
  return match(candidates)
}

/**
 * Whether the VIEWER (`wireView.player`) owns the **top** token of `enginePlanetId`'s order
 * stack.
 *
 * A token's back (its `owner`) and its position in the stack are public — inspectable by every
 * viewer, including the order's own owner — but its face (its type, and therefore its whole
 * `OrderId`) is never exposed to anyone until it is executed.
 */
export function viewerOwnsTopOrder(wireView: WirePlayerView, enginePlanetId: string): boolean {
  const stack = wireView.orderStacks.find((e) => e.key === enginePlanetId)?.value
  if (stack === undefined || stack.length === 0) return false
  return stack[stack.length - 1]!.owner === wireView.player
}

/**
 * An order-stack (top-token) click → the legal `RevealOrder` for THAT planet, if any.
 *
 * `PLAN-BG-060` is otherwise untouched: a face-down order's TYPE remains hidden until it flips,
 * and `RevealOrder` never carries that field, so there is nothing here to leak — do not
 * "helpfully" add a type label to a face-down order anywhere downstream of this match.
 */
export function matchRevealOrder(
  legal: readonly Command[],
  gesture: { uiPlanetId: string },
): GestureMatch {
  const engineId = uiToEnginePlanetId(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is RevealOrder => c['@type'] === 'RevealOrder' && c.planet === engineId,
  )
  return match(candidates)
}

/**
 * After a reveal, the two legal follow-ups for the currently-revealed order. The legal set only
 * ever contains the follow-ups for the one revealed order, so no ordering/planet resolution is
 * needed — every legal `ExecuteOrder`/`TakeEventCardOption` is a candidate.
 */
export function matchRevealedFollowUp(legal: readonly Command[]): GestureMatch {
  const candidates = legal.filter(
    (c): c is ExecuteOrder | TakeEventCardOption =>
      c['@type'] === 'ExecuteOrder' || c['@type'] === 'TakeEventCardOption',
  )
  return match(candidates)
}

/**
 * Why the revealed order offers no `ExecuteOrder`, or `null` when it does (ui-browser #122).
 *
 * Under Brood War a revealed special order may only be executed while the owner's Special Order
 * Pool still has room (`SPO-BW-035`); once it is full the engine offers `TakeEventCardOption`
 * alone.
 */
export function revealedFollowUpNote(
  legal: readonly Command[],
  wireView: WirePlayerView,
): string | null {
  const { candidates } = matchRevealedFollowUp(legal)
  if (candidates.some((c) => c['@type'] === 'ExecuteOrder')) return null
  const take = candidates.find(
    (c): c is TakeEventCardOption => c['@type'] === 'TakeEventCardOption',
  )
  if (take === undefined) return null
  const player = wireView.state?.players?.find((e) => e.key === wireView.player)?.value
  if (take.order.special && wireView.state?.ruleset?.broodWar && player !== undefined) {
    const inPool = (player.specialOrderPool ?? []).reduce((n, e) => n + e.value, 0)
    return (
      `Can't execute: your Special Order Pool is full (${inPool} special order` +
      `${inPool === 1 ? '' : 's'} already executed this round). ` +
      'Take the Event card instead; the pool empties during Regrouping.'
    )
  }
  return "Can't execute this order right now. Take the Event card instead."
}

/** A Setup area click → the legal `PlaceBase` for that planet+area. */
export function matchPlaceBase(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { uiPlanetId: string; areaIndex: number },
): GestureMatch {
  const engineId = index.planetIdMap.toEngine(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is PlaceBase =>
      c['@type'] === 'PlaceBase' && c.planet === engineId && c.areaIndex === gesture.areaIndex,
  )
  return match(candidates)
}

/**
 * The legal `DeclineBasePlacement`, if any — surfaced alongside `matchPlaceBase` in the chooser.
 * Kept a separate matcher so the area-click handler can append it.
 */
export function matchDeclineBase(legal: readonly Command[]): GestureMatch {
  const candidates = legal.filter(
    (c): c is DeclineBasePlacement => c['@type'] === 'DeclineBasePlacement',
  )
  return match(candidates)
}

// ── Starting forces ──
// The one Setup gesture that cannot submit on release: the command carries every starting unit's
// area assignment plus the transport's route, all at once, composed locally in
// `startingForcesStore` and submitted only once every field is filled in.

/** The offered command's own draft, matched against `legal` by exact field equality — see this
 *  section's header for why this takes the whole draft rather than loose fields. */
export function matchStartingForces(
  legal: readonly Command[],
  gesture: { draft: PlaceStartingForces },
): GestureMatch {
  const d = gesture.draft
  return match(
    legal.filter(
      (c): c is PlaceStartingForces =>
        c['@type'] === 'PlaceStartingForces' &&
        c.transportRoute === d.transportRoute &&
        c.unitAreaIndexes.length === d.unitAreaIndexes.length &&
        c.unitAreaIndexes.every((a, i) => a === d.unitAreaIndexes[i]),
    ),
  )
}

// ── entity click → Destroy ──
// A presence check over `legal`, never an ownership comparison — no `ownerId === localPlayerId`
// anywhere below.

/** A clicked unit → the legal `DestroyUnit` naming it, if any. */
export function matchDestroyUnit(legal: readonly Command[], unit: UnitId): GestureMatch {
  const key = idKey(unit)
  return match(
    legal.filter((c): c is DestroyUnit => c['@type'] === 'DestroyUnit' && idKey(c.unit) === key),
  )
}

/** A clicked base marker → the legal `DestroyBase` naming it, if any. */
export function matchDestroyBase(legal: readonly Command[], base: BaseId): GestureMatch {
  const key = idKey(base)
  return match(
    legal.filter((c): c is DestroyBase => c['@type'] === 'DestroyBase' && idKey(c.base) === key),
  )
}

/** A clicked transport (route marker) → the legal `DestroyTransport` naming it, if any. */
export function matchDestroyTransport(
  legal: readonly Command[],
  transport: TransportId,
): GestureMatch {
  const key = idKey(transport)
  return match(
    legal.filter(
      (c): c is DestroyTransport => c['@type'] === 'DestroyTransport' && idKey(c.transport) === key,
    ),
  )
}

/**
 * A build-tile DOM→scene drop → the legal `BuildUnit` for that unit type + area. `BuildUnit`'s
 * wire shape carries NO `planet` field — only `areaIndex`, which is only meaningful for
 * whichever planet currently has the open `BuildFrame` (there is at most one at a time — it is a
 * sub-frame of the acting player's single Execution turn).
 */
export function matchBuildUnitDrop(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { unitDefId: string; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = topFrame(wireView)
  const framePlanet = top && top['@kind'] === 'BuildFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId) {
    return match([])
  }
  const candidates = legal.filter(
    (c): c is BuildUnit =>
      c['@type'] === 'BuildUnit' &&
      c.unit === gesture.unitDefId &&
      c.areaIndex === gesture.toAreaIndex,
  )
  return match(candidates)
}

/**
 * UnitDefIds with at least one legal `BuildUnit` right now, regardless of area — the
 * presence-check that drives `BuildableUnits`' draggable-vs-inert affordance: no client-side
 * rulebook, just "does ANY matching legal command exist".
 */
export function buildableUnitDefIds(legal: readonly Command[]): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const c of legal) {
    if (c['@type'] === 'BuildUnit') ids.add(c.unit)
  }
  return ids
}

// ── staging → map: BuildWorkers / BuildTransport ──
// Neither gesture has a location to match against: `BuildWorkers` carries no map target at all
// (`legalBuildWorkers` in the engine offers at most ONE candidate per open BuildFrame, its
// `count` ALWAYS `1` — see `rulesEngine`'s `LegalCommandGenerator.legalBuildWorkers` javadoc,
// "count = 1 is the one representative quantity offered"), and `BuildTransport` targets a route
// rather than a planet area.

/** A parked-worker release (anywhere outside the staging) → the legal `BuildWorkers` for the
 *  player's open Build order, if any. At most one candidate ever exists (one order, `count` fixed
 *  at 1 by the engine) — `>1` is defensive, not expected. */
export function matchBuildWorkers(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is BuildWorkers => c['@type'] === 'BuildWorkers'))
}

/** A parked-transport release on a route/z-axis snappoint → the legal `BuildTransport` for that
 *  route, if any. `route` is the WIRE `RouteId` the caller already resolved via
 *  `ProjectionIndex.routeIdByUiRoute` — this matcher does no ui↔wire translation itself. */
export function matchBuildTransport(
  legal: readonly Command[],
  gesture: { route: RouteId },
): GestureMatch {
  const candidates = legal.filter(
    (c): c is BuildTransport => c['@type'] === 'BuildTransport' && c.route === gesture.route,
  )
  return match(candidates)
}

/** Whether at least one legal `BuildWorkers` currently exists — the presence-check driving a
 *  parked `worker` item's inert/warning tint, mirroring `buildableUnitDefIds` for units. */
export function buildableWorkersNow(legal: readonly Command[]): boolean {
  return legal.some((c) => c['@type'] === 'BuildWorkers')
}

/** Every wire `RouteId` with at least one legal `BuildTransport` right now — the presence-check
 *  driving a parked `transport` item's inert/warning tint, mirroring `buildableUnitDefIds`. */
export function buildableTransportRoutesNow(legal: readonly Command[]): ReadonlySet<RouteId> {
  const ids = new Set<RouteId>()
  for (const c of legal) {
    if (c['@type'] === 'BuildTransport') ids.add(c.route)
  }
  return ids
}

// ── Build overlay Next-step button: PassBuildStep ──
// Presence-only, exactly like `matchBuildWorkers` — no `(uiPlanetId, areaIndex)` gesture shape
// at all, since `PassBuildStep` carries only `order` and there is at most one open `BuildFrame`
// (the acting player's own Build order) at a time.

/** The legal `PassBuildStep` for the player's currently open Build order, if any — drives both the
 *  Next-step button's `disabled` state and its click handler. At most one candidate is ever legal
 *  (one open `BuildFrame` per acting player); `>1` is defensive, not expected. */
export function matchPassBuildStep(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is PassBuildStep => c['@type'] === 'PassBuildStep'))
}

// ── Buildings/Modules page: PurchaseBuildingOrModule ──
// A parked building/module release (outside the parking rect AND not over another modal —
// `isSubmitRelease`, `buildComposition.ts`) has no map target either, exactly like
// `BuildWorkers` — so this matcher needs only the legal set + which specific upgrade the gesture
// names, never a `(uiPlanetId, areaIndex)` shape.

/** A parked building/module release → the legal `PurchaseBuildingOrModule` for that SPECIFIC
 *  upgrade, if any. At most one candidate is ever legal for one upgrade id (a building level or a
 *  module type+race names one thing), so `>1` is defensive, not expected. */
export function matchPurchaseBuildingOrModule(
  legal: readonly Command[],
  gesture:
    | { kind: 'building'; buildingDefId: string }
    | { kind: 'module'; moduleDefId: { race: Race; type: ModuleType } },
): GestureMatch {
  const candidates = legal.filter((c): c is PurchaseBuildingOrModule => {
    if (c['@type'] !== 'PurchaseBuildingOrModule') return false
    const upgrade = c.upgrade
    if (gesture.kind === 'building') {
      return upgrade['@kind'] === 'Building' && upgrade.id === gesture.buildingDefId
    }
    return (
      upgrade['@kind'] === 'Module' &&
      upgrade.id.race === gesture.moduleDefId.race &&
      upgrade.id.type === gesture.moduleDefId.type
    )
  })
  return match(candidates)
}

/**
 * A stable string key for the wire `Upgrade` union — a `Building` keyed by its own id, a
 * `Module` by its composite `{race, type}`. Exported so `cardFundedBuildingOrModulesFromLegal`'s
 * de-duplication and `upgradeEquals` below share one definition of "the same upgrade" and can
 * never drift apart.
 */
export function upgradeKey(upgrade: Upgrade): string {
  return upgrade['@kind'] === 'Building'
    ? `Building:${upgrade.id}`
    : `Module:${upgrade.id.race}:${upgrade.id.type}`
}

/**
 * Structural equality for two wire `Upgrade` values — the one place this repo compares them:
 * `cardFundedBuildingOrModuleChoiceIn` uses it to find the offered resolution entry naming a
 * given upgrade, and `withResolutionPayment`'s call site (`liveGestures.ts`) uses it as its
 * locator predicate.
 */
export function upgradeEquals(a: Upgrade, b: Upgrade): boolean {
  return upgradeKey(a) === upgradeKey(b)
}

/**
 * Distinct `BuildingDefId`s currently on offer via a legal `PurchaseBuildingOrModule` — the
 * Buildings section's ENTIRE source of truth: `legal`, never the catalog.
 */
export function purchasableBuildingsFromLegal(legal: readonly Command[]): string[] {
  const seen = new Set<string>()
  const ids: string[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PurchaseBuildingOrModule' || c.upgrade['@kind'] !== 'Building') continue
    if (seen.has(c.upgrade.id)) continue
    seen.add(c.upgrade.id)
    ids.push(c.upgrade.id)
  }
  return ids
}

/**
 * Distinct `ModuleDefId`s (`{race, type}`) currently on offer — the Modules section's entire
 * source of truth, mirroring `purchasableBuildingsFromLegal` exactly. A race's module-space cap
 * (`MOD-BG-010`) or Zerg's absent Supply module (`MOD-BG-020`) are enforced entirely by what the
 * server chooses to include here — nothing here re-derives either rule.
 */
export function purchasableModulesFromLegal(
  legal: readonly Command[],
): { race: Race; type: ModuleType }[] {
  const seen = new Set<string>()
  const result: { race: Race; type: ModuleType }[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PurchaseBuildingOrModule' || c.upgrade['@kind'] !== 'Module') continue
    const { race, type } = c.upgrade.id
    const key = `${race}:${type}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ race, type })
  }
  return result
}

// ── Technology page: PurchaseTechnology + PassResearchStep ──
// A parked technology release has no map target either — same shape as `BuildWorkers` and
// `PurchaseBuildingOrModule` — so these matchers need only the legal set plus which technology
// the gesture names.

/**
 * Distinct technologies currently on offer via a legal `PurchaseTechnology` — the Technology
 * page's ENTIRE source of truth, mirroring `purchasableBuildingsFromLegal` exactly.
 *
 * **Here that is not merely the right pattern — it is the only possible one.**
 */
export function purchasableTechnologiesFromLegal(legal: readonly Command[]): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PurchaseTechnology') continue
    if (seen.has(c.techName)) continue
    seen.add(c.techName)
    names.push(c.techName)
  }
  return names
}

/**
 * A parked-technology release → the legal `PurchaseTechnology` for that SPECIFIC technology, if
 * any.
 */
export function matchPurchaseTechnology(
  legal: readonly Command[],
  gesture: { technologyId: string },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is PurchaseTechnology =>
        c['@type'] === 'PurchaseTechnology' && c.techName === gesture.technologyId,
    ),
  )
}

/**
 * The legal `PassResearchStep` for the player's currently open Research order, if any — the
 * Technology page's Next-step button, the exact `matchPassBuildStep` shape one command over.
 * Presence-only; the button submits whichever candidate this returns VERBATIM.
 */
export function matchPassResearchStep(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is PassResearchStep => c['@type'] === 'PassResearchStep'))
}

// ── Base page: BuildBase ──
// Unlike buildings/modules, a base HAS a map target (an area) — so this mirrors
// `matchBuildUnitDrop` exactly: `BuildBase` carries only `areaIndex`, meaningful only for
// whichever planet the active `BuildFrame` names, so the drop planet must first be confirmed to
// BE the frame's planet before filtering by area.

/** A parked-base release on a planet area → the legal `BuildBase` for that area, if any. Mirrors
 *  `matchBuildUnitDrop`'s "confirm drop planet == active BuildFrame planet, then filter by area"
 *  shape (see that matcher's own doc comment for the false-positive risk this guards against). */
export function matchBuildBase(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = topFrame(wireView)
  const framePlanet = top && top['@kind'] === 'BuildFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId) {
    return match([])
  }
  const candidates = legal.filter(
    (c): c is BuildBase => c['@type'] === 'BuildBase' && c.areaIndex === gesture.toAreaIndex,
  )
  return match(candidates)
}

// ── Regrouping: Industrial Strategy payment ──
// Presence-only, exactly like `matchPassBuildStep`/`matchBuildWorkers` — no gesture shape at
// all.

/**
 * The legal `UseIndustrialStrategy` for the player's currently owed Strategy choice, if any. At
 * most one candidate is ever legal.
 */
export function matchUseIndustrialStrategy(legal: readonly Command[]): GestureMatch {
  return match(
    legal.filter((c): c is UseIndustrialStrategy => c['@type'] === 'UseIndustrialStrategy'),
  )
}

/**
 * The legal `DeclineStrategyChoice`, offered alongside `UseIndustrialStrategy` whenever the
 * player is on `pendingStrategyChoices`' roster.
 */
export function matchDeclineStrategyChoice(legal: readonly Command[]): GestureMatch {
  return match(
    legal.filter((c): c is DeclineStrategyChoice => c['@type'] === 'DeclineStrategyChoice'),
  )
}

// ── Regrouping: the CARD-FUNDED technology purchase ──
// Technological Advance / Technological Breakthrough — *"immediately purchase the technology of
// your choice at a discount of 1 resource"* — reach the wire as **`PlayEventCard` +
// `EventCardResolution.PurchaseTechnologyChoice(techName, payment, addOneToHand)`**, NOT as
// `PurchaseTechnology`.

/** The `PurchaseTechnologyChoice` a legal `PlayEventCard` carries for one specific technology, plus
 *  the `EventCardId` it is filed under — `undefined` when this command is not a `PlayEventCard`, or
 *  carries no such resolution. Exported so the cost resolver, the matcher and the submit all read
 *  the same one function and can never disagree about which resolution entry a `techName` names. */
export interface CardFundedTechnologyChoice {
  card: EventCardId
  choice: Extract<EventCardResolution, { '@kind': 'PurchaseTechnologyChoice' }>
}

export function cardFundedTechnologyChoiceIn(
  cmd: Command,
  technologyId: string,
): CardFundedTechnologyChoice | undefined {
  if (cmd['@type'] !== 'PlayEventCard') return undefined
  for (const entry of cmd.resolutions ?? []) {
    const value = entry.value
    if (value['@kind'] !== 'PurchaseTechnologyChoice') continue
    if (value.techName !== technologyId) continue
    if (value.addOneToHand) continue
    return { card: entry.key, choice: value }
  }
  return undefined
}

/**
 * Distinct technologies a legal `PlayEventCard` is currently offering to fund — the card-funded
 * page's ENTIRE source of truth, the exact `purchasableTechnologiesFromLegal` shape one command
 * over. `legal`'s own order, de-duplicated, `addOneToHand: false` branches only.
 */
export function cardFundedTechnologiesFromLegal(legal: readonly Command[]): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PlayEventCard') continue
    for (const entry of c.resolutions ?? []) {
      const value = entry.value
      if (value['@kind'] !== 'PurchaseTechnologyChoice') continue
      if (value.addOneToHand) continue
      if (seen.has(value.techName)) continue
      seen.add(value.techName)
      names.push(value.techName)
    }
  }
  return names
}

/**
 * A parked-technology release during a card-funded purchase → the legal `PlayEventCard`s whose
 * resolutions buy that SPECIFIC technology.
 */
export function matchCardFundedTechnologyPurchase(
  legal: readonly Command[],
  gesture: { technologyId: string },
): GestureMatch {
  return match(
    legal.filter((c) => cardFundedTechnologyChoiceIn(c, gesture.technologyId) !== undefined),
  )
}

/**
 * Identifies exactly one `EventCardResolution` entry within a `PlayEventCard`'s `resolutions`
 * list for `withResolutionPayment` to substitute a payment into — generalized off a bare
 * `technologyId` so a sibling resolution kind can address its own entry without an edit to
 * `withResolutionPayment` itself.
 */
export type ResolutionLocator = string | ((value: EventCardResolution) => boolean)

/** `ResolutionLocator`'s pre-existing `string` shape, expanded to the predicate every other locator
 *  already is. Kept as its own function so the one `PurchaseTechnologyChoice`-specific check
 *  (`techName` + `addOneToHand`) lives in exactly one place. */
function technologyResolutionLocator(
  technologyId: string,
): (value: EventCardResolution) => boolean {
  return (value) =>
    value['@kind'] === 'PurchaseTechnologyChoice' &&
    value.techName === technologyId &&
    !value.addOneToHand
}

/**
 * The offered `PlayEventCard` with ONE resolution entry's `payment` substituted — the
 * nested-field analogue of `sc-console/core`'s own `withPayment`, which can only reach a
 * command's TOP-LEVEL `payment` field and therefore cannot express this edit at all.
 */
export function withResolutionPayment(
  cmd: PlayEventCard,
  card: EventCardId,
  locator: ResolutionLocator,
  payment: PaymentWire,
): PlayEventCard {
  const matches = typeof locator === 'string' ? technologyResolutionLocator(locator) : locator
  let substituted = false
  return {
    ...cmd,
    resolutions: cmd.resolutions.map((entry) => {
      if (substituted || entry.key !== card) return entry
      if (!matches(entry.value)) return entry
      substituted = true
      return { key: entry.key, value: { ...entry.value, payment } }
    }),
  }
}

// ── the CARD-FUNDED building/module purchase ──
// `matchCardFundedTechnologyPurchase`'s exact shape, one command over: Base Construction /
// Brilliant Engineering reach the wire as `PlayEventCard` + `EventCardResolution.
//
// **The discount is the server's, read the same way the technology one is: off the offered
// resolution's own payment, never computed here.**

/**
 * The `PurchaseBuildingOrModuleChoice` a legal `PlayEventCard` carries for one specific upgrade,
 * plus the `EventCardId` it is filed under — `undefined` when this command is not a
 * `PlayEventCard`, or carries no such resolution for `upgrade`.
 */
export interface CardFundedBuildingOrModuleChoice {
  card: EventCardId
  choice: Extract<EventCardResolution, { '@kind': 'PurchaseBuildingOrModuleChoice' }>
}

export function cardFundedBuildingOrModuleChoiceIn(
  cmd: Command,
  upgrade: Upgrade,
): CardFundedBuildingOrModuleChoice | undefined {
  if (cmd['@type'] !== 'PlayEventCard') return undefined
  for (const entry of cmd.resolutions ?? []) {
    const value = entry.value
    if (value['@kind'] !== 'PurchaseBuildingOrModuleChoice') continue
    if (!upgradeEquals(value.upgrade, upgrade)) continue
    return { card: entry.key, choice: value }
  }
  return undefined
}

/**
 * Distinct `Upgrade`s a legal `PlayEventCard` is currently offering to fund — the card-funded
 * Buildings/Modules page's ENTIRE source of truth, the exact `cardFundedTechnologiesFromLegal`
 * shape one command over. `legal`'s own order, de-duplicated by `upgradeKey`.
 */
export function cardFundedBuildingOrModulesFromLegal(legal: readonly Command[]): Upgrade[] {
  const seen = new Set<string>()
  const upgrades: Upgrade[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PlayEventCard') continue
    for (const entry of c.resolutions ?? []) {
      const value = entry.value
      if (value['@kind'] !== 'PurchaseBuildingOrModuleChoice') continue
      const key = upgradeKey(value.upgrade)
      if (seen.has(key)) continue
      seen.add(key)
      upgrades.push(value.upgrade)
    }
  }
  return upgrades
}

/**
 * A parked-building/module release during a card-funded purchase → the legal `PlayEventCard`s
 * whose resolutions buy that SPECIFIC upgrade.
 */
export function matchCardFundedBuildingOrModulePurchase(
  legal: readonly Command[],
  gesture: { upgrade: Upgrade },
): GestureMatch {
  return match(
    legal.filter((c) => cardFundedBuildingOrModuleChoiceIn(c, gesture.upgrade) !== undefined),
  )
}

// ── the one submit path ────────────────────────────────────────────────────────────────────

/** The three outcomes a map-initiated direct submit resolves to. */
export type SubmitOutcome =
  | { kind: 'ok'; spent?: Readonly<Record<string, number>> }
  | { kind: 'rejected'; rejection: Rejection }
  | { kind: 'error'; message: string }
  /** The same command is already on its way; nothing was sent. */
  | { kind: 'repeat' }

/** What `submitDirect` needs of a session (structural, so tests fake it with no network). */
export interface SubmitSessionLike {
  submit(cmd: Command | Record<string, unknown>): Promise<SubmitResult>
}

/** Map a typed transport error to a one-line message. */
function messageForTransportError(err: unknown): string {
  if (err instanceof AuthError) return `auth error: ${err.message}`
  if (err instanceof ForbiddenError) return `forbidden: ${err.message}`
  if (err instanceof ApiVersionError) return err.message
  if (err instanceof ServerUnreachableError) return err.message
  if (err instanceof BadRequestError) return err.message
  if (err instanceof HttpStatusError) return err.message
  if (err instanceof Error) return err.message
  return 'submit failed'
}

/** Submit one already-formed legal command through the shared session and classify the result. */
export async function submitDirect(
  session: SubmitSessionLike,
  cmd: Command,
): Promise<SubmitOutcome> {
  if (isRepeatSubmit(cmd)) return { kind: 'repeat' }
  const settle = trackSubmit(cmd)
  try {
    const result = await session.submit(cmd)
    settle(result.ok)
    if (result.ok) return { kind: 'ok' }
    return { kind: 'rejected', rejection: result.rejection }
  } catch (err) {
    settle(false)
    return { kind: 'error', message: messageForTransportError(err) }
  }
}

// ── the faction picker ──
// Never edit a neighbour's matcher from here.

/**
 * A faction-card click → the legal `ChooseFaction` naming it, if any. A plain structural filter,
 * the exact `matchPlaceOrder` shape — there is never more than one legal `ChooseFaction` for a
 * given faction, so a resolved match is always 0 or 1 candidates, never a chooser case.
 */
export function matchChooseFaction(
  legal: readonly Command[],
  gesture: { faction: string },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is ChooseFaction => c['@type'] === 'ChooseFaction' && c.faction === gesture.faction,
    ),
  )
}

/**
 * A Leadership-card click → the legal `ChooseLeadershipCard` naming that exact card, if any. The
 * same plain structural filter as `matchChooseFaction` above, against the composite wire
 * `LeadershipCardId` (`{faction, stage, index}` — the PRINTED position, never a shuffled-pool
 * index).
 */
export function matchChooseLeadershipCard(
  legal: readonly Command[],
  gesture: { faction: string; stage: string; index: number },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is ChooseLeadershipCard =>
        c['@type'] === 'ChooseLeadershipCard' &&
        c.card.faction === gesture.faction &&
        c.card.stage === gesture.stage &&
        c.card.index === gesture.index,
    ),
  )
}

// ── Setup: PlacePlanet ──
// `legalPlacePlanets` (`LegalCommandGenerator.java:188`) enumerates, for each planet in the
// viewer's hand, EVERY legal placement — `attachment: null` on an empty map, otherwise the full
// `existing planet x 4 existing printed sides x 4 new printed sides` cross product filtered
// through the real `decide`.

/**
 * A Setup staging-area planet drag → every legal `PlacePlanet` for that planet.
 *
 * Structural filter only (`c.planet === engineId`).
 */
export function matchPlacePlanet(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { uiPlanetId: string },
): GestureMatch {
  const engineId = index.planetIdMap.toEngine(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is PlacePlanet => c['@type'] === 'PlacePlanet' && c.planet === engineId,
  )
  return match(candidates)
}

/** The two printed connector sides a `PlacePlanet.attachment` joins, plus the already-placed
 *  planet it joins to. Both sides are in their own tile's PRINTED (local) frame — the frame
 *  `galaxyLayout.placeNeighbour` takes, and the frame `NavigationRoute.RouteEndpoint.side` uses. */
export interface PlacePlanetAttachmentSides {
  /** The already-placed planet, as an ENGINE `PlanetId` (the caller maps it to a ui id). */
  existingEnginePlanetId: string
  /** The already-placed planet's own printed connector side. */
  existingPrintedSide: Side
  /** The planet being placed — its own printed connector side, facing back. */
  newPrintedSide: Side
}

/**
 * Read a `PlacePlanet`'s attachment into the three values the ghost geometry needs — the ONE
 * place in this repo that names either spelling of the existing-planet side component.
 */
export function placePlanetAttachmentSides(cmd: PlacePlanet): PlacePlanetAttachmentSides | null {
  const a = cmd.attachment
  if (!a) return null
  // The `attachmentPrintedSide` mirror — prefer the current name, accept the legacy one.
  const existingPrintedSide = a.existingPlanetPrintedSide ?? a.existingSide
  if (existingPrintedSide === undefined) return null
  return {
    existingEnginePlanetId: a.existingPlanet,
    existingPrintedSide,
    newPrintedSide: a.newPlanetPrintedSide,
  }
}

// ── Setup: PlaceZAxisRoute ──
// ── Read this before touching either function below ──
// `sc-boardgame/ui-browser#36` was a route's UI id naming only its MAJOR end, so code deriving
// "does this route touch planet X" from that id made the MINOR end unreachable.

/**
 * A drop on a stub → every legal `PlaceZAxisRoute` whose MAJOR end is that stub. A plain
 * structural filter — endpoint planet id via `index.planetIdMap`, side via `SIDE_TO_DIR` — never
 * `GAL-BG-110`/`GAL-BG-120`-aware and never needs to be: all of that is already baked into which
 * candidates the server offered.
 */
export function matchPlaceZAxisRouteMajor(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { uiPlanetId: string; direction: Direction },
): GestureMatch {
  const engineId = index.planetIdMap.toEngine(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is PlaceZAxisRoute =>
      c['@type'] === 'PlaceZAxisRoute' &&
      c.majorEnd.planet === engineId &&
      SIDE_TO_DIR[c.majorEnd.side] === gesture.direction,
  )
  return match(candidates)
}

/**
 * The second drop, resolved: every legal `PlaceZAxisRoute` matching BOTH the already-chosen
 * major end AND the just-dropped minor end. `(majorEnd, minorEnd)` is the command's whole
 * identity, so this normally narrows to exactly one candidate — the caller submits it verbatim;
 * MORE than one is the caller's cue to open the shared chooser rather than pick arbitrarily.
 */
export function matchPlaceZAxisRouteMinor(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: {
    major: { uiPlanetId: string; direction: Direction }
    minor: { uiPlanetId: string; direction: Direction }
  },
): GestureMatch {
  const majorEngineId = index.planetIdMap.toEngine(gesture.major.uiPlanetId)
  const minorEngineId = index.planetIdMap.toEngine(gesture.minor.uiPlanetId)
  if (majorEngineId === undefined || minorEngineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is PlaceZAxisRoute =>
      c['@type'] === 'PlaceZAxisRoute' &&
      c.majorEnd.planet === majorEngineId &&
      SIDE_TO_DIR[c.majorEnd.side] === gesture.major.direction &&
      c.minorEnd.planet === minorEngineId &&
      SIDE_TO_DIR[c.minorEnd.side] === gesture.minor.direction,
  )
  return match(candidates)
}

// ── Battle: the eleven turn-1/2/3/4/5/6 commands ──
// Every matcher below SELECTS an entry already sitting in the server-offered `legal` array —
// none of them ASSEMBLES a `Command`. Every predicate reads existing fields off `c` and existing
// fields off the gesture; nothing is constructed.
// 1. **`PlaceStandardCard`/`PlaceReinforcementCard` are legal in TWO contexts, not one.**
// 2. **`BattleDecider.decideResolveSkirmish` refuses outright while a resolution is pending** —
//   `frame.resolvingSkirmish.isPresent` ⇒ `Rejection.SkirmishResolutionPending`
//   (`BattleDecider.java:1188-1190`).

/**
 * A completed front-line pairing → the legal `PairSkirmish` naming exactly those two units, if
 * any. `idKey` then gives the composite `UnitId` equality every other identity matcher in this
 * file already uses.
 */
export function matchPairSkirmish(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { attackerUnit: string; defenderUnit: string },
): GestureMatch {
  const attacker = index.battle?.unitIdByCombatUnitId.get(gesture.attackerUnit)
  const defender = index.battle?.unitIdByCombatUnitId.get(gesture.defenderUnit)
  if (!attacker || !defender) return match([])
  const attackerKey = idKey(attacker)
  const defenderKey = idKey(defender)
  const candidates = legal.filter(
    (c): c is PairSkirmish =>
      c['@type'] === 'PairSkirmish' &&
      idKey(c.attackerUnit) === attackerKey &&
      idKey(c.defenderUnit) === defenderKey,
  )
  return match(candidates)
}

/**
 * Dragging a placed front-line unit back out of its row → the legal `UnpairSkirmish` for that
 * row, if any.
 */
export function matchUnpairSkirmish(
  legal: readonly Command[],
  gesture: { skirmishIndex: number },
): GestureMatch {
  const candidates = legal.filter(
    (c): c is UnpairSkirmish =>
      c['@type'] === 'UnpairSkirmish' && c.skirmishIndex === gesture.skirmishIndex,
  )
  return match(candidates)
}

/**
 * Dropping a staged unit onto a skirmish's support slot → the legal `AssignSupport` naming that
 * unit and that row, if any. `gesture.supportingUnit` is the dragged `CombatUnit`'s opaque id,
 * resolved via `index.battle?.unitIdByCombatUnitId`.
 */
export function matchAssignSupport(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { supportingUnit: string; skirmishIndex: number },
): GestureMatch {
  const unit = index.battle?.unitIdByCombatUnitId.get(gesture.supportingUnit)
  if (!unit) return match([])
  const key = idKey(unit)
  const candidates = legal.filter(
    (c): c is AssignSupport =>
      c['@type'] === 'AssignSupport' &&
      idKey(c.supportingUnit) === key &&
      c.skirmishIndex === gesture.skirmishIndex,
  )
  return match(candidates)
}

/**
 * Dragging a supporter back to the staging area → the legal `UnassignSupport` naming that unit,
 * if any. Same `index.battle?.unitIdByCombatUnitId` resolution as `matchAssignSupport`.
 */
export function matchUnassignSupport(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { supportingUnit: string },
): GestureMatch {
  const unit = index.battle?.unitIdByCombatUnitId.get(gesture.supportingUnit)
  if (!unit) return match([])
  const key = idKey(unit)
  const candidates = legal.filter(
    (c): c is UnassignSupport =>
      c['@type'] === 'UnassignSupport' && idKey(c.supportingUnit) === key,
  )
  return match(candidates)
}

/**
 * A hand-card drop on a skirmish row's inner (`STANDARD`) or outer (`REINFORCEMENT`) slot → the
 * matching legal `PlaceStandardCard`/`PlaceReinforcementCard`, if any.
 */
export function matchPlaceCombatCard(
  legal: readonly Command[],
  gesture: { skirmishIndex: number; card: CardId; slot: CombatCardSlot },
): GestureMatch {
  const standard = legal.filter(
    (c): c is PlaceStandardCard =>
      gesture.slot === 'STANDARD' &&
      c['@type'] === 'PlaceStandardCard' &&
      c.skirmishIndex === gesture.skirmishIndex &&
      c.card === gesture.card,
  )
  const reinforcement = legal.filter(
    (c): c is PlaceReinforcementCard =>
      gesture.slot === 'REINFORCEMENT' &&
      c['@type'] === 'PlaceReinforcementCard' &&
      c.skirmishIndex === gesture.skirmishIndex &&
      c.card === gesture.card,
  )
  // Disjoint by @type and by the `gesture.slot` guard inside each filter — never more than one
  // of the two arrays is non-empty, so concatenation needs no de-duplication.
  return match([...standard, ...reinforcement])
}

/** Dragging a placed card back to hand → the legal `UnplaceCombatCard` naming that row and slot, if
 *  any. `slot` is the wire `CombatCardSlot` itself — the same enum `matchPlaceCombatCard`'s gesture
 *  and `UnplaceCombatCard.slot` both already speak, so no translation happens here either. */
export function matchUnplaceCombatCard(
  legal: readonly Command[],
  gesture: { skirmishIndex: number; slot: CombatCardSlot },
): GestureMatch {
  const candidates = legal.filter(
    (c): c is UnplaceCombatCard =>
      c['@type'] === 'UnplaceCombatCard' &&
      c.skirmishIndex === gesture.skirmishIndex &&
      c.slot === gesture.slot,
  )
  return match(candidates)
}

/** Which `Confirm*` type is the one this file's three battle-Confirm steps can ever mean — the
 *  three steps are mutually exclusive by construction (only one `BattleFrame.step` is ever current),
 *  so this is a lookup, not a rule. */
const CONFIRM_TYPE_BY_STEP: Partial<
  Record<CombatBattleStep, 'ConfirmArrangement' | 'ConfirmSupport' | 'ConfirmCardPlacement'>
> = {
  ESTABLISH_SKIRMISHES: 'ConfirmArrangement',
  ASSIGN_SUPPORT: 'ConfirmSupport',
  PLACE_COMBAT_CARDS: 'ConfirmCardPlacement',
}

/**
 * The Confirm button, rendered at one of the three arrangement/support/card-placement steps →
 * the legal `Confirm*` for THAT step, if any.
 */
export function matchBattleConfirm(
  legal: readonly Command[],
  step: CombatBattleStep,
): GestureMatch {
  const type = CONFIRM_TYPE_BY_STEP[step]
  if (type === undefined) return match([])
  const candidates = legal.filter(
    (c): c is ConfirmArrangement | ConfirmSupport | ConfirmCardPlacement => c['@type'] === type,
  )
  return match(candidates)
}

/**
 * Clicking an unresolved skirmish row during `RESOLVE_SKIRMISHES` → the legal `ResolveSkirmish`
 * for that row, if any.
 */
export function matchResolveSkirmish(
  legal: readonly Command[],
  gesture: { skirmishIndex: number },
): GestureMatch {
  const candidates = legal.filter(
    (c): c is ResolveSkirmish =>
      c['@type'] === 'ResolveSkirmish' && c.skirmishIndex === gesture.skirmishIndex,
  )
  return match(candidates)
}

// ── Battle: step 2's Pass, and the stall allowlist ──
// **Two things live here, for one reason: both are pure reads of the server-offered `legal`
// set.**
// 1. `matchPassStartOfBattleAbilities` — the twelfth battle matcher, and the one without which a
//   battle cannot start at all.
// 2. `undrivenBattleCommands` — the stall signal: *"of the things the server already said are
//   legal, which do I have no button for."*

/**
 * The legal `PassStartOfBattleAbilities` for this seat, if any — step 2's whole affordance.
 *
 * Presence-only, the `matchPassBuildStep`/`matchDeclineBase` shape: the command carries only the
 * injected `player` and the `order` (`commands.ts:322-324` — no other field), and at most one
 * `BattleFrame` is ever open, so there is nothing to key on and nothing to translate.
 */
export function matchPassStartOfBattleAbilities(legal: readonly Command[]): GestureMatch {
  return match(
    legal.filter(
      (c): c is PassStartOfBattleAbilities => c['@type'] === 'PassStartOfBattleAbilities',
    ),
  )
}

/**
 * The battle command `@type`s **this viewport can itself issue**. Hand-maintained, drift-alarmed
 * (see {@link PANEL_BATTLE_COMMANDS} and `commandBridge.test.ts`'s alarm) — an allowlist, never
 * a derivation from `COMMAND_SPECS.phase`.
 */
export const VIEWPORT_DRIVEN_BATTLE_COMMANDS: ReadonlySet<string> = new Set([
  'PassStartOfBattleAbilities',
  // Turn 1 — the front-line pairing drag + its Confirm.
  'PairSkirmish',
  'UnpairSkirmish',
  'ConfirmArrangement',
  // Turns 2/3 — the support drag + its Confirm.
  'AssignSupport',
  'UnassignSupport',
  'ConfirmSupport',
  // Turns 4/5 — the card drag + its Confirm.
  'PlaceStandardCard',
  'PlaceReinforcementCard',
  'UnplaceCombatCard',
  'ConfirmCardPlacement',
  // Turn 6 — the row click.
  'ResolveSkirmish',
  // Both ask "pick one of your own units" and every candidate they can name is a front-line or
  // supporting unit of the resolving skirmish, i.e. always rendered at a `combatSlots` position
  // — which is why these two moved here while `ChooseSplashCasualty` (battle-scoped, can name a
  // STAGED unit) deliberately did not.
  'ChooseSkirmishTarget',
  'ChooseEndOfDestroyUnitsCasualty',
  // The map drag is untouched and still works.
  //
  // ⚠ The move is not cosmetic. This table and the stall banner are the SAME surface: both
  // render only inside the open viewport.
  'Retreat',
  // `CombatChoiceOverlay.tsx`'s header is still correct that this is NOT a unit chooser — the
  // victim is named by the SERVER (`pending.awaitingCloakWithdrawal`'s map value) and the player
  // picks a destination AREA, or declines.
  'WithdrawCloakedUnit',
  'DeclineCloakWithdrawal',
  // ⭐ Step 2's four CARD-BEARING abilities, MOVED here from `PANEL_BATTLE_COMMANDS` (the
  // start-of-battle ability card surface task). Maintainer report: *"in the combat ui [start-of-
  // battle abilities] should be shown in the buttonarea (which doesn't work, there are never
  // options)"* — and this table is precisely why there never were any.
  'UseStartOfBattleAbility',
  'UseConsume',
  'UseEventCardStartOfBattleAbility',
  'UseRetreatEventCard',
])

/** Where a battle command that has no in-scene gesture is answered. `'panel'` is the combat
 *  viewport's own decision panel (`hud/combat/CombatCommands.tsx`), which renders one button per
 *  candidate the server offers. `'map'` is kept for a future battle command with a genuine map
 *  destination; nothing uses it today. No battle command is ever sent to the console panel. */
export type BattleCommandSurface = 'panel' | 'map'

/**
 * Every OTHER battle command type — the deliberate-absence half of the same allowlist, with what
 * it asks in plain words and which surface can answer it.
 *
 * The labels say WHAT is owed, never WHY it is owed or who owes it — the same discipline
 * `reportUnitDropMiss` follows one surface over.
 */
export const PANEL_BATTLE_COMMANDS: Readonly<
  Record<string, { label: string; where: BattleCommandSurface }>
> = {
  // ⚠ Step 2's four card-bearing abilities — `UseStartOfBattleAbility`, `UseConsume`,
  // `UseEventCardStartOfBattleAbility`, `UseRetreatEventCard` — USED to be here (the first three
  // at the head of this table, the fourth at its foot). Steps 4/5 — the from-deck placement
  // (KEY-BG-050's Cancel replacement also reaches it).
  PlaceCombatCardFromDeck: { label: 'place a combat card from your deck', where: 'panel' },
  // Step 7's pending-decision facets that stay here.
  ChooseSplashCasualty: { label: 'choose a splash casualty', where: 'panel' },
  // Adaptive Strategy — optional to enter, REQUIRED to exit, and `pending` is null throughout.
  UseAdaptiveStrategy: { label: 'use Adaptive Strategy', where: 'panel' },
  ChooseAdaptiveStrategyCard: { label: 'choose an Adaptive Strategy card', where: 'panel' },
  // ── Brood War (engine BW2–BW11) — the ten battle commands the expansion adds ──
  // None has a viewport gesture, so every one of them is named by the stall banner rather than
  // leaving the bar blank at a step the player cannot otherwise get past.
  UseGuardToken: { label: 'discard a guard token for +2 health', where: 'panel' },
  UseHeroStartOfBattleAbility: { label: 'use a hero start-of-battle ability', where: 'panel' },
  ChooseStartOfBattleForcedDestroyTarget: {
    label: 'destroy one of your own units (forced, start of battle)',
    where: 'panel',
  },
  UseDefensiveModule: { label: 'switch two units between skirmishes', where: 'panel' },
  ChooseCollateralDamageTarget: { label: 'choose a Collateral Damage target', where: 'panel' },
  ChooseForcedDestroyTarget: { label: 'destroy one of your own units (forced)', where: 'panel' },
  UseRecharge: { label: 'recharge a card instead of discarding it', where: 'panel' },
  DeclineRecharge: { label: 'recharge a card instead of discarding it', where: 'panel' },
  UseInfestCommandCenterSwap: { label: 'infest the enemy base', where: 'panel' },
  DeclineInfestCommandCenterSwap: { label: 'infest the enemy base', where: 'panel' },

  // ⚠ `Retreat` USED to be here, and was the only `where: 'map'` row in this table.
  // `BattleCommandSurface`'s `'map'` member is deliberately KEPT even though nothing uses it
  // today: a future battle command with a genuine map destination is the next candidate, and
  // deleting a union member to re-add it is churn.
}

/** One row of the stall banner: the offered command's type, what it asks in plain words, and which
 *  surface can answer it. */
export interface UndrivenBattleCommand {
  type: string
  label: string
  where: BattleCommandSurface
}

/**
 * Battle commands `legal` holds for this seat that **no gesture in this viewport can produce** —
 * the honest stall signal.
 */
export function undrivenBattleCommands(legal: readonly Command[]): UndrivenBattleCommand[] {
  const seen = new Set<string>()
  const rows: UndrivenBattleCommand[] = []
  for (const c of legal) {
    const type = c['@type']
    if (seen.has(type)) continue
    if (VIEWPORT_DRIVEN_BATTLE_COMMANDS.has(type)) continue
    const known = PANEL_BATTLE_COMMANDS[type]
    if (known) {
      seen.add(type)
      rows.push({ type, label: known.label, where: known.where })
      continue
    }
    // Arm 3: a real, classified, non-battle command — not this bar's business.
    if (
      Object.prototype.hasOwnProperty.call(COMMANDS_AREA_TIERS, type) ||
      Object.prototype.hasOwnProperty.call(EXCLUDED_COMMAND_TYPES, type)
    ) {
      continue
    }
    // Arm 4: the runtime drift escape.
    seen.add(type)
    rows.push({ type, label: type, where: 'panel' })
  }
  return rows
}

/** One decision in the combat viewport's decision panel: a heading and every command the server
 *  offers for it, each of which becomes one button. */
export interface BattleDecisionGroup {
  /** The heading — {@link PANEL_BATTLE_COMMANDS}' label, or the bare type for an unknown one. */
  title: string
  /** The offered commands in `legal` order, submitted verbatim on click. */
  candidates: Command[]
}

/**
 * The decision panel's content: every command {@link undrivenBattleCommands} reports, with the
 * actual candidates kept instead of collapsed to one row per type, and grouped by heading so a
 * Use/Decline pair lands in one group. Pure and order-preserving; reads nothing but `legal`.
 */
export function battleDecisionGroups(legal: readonly Command[]): BattleDecisionGroup[] {
  const undriven = new Map(undrivenBattleCommands(legal).map((r) => [r.type, r.label]))
  const groups = new Map<string, BattleDecisionGroup>()
  for (const c of legal) {
    const title = undriven.get(c['@type'])
    if (title === undefined) continue
    let group = groups.get(title)
    if (!group) {
      group = { title, candidates: [] }
      groups.set(title, group)
    }
    group.candidates.push(c)
  }
  return [...groups.values()]
}

// ── Battle: the step-7/8 UNIT choosers ──
// `ChooseSkirmishTarget` (`GVF-BG-040`), `ChooseEndOfDestroyUnitsCasualty` (`BTL-BG-210`) and
// `ChooseSplashCasualty` (`BTL-BG-240`/`KEY-BG-190`) all ask the identical question — *"pick ONE
// of my own units, out of a set the server has already enumerated"* — and all three carry that
// unit in the same field, `target: UnitId`.

/**
 * The three battle commands that ask *"pick one of your own units"* — each carrying that unit in
 * a `target: UnitId` field, which is the whole reason they share one derivation and one
 * affordance.
 */
export type CombatChoiceCommand =
  ChooseSkirmishTarget | ChooseEndOfDestroyUnitsCasualty | ChooseSplashCasualty

/** The three `@type`s of {@link CombatChoiceCommand}, as data — so a test can assert this list and
 *  {@link VIEWPORT_DRIVEN_BATTLE_COMMANDS} agree about which of them the viewport claims to drive,
 *  rather than the two facts being separately hand-maintained. */
export const COMBAT_CHOICE_COMMAND_TYPES: readonly string[] = [
  'ChooseSkirmishTarget',
  'ChooseEndOfDestroyUnitsCasualty',
  'ChooseSplashCasualty',
]

function isCombatChoiceCommand(c: Command): c is CombatChoiceCommand {
  return (
    c['@type'] === 'ChooseSkirmishTarget' ||
    c['@type'] === 'ChooseEndOfDestroyUnitsCasualty' ||
    c['@type'] === 'ChooseSplashCasualty'
  )
}

/**
 * **The one derivation.** Every unit this seat may currently choose, mapped to the legal
 * command(s) that would choose it — accumulated across all three {@link
 * COMBAT_CHOICE_COMMAND_TYPES} in a single pass, because the step-7 facets are concurrent.
 */
export function combatChoiceCommandsByUnit(
  legal: readonly Command[],
  index: ProjectionIndex,
): ReadonlyMap<string, CombatChoiceCommand[]> {
  const byUnit = new Map<string, CombatChoiceCommand[]>()
  const battle = index.battle
  if (!battle) return byUnit
  // Built per call: the map is bounded by the units in the contested area (a handful), and
  // caching it would need an invalidation story the reseed does not currently provide.
  const uiIdByWireKey = new Map<string, string>()
  for (const [uiId, wire] of battle.unitIdByCombatUnitId) uiIdByWireKey.set(idKey(wire), uiId)

  for (const c of legal) {
    if (!isCombatChoiceCommand(c)) continue
    const uiId = uiIdByWireKey.get(idKey(c.target))
    if (uiId === undefined) continue // a target the viewport has no unit for — never highlight it
    const bucket = byUnit.get(uiId)
    if (bucket) bucket.push(c)
    else byUnit.set(uiId, [c])
  }
  return byUnit
}

/**
 * The units the chooser overlay must highlight — exactly {@link combatChoiceCommandsByUnit}'s
 * keys, in `legal` order.
 *
 * This is the *only* source of the highlighted set, and {@link matchCombatChoice} is the only
 * source of the submitted command; both read the one function above, so the overlay can never
 * offer a unit the submit would refuse.
 */
export function combatChoiceCandidateIds(
  legal: readonly Command[],
  index: ProjectionIndex,
): ReadonlySet<string> {
  return new Set(combatChoiceCommandsByUnit(legal, index).keys())
}

/**
 * Clicking a highlighted unit → the legal choice command(s) naming exactly that unit, **selected
 * from `legal`, never constructed**.
 */
export function matchCombatChoice(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { unit: string },
): GestureMatch {
  return match([...(combatChoiceCommandsByUnit(legal, index).get(gesture.unit) ?? [])])
}

// ── Combat step 9: the retreat's DESTINATIONS ──
// **Why a second retreat matcher exists beside `matchRetreatDrop`, and why it is not a
// duplicate.** `matchRetreatDrop` answers *"the player dropped a unit HERE — which `Retreat`s
// could that mean?"*
//
// **The collapse is `matchRetreatDrop`'s own, deliberately identical**, down to the key format:
// `${route ??

/**
 * Every DESTINATION a retreat is currently offered to, as one representative `Retreat` per
 * distinct `(route, destAreaIndex)` — **selected from `legal`, never constructed**.
 */
export function matchRetreatDestinations(legal: readonly Command[]): GestureMatch {
  const byDest = new Map<string, Retreat>()
  for (const c of legal) {
    if (c['@type'] !== 'Retreat') continue
    const r = c as Retreat
    // Same key format, same reasoning, as `matchRetreatDrop`'s own collapse: `RouteId` is a bare
    // integer on the wire so it interpolates as a scalar, and `?? 'same'` keeps a same-planet
    // retreat (`route: null`) distinct from route 0.
    const key = `${r.route ?? 'same'}|${r.destAreaIndex}`
    if (!byDest.has(key)) byDest.set(key, r)
  }
  return match([...byDest.values()])
}

// ── Combat step 9: is a destination's retreat UNAMBIGUOUS? ── REMOVED (retreat task) ──
// `retreatDestinationCandidates` stood here — the UNCOLLAPSED per-destination candidate list
// that let a click on a highlighted map area submit a retreat outright when exactly one unit
// combination survived for it.

// ── Combat step 7: the cloak withdrawal's destination + decline ──
// ## What this closes
//
// `awaitingCloakWithdrawal` (`state/combatTypes.ts`'s `CombatPendingSkirmishResolution`) had NO
// chooser in the combat view — a real game raising it would show the generic "This decision
// cannot be made in the combat view" dead end (`CombatCommands.tsx`'s stall banner,
// `undrivenBattleCommands` arm 2).

/**
 * Every `WithdrawCloakedUnit` this seat is currently offered — one per destination area,
 * selected from `legal`, never constructed. `[]` is also the whole of "is a cloak withdrawal
 * owed by me right now": `legalWithdrawCloakedUnits` returns nothing to any player whose side is
 * not named in `pending.awaitingCloakWithdrawal`.
 */
export function matchCloakWithdrawalDestinations(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is WithdrawCloakedUnit => c['@type'] === 'WithdrawCloakedUnit'))
}

/**
 * The at-most-one `DeclineCloakWithdrawal` this seat is currently offered, selected from `legal`.
 * `legalDeclineCloakWithdrawals` (`:1413-1424`) never offers more than one — there is nothing to
 * choose among, only whether to decline.
 */
export function matchCloakWithdrawalDecline(legal: readonly Command[]): GestureMatch {
  return match(
    legal.filter((c): c is DeclineCloakWithdrawal => c['@type'] === 'DeclineCloakWithdrawal'),
  )
}

/**
 * Every legal `WithdrawCloakedUnit` landing on exactly `areaIndex` — always 0 or 1. The SAME
 * predicate answers both "should this area highlight as a destination" and "what does a click on
 * it submit", so a highlight can never promise a destination the click then refuses.
 */
export function cloakWithdrawalDestinationCandidates(
  legal: readonly Command[],
  areaIndex: number,
): WithdrawCloakedUnit[] {
  return legal.filter(
    (c): c is WithdrawCloakedUnit =>
      c['@type'] === 'WithdrawCloakedUnit' && c.destAreaIndex === areaIndex,
  )
}

// ── Event card unit gifts: GainUnitsChoice ──
// So each offered candidate is already a complete, self-contained answer: one drag, one drop,
// one submit.

/** The ui `CardId` a wire `EventCardId` is namespaced to — `projectView.ts` maps every projected
 *  event card through the same function, so comparing a tray selection against a `legal` command's
 *  resolution key needs no second, inverse table (and no chance of one drifting). */
function uiCardIdOf(card: EventCardId): number {
  return uiEventCardId(card)
}

/**
 * The `GainUnitsChoice` a legal `PlayEventCard` carries for one specific (ui card, option,
 * destination), or `undefined`.
 *
 * `planet` is compared in UI id space (`engineToUiPlanetId`), because that is what a map drop
 * reports; the wire value itself is never rewritten.
 */
function gainUnitsChoiceIn(
  cmd: Command,
  gesture: { cardId: number; optionIndex: number; toUiPlanetId: string; toAreaIndex: number },
): Extract<EventCardResolution, { '@kind': 'GainUnitsChoice' }> | undefined {
  if (cmd['@type'] !== 'PlayEventCard') return undefined
  for (const entry of cmd.resolutions ?? []) {
    const value = entry.value
    if (value['@kind'] !== 'GainUnitsChoice') continue
    if (uiCardIdOf(entry.key) !== gesture.cardId) continue
    if (value.optionIndex !== gesture.optionIndex) continue
    if (value.areaIndex !== gesture.toAreaIndex) continue
    if (engineToUiPlanetId(value.planet) !== gesture.toUiPlanetId) continue
    return value
  }
  return undefined
}

/**
 * A granted-unit tile's DOM→scene drop → the legal `PlayEventCard`s whose resolution places THAT
 * printed option of THAT card in THAT area. Structural selection only — the whole command comes
 * back by reference, so the caller submits exactly what the server offered.
 */
export function matchGainUnitsChoice(
  legal: readonly Command[],
  gesture: { cardId: number; optionIndex: number; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(legal.filter((c) => gainUnitsChoiceIn(c, gesture) !== undefined))
}

/**
 * The printed option indexes `legal` is currently offering a `GainUnitsChoice` for, for one ui
 * `CardId` — `legal`'s own order, de-duplicated.
 */
export function grantedUnitOptionIndexesFromLegal(
  legal: readonly Command[],
  cardId: number,
): number[] {
  const seen = new Set<number>()
  const indexes: number[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PlayEventCard') continue
    for (const entry of c.resolutions ?? []) {
      const value = entry.value
      if (value['@kind'] !== 'GainUnitsChoice') continue
      if (uiCardIdOf(entry.key) !== cardId) continue
      if (seen.has(value.optionIndex)) continue
      seen.add(value.optionIndex)
      indexes.push(value.optionIndex)
    }
  }
  return indexes
}

// ── Regrouping Step 8: playing an Event card from the board ──
// Three commands are in scope and they get three matchers. All three SELECT from `legal` — none
// constructs a card list, a resolution, or a batch.

/** The Event cards a resolution-bearing command addresses, whichever of the two wire shapes it is.
 *  A thin, typed wrapper over `sc-console/core`'s `resolvedCardsOf` so this file's own call sites
 *  share one cast site rather than three. */
function eventCardsAddressedBy(cmd: Command): readonly EventCardId[] {
  return resolvedCardsOf(cmd as unknown as ResolutionBearingCommand)
}

/** Every legal `PlayEventCard` whose own `cards` group names `cardId` — the options row's source
 *  for a card selected in the tray. `>1` is reachable via the batch shape (`PlayEventCard.cards`
 *  is a `PVector<EventCardId>`; Versatile Strategy raises the per-turn execution limit to 2), so
 *  this deliberately does not narrow to "exactly one". */
export function matchPlayEventCard(
  legal: readonly Command[],
  gesture: { cardId: EventCardId },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is PlayEventCard =>
        c['@type'] === 'PlayEventCard' && eventCardsAddressedBy(c).includes(gesture.cardId),
    ),
  )
}

/** The legal `DeclineEventCards`, if the engine is still waiting on this seat's decision. */
export function matchDeclineEventCards(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c) => c['@type'] === 'DeclineEventCards'))
}

/**
 * The legal `ResolveDrawnEventCard` naming `cardId` — Accelerated Progress's second half
 * (rulesEngine `cf028d6`). At most one is ever offered:
 * `EventCardTurnQuery.pendingRecursiveResolution` names exactly one card, and
 * `legalResolveDrawnEventCard` generates only while it does.
 */
export function matchResolveDrawnEventCard(
  legal: readonly Command[],
  gesture: { cardId: EventCardId },
): GestureMatch {
  return match(
    legal.filter(
      (c) =>
        c['@type'] === 'ResolveDrawnEventCard' && eventCardsAddressedBy(c).includes(gesture.cardId),
    ),
  )
}

// ── Surprise Assault: RelocateUnitsChoice ──
// Registered as the FOURTH (last) entry of `liveGestures.ts`'s `UNIT_DROP_MATCHERS` — disjoint
// from the three matchers already there by `@type` (`PlayEventCard`/`ResolveDrawnEventCard`,
// never `MoveUnit`/`TransportUnit`/`Retreat`/`UseRecall`).

/**
 * A unit-group drag onto a destination area → the legal `PlayEventCard`/`ResolveDrawnEventCard`
 * candidates that would relocate the dragged units there, each with its `RelocateUnitsChoice`
 * substituted to carry exactly the dragged group.
 */
export function matchRelocateUnitsDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { groupId: string; toUiPlanetId: string; toAreaIndex: number; memberIndex?: number },
): GestureMatch {
  const members = index.unitsByGroup.get(gesture.groupId) ?? []
  if (members.length === 0) return match([])
  const dragged = gesture.memberIndex !== undefined ? members[gesture.memberIndex] : undefined
  const draggedUnits = dragged !== undefined ? [dragged] : members
  const draggedKeys = new Set(draggedUnits.map((u) => idKey(u)))

  const seen = new Set<string>()
  const composed: Command[] = []
  for (const c of legal) {
    if (c['@type'] !== 'PlayEventCard' && c['@type'] !== 'ResolveDrawnEventCard') continue
    const carrier = c as PlayEventCard | ResolveDrawnEventCard
    for (const entry of carrier.resolutions) {
      const offered = entry.value
      if (offered['@kind'] !== 'RelocateUnitsChoice') continue
      if (offered.areaIndex !== gesture.toAreaIndex) continue
      if (index.planetIdMap.toUi(offered.planet) !== gesture.toUiPlanetId) continue
      // Membership, not identity (mirrors `matchRetreatDrop`'s own rule above): the drag only needs
      // to name ONE unit the server already offered for this destination.
      if (!offered.units.some((u) => draggedKeys.has(idKey(u)))) continue
      const resolution: EventCardResolution = {
        '@kind': 'RelocateUnitsChoice',
        units: draggedUnits,
        planet: offered.planet,
        areaIndex: offered.areaIndex,
      }
      const next = withResolution(carrier, entry.key, resolution)
      const key = idKey(next)
      if (seen.has(key)) continue
      seen.add(key)
      composed.push(next)
    }
  }
  return match(composed)
}

// ── Combat step 2: the card-bearing start-of-battle abilities ──
// **This is a re-export, not a second derivation.** The classification itself — which command
// types are card-shaped, which UI `CardId` each names, how a tile is keyed and captioned — lives
// in the pure `live/startOfBattleAbilities.ts`, and that module is where the reasoning is
// written down.

/**
 * The legal start-of-battle ability commands for this seat, one candidate per TILE the card
 * surface will render — `legal`'s own order, indistinguishable duplicates already collapsed.
 *
 * Presence-only in the same sense `matchPassStartOfBattleAbilities` is: it filters `legal` and
 * translates nothing.
 */
export function matchStartOfBattleAbilities(
  legal: readonly Command[],
  ctx: LabelCtx,
): GestureMatch {
  return match(startOfBattleOffersFromLegal(legal, ctx).map((o) => o.command))
}

// ── In-play card panels: units held on Leadership cards (Covert Operations, Conclave Fleet) ──
// - `BuildUnitOntoLeadershipCard` — a build cart unit released onto the card in the player's
//   in-play panel.
// - `MoveUnitsFromLeadershipCard` — Covert Operations, during the holder's own Mobilize order.
// - `UseConclaveFleetReaction` — Conclave Fleet, a reaction to any Mobilize reveal.

/** The wire ids of every unit `wireView` shows held on the card named by `cardKey`
 *  (`leadershipCardKey`'s spelling), in the wire's own order. */
export function heldUnitIdsOnCard(wireView: WirePlayerView, cardKey: string): UnitId[] {
  const out: UnitId[] = []
  for (const entry of wireView.state.units) {
    const loc = entry.value.location
    if (loc?.['@kind'] === 'HeldOnLeadershipCard' && leadershipCardKey(loc.card) === cardKey) {
      out.push(entry.value.id)
    }
  }
  return out
}

/** A build-cart unit released on a Leadership card → the legal `BuildUnitOntoLeadershipCard`s for
 *  that unit type and card (the plain/special-discount pair, when a special order offers both —
 *  `selectConstructionPayment` picks between them exactly as it does for `BuildUnit`). */
export function matchBuildUnitOntoLeadershipCard(
  legal: readonly Command[],
  gesture: { unitDefId: string; cardKey: string },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is BuildUnitOntoLeadershipCard =>
        c['@type'] === 'BuildUnitOntoLeadershipCard' &&
        c.unit === gesture.unitDefId &&
        leadershipCardKey(c.card) === gesture.cardKey,
    ),
  )
}

/** The cards (by `leadershipCardKey`) that at least one legal `BuildUnitOntoLeadershipCard` would
 *  build `unitDefId` onto right now — the presence check that highlights a drop zone. */
export function leadershipCardKeysAcceptingBuild(
  legal: readonly Command[],
  unitDefId: string,
): ReadonlySet<string> {
  const keys = new Set<string>()
  for (const c of legal) {
    if (c['@type'] === 'BuildUnitOntoLeadershipCard' && c.unit === unitDefId)
      keys.add(leadershipCardKey(c.card))
  }
  return keys
}

/** A card's held stack released on a planet area → the legal `MoveUnitsFromLeadershipCard` (the
 *  open Mobilize order's active planet) or `UseConclaveFleetReaction` (one of the holder's own base
 *  areas) moving units off THAT card into THAT area. `planet` is compared in UI id space, like
 *  every other area matcher here. */
export function matchHeldUnitsDrop(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { cardKey: string; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const held = new Set(heldUnitIdsOnCard(wireView, gesture.cardKey).map((u) => idKey(u)))
  if (held.size === 0) return match([])
  const fromThisCard = (units: readonly UnitId[]) =>
    units.length > 0 && units.every((u) => held.has(idKey(u)))
  const mobilizePlanet = findFrame(wireView, 'MobilizeFrame')?.planet
  const candidates = legal.filter(
    (c): c is MoveUnitsFromLeadershipCard | UseConclaveFleetReaction => {
      if (c['@type'] === 'MoveUnitsFromLeadershipCard') {
        return (
          mobilizePlanet !== undefined &&
          engineToUiPlanetId(mobilizePlanet) === gesture.toUiPlanetId &&
          c.areaIndex === gesture.toAreaIndex &&
          fromThisCard(c.units)
        )
      }
      if (c['@type'] === 'UseConclaveFleetReaction') {
        return (
          engineToUiPlanetId(c.planet) === gesture.toUiPlanetId &&
          c.areaIndex === gesture.toAreaIndex &&
          fromThisCard(c.units)
        )
      }
      return false
    },
  )
  return match(candidates)
}

/** Whether any legal command would move units off the card named by `cardKey` at all — the
 *  presence check that makes a held-units tile draggable. */
export function heldUnitsMovableFromCard(
  legal: readonly Command[],
  wireView: WirePlayerView,
  cardKey: string,
): boolean {
  const held = new Set(heldUnitIdsOnCard(wireView, cardKey).map((u) => idKey(u)))
  if (held.size === 0) return false
  return legal.some(
    (c) =>
      (c['@type'] === 'MoveUnitsFromLeadershipCard' || c['@type'] === 'UseConclaveFleetReaction') &&
      c.units.length > 0 &&
      c.units.every((u) => held.has(idKey(u))),
  )
}

// ── Heroes: placing a revealed hero, and the Torrasque respawn ──
// A revealed Stage II hero card opens `RegroupingFrame.pendingHeroPlacements` (`HERO-BW-020`)
// and the engine offers one `PlaceHero` per legal (area, figure-to-destroy) pair; Torrasque's
// end-of-Regrouping respawn offers `RespawnHero`s plus `DeclineHeroRespawn` (`HERO-BW-030`).

export type HeroPlacementCommand = PlaceHero | RespawnHero

function isHeroPlacement(c: Command): c is HeroPlacementCommand {
  return c['@type'] === 'PlaceHero' || c['@type'] === 'RespawnHero'
}

/** The hero placements in `legal` (both kinds), in legal order. */
export function heroPlacementsFromLegal(legal: readonly Command[]): HeroPlacementCommand[] {
  return legal.filter(isHeroPlacement)
}

/** A hero tile released on a planet area → the legal `PlaceHero`/`RespawnHero`s into THAT area.
 *  Several when the engine offers a choice of which own unit to destroy to free the figure
 *  (`HERO-BW-050`); the caller opens the chooser then. `planet` compared in UI id space. */
export function matchHeroDrop(
  legal: readonly Command[],
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(
    heroPlacementsFromLegal(legal).filter(
      (c) =>
        engineToUiPlanetId(c.planet) === gesture.toUiPlanetId &&
        c.areaIndex === gesture.toAreaIndex,
    ),
  )
}

/** The legal `DeclineHeroRespawn`, when Torrasque's respawn may be refused right now. */
export function matchDeclineHeroRespawn(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is DeclineHeroRespawn => c['@type'] === 'DeclineHeroRespawn'))
}

// ── Brood War installation tokens: `PlaceInstallation` (sc-boardgame/ui-browser#100) ──
// A Leadership card that "places an installation" — The Overmind / Warp Gate after their
// holder's starting units land at Setup, Cerebrate Doggath when it is revealed at Regrouping
// (BW10.9) — leaves a `pendingInstallationDecision` on the `SetupFrame`/`RegroupingFrame`, and
// the engine then offers the owing player one `PlaceInstallation{player, planet, areaIndex}` per
// legal area (`LegalCommandGenerator.legalPlaceInstallations`: every area of every placed planet
// that its own `Decider` accepts — friendly, no base/installation, not a flying area).

/** An area released on (or tapped) → the legal `PlaceInstallation` into THAT area. `planet` is
 *  compared in UI id space (`engineToUiPlanetId`), like every other area matcher in this file. At
 *  most one ever matches — the command carries nothing else to vary. */
export function matchPlaceInstallation(
  legal: readonly Command[],
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is PlaceInstallation =>
        c['@type'] === 'PlaceInstallation' &&
        c.areaIndex === gesture.toAreaIndex &&
        engineToUiPlanetId(c.planet) === gesture.toUiPlanetId,
    ),
  )
}

/** What the staging tile needs to know about the installation the viewer owes the board. */
export interface InstallationPlacementOffer {
  /** The wire `InstallationDefId` the open decision names — `null` only if a legal
   *  `PlaceInstallation` is on offer but no frame carries the decision (a wire this client does not
   *  expect; the tile then still renders, generically named, rather than hiding a legal move). */
  installation: string | null
  /** How many areas the engine offers — never 0 (no offer at all is `null`, not this). */
  areaCount: number
}

/**
 * Whether the viewer owes an installation placement right now, and of what — a presence check over
 * `legal` (the gate: the legal set is the viewer's own, so a `PlaceInstallation` in it means the
 * decision names him), with the token's TYPE read from whichever frame holds the decision. `null`
 * whenever no `PlaceInstallation` is legal, which is every base-game state and every other seat.
 */
export function installationPlacementOffer(
  legal: readonly Command[] | null,
  wireView: WirePlayerView | null,
): InstallationPlacementOffer | null {
  if (!legal) return null
  const areaCount = legal.filter((c) => c['@type'] === 'PlaceInstallation').length
  if (areaCount === 0) return null
  const pending =
    (wireView && findFrame(wireView, 'RegroupingFrame')?.pendingInstallationDecision) ||
    (wireView && findFrame(wireView, 'SetupFrame')?.pendingInstallationDecision) ||
    null
  return { installation: pending?.installation ?? null, areaCount }
}

/** A short readable name for an installation type the catalog cannot name (no live session, or an
 *  id it does not list) — `cerebrate_token` → `Cerebrate`. The catalog's own `printedName` is
 *  preferred wherever it is reachable; this is only the fallback. */
export function installationFallbackName(type: string): string {
  const words = type
    .replace(/_token$/, '')
    .split('_')
    .filter(Boolean)
  return words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ') || 'Installation'
}

// ── Brood War owed board tokens: `PlaceConquestPointToken` (Tactical Mastery) ──
// Tactical Mastery (BW10.12) owes its holder special conquest-point tokens at Regrouping, and
// the engine offers one `PlaceConquestPointToken{player, planet, areaIndex}` per area that still
// provides no conquest points. Mandatory, no decline.

/**
 * The catalog lookups this section needs — `CatalogIndex.leadershipCard`, narrowed so tests can
 * pass a two-line fake.
 */
export interface LeadershipCardLookup {
  leadershipCard(
    id: LeadershipCardId,
  ):
    | { printedName?: string; effects?: readonly { kind: string; [k: string]: unknown }[] }
    | undefined
}

/** An area released on (or tapped) → the legal `PlaceConquestPointToken` into THAT area. */
export function matchPlaceConquestPointToken(
  legal: readonly Command[],
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(
    legal.filter(
      (c): c is PlaceConquestPointToken =>
        c['@type'] === 'PlaceConquestPointToken' &&
        c.areaIndex === gesture.toAreaIndex &&
        engineToUiPlanetId(c.planet) === gesture.toUiPlanetId,
    ),
  )
}

/** What the conquest-point staging tile needs to know. */
export interface ConquestPointTokenOffer {
  /** How many tokens the viewer still owes, as the engine derives it — or `null` when the card's
   *  printed count is not readable here (no catalog); the tile then shows no count. Never 0. */
  owed: number | null
  /** How many areas the engine offers — never 0 (no offer at all is `null`, not this). */
  areaCount: number
}

/**
 * Whether the viewer owes Tactical Mastery tokens right now — a presence check over `legal` (the
 * gate), with the count still owed derived exactly as the engine's own
 * `LeadershipChoiceQuery.conquestPointTokensOwed` does: the printed `tokens` of the viewer's
 * chosen card whose first effect is `PlacesConquestPointTokensAtResolution`, minus the tokens he
 * already placed (`GameState.conquestPointTokens` entries he owns), capped by the areas still
 * eligible — which is exactly the offered area count, since the engine offers every eligible
 * area.
 */
export function conquestPointTokenOffer(
  legal: readonly Command[] | null,
  wireView: WirePlayerView | null,
  catalog: LeadershipCardLookup | null | undefined,
): ConquestPointTokenOffer | null {
  if (!legal) return null
  const areaCount = legal.filter((c) => c['@type'] === 'PlaceConquestPointToken').length
  if (areaCount === 0) return null
  const viewer = wireView?.player
  const me = viewer ? wireView!.state.players?.find((p) => p.key === viewer)?.value : undefined
  let printed: number | null = null
  for (const card of me?.chosenLeadershipCards ?? []) {
    const effect = catalog?.leadershipCard(card)?.effects?.[0]
    if (
      effect?.kind === 'PlacesConquestPointTokensAtResolution' &&
      typeof effect.tokens === 'number'
    ) {
      printed = effect.tokens
      break
    }
  }
  if (printed === null) return { owed: null, areaCount }
  const placed = (wireView?.state.conquestPointTokens ?? []).filter(
    (e) => e.value.id.owner === viewer,
  ).length
  const owed = Math.min(printed - placed, areaCount)
  return { owed: owed > 0 ? owed : null, areaCount }
}

// ── Brood War: the Defend order & guard tokens (BW6) ──
// The board side of the Defend order (`DEF-BW-010`…`040`).

/** The open `DefendFrame`, when it is the top frame — the Planning path (`UseDefendOrder`) and
 *  Fortified Position's Regrouping path alike. `undefined` otherwise. */
export function openDefendFrame(
  wireView: WirePlayerView | null | undefined,
): DefendFrame | undefined {
  if (!wireView) return undefined
  const frame = safeTopFrame(wireView)
  return frame?.['@kind'] === 'DefendFrame' ? (frame as DefendFrame) : undefined
}

/** Every `UseDefendOrder` the server offers — one per area of the viewer's that may take it. */
export function defendOrderOffersFromLegal(
  legal: readonly Command[] | null | undefined,
): UseDefendOrder[] {
  return (legal ?? []).filter((c): c is UseDefendOrder => c['@type'] === 'UseDefendOrder')
}

/** The legal `UseDefendOrder`s on a planet (one per offered area) — whether a planet click's
 *  chooser shows its "Defend order" row. */
export function matchUseDefendOrderOnPlanet(
  legal: readonly Command[],
  gesture: { uiPlanetId: string },
): GestureMatch {
  return match(
    defendOrderOffersFromLegal(legal).filter(
      (c) => engineToUiPlanetId(c.planet) === gesture.uiPlanetId,
    ),
  )
}

/** The Defend coin released on (or dropped into) an area → the legal `UseDefendOrder` for it. */
export function matchUseDefendOrder(
  legal: readonly Command[],
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(
    defendOrderOffersFromLegal(legal).filter(
      (c) =>
        c.areaIndex === gesture.toAreaIndex &&
        engineToUiPlanetId(c.planet) === gesture.toUiPlanetId,
    ),
  )
}

/** Whether `(toUiPlanetId, toAreaIndex)` is the open Defend order's own area. */
function isDefendedArea(
  frame: DefendFrame,
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): boolean {
  return (
    frame.areaIndex === gesture.toAreaIndex &&
    engineToUiPlanetId(frame.planet) === gesture.toUiPlanetId
  )
}

/**
 * A unit drop while a Defend order is open → the legal `MoveUnitForDefend` (the unit already on the
 * defended planet) or `TransportUnitForDefend` (from another planet, one candidate per route that
 * reaches the defended planet — several ⇒ the chooser). Only a drop ON the defended area matches.
 * The dragged-unit narrowing and its whole-group fallback are `matchUnitDrop`'s, for its reasons.
 */
export function matchDefendUnitDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  wireView: WirePlayerView | null,
  gesture: { groupId: string; toUiPlanetId: string; toAreaIndex: number; memberIndex?: number },
): GestureMatch {
  const frame = openDefendFrame(wireView)
  if (!frame || !isDefendedArea(frame, gesture)) return match([])
  const members = index.unitsByGroup.get(gesture.groupId) ?? []
  if (members.length === 0) return match([])
  const dragged = gesture.memberIndex !== undefined ? members[gesture.memberIndex] : undefined
  const memberKeys = new Set((dragged ? [dragged] : members).map((u) => idKey(u)))
  const candidates = legal.filter((c): c is MoveUnitForDefend | TransportUnitForDefend => {
    if (c['@type'] === 'MoveUnitForDefend') return memberKeys.has(idKey(c.unit))
    if (c['@type'] === 'TransportUnitForDefend') {
      return (
        memberKeys.has(idKey(c.unit)) && routeTouchesPlanet(index, c.route, gesture.toUiPlanetId)
      )
    }
    return false
  })
  return match(candidates)
}

/** Whether `(toUiPlanetId, toAreaIndex)` is the open Defend order's area (where its guard token goes). */
export function isOpenDefendArea(
  wireView: WirePlayerView | null,
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): boolean {
  const frame = openDefendFrame(wireView)
  return !!frame && isDefendedArea(frame, gesture)
}

/** The staging panel's "Done" button (or its automatic finish) — the bare `PassDefendMoveUnits`
 *  offer, which places the guard token on the defended area and ends the order. */
export function matchPassDefendMoveUnits(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is PassDefendMoveUnits => c['@type'] === 'PassDefendMoveUnits'))
}

/** What the Defend staging panel shows while the viewer's own Defend order is open. */
export interface DefendInProgress {
  /** Engine planet id and area of the defended area. */
  planet: string
  areaIndex: number
  /** How many units this order already moved in (`DefendFrame.movedThisOrder`). */
  moved: number
  /** Whether any `MoveUnitForDefend`/`TransportUnitForDefend` is still offered. */
  canMoveMore: boolean
}

/** The viewer's open Defend order — gated on the server offering `PassDefendMoveUnits`, which it
 *  does exactly for the order's own player while the frame is open. */
export function defendInProgress(
  legal: readonly Command[] | null | undefined,
  wireView: WirePlayerView | null | undefined,
): DefendInProgress | null {
  if (!legal) return null
  const frame = openDefendFrame(wireView)
  if (!frame) return null
  if (!legal.some((c) => c['@type'] === 'PassDefendMoveUnits')) return null
  return {
    planet: frame.planet,
    areaIndex: frame.areaIndex,
    moved: frame.movedThisOrder?.length ?? 0,
    canMoveMore: legal.some(
      (c) => c['@type'] === 'MoveUnitForDefend' || c['@type'] === 'TransportUnitForDefend',
    ),
  }
}
