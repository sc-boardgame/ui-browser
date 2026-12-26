/**
 * commandBridge — the gesture→command bridge (hookup Phase 3, Stream C, doc 03 §3.1).
 *
 * PURE matching + one submit path. The matchers turn a map gesture (a unit-group drop, a planet
 * click, an order-stack click, a Setup area click) into the set of legal wire `Command`s that
 * gesture could mean, by STRUCTURALLY selecting from the server-offered legal set — never by
 * constructing field values the server didn't offer, and never by evaluating a rule. "Can I do
 * this here?" is answered solely by "does a matching command exist in `liveStore.legal`" (the one
 * non-negotiable — no client-side rulebook, doc 03).
 *
 * `submitDirect` is the only impure function: it wraps `session.submit()` and classifies the
 * result into the three outcome shapes the map surfaces need (mirrors `src/console/submit.ts`'s
 * classifier discipline and `src/console/sessionActions.ts`'s typed-transport-error → message
 * mapping — re-expressed here rather than imported, because those console modules live outside the
 * `live → console` import allowance, which only permits `consoleStore`/`connectionConfig`).
 */
import { isRepeatSubmit, trackSubmit } from './submitGuard'
import {
  ApiVersionError,
  AuthError,
  BadRequestError,
  ForbiddenError,
  HttpStatusError,
  ServerUnreachableError,
  COMMAND_SPECS,
  idKey,
  topFrame,
} from 'sc-console/core'
import type {
  BaseId,
  BuildBase,
  BuildTransport,
  BuildUnit,
  BuildWorkers,
  ChooseFaction,
  ChooseLeadershipCard,
  Command,
  CommandType,
  DeclineBasePlacement,
  DeclineStrategyChoice,
  DestroyBase,
  DestroyTransport,
  DestroyUnit,
  EventCardId,
  EventCardResolution,
  ExecuteOrder,
  LiftBase,
  ModuleType,
  MoveUnit,
  PassBuildStep,
  PassResearchStep,
  PaymentWire,
  PlaceBase,
  PlaceOrder,
  PlaceStartingForces,
  PlayEventCard,
  PlayerView as WirePlayerView,
  PurchaseBuildingOrModule,
  PurchaseTechnology,
  Race,
  Upgrade,
  Retreat,
  ChoosePsiDisruptorPlanet,
  RetreatFromPsiDisruptor,
  RevealOrder,
  Rejection,
  RouteId,
  SubmitResult,
  TakeEventCardOption,
  TransportId,
  TransportUnit,
  UnitId,
  UseIndustrialStrategy,
  UseRecall,
  WithdrawCloakedUnit,
  DeclineCloakWithdrawal,
} from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { engineToUiPlanetId, uiToEnginePlanetId } from './projection/planetIdMap'
// [Iteration 7, Stream B, doc 03 §4 — milestone B.3] Own import line, own section at the BOTTOM of
// this file (see that section's header), added ADDITIVELY per this file's append-only rule while
// Streams A/C append their own matchers concurrently. No existing import line is touched.
import type { PlacePlanet, Side } from 'sc-console/core'
// [Iteration 11, M3/M4 — doc `.../iteration11/01-architecture.md` §4.2] Own import lines, own
// section at the BOTTOM of this file (see that section's header), added ADDITIVELY per this file's
// append-only rule. No existing import line is touched.
import { resolvedCardsOf } from 'sc-console/core'
import type { ResolutionBearingCommand } from 'sc-console/core'
// [Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] Own import line,
// own section at the BOTTOM of this file (see that section's header) — added ADDITIVELY per this
// file's append-only rule while sibling milestones append their own matchers concurrently. No
// existing import line is touched.
import { uiEventCardId } from './projection/projectCatalog'

/** The result of a gesture→command match. */
export interface GestureMatch {
  /** All legal commands this gesture could mean (0 = inert, 1 = direct submit, >1 = chooser). */
  candidates: Command[]
  /**
   * True when at least one candidate's command type carries `editable` aspects (payment / cardSet
   * / …) per `COMMAND_SPECS` — meaning it must route through the console confirm/editor flow
   * (Stream D / M4) rather than a direct submit. Computed honestly; for every direct-submit type
   * this milestone handles (MoveUnit/TransportUnit/PlaceOrder/RevealOrder/ExecuteOrder/
   * TakeEventCardOption/PlaceBase/DeclineBasePlacement) it is always `false`.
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
 * [Iter. 6, M4] The ONE unit a `(groupId, memberIndex)` drag names, when it can be resolved —
 * `index.unitsByGroup.get(groupId)![memberIndex]`. Exported because the shared unit-drop resolver
 * (`liveGestures.submitUnitDrop`) resolves it ONCE and hands the same value to every matcher, so
 * two matchers can never disagree about which unit was picked up.
 *
 * `undefined` for three distinct reasons, all of which every caller must treat identically as
 * "the gesture doesn't name a specific unit": no `memberIndex` at all (mock mode never sets one —
 * doc 02 §2.3), an unknown group id, or an OUT-OF-RANGE index (a stale index after the group
 * shrank). Each matcher decides for itself what that means — `matchUnitDrop` widens back to the
 * whole group, `matchRetreatDrop` skips its membership filter (doc 03 §2.2) — and in both cases
 * the degrade is toward OFFERING more, never toward an inert map.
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
 *
 * A **z-axis route's does not**: `uiRouteByRouteId` carries only its MAJOR end's snap id
 * (`zaxis-<majorPlanet>-<d>`, see `galaxyLayout.ts`'s own note on the field), because that map
 * exists to address the one stub a route marker is drawn on. Reading endpoints off it made every
 * drop onto a z-axis route's MINOR end unmatchable — sc-boardgame/ui-browser#36, where Vyctor V is
 * the minor end of both its z-axis routes, so no zergling could ever be dragged onto it and the
 * gesture reported "no legal move for this unit" over a `TransportUnit` the server was offering.
 * `layout.zAxisRoutes` is the field that carries BOTH ends, so z-axis routes are answered there
 * and the id is never parsed for them. Degrades to the id parse when the layout carries no
 * geometry for the route (a hand-built index in a test), which is the pre-existing behaviour.
 */
function routeTouchesPlanet(index: ProjectionIndex, routeId: number, uiPlanetId: string): boolean {
  const zAxis = index.layout?.zAxisRoutes?.find((r) => r.id === routeId)
  if (zAxis) return zAxis.ends.some((e) => e.uiPlanetId === uiPlanetId)
  const uiRouteId = index.uiRouteByRouteId.get(routeId)
  return uiRouteId !== undefined && uiRouteId.split('-').slice(1).includes(uiPlanetId)
}

/**
 * A unit-group drop → the legal `MoveUnit`/`TransportUnit` commands it could mean.
 *  - same planet as the group's source ⇒ `MoveUnit` candidates (one per group member the server
 *    offers a move for, into `toAreaIndex`).
 *  - a different planet ⇒ `TransportUnit` candidates whose route actually reaches the drop planet
 *    (several legal routes for one unit ⇒ several candidates → the chooser).
 * Equality on the composite `UnitId` is via `idKey`. Ui↔engine planet mapping via `index`.
 *
 * [Iter. 6, A1] `gesture.memberIndex`, when present, narrows the candidate set to the ONE
 * dragged unit — `index.unitsByGroup.get(groupId)![memberIndex]` — instead of every member of
 * the group. An absent or OUT-OF-RANGE index falls back to the whole group deliberately: a stale
 * index must degrade to the pre-Iteration-6 chooser behaviour, never to a map where nothing can
 * be dragged. `memberIndex` is unset in mock mode (doc 02 §2.3), so mock always takes the
 * whole-group path here — unchanged from before this stream.
 */
export function matchUnitDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { groupId: string; toUiPlanetId: string; toAreaIndex: number; memberIndex?: number },
): GestureMatch {
  const members = index.unitsByGroup.get(gesture.groupId) ?? []
  if (members.length === 0) return match([])
  const dragged =
    gesture.memberIndex !== undefined ? members[gesture.memberIndex] : undefined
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
  return match(candidates)
}

// ── Retreat (Iteration 6, Stream B — docs .../iteration6/03-retreat-drag.md) ─────────────────

/**
 * A unit drop during a pending retreat → the legal `Retreat` commands it could mean.
 *
 * Destination resolution mirrors `matchUnitDrop`'s exactly:
 *  - `route` absent (wire `null`) ⇒ a same-planet retreat: the drop planet must BE the dragged
 *    unit's own planet.
 *  - `route` present ⇒ a cross-route retreat: the route must actually reach the drop planet (same
 *    `routeTouchesPlanet` helper, so a z-axis route's minor end resolves here too — see #36).
 *
 * TWO things make it differ from every other matcher in this file. Both are deliberate; a reader
 * who assumes `matchUnitDrop`'s shape here will read each of them as a bug.
 *
 * **1 — the drag names the DESTINATION, not the units (doc 03 §2.2).** `Retreat` carries
 * `units: List<UnitId>` (doc 01 §4.3), chosen afterwards in the picker. So *which* unit the player
 * grabbed does not determine what is submitted — it only expresses "retreat, that way". The
 * dragged unit is used for exactly one thing: deciding whether the gesture means a retreat AT ALL.
 * A legal `Retreat`'s own `units` list is a server-offered field, so filtering on membership is a
 * structural selection, not a rule — without it, dragging an *opponent's* token, or a unit not in
 * the battle, would offer a retreat. If `draggedUnit` can't be resolved (mock mode, or a stale
 * `memberIndex` — see `draggedUnitOf`), the filter is SKIPPED: degrade to offering the retreat,
 * never to an inert map (the same defensive posture as `matchUnitDrop`'s whole-group fallback).
 *
 * **2 — the candidates are COLLAPSED before they are offered (doc 03 §2.3).** The engine
 * enumerates `combinations(ownUnits, requiredCount) × destinations`
 * (`LegalCommandGenerator.java:1612-1663`), so 5 units owing a 2-unit retreat with 3 destinations
 * is `C(5,2) × 3 = 30` legal `Retreat`s — all the same `@type`, most differing only in `units`.
 * Offering those raw would produce a 30-row chooser of near-identical labels. This collapses by
 * the command's own `groupBy` key, `['route', 'destAreaIndex']` (doc 01 §2), keeping the FIRST
 * candidate per key as the representative. The console does the same collapse for the same command
 * (`grouping.ts` / `menuNav.ts:52` — a collapsed-count leaf standing in for N candidates); the KEY
 * is reproduced here, not the code, because `grouping.ts` is a console-internal module outside the
 * `live → console` import allowance (which permits only `consoleStore`/`connectionConfig`).
 *
 * **Discarding the other candidates loses nothing, and that is not an assumption.** The picker
 * rewrites `units` wholesale through core's own `withRetreatUnits`, so ANY representative for a
 * given (route, destArea) reaches the same submittable command set — the discarded siblings differ
 * from the kept one only in the one field the picker is about to overwrite.
 *
 * After collapsing, a drop on one area normally yields EXACTLY ONE candidate → straight to the
 * picker. Two only when the same area is reachable both directly and across a route, which is a
 * real ambiguity and correctly goes to the chooser.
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

  // Difference 2 — the collapse. `RouteId` is a bare integer on the wire (doc 01 §6), so `route`
  // interpolates as a scalar and this key is safe; a composite/object route would silently
  // stringify to `[object Object]` and collapse EVERY route into one row (doc 05 §6's predicted
  // subtle bug). `?? 'same'` distinguishes a same-planet retreat (`route: null`) from route 0.
  const byDest = new Map<string, Retreat>()
  for (const c of matching) {
    const key = `${c.route ?? 'same'}|${c.destAreaIndex}`
    if (!byDest.has(key)) byDest.set(key, c)
  }
  return match([...byDest.values()])
}

// ── Psi-Disruptor (Brood War Stage III Leadership card) ─────────────────────────────────────
//
// `ChoosePsiDisruptorPlanet` is a planet click; `RetreatFromPsiDisruptor` is a unit drag off the
// chosen planet, the same gesture as a battle `Retreat`. Its `units` are fixed by the engine (every
// unit the player controls on that planet), so the drag only names the destination: the route
// must reach the drop planet and `destAreaIndex` must be the drop area. Both select the server's
// own offer verbatim.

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

// ── Recall / LiftBase (Iteration 6, Stream C — docs .../iteration6/04-other-movers.md) ───────
//
// Both frame-gated on the open `MobilizeFrame`, exactly like `matchBuildUnitDrop` gates on the
// open `BuildFrame` — NOT `matchUnitDrop`'s same-planet-as-source shape. `UseRecall`'s wire fields
// are byte-identical to `MoveUnit`'s (`player, order, unit, destAreaIndex`), which is the trap doc
// 04 §2 calls out: unlike `MoveUnit`, `UseRecall`'s SOURCE planet is unconstrained
// (`LegalCommandGenerator.java:1101-1124` offers it for a unit on ANY planet the player controls),
// so `matchUnitDrop`'s same-planet branch would silently exclude the interesting case — recalling
// a unit from across the galaxy. With the source unconstrained, `destAreaIndex` alone is not
// enough either (area indices are not globally unique), so both matchers below confirm the DROP
// planet IS the open frame's planet before filtering by area — the same false-positive guard
// `matchBuildUnitDrop` already uses for `BuildUnit`.
//
// `MobilizeFrame['@kind']`/`.planet` were read from `sc-console/core`'s own `view.d.ts` before
// writing this guard (doc 04 §2's own instruction, doc 05 §6's named risk) rather than copied from
// the doc's sketch — they matched it exactly (`'@kind': 'MobilizeFrame'`, `planet: PlanetId`), so
// no drift was found here.

/**
 * `topFrame(wireView)`, but tolerant of a `wireView` whose `state.flow` isn't populated —
 * `topFrame` itself indexes straight into `view.state.flow.stack` with no guard. A REAL projected
 * view always has this (`state`/`flow` are non-optional on the wire type); this exists for the
 * same reason `draggedUnitOf`/`matchUnitDrop`'s fallbacks exist — an incomplete precondition
 * degrades to "found nothing" rather than throwing, here specifically because `matchRecallDrop`
 * is invoked on EVERY unit drop (via `UNIT_DROP_MATCHERS`), including call sites/fixtures built
 * before any matcher read `wireView` at all (doc 04 §2's `wireView` was carried unused until this
 * stream — see `liveGestures.ts`'s `UnitDropGesture` doc comment).
 */
function safeTopFrame(wireView: WirePlayerView) {
  return wireView.state?.flow ? topFrame(wireView) : undefined
}

/**
 * A unit drop while a `MobilizeFrame` is open → the legal `UseRecall` for that unit + area, if any
 * (doc 04 §2). Takes `WirePlayerView` (not `ProjectionIndex`) for the same reason
 * `matchBuildUnitDrop` does: only the open frame knows which planet a `destAreaIndex` is an index
 * INTO. Registered in `liveGestures.ts`'s `UNIT_DROP_MATCHERS` alongside `matchUnitDrop`/
 * `matchRetreatDrop` — when both a Move and a Recall are legal for one drop the chooser shows
 * both, which is correct: they consume different resources (`MobilizeFrame.recallUsed` is once
 * per order, never read here — the presence check over `legal` is all this needs).
 */
export function matchRecallDrop(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { draggedUnit: UnitId | undefined; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = safeTopFrame(wireView)
  const framePlanet = top && top['@kind'] === 'MobilizeFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId) return match([])
  if (!gesture.draggedUnit) return match([])
  const key = idKey(gesture.draggedUnit)
  return match(
    legal.filter(
      (c): c is UseRecall =>
        c['@type'] === 'UseRecall' && idKey(c.unit) === key && c.destAreaIndex === gesture.toAreaIndex,
    ),
  )
}

/**
 * A `'base'` token drop while a `MobilizeFrame` is open → the legal `LiftBase` for that area, if
 * any (doc 04 §3). No `BaseId` identity check is needed or possible: `BaseId` is not projected
 * today (`projectView.ts`'s `PlanetState.base` carries only `{ownerId, areaIndex}`, doc 04 §3.2),
 * and it doesn't need to be — at most one base exists per planet (`BaseAlreadyOnPlanet`), and this
 * matcher is already gated on the open frame's OWN planet, so filtering by `destAreaIndex` alone
 * can never cross-match a different planet's base. Whether the destination is "genuinely
 * friendly" (`Command.java:182-186`) and not merely empty is the server's alone to decide — this
 * only asks whether a matching `LiftBase` was already offered.
 */
export function matchLiftBase(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = safeTopFrame(wireView)
  const framePlanet = top && top['@kind'] === 'MobilizeFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId) return match([])
  return match(
    legal.filter((c): c is LiftBase => c['@type'] === 'LiftBase' && c.destAreaIndex === gesture.toAreaIndex),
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
 * Whether the VIEWER (`wireView.player`) owns the **top** token of `enginePlanetId`'s order stack.
 *
 * Used by `orderStackActionable`'s post-reveal follow-up branch (§3.4): the revealed order's own
 * planet cannot be read off `matchRevealedFollowUp`'s candidates — `ExecuteOrder`/
 * `TakeEventCardOption` carry only the redacted `OrderId`, never a planet — so the follow-up
 * affordance is anchored to "does the viewer own the top token here" instead, which is true for
 * exactly the one planet that was just revealed (a reveal only ever exposes the viewer's own top
 * token).
 *
 * A token's back (its `owner`) and its position in the stack are public — inspectable by every
 * viewer, including the order's own owner — but its face (its type, and therefore its whole
 * `OrderId`) is never exposed to anyone until it is executed (`PLAN-BG-060`; `docs/architecture.md
 * §6`; the view projector's own `RedactedOrder` doc: *"the token's type — and its `OrderId`
 * entirely — is never included, for any viewer, not even the order's own owner"*). `orderStacks`
 * is bottom-to-top, so the top token is the last entry — the one a `RevealOrder`/`ExecuteOrder`
 * acts on (`EXEC-BG-020`).
 *
 * `matchRevealOrder` below no longer needs this: engine commit `bf6039b` changed `RevealOrder` to
 * name only the (public) `planet`, so that matcher can now filter `legal` on planet directly, the
 * same structural match every other planet-targeted matcher in this file already used. See that
 * function's doc comment for what changed and why this one predates it.
 */
export function viewerOwnsTopOrder(wireView: WirePlayerView, enginePlanetId: string): boolean {
  const stack = wireView.orderStacks.find((e) => e.key === enginePlanetId)?.value
  if (stack === undefined || stack.length === 0) return false
  return stack[stack.length - 1]!.owner === wireView.player
}

/**
 * An order-stack (top-token) click → the legal `RevealOrder` for THAT planet, if any (see §3.4).
 *
 * Engine commit `bf6039b` (doc .../iteration5/07 §B2) changed `Command.RevealOrder` from naming
 * the order by `OrderId` (which bakes in the order's type — hidden from every viewer, including
 * its own owner, `PLAN-BG-060`) to naming only the (public) `planet`; the engine now resolves the
 * top-of-stack order itself (`EXEC-BG-020` — always unambiguous). That is what makes this a
 * structural, planet-keyed filter, exactly like `matchPlaceOrder`/`matchPlaceBase` above: no
 * client-side legality logic, just "does `legal` contain a `RevealOrder` for this planet".
 *
 * Before that engine change, `RevealOrder` could not be bound to a clicked planet at all — the
 * face-down type↔planet join is a memory element the engine withheld by design, so every legal
 * reveal had to be offered as one undifferentiated chooser (two attempts to reconstruct the join
 * client-side were tried and reverted; see doc .../iteration5/07 §B2 for the full history). That
 * limitation is gone; this matcher no longer works around it.
 *
 * `PLAN-BG-060` is otherwise untouched: a face-down order's TYPE remains hidden until it flips,
 * and `RevealOrder` never carries that field, so there is nothing here to leak — do not
 * "helpfully" add a type label to a face-down order anywhere downstream of this match.
 *
 * More than one legal `RevealOrder` for the SAME planet is not expected (`legalRevealOrders`
 * offers at most one per revealable planet) but is not assumed away either: if it ever happened,
 * every match is still returned, and the caller (`handleOrderStackClick`) falls back to the
 * chooser rather than guessing which one to submit.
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
 * alone. The follow-up click used to direct-submit that single candidate, so the player who meant
 * to execute silently drew an Event card instead and never saw why. The engine's own offer is
 * the whole decision here: this only explains the absence, it never decides legality.
 */
export function revealedFollowUpNote(
  legal: readonly Command[],
  wireView: WirePlayerView,
): string | null {
  const { candidates } = matchRevealedFollowUp(legal)
  if (candidates.some((c) => c['@type'] === 'ExecuteOrder')) return null
  const take = candidates.find((c): c is TakeEventCardOption => c['@type'] === 'TakeEventCardOption')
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

/** The legal `DeclineBasePlacement`, if any — surfaced alongside `matchPlaceBase` in the chooser
 *  (doc 03 §3.5). Kept a separate matcher so the area-click handler can append it. */
export function matchDeclineBase(legal: readonly Command[]): GestureMatch {
  const candidates = legal.filter(
    (c): c is DeclineBasePlacement => c['@type'] === 'DeclineBasePlacement',
  )
  return match(candidates)
}

// ── Starting forces (Iteration 7, Stream C, doc 05 §4) ───────────────────────────────────────
//
// The one Setup gesture that cannot submit on release (doc 05 §1): the command carries every
// starting unit's area assignment plus the transport's route, all at once, composed locally in
// `startingForcesStore` and submitted only once every field is filled in. This matcher does NOT
// take loose (planet, area, route) fields the way every other matcher in this file does — it
// takes the DRAFT COMMAND itself and finds it, verbatim, in `legal` by exact, ORDER-SENSITIVE
// array equality. A permutation of the same multiset must NOT match: `unitAreaIndexes` is
// index-aligned with the faction's roster (doc 05 §2), so `[0,1,2]` and `[2,1,0]` are two
// different, non-interchangeable assignments even though they contain the same numbers.
//
// This is a presence check, not a rule (hookup guide §3.1): the engine enumerates the entire
// assignment space (`areaIndexCombinations`, doc 01 §3), so a legal composition is always present
// and an illegal one (over an area's unit limit, `GAL-BG-160`) is always absent — nothing here
// evaluates that limit itself. Confirm (`live/hud/CommandsArea.tsx`'s `StartingForcesConfirmRow`)
// is enabled iff this returns EXACTLY ONE candidate, and submits THAT candidate, verbatim — never
// the draft (doc 05 §4: "submitting the server's own object keeps the 'only ever select, never
// construct' property literally true").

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

// ── entity click → Destroy (Iteration 6, Stream F, doc 08 §2) ───────────────────────────────
//
// A presence check over `legal`, never an ownership comparison — no `ownerId === localPlayerId`
// anywhere below (doc 08 §2). An entity offers a destroy IFF a legal `Destroy*` command already
// names it: that is strictly MORE correct than an ownership test, since it also excludes the
// player's OWN entities during a battle (`CannotDestroyDuringBattle`) and anything else the
// engine decides, with no rule restated client-side. `idKey` compares the composite ids
// structurally (`UnitId`/`BaseId`/`TransportId` are all plain objects on the wire), exactly like
// `matchUnitDrop`'s member-key filter above. None of the three `Destroy*` types carries an
// `editable` aspect, so `needsConfirm` is always `false` here — the confirmation the player sees
// (doc 09) is a UI safety gate `liveGestures.ts` adds on top, never the console's editor mailbox.

/** A clicked unit → the legal `DestroyUnit` naming it, if any. */
export function matchDestroyUnit(legal: readonly Command[], unit: UnitId): GestureMatch {
  const key = idKey(unit)
  return match(legal.filter((c): c is DestroyUnit => c['@type'] === 'DestroyUnit' && idKey(c.unit) === key))
}

/** A clicked base marker → the legal `DestroyBase` naming it, if any. */
export function matchDestroyBase(legal: readonly Command[], base: BaseId): GestureMatch {
  const key = idKey(base)
  return match(legal.filter((c): c is DestroyBase => c['@type'] === 'DestroyBase' && idKey(c.base) === key))
}

/** A clicked transport (route marker) → the legal `DestroyTransport` naming it, if any. */
export function matchDestroyTransport(legal: readonly Command[], transport: TransportId): GestureMatch {
  const key = idKey(transport)
  return match(
    legal.filter((c): c is DestroyTransport => c['@type'] === 'DestroyTransport' && idKey(c.transport) === key),
  )
}

/**
 * A build-tile DOM→scene drop → the legal `BuildUnit` for that unit type + area (doc 03 §3.5 /
 * doc 04 §4.1). `BuildUnit`'s wire shape (`rulesEngine/docs/api-reference.md` §3.4) carries NO
 * `planet` field — only `areaIndex`, which is only meaningful for whichever planet currently has
 * the open `BuildFrame` (there is at most one at a time — it is a sub-frame of the acting
 * player's single Execution turn). Deviation from doc 03 §3.1's sketched signature
 * `(legal, index, gesture)`: this takes the wire `WirePlayerView` instead of `ProjectionIndex`
 * (`index` has no planet-per-area data to check against; `wireView`'s `topFrame` does, via
 * `BuildFrame.planet`) — without that check, dropping on planet X's area 0 while the active
 * `BuildFrame` planet is Y would still structurally match Y's `BuildUnit` for area 0, a genuine
 * false-positive risk given areaIndex numbering isn't globally unique. Matching therefore first
 * confirms the drop planet IS the frame's planet, then filters by unit type + area.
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
      c['@type'] === 'BuildUnit' && c.unit === gesture.unitDefId && c.areaIndex === gesture.toAreaIndex,
  )
  return match(candidates)
}

/** UnitDefIds with at least one legal `BuildUnit` right now, regardless of area — the
 *  presence-check that drives `BuildableUnits`' draggable-vs-inert affordance (doc 04 §4.4): no
 *  client-side rulebook, just "does ANY matching legal command exist". */
export function buildableUnitDefIds(legal: readonly Command[]): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const c of legal) {
    if (c['@type'] === 'BuildUnit') ids.add(c.unit)
  }
  return ids
}

// ── staging → map: BuildWorkers / BuildTransport (Iteration 4 follow-up, doc 04 §8) ────
//
// Neither gesture has a location to match against: `BuildWorkers` carries no map target at all
// (`legalBuildWorkers` in the engine offers at most ONE candidate per open BuildFrame, its `count`
// ALWAYS `1` — see `rulesEngine`'s `LegalCommandGenerator.legalBuildWorkers` javadoc, "count = 1 is
// the one representative quantity offered"), and `BuildTransport` targets a route rather than a
// planet area. So, unlike every area-gesture matcher above, these take no `(uiPlanetId,
// areaIndex)` gesture shape — `matchBuildWorkers` needs only the legal set; `matchBuildTransport`
// needs the wire `RouteId` the release resolved to (`live/buildDrop.ts`'s
// `resolveTransportPlacementTarget`, converted via `ProjectionIndex.routeIdByUiRoute`).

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

// ── Build overlay Next-step button: PassBuildStep (Iteration 5, doc 09 §2) ──────────────────
//
// Presence-only, exactly like `matchBuildWorkers` — no `(uiPlanetId, areaIndex)` gesture shape at
// all, since `PassBuildStep` carries only `order` and there is at most one open `BuildFrame` (the
// acting player's own Build order) at a time. The Next-step button submits whichever candidate
// this returns VERBATIM (never constructs `PassBuildStep` itself) — see doc 09 §7 for why that
// matters (the M10.4 `useSpecialDiscount` sequencing hazard doesn't apply to this specific command
// today, but the discipline is the same one every matcher in this file follows).

/** The legal `PassBuildStep` for the player's currently open Build order, if any — drives both the
 *  Next-step button's `disabled` state and its click handler. At most one candidate is ever legal
 *  (one open `BuildFrame` per acting player); `>1` is defensive, not expected. */
export function matchPassBuildStep(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is PassBuildStep => c['@type'] === 'PassBuildStep'))
}

// ── Buildings/Modules page: PurchaseBuildingOrModule (Iteration 5, doc 09 §3/§5/§6) ─────────
//
// A parked building/module release (outside the parking rect AND not over another modal —
// `isSubmitRelease`, `buildComposition.ts`) has no map target either, exactly like `BuildWorkers`
// — so this matcher needs only the legal set + which specific upgrade the gesture names, never a
// `(uiPlanetId, areaIndex)` shape. Presence-only, structural filter on the `Upgrade` union's own
// `@kind` tag — no legality logic (doc 09's own "presence-only matchers" instruction): `BLG-BG-
// 030/040`'s "next level only" rule and `MOD-BG-010`'s module-space cap are entirely the server's
// to enforce; this only asks "did the server offer exactly this upgrade."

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

/** A stable string key for the wire `Upgrade` union — a `Building` keyed by its own id, a `Module`
 *  by its composite `{race, type}` (mirroring `engine/types.ts`'s `moduleCatalogKey`, one command
 *  over, but over the WIRE-cased race rather than the UI one — this file never converts race
 *  casing itself, see `matchPurchaseBuildingOrModule`'s own header). Exported so
 *  `cardFundedBuildingOrModulesFromLegal`'s de-duplication and `upgradeEquals` below share one
 *  definition of "the same upgrade" and can never drift apart. */
export function upgradeKey(upgrade: Upgrade): string {
  return upgrade['@kind'] === 'Building' ? `Building:${upgrade.id}` : `Module:${upgrade.id.race}:${upgrade.id.type}`
}

/** Structural equality for two wire `Upgrade` values — the one place this repo compares them
 *  (iteration 11, M6b, doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`):
 *  `cardFundedBuildingOrModuleChoiceIn` uses it to find the offered resolution entry naming a
 *  given upgrade, and `withResolutionPayment`'s call site (`liveGestures.ts`) uses it as its
 *  locator predicate. Defined via `upgradeKey` rather than a field-by-field comparison so the two
 *  functions can never disagree about what "the same upgrade" means. */
export function upgradeEquals(a: Upgrade, b: Upgrade): boolean {
  return upgradeKey(a) === upgradeKey(b)
}

/**
 * Distinct `BuildingDefId`s currently on offer via a legal `PurchaseBuildingOrModule` — the
 * Buildings section's ENTIRE source of truth (doc 09 §3.1): `legal`, never the catalog. Rendering
 * the catalog and filtering client-side would re-implement `BLG-BG-030/040`'s "one level above
 * current" rule and its own-race-only restriction; enumerating `legal` implements none of that —
 * it just reports what the server already decided. A track already at its max level, or a
 * different race's building, simply never appears here because the server never offers it — no
 * `if` anywhere checks a level or a race. Preserves `legal`'s own order; de-duplicates (though the
 * server is not expected to ever repeat one id).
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

/** Distinct `ModuleDefId`s (`{race, type}`) currently on offer — the Modules section's entire
 *  source of truth, mirroring `purchasableBuildingsFromLegal` exactly (see that function's own
 *  doc). A race's module-space cap (`MOD-BG-010`) or Zerg's absent Supply module (`MOD-BG-020`)
 *  are enforced entirely by what the server chooses to include here — nothing here re-derives
 *  either rule. */
export function purchasableModulesFromLegal(legal: readonly Command[]): { race: Race; type: ModuleType }[] {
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

// ── Technology page: PurchaseTechnology + PassResearchStep (Iteration 6, doc 10 §3.1/§6/§7) ──
//
// A parked technology release has no map target either — same shape as `BuildWorkers` and
// `PurchaseBuildingOrModule` — so these matchers need only the legal set plus which technology the
// gesture names. Presence-only and structural, like every matcher above: `RCH-BG-050`'s "buying a
// name buys every copy of it in your deck, paying once", the prerequisite rules, and "which
// technologies has this player not already bought" are entirely the server's to enforce. Nothing
// here asks anything but "did the server offer exactly this."

/**
 * Distinct technologies currently on offer via a legal `PurchaseTechnology` — the Technology
 * page's ENTIRE source of truth (doc 10 §3.1), mirroring `purchasableBuildingsFromLegal` exactly.
 * Rendering a catalog roster and filtering client-side would re-implement the engine's own "which
 * technologies has this player not yet bought, and are their prerequisites met" logic; enumerating
 * `legal` implements none of it — an already-purchased technology simply never appears, because
 * the server never offers it, and no `if` anywhere in this repo checks for one.
 *
 * **Here that is not merely the right pattern — it is the only possible one.** `Player.
 * technologyDeck` is redacted to empty for EVERY viewer including its own owner
 * (`PlayerView.withoutHiddenCards`; only the opaque `technologyDeckSizes` survives), so there is no
 * catalog-plus-view path to "which technologies can I buy" even for someone who wanted one.
 *
 * Preserves `legal`'s own order; de-duplicates. `techName` is a bare printed design NAME, not an
 * id (`catalogOfCommands.ts` declares it an open catalog-driven enum with no `enumValues` and
 * warns *"do NOT invent a `techNameId` kind"*) — it is carried verbatim from here through the cart
 * to the submit, so nothing ever re-derives it.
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

/** A parked-technology release → the legal `PurchaseTechnology` for that SPECIFIC technology, if
 *  any. `needsConfirm` is honestly `true` (the command declares an `editable: ['payment']` aspect)
 *  — the caller deliberately does NOT route it through `openConfirmFor` for the same documented
 *  reason `submitBuildPlacement`'s header already records: the resource modal IS this gesture's
 *  payment editor, so handing it to the console panel would be both the wrong flow and a console
 *  redirect (README §5, decision 5). At most one candidate is ever legal for one technology name;
 *  `>1` is defensive, not expected. */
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
 * Technology page's Next-step button, the exact `matchPassBuildStep` shape one command over
 * (doc 10 §7). Presence-only; the button submits whichever candidate this returns VERBATIM.
 *
 * Two engine facts worth knowing at the call site: `PassResearchStep` is REFUSED at
 * `ResearchStep.SPECIAL_CAPABILITY` (`WrongResearchStep` — that choice is mandatory, not
 * declinable), which is unreachable here because the overlay never opens for that step
 * (`overlayPageForFrame`); and passing at `TECHNOLOGY` ENDS the order exactly as buying does. So on
 * that page the button means "skip the purchase and finish", not "next page" — see
 * `BuildingModal`'s own labelling. Gated on this presence check regardless, never on an assumption
 * about legality, exactly as the Build button already is.
 */
export function matchPassResearchStep(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is PassResearchStep => c['@type'] === 'PassResearchStep'))
}

// ── Base page: BuildBase (Iteration 5, doc 09 §4) ────────────────────────────────────────────
//
// Unlike buildings/modules, a base HAS a map target (an area) — so this mirrors `matchBuildUnitDrop`
// exactly: `BuildBase` carries only `areaIndex` (no `planet` field, `rulesEngine/docs/
// api-reference.md` §3.4), meaningful only for whichever planet the active `BuildFrame` names, so
// the drop planet must first be confirmed to BE the frame's planet before filtering by area.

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

// ── Regrouping: Industrial Strategy payment (Iteration 6, Stream I-a, doc
//    `.../iteration6/11-strategy-payment.md` §2/§4/§6) ───────────────────────────────────────
//
// Presence-only, exactly like `matchPassBuildStep`/`matchBuildWorkers` — no gesture shape at all.
// `EventCardTurnQuery.activeStrategyCard` yields AT MOST ONE card per player, so
// `legalUseIndustrialStrategy` offers exactly one candidate with a canonical payment (doc 11 §2,
// point 1); this matcher does no selection of its own, and there is no discount to account for
// (point 2 — unlike the five construction commands, this never carries a `useSpecialDiscount` pair).

/** The legal `UseIndustrialStrategy` for the player's currently owed Strategy choice, if any. At
 *  most one candidate is ever legal (one active Strategy card per player, doc 11 §2). */
export function matchUseIndustrialStrategy(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is UseIndustrialStrategy => c['@type'] === 'UseIndustrialStrategy'))
}

/** The legal `DeclineStrategyChoice`, offered alongside `UseIndustrialStrategy` whenever the
 *  player is on `pendingStrategyChoices`' roster (doc 11 §3's "a way to say no"). */
export function matchDeclineStrategyChoice(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is DeclineStrategyChoice => c['@type'] === 'DeclineStrategyChoice'))
}

// ── Regrouping: the CARD-FUNDED technology purchase (Iteration 6, Stream I-b, doc
//    `.../iteration6/11-strategy-payment.md` §5) ──────────────────────────────────────────────
//
// Technological Advance / Technological Breakthrough — *"immediately purchase the technology of
// your choice at a discount of 1 resource"* — reach the wire as **`PlayEventCard` +
// `EventCardResolution.PurchaseTechnologyChoice(techName, payment, addOneToHand)`**, NOT as
// `PurchaseTechnology`. So this is a different command from the Research order's own purchase
// (§`matchPurchaseTechnology` above), and it gets its own matcher: the two select on DISJOINT
// command `@type`s (`PlayEventCard` here, `PurchaseTechnology` there), which is the resolver's
// stated invariant and the reason M13's plain-purchase path is untouched by anything below.
//
// **Where the discount is, and who is allowed to know.** `BuildDecider.paysCost` accepts a payment
// totalling the printed cost exactly OR — only when a discount is in force — exactly one mineral
// OR one gas less. There is NO flag for it on this wire: `EventCardDecider` passes `!effect.free()`
// straight into `classifyPayment`. The engine publishes its answer as the offered resolution's own
// `payment`, pre-filled by `LegalCommandGenerator.canonicalDiscountedPayment` (full price when the
// player can afford it, already one resource short when he cannot; `effect.free()` ⇒ an EMPTY map).
// **Nothing in this repo subtracts from a price, reads `effect.free`, or restates `paysCost`.** The
// price is whatever the offered payment sums to — see `live/cardFundedPurchase.ts`, which is the
// only module that sums it, and `docs/design/ui-design/10-known-limitations.md` for the one thing
// that costs us.
//
// **`addOneToHand`.** The engine enumerates each purchasable design TWICE, once per value of that
// flag (`LegalCommandGenerator.grantsTechnologyChoices`). A drag out of the Staging area expresses
// no "…and also move a copy into my Combat hand" intent, so the gesture names the `false` branch.
// That is what the GESTURE means, not a legality judgement — the `true` branch stays perfectly
// legal for the console's `ResolutionEditor`, which is still the only surface that offers it.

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
    if (value.addOneToHand) continue // see this section's header — the drag names the `false` branch
    return { card: entry.key, choice: value }
  }
  return undefined
}

/**
 * Distinct technologies a legal `PlayEventCard` is currently offering to fund — the card-funded
 * page's ENTIRE source of truth, the exact `purchasableTechnologiesFromLegal` shape one command
 * over. `legal`'s own order, de-duplicated, `addOneToHand: false` branches only.
 *
 * The same "enumerate `legal`, never the catalog" argument applies here verbatim and for the same
 * hard reason: the engine derives these names from `Player.technologyDeck`, which is redacted to
 * empty for every viewer including its owner, so no catalog-plus-view path to "which technologies
 * may this card buy me" exists at all.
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
 * resolutions buy that SPECIFIC technology. Structural selection only; `needsConfirm` is honestly
 * `true` (`PlayEventCard` declares `editable: ['eventCardResolution']`) and the caller deliberately
 * does NOT route it through `openConfirmFor` — same documented deviation `submitBuildPlacement`'s
 * header records (the resource modal IS this gesture's payment editor) and the same no-console-
 * redirect rule (README §5, decision 5).
 *
 * `>1` is reachable in a way `matchPurchaseTechnology`'s is not: `PlayEventCard.cards` is a BATCH
 * (Versatile Strategy can raise the per-turn execution limit above one), so several distinct
 * batches may each carry a resolution for the same technology. The caller falls back to the shared
 * chooser rather than picking one, exactly as it does for every other ambiguous match.
 */
export function matchCardFundedTechnologyPurchase(
  legal: readonly Command[],
  gesture: { technologyId: string },
): GestureMatch {
  return match(legal.filter((c) => cardFundedTechnologyChoiceIn(c, gesture.technologyId) !== undefined))
}

/**
 * Identifies exactly one `EventCardResolution` entry within a `PlayEventCard`'s `resolutions` list
 * for `withResolutionPayment` to substitute a payment into — generalized off a bare `technologyId`
 * (doc `agents/tasks/iteration11/01-architecture.md` §7) so a sibling resolution kind can address
 * its own entry without an edit to `withResolutionPayment` itself.
 *
 * A plain `string` is the pre-existing shape, kept verbatim: it means "the `PurchaseTechnologyChoice`
 * entry naming this `techName`, `addOneToHand: false`" — exactly what `technologyId` used to mean.
 * A predicate is the general form for any other resolution kind (e.g. `PurchaseBuildingOrModuleChoice`
 * — iteration 11 M6b — matching on `upgrade` instead of `techName`); it receives the candidate
 * entry's `value` and returns whether THIS is the one entry to substitute.
 */
export type ResolutionLocator = string | ((value: EventCardResolution) => boolean)

/** `ResolutionLocator`'s pre-existing `string` shape, expanded to the predicate every other locator
 *  already is. Kept as its own function so the one `PurchaseTechnologyChoice`-specific check
 *  (`techName` + `addOneToHand`) lives in exactly one place. */
function technologyResolutionLocator(technologyId: string): (value: EventCardResolution) => boolean {
  return (value) =>
    value['@kind'] === 'PurchaseTechnologyChoice' && value.techName === technologyId && !value.addOneToHand
}

/**
 * The offered `PlayEventCard` with ONE resolution entry's `payment` substituted — the nested-field
 * analogue of `sc-console/core`'s own `withPayment`, which can only reach a command's TOP-LEVEL
 * `payment` field and therefore cannot express this edit at all.
 *
 * Selection, not construction, in the same sense every matcher above is: `cards`, every other
 * resolution entry, and every other field of the substituted resolution (`techName`,
 * `addOneToHand`) are carried through VERBATIM from the command the server offered. Exactly one
 * entry changes — the first entry filed under `card` for which `locator` answers `true`, i.e.
 * precisely the entry `cardFundedTechnologyChoiceIn` (or its M6b sibling) selected. A command that
 * carries no such entry comes back untouched rather than throwing (this file's standing
 * degrade-gracefully rule); the caller has already matched, so that is unreachable.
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

// ── the CARD-FUNDED building/module purchase (Iteration 11, M6b, doc `.../iteration11/
//    03-resolution-kinds/09-purchaseBuildingOrModule.md`) ────────────────────────────────────
//
// `matchCardFundedTechnologyPurchase`'s exact shape, one command over: Base Construction /
// Brilliant Engineering reach the wire as `PlayEventCard` + `EventCardResolution.
// PurchaseBuildingOrModuleChoice(upgrade, payment)`, never as `PurchaseBuildingOrModule` — a
// DIFFERENT command, disjoint by `@type` from the plain purchase's `matchPurchaseBuildingOrModule`
// above, so nothing here can select, or be selected by, that matcher's own path.
//
// **The discount is the server's, read the same way the technology one is: off the offered
// resolution's own payment, never computed here.** Brilliant Engineering's `GrantsBuildingOrModule
// (free: true)` needs no branch of its own — `free` is not read anywhere in this file, exactly as
// `GrantsTechnology`'s own `free` flag is not (see this section's technology sibling, above): the
// engine pre-fills the offered payment (full price, one short, or an EMPTY map when free), and
// `live/cardFundedPurchase.ts`'s building/module sibling sums whatever that payment says.
//
// Identified by the wire `Upgrade` itself (`upgradeEquals`, above) rather than a bare string —
// unlike `techName`, an `Upgrade` is already a small structural value with no name-collision
// hazard to work around (a `BuildingDefId` is globally unique; a `ModuleDefId` is a composite
// `{race, type}`), so there is no bare-id shape to generalize FROM the way `technologyId` was.

/** The `PurchaseBuildingOrModuleChoice` a legal `PlayEventCard` carries for one specific upgrade,
 *  plus the `EventCardId` it is filed under — `undefined` when this command is not a
 *  `PlayEventCard`, or carries no such resolution for `upgrade`. Exported so the cost resolver, the
 *  matcher and the submit all read the same one function, the exact `cardFundedTechnologyChoiceIn`
 *  role one command over. Unlike that sibling, there is no `addOneToHand`-shaped flag to exclude on
 *  — `PurchaseBuildingOrModuleChoice` carries only `{upgrade, payment}`. */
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
 * whose resolutions buy that SPECIFIC upgrade. Structural selection only; `needsConfirm` is
 * honestly `true` (`PlayEventCard` declares `editable: ['eventCardResolution']`) and the caller
 * deliberately does NOT route it through `openConfirmFor` — the same documented deviation
 * `matchCardFundedTechnologyPurchase` records.
 *
 * `>1` is reachable exactly as it is for that sibling: `PlayEventCard.cards` is a BATCH, so several
 * distinct batches may each carry a resolution funding the same upgrade. The caller falls back to
 * the shared chooser rather than picking one.
 */
export function matchCardFundedBuildingOrModulePurchase(
  legal: readonly Command[],
  gesture: { upgrade: Upgrade },
): GestureMatch {
  return match(legal.filter((c) => cardFundedBuildingOrModuleChoiceIn(c, gesture.upgrade) !== undefined))
}

// ── the one submit path ────────────────────────────────────────────────────────────────────

/**
 * The three outcomes a map-initiated direct submit resolves to (doc 03 §3.1).
 *
 * `spent` (sc-boardgame/ui-browser#9 follow-up): optional, populated ONLY by the five
 * parking-space submit functions in `liveGestures.ts` that compose a payment from
 * `buildStagingStore` (`submitBuildPlacement`/`submitBuildWorkersPlacement`/
 * `submitBuildTransportPlacement`/`submitPurchaseBuildingOrModulePlacement`/
 * `submitBuildBasePlacement`) — the EXACT ui-card-id→amount map `selectConstructionPayment`
 * actually drew the accepted payment from. `hud/build/placementDrag.ts`'s release handlers consume
 * THIS map, never a second, independently recomputed `stagedToPaymentWire` call: once the
 * discount/non-discount candidate selection could diverge the actual submitted payment from a
 * naive re-derivation against the FULL printed cost, a caller-side recompute would silently
 * mis-consume (or under-consume, in the empty-payment discount case) the staging store. Every
 * other gesture in this file (`MoveUnit`/`PlaceOrder`/etc., via the plain `submitAndReport` path)
 * simply never sets this field — `undefined` there is not a degrade, just "not applicable."
 */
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

/**
 * Map a typed transport error to a one-line message. Mirrors `sessionActions.ts`'s
 * `noticeForError` classification, MINUS its `diagnoseConnectionError` enrichment for
 * `ServerUnreachableError` (that helper lives in `console/connectionDiagnosis`, outside the
 * `live → console` import allowance) — the raw unreachable message is used instead; the console
 * panel still renders the rich diagnosis through its own path.
 */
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

/**
 * Submit one already-formed legal command through the shared session and classify the result:
 *  - `{ok:true}`            → `{kind:'ok'}`       (events drive the re-seed; nothing else to do).
 *  - `{ok:false}`           → `{kind:'rejected'}` (surface via the rejection toast, Stream D §4.2).
 *  - a thrown transport err → `{kind:'error'}`    (surface via the notice mapping).
 */
export async function submitDirect(session: SubmitSessionLike, cmd: Command): Promise<SubmitOutcome> {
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

// ── Iteration 7, Stream A: the faction picker (doc 02 §6) ───────────────────────────────────
//
// APPEND-ONLY section — Streams B/C add their own Setup matchers in their own headed sections in
// this same file (doc 06 §2.1's collision map). Never edit a neighbour's matcher from here.

/**
 * A faction-card click → the legal `ChooseFaction` naming it, if any. A plain structural filter,
 * the exact `matchPlaceOrder` shape (hookup guide §3.2) — there is never more than one legal
 * `ChooseFaction` for a given faction, so a resolved match is always 0 or 1 candidates, never a
 * chooser case. `ChooseFaction` carries no `editable` aspect, so `needsConfirm` is always `false`
 * here — the "are you sure?" the ask wants is a UI-only confirm (`requestConfirm`,
 * `state/confirmStore.ts`), not the console's editable-command confirm/editor flow (doc 02 §6).
 */
export function matchChooseFaction(legal: readonly Command[], gesture: { faction: string }): GestureMatch {
  return match(
    legal.filter((c): c is ChooseFaction => c['@type'] === 'ChooseFaction' && c.faction === gesture.faction),
  )
}

/**
 * A Leadership-card click → the legal `ChooseLeadershipCard` naming that exact card, if any. The
 * same plain structural filter as `matchChooseFaction` above, against the composite wire
 * `LeadershipCardId` (`{faction, stage, index}` — the PRINTED position, never a shuffled-pool
 * index). `LegalCommandGenerator.legalChooseLeadershipCards` (rulesEngine) enumerates one bare
 * candidate per catalog card that `Decider.decide` accepts, so a resolved match is always 0 or 1
 * candidates — never a chooser case — and a card whose commit REQUIRES a `resolution` (Storage
 * Facilities' mandatory game-start token grant) is simply never offered; that one is composed in
 * `leadershipResolution.ts` instead, never here.
 * Never constructs a command (hookup guide §3.1): every candidate is a legal entry, verbatim.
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

// ── Setup: PlacePlanet (Iteration 7, Stream B, docs .../iteration7/03 §4 — milestone B.3) ────
//
// APPEND-ONLY section, per doc 06 §2.1's collision rule for this file: Streams A/B/C each add
// their own Setup matchers in their own section with their own header. Nothing above this line is
// edited by Stream B.
//
// `legalPlacePlanets` (`LegalCommandGenerator.java:188`) enumerates, for each planet in the
// viewer's hand, EVERY legal placement — `attachment: null` on an empty map, otherwise the full
// `existing planet x 4 existing printed sides x 4 new printed sides` cross product filtered
// through the real `decide` (doc 01 §3). So the matcher below is a pure structural filter by
// planet id and nothing else: the geometry that follows (`live/setupPlacementGhosts.ts`) decides
// WHICH offered candidate a drop meant, never whether a placement is legal.

/**
 * A Setup staging-area planet drag → every legal `PlacePlanet` for that planet.
 *
 * Structural filter only (`c.planet === engineId`). `>1` candidate is the NORMAL case here, not a
 * chooser trigger — each candidate is one highlightable connector/orientation (doc 03 §4), and the
 * drop picks one by geometry. An unknown ui planet id yields zero candidates rather than throwing,
 * matching every other matcher in this file.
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
  /** The already-placed planet's own printed connector side (see this function's doc comment for
   *  the two wire spellings this resolves between). */
  existingPrintedSide: Side
  /** The planet being placed — its own printed connector side, facing back. */
  newPrintedSide: Side
}

/**
 * Read a `PlacePlanet`'s attachment into the three values the ghost geometry needs — the ONE
 * place in this repo that names either spelling of the existing-planet side component.
 *
 * **The rename hazard (doc 01 §2, doc 03 §4, risk R1).** `Attachment`'s middle component is
 * `existingPlanetPrintedSide` on engines >= `b7d2bc8` and `existingSide` on engines <= `bf6039b`;
 * both are declared optional on the wire mirror and the wire-manifest drift alarm CANNOT see the
 * difference (it pins top-level command components only, and this is a nested record). Reading the
 * stale name is what once printed `attached to Vyctor V/undefined` in the console.
 *
 * **Doc citation that has drifted.** Docs 01 §2 and 03 §4 both instruct every reader to go through
 * "`sc-console/core`'s `attachmentPrintedSide`". As of this commit that helper is NOT exported
 * from the package boundary: it is declared in `ui-console/src/core/commands/labels.ts:80` but
 * `src/core/index.ts:56` re-exports only `labelCommand`/`labelFieldValue`/`describeResolution`/
 * `labelEventCardForViewer` from that module, and `sc-console`'s `package.json` exposes `./core`
 * alone (no deep path). `live/**` therefore cannot import it, and `ui-console` is a sibling
 * checkout this iteration must not modify. The mitigation the docs actually want — ONE reader,
 * both spellings, tested — is preserved here instead: this function is that single reader, it
 * mirrors `attachmentPrintedSide`'s exact `?? ` fallback, and `commandBridge.test.ts` covers one
 * case per spelling plus the neither-present case. Nothing else in `src/**` may name either
 * component; if `attachmentPrintedSide` is ever exported from `sc-console/core`, replace this
 * function's body with a call to it and delete the two names from this file.
 *
 * `null` — never a partially-filled object and never a `Side` invented from the other component —
 * for `attachment: null` (the empty-map candidate, which has no geometry at all) and for an
 * attachment carrying NEITHER spelling (an engine newer than both, i.e. a third rename): the
 * caller drops that candidate with a diagnostic rather than guessing a side.
 */
export function placePlanetAttachmentSides(cmd: PlacePlanet): PlacePlanetAttachmentSides | null {
  const a = cmd.attachment
  if (!a) return null
  // The `attachmentPrintedSide` mirror — prefer the current name, accept the legacy one. See this
  // function's doc comment before touching either identifier.
  const existingPrintedSide = a.existingPlanetPrintedSide ?? a.existingSide
  if (existingPrintedSide === undefined) return null
  return {
    existingEnginePlanetId: a.existingPlanet,
    existingPrintedSide,
    newPrintedSide: a.newPlanetPrintedSide,
  }
}

// ── Setup: PlaceZAxisRoute (Iteration 7, Stream B, doc 04 §3 — milestone B.7) ─────────────────
//
// APPEND-ONLY section, per doc 06 §2.1's collision rule for this file: nothing above this line is
// edited by this milestone, including `matchPlacePlanet`'s section just above (a sibling Stream-B
// milestone, not this one) — see this file's OWN top-of-file rule ("Stream B/C append their own
// Setup matchers in their own headed sections"). Own import line, immediately below.
//
// ── Read this before touching either function below ──────────────────────────────────────────
// `sc-boardgame/ui-browser#36` (see `routeTouchesPlanet`'s doc comment above) was a route's UI id
// naming only its MAJOR end, so code deriving "does this route touch planet X" from that id made
// the MINOR end unreachable. `PlaceZAxisRoute` has no route id yet — it hasn't been placed — so
// there is no id to mis-derive from, but the identical mistake is still possible one field over:
// reading `c.minorEnd` where `c.majorEnd` was meant (or vice versa). A single physical stub can be
// a MAJOR end in one legal candidate and a MINOR end in another (same direction, same planet,
// paired with a different far end), so "the endpoint at this stub" is not a property of the stub
// alone — it depends on which of the two fields the CALLER is asking about. Both matchers below
// read exactly one field each and never fall back to the other; `commandBridge.test.ts`'s
// asymmetry regression pins it the same way `setupZAxis.test.ts` pins it one layer up (the pure
// endpoint-highlight derivation) — belt and braces, since this is "the gesture most exposed to"
// exactly this class of bug (doc 04 §1).
import type { PlaceZAxisRoute } from 'sc-console/core'
import type { Direction } from '../engine/types'
import { SIDE_TO_DIR } from './projection/galaxyLayout'

/**
 * A drop on a stub → every legal `PlaceZAxisRoute` whose MAJOR end is that stub (doc 04 §2 step
 * 2's confirmation, and the source `live/setupZAxis.ts`'s `zAxisMajorEndpoints` highlight list is
 * built from). A plain structural filter — endpoint planet id via `index.planetIdMap`, side via
 * `SIDE_TO_DIR` — never `GAL-BG-110`/`GAL-BG-120`-aware and never needs to be: all of that is
 * already baked into which candidates the server offered (doc 04 §3). Reads ONLY `c.majorEnd` —
 * see this section's header before changing that to `c.minorEnd` for any reason.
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
 * The second drop, resolved: every legal `PlaceZAxisRoute` matching BOTH the already-chosen major
 * end AND the just-dropped minor end (doc 04 §2 step 4). `(majorEnd, minorEnd)` is the command's
 * whole identity, so this normally narrows to exactly one candidate — the caller submits it
 * verbatim; MORE than one (which "shouldn't happen", doc 04 §3) is the caller's cue to open the
 * shared chooser rather than pick arbitrarily. Reads `c.majorEnd` to narrow, then ONLY `c.minorEnd`
 * to confirm the second endpoint — same asymmetry discipline as {@link matchPlaceZAxisRouteMajor}.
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

// ── Battle: the eleven turn-1/2/3/4/5/6 commands (Iteration 9, milestone A.2, doc 01 §B) ─────
//
// APPEND-ONLY section, per this file's own top-of-file rule and doc 02 §4.1's collision map: this
// milestone owns the whole remainder of `commandBridge.ts`'s battle surface, so nothing above this
// line is touched by it. Own import line, immediately below.
//
// **The one rule this section exists to prove (doc 02's A.2 acceptance row).** Every matcher below
// SELECTS an entry already sitting in the server-offered `legal` array — none of them ASSEMBLES a
// `Command`. Every predicate reads existing fields off `c` and existing fields off the gesture;
// nothing is constructed. `commandBridge.test.ts`'s battle `describe` blocks assert this
// STRUCTURALLY: `toBe`, never `toEqual`, on the returned candidate — it must be the exact SAME
// object reference already present in `legal`, not merely a deep-equal lookalike a matcher could
// have hand-built. A deep-equality assertion would pass for a constructed lookalike; `toBe` is the
// only assertion that actually distinguishes "selected" from "constructed".
//
// **Two engine facts, re-measured against `rulesEngine` HEAD (`main`) before writing a single
// filter below** — doc 01 §B.5 / §C.5 cite them; both are re-verified here rather than trusted:
//
// 1. **`PlaceStandardCard`/`PlaceReinforcementCard` are legal in TWO contexts, not one.**
//    `BattleDecider.currentCardPlacementContext` (`BattleDecider.java:2661-2697`) admits both the
//    ordinary `PLACE_COMBAT_CARDS`-step path (`:2669-2677`, gated on `frame.awaiting`) AND a second
//    path entered from `RESOLVE_SKIRMISHES` when `frame.resolvingSkirmish().isPresent()` and the
//    acting side is in `pending.awaitingCancelReplacement()` (`:2680-2690` — the
//    Hallucination/Cancel-replacement flow). `matchPlaceCombatCard` below is therefore keyed ONLY
//    on `(skirmishIndex, card)` — never on `step` — which is what makes it correct in BOTH
//    contexts without needing to know which one `legal` is currently offering the command from. A
//    matcher keyed on step alone (the mistake doc 01 §B.5 names) would silently go blind the moment
//    a Cancel replacement opened during step 7.
// 2. **`BattleDecider.decideResolveSkirmish` refuses outright while a resolution is pending** —
//    `frame.resolvingSkirmish().isPresent()` ⇒ `Rejection.SkirmishResolutionPending`
//    (`BattleDecider.java:1188-1190`). `matchResolveSkirmish` below does nothing special for this:
//    it is a plain presence filter over `legal`, and while a decision is pending the server simply
//    never offers a `ResolveSkirmish` for that row, so the filter naturally returns zero candidates
//    — no `pending`-aware branch was written, and none was needed. Driving a pending decision to
//    completion is E-milestone territory (doc 01 §C.5's stall), not this one's; this matcher must
//    not — and does not — assume the stall can't happen.
//
// **`needsConfirm`.** None of the eleven in-scope command types declares an `editable` aspect in
// `COMMAND_SPECS` (verified directly against `../ui-console/src/core/commands/catalogOfCommands.ts`
// while writing this section — every `Combat` entry there carries `groupBy` and no `editable` key).
// Every matcher's `needsConfirm` is therefore honestly `false`, computed the same way `match()`
// computes it for every other matcher in this file — never hard-coded. The
// `describe('commandTypeNeedsConfirm — the eleven in-scope battle types')` block below is a
// TRIPWIRE, not a tautology: it calls `commandTypeNeedsConfirm` directly against `COMMAND_SPECS`
// for all eleven types, so if `COMMAND_SPECS` ever grows an `editable` aspect for one of them (an
// upstream `catalogOfCommands.ts` change, e.g. a future payment-bearing combat command), that one
// assertion flips to `true` and fails loudly — instead of the confirm mailbox silently never
// opening for a command that now needs it.
//
// **`matchPairSkirmish`/`matchAssignSupport`/`matchUnassignSupport` take `index: ProjectionIndex`,
// exactly like doc 01 §B.3 sketches.** The client-local gestures they answer (the pairing draft
// store, a support drag) name units the way the rest of the combat UI does — by `CombatUnit.id`,
// the opaque `bu-${owner}|${type}|${index}` string `projectBattle.ts`'s `combatUnitId` produces —
// never by the wire `UnitId` record a `Command` actually needs. `ProjectionIndex.battle` (milestone
// **A.1**, `projectView.ts`) is exactly the bridge: `index.battle?.unitIdByCombatUnitId.get(id)`
// resolves one opaque string back to its wire `UnitId`, the same "id space translation via an
// index map" shape `matchUnitDrop`'s `index.unitsByGroup` and `matchPlaceOrder`'s
// `index.planetIdMap.toEngine` already use above. **The id is never parsed** —
// `projectBattle.ts`'s own header calls that out by name, and `combatUnitId`'s format is
// deliberately not re-derived here; an unresolvable id (unknown to `index.battle`, or no battle
// projected at all — `index.battle` is `undefined` outside a `BattleFrame`) degrades to **zero
// candidates**, this file's standing "an incomplete precondition means found nothing, never a
// throw" rule (`safeTopFrame`'s doc comment above states the same rule for a different guard).
import type {
  AssignSupport,
  CardId,
  CombatCardSlot,
  ConfirmArrangement,
  ConfirmCardPlacement,
  ConfirmSupport,
  PairSkirmish,
  PlaceReinforcementCard,
  PlaceStandardCard,
  ResolveSkirmish,
  UnassignSupport,
  UnpairSkirmish,
  UnplaceCombatCard,
} from 'sc-console/core'
import type { CombatBattleStep } from '../state/combatTypes'

/**
 * A completed front-line pairing (both halves of a row filled in the client-local draft store,
 * doc 01 §B.3) → the legal `PairSkirmish` naming exactly those two units, if any. `gesture`'s two
 * fields are opaque `CombatUnit.id` strings (the draft store's own `string | null` rows), resolved
 * to wire `UnitId`s via `index.battle?.unitIdByCombatUnitId` — see this section's header for why
 * that resolution belongs here rather than at the call site. `idKey` then gives the composite
 * `UnitId` equality every other identity matcher in this file already uses.
 *
 * Either id failing to resolve (unknown to the index, or no battle projected) degrades to zero
 * candidates. Zero candidates is ALSO a real, expected outcome when both resolve fine (doc 01
 * §B.3's own note) — the user aimed two units the server will not pair (e.g. one is an Assist
 * unit, or already front-line) — this matcher cannot and does not distinguish the two cases, and
 * does not need to: either way, there is nothing legal to submit.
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
 * Dragging a placed front-line unit back out of its row → the legal `UnpairSkirmish` for that row,
 * if any. `gesture.skirmishIndex` here must name a REAL row that already has a `Skirmish` (doc 01
 * §A.4) — a padded, still-empty row has no `PairSkirmish` behind it yet, so it can never have an
 * `UnpairSkirmish` either; this matcher does not special-case that, because `legal` already won't
 * contain one.
 */
export function matchUnpairSkirmish(
  legal: readonly Command[],
  gesture: { skirmishIndex: number },
): GestureMatch {
  const candidates = legal.filter(
    (c): c is UnpairSkirmish => c['@type'] === 'UnpairSkirmish' && c.skirmishIndex === gesture.skirmishIndex,
  )
  return match(candidates)
}

/** Dropping a staged unit onto a skirmish's support slot → the legal `AssignSupport` naming that
 *  unit and that row, if any. `gesture.supportingUnit` is the dragged `CombatUnit`'s opaque id,
 *  resolved via `index.battle?.unitIdByCombatUnitId` — see this section's header. An unresolvable
 *  id degrades to zero candidates, the same as `matchPairSkirmish`. */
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
      c['@type'] === 'AssignSupport' && idKey(c.supportingUnit) === key && c.skirmishIndex === gesture.skirmishIndex,
  )
  return match(candidates)
}

/** Dragging a supporter back to the staging area → the legal `UnassignSupport` naming that unit, if
 *  any. Same `index.battle?.unitIdByCombatUnitId` resolution as `matchAssignSupport`.
 *  `UnassignSupport` carries no `skirmishIndex` (`Command.java:646` — only `supportingUnit`), so
 *  unlike `matchAssignSupport` this is identity-only, and cannot itself distinguish which row the
 *  unit was supporting; nothing here needs to. */
export function matchUnassignSupport(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { supportingUnit: string },
): GestureMatch {
  const unit = index.battle?.unitIdByCombatUnitId.get(gesture.supportingUnit)
  if (!unit) return match([])
  const key = idKey(unit)
  const candidates = legal.filter(
    (c): c is UnassignSupport => c['@type'] === 'UnassignSupport' && idKey(c.supportingUnit) === key,
  )
  return match(candidates)
}

/**
 * A hand-card drop on a skirmish row's inner (`STANDARD`) or outer (`REINFORCEMENT`) slot → the
 * matching legal `PlaceStandardCard`/`PlaceReinforcementCard`, if any (doc 01 §B.2's two card
 * gestures, one matcher — the `matchPurchaseBuildingOrModule` discriminated-gesture shape above,
 * not the `UNIT_DROP_MATCHERS` union-of-several-matchers shape: exactly one of the two branches can
 * ever contribute, since `gesture.slot` picks the `@type` up front).
 *
 * Deliberately **not gated on `step`** — see this section's header, fact 1: the same
 * `(skirmishIndex, card)` filter is correct whether `legal` is offering the command from the
 * ordinary `PLACE_COMBAT_CARDS` path or from a step-7 Cancel-replacement, because in both cases the
 * server is the one deciding whether to offer it at all.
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
  // Disjoint by @type and by the `gesture.slot` guard inside each filter — never more than one of
  // the two arrays is non-empty, so concatenation needs no de-duplication (doc 01 §B.2's own note).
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
      c['@type'] === 'UnplaceCombatCard' && c.skirmishIndex === gesture.skirmishIndex && c.slot === gesture.slot,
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
 * The Confirm button, rendered at one of the three arrangement/support/card-placement steps → the
 * legal `Confirm*` for THAT step, if any (doc 01 §B.2's three Confirm rows, one matcher — mirrors
 * `matchDeclineBase`'s presence-only shape, parameterised by step). `step` is read from the
 * projected `CombatState` the caller already has; it is used only to pick which of the three
 * `@type`s to look for in `legal`, never to decide whether the command is allowed — that is `legal`
 * membership alone, exactly like every other matcher in this file. Passing the step this way is a
 * defensive narrowing, not a legality re-derivation: it stops a `legal` snapshot from one step (a
 * reseed race, a stale draft) from letting a Confirm meant for a DIFFERENT step slip through, while
 * the actual "is it allowed" answer stays entirely `legal`'s. A step outside the three (e.g.
 * `RESOLVE_SKIRMISHES`) yields zero candidates — there is no Confirm button at those steps to call
 * this from in the first place.
 */
export function matchBattleConfirm(legal: readonly Command[], step: CombatBattleStep): GestureMatch {
  const type = CONFIRM_TYPE_BY_STEP[step]
  if (type === undefined) return match([])
  const candidates = legal.filter(
    (c): c is ConfirmArrangement | ConfirmSupport | ConfirmCardPlacement => c['@type'] === type,
  )
  return match(candidates)
}

/** Clicking an unresolved skirmish row during `RESOLVE_SKIRMISHES` → the legal `ResolveSkirmish`
 *  for that row, if any. See this section's header, fact 2: no branch here checks for a pending
 *  decision — while one is pending the server simply omits the command from `legal`, and this plain
 *  presence filter degrades to zero candidates on its own. */
export function matchResolveSkirmish(
  legal: readonly Command[],
  gesture: { skirmishIndex: number },
): GestureMatch {
  const candidates = legal.filter(
    (c): c is ResolveSkirmish => c['@type'] === 'ResolveSkirmish' && c.skirmishIndex === gesture.skirmishIndex,
  )
  return match(candidates)
}

// ── Battle: step 2's Pass, and the stall allowlist (Iteration 10, milestones S.2/S.4) ─────────
//
// APPEND-ONLY section, per this file's own top-of-file rule: nothing above this line is touched,
// including the Iteration-9 battle section immediately above (a different iteration's milestone).
// Own import line, immediately below.
//
// **Two things live here, for one reason: both are pure reads of the server-offered `legal` set.**
//
//  1. `matchPassStartOfBattleAbilities` — the twelfth battle matcher, and the one without which a
//     battle cannot start at all (see the measured note below).
//  2. `undrivenBattleCommands` — the stall signal: *"of the things the server already said are
//     legal, which do I have no button for."* A set difference over server output, exactly the
//     operation `commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` already performs one surface over,
//     with its own drift alarm, for the same reason. It asks nothing about `pending`, `awaiting`,
//     `triggeredSplash` or `step` — and must not, see the box below.
//
// ### ⚠⚠ MEASURED (re-verified against `rulesEngine` HEAD before writing this section, file:line)
//
// **Every battle needs two explicit `PassStartOfBattleAbilities` before anything this viewport
// renders is reachable — and the engine's own Javadoc says otherwise.**
//
//  - `BattleDecider.battleInitEvents` (`BattleDecider.java:99-112`) ends with
//    `BattleStepAdvanced(START_OF_BATTLE_ABILITIES)` + `BattleSideAwaited(order, ATTACKER)`, then
//    stops. That is where a battle begins.
//  - `closeStartOfBattleTurn` (`:394-405`) hands `awaiting` to the **DEFENDER** when the attacker
//    acts (`side == ATTACKER` ⇒ `BattleSideAwaited(DEFENDER)`, `:398`); only on the defender's own
//    act does it emit `BattleStepAdvanced(DRAW_COMBAT_CARDS)` and the draws (`:401-404`). **So the
//    order is fixed: attacker first, then defender — never both at once, never either order.**
//  - `decidePassStartOfBattleAbilities` (`:236-246`) is a `currentAwaitedStep(...,
//    START_OF_BATTLE_ABILITIES, BTL_BG_030)` guard and nothing else, and that guard refuses anyone
//    who is not `frame.awaiting()`'s side (`:2637-2639`, `Rejection.NotYourTurn`). So exactly one
//    seat may pass at a time, and `frame.awaiting` — freshly set on both emissions above — names
//    it.
//  - `drawCombatCardsForBattle`'s own Javadoc (`:442-446`, the claim itself on `:445`) says it is
//    *"shared by `battleInitEvents`'s auto-skip call site and `closeStartOfBattleTurn`'s
//    interactive one"*. **`grep -rn drawCombatCardsForBattle src/main/java` returns exactly one
//    CALL — `BattleDecider.java:403`, inside `closeStartOfBattleTurn` — plus the declaration
//    (`:454`) and two unrelated Javadoc references in `EventCardEffect.java`.** There is no
//    auto-skip; `battleInitEvents` does not call it. `autoTransition` (`:506-517`) has arms for
//    steps 7, 8 and 9 only. `legalPassStartOfBattleAbilities` (`LegalCommandGenerator.java:1011`,
//    wired `:133`) is what makes the command available, gated on `openAwaitedBattleFrame`.
//
// ### ⚠⚠ Why the stall signal is `legal`, and NOT `pending`
//
// Three of the five ways a battle stalls have `frame.pending === null`: the step-8 splash wait
// (`BattleQuery.nextSplashEntry`, and `autoTransitionSplash` returning `List.of()` — *"a real
// decision is owed"* — `BattleDecider.java:528-539`), `frame.pendingAdaptiveDraw`, and steps 2/3
// (`frame.awaiting`). A banner keyed on a `pendingDecision` boolean reads *"nothing pending"*
// throughout a step-8 stall, which is the exact blank-bar defect this section exists to remove.
// Keying on `legal` is complete by construction across all five, because every one of them is
// ultimately *"a command is legal and nobody pressed it"* — and it degrades in the safe direction:
// a command type nobody has taught this viewport about surfaces as a named row in the banner rather
// than as silence.
//
// **This is not a rulebook.** Nothing below decides whether a command is legal, whose turn it is,
// or what is owed; it reads what the server already offered and reports which of those offers this
// viewport has no gesture for. The allowlists are hand-maintained on purpose (the
// `COMMANDS_AREA_TIERS` precedent) and drift-alarmed in `commandBridge.test.ts`.
import type { PassStartOfBattleAbilities } from 'sc-console/core'
import { COMMANDS_AREA_TIERS, EXCLUDED_COMMAND_TYPES } from './commandsArea'

/**
 * The legal `PassStartOfBattleAbilities` for this seat, if any — step 2's whole affordance.
 *
 * Presence-only, the `matchPassBuildStep`/`matchDeclineBase` shape: the command carries only the
 * injected `player` and the `order` (`commands.ts:322-324` — no other field), and at most one
 * `BattleFrame` is ever open, so there is nothing to key on and nothing to translate. `>1` is
 * defensive, not expected.
 *
 * **Whose pass it is** is never derived here. `legal` holding one means it is this seat's; `legal`
 * holding none means it is not (either the other side is awaited, or step 2 is over) — the same
 * "no candidates and not your turn are honestly indistinguishable from the client" rule every
 * other presence check in this file follows. The bar's *"waiting for the Attacker"* line reads
 * `BattleFrame.awaiting` instead, which is server state and is FRESH at step 2 (both emissions,
 * `BattleDecider.java:110` and `:398`, set it) — unlike the two steps `combatModel.ts`'s own header
 * warns is stale.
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
 * (see {@link PANEL_BATTLE_COMMANDS} and `commandBridge.test.ts`'s alarm) — an allowlist,
 * never a derivation from `COMMAND_SPECS.phase` (`commandsArea.ts`'s §1 records why that field
 * misclassifies: `UseRecall` declares `phase: 'combat'` and is genuinely `MobilizeFrame`-gated).
 *
 * Eleven of the twelve are Iteration 9's A.4 submits (`liveGestures.ts`'s combat section); the
 * twelfth is {@link matchPassStartOfBattleAbilities}'s own, added by this milestone.
 */
export const VIEWPORT_DRIVEN_BATTLE_COMMANDS: ReadonlySet<string> = new Set([
  // Step 2 — the Pass button in `CombatCommands.tsx` (this milestone).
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
  // Steps 7 — the two in-scene unit choosers (Iteration 10, C.1/C.2/C.3). Both ask "pick one of
  // your own units" and every candidate they can name is a front-line or supporting unit of the
  // resolving skirmish, i.e. always rendered at a `combatSlots()` position — which is why these two
  // moved here while `ChooseSplashCasualty` (battle-scoped, can name a STAGED unit) deliberately
  // did not. See this file's step-7/8 chooser section header, CORRECTION item 2, for the full
  // argument and for what C.5 must change here.
  'ChooseSkirmishTarget',
  'ChooseEndOfDestroyUnitsCasualty',
  // Step 9 — the retreat, MOVED here from `PANEL_BATTLE_COMMANDS` by Iteration 10's R.1.
  //
  // It used to be the one entry in that table whose `where` was `'map'`, on the measured grounds
  // that a retreat's destination is chosen spatially on the map and the viewport occludes the map.
  // The occlusion is real and unchanged; what changed is that the viewport now asks the WHERE
  // question itself, from `legal`, through {@link matchRetreatDestinations} + the shipped
  // `CommandChooser` + the shipped `live/hud/RetreatPicker.tsx` (see that matcher's own section
  // header, and `CombatRetreatPrompt.tsx`). The map drag is untouched and still works.
  //
  // ⚠ The move is not cosmetic. This table and the stall banner are the SAME surface: both render
  // only inside the open viewport. Leaving `Retreat` in the console-only table would have printed
  // *"retreat units out of the contested area — use the map"* directly beside a working in-viewport
  // button, i.e. an instruction to leave for a surface that is no longer needed. The two render
  // under exactly the same condition (`legal` holds a `Retreat` for this seat), so there is no
  // window in which neither exists.
  'Retreat',
  // Step 7's cloak-withdrawal pair, MOVED here from `PANEL_BATTLE_COMMANDS` (this task).
  //
  // `CombatChoiceOverlay.tsx`'s header is still correct that this is NOT a unit chooser — the
  // victim is named by the SERVER (`pending.awaitingCloakWithdrawal`'s map value) and the player
  // picks a destination AREA, or declines. That is the same shape `Retreat` has (a place, chosen on
  // the map), and `WithdrawCloakedUnit`'s own destination search is a same-planet special case of
  // exactly the search `legalRetreats` runs (`LegalCommandGenerator.legalWithdrawCloakedUnits:
  // 1384-1409` tries every area index of `frame.planet()` and keeps the ones `decide` accepts — "the
  // same small enumerable pool, let decide filter shape legalRetreats already uses", in that
  // method's own doc comment). The CONSOLE_ONLY table's own cloak-pair note used to say "no viewport
  // surface picks an area of the battle's planet today, and the map that could is occluded by the
  // modal" — this is that surface, built the same way R.1/R.2/R.3 built the retreat one: a HUD
  // prompt (`hud/combat/CombatCloakWithdrawalPrompt.tsx`) that arms a map pick
  // (`scene/map/CloakWithdrawalDestinationMarkers.tsx`), plus a plain Decline button for the
  // `DeclineCloakWithdrawal` half, which carries no destination at all.
  //
  // ⚠ Unlike `Retreat`, there is no WHICH-UNITS step and no route dimension: `WithdrawCloakedUnit`
  // carries only `skirmishIndex`/`destAreaIndex` (`ui-console/src/core/model/commands.ts:351-355`),
  // the victim is a single unit already named by the server, and `legalWithdrawCloakedUnits` only
  // ever tries `frame.planet()`'s own areas — never a route. So a destination click is ALWAYS the
  // whole answer; there is no picker/chooser hop to build, unlike R.3's retreat fast path.
  'WithdrawCloakedUnit',
  'DeclineCloakWithdrawal',
  // ⭐ Step 2's four CARD-BEARING abilities, MOVED here from `PANEL_BATTLE_COMMANDS` (the
  // start-of-battle ability card surface task). Maintainer report: *"in the combat ui [start-of-
  // battle abilities] should be shown in the buttonarea (which doesn't work, there are never
  // options)"* — and this table is precisely why there never were any. Nothing in the viewport
  // could issue these, so `CombatCommands.tsx` had exactly one step-2 control (Pass); and because
  // Pass is ALWAYS legal for the awaited seat at step 2, `combatHasDrivableAction()` is always
  // `true` there, so that bar's arm-2 filter dropped even the stall row that would have named the
  // feature. The result on screen was a bar saying "use or pass start-of-battle abilities" beside a
  // single Pass button, with the abilities the server was actively offering nowhere at all.
  //
  // Their old console-only rationale was *"both carry a payment/card choice the console's editor
  // owns"*. The card choice is now this viewport's own — `hud/combat/CombatStartOfBattleAbilities
  // .tsx` renders ONE TILE PER LEGAL COMMAND (`live/startOfBattleAbilities.ts`), so a Consume with
  // several destroyable units and a Retreat card with several destinations are separate tiles
  // rather than a composed field, and every submit stays verbatim: nothing here builds a step-2
  // command, it only selects one out of `legal`. The PAYMENT choice is deliberately NOT taken over
  // — see that module's header for the one recorded consequence (two `UseStartOfBattleAbility`
  // candidates that differ only in payment are indistinguishable to `labelCommand`, so the surface
  // collapses them to the engine's canonical worker payment and the console remains the way to pay
  // with `RES-BW-105` resource tokens).
  //
  // ⚠ Same reasoning as `Retreat`'s own move (R.1), and it matters for the same reason: this table
  // and the stall banner render on the SAME surface, so leaving these here would print "use a
  // start-of-battle ability — use the console panel" directly beside working tiles for that very
  // ability. They render under exactly the same condition (`legal` holds the command for this
  // seat), so there is no window in which neither exists.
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
 * Every OTHER battle command type — the deliberate-absence half of the same allowlist, with what it
 * asks in plain words and which surface can answer it. `commandBridge.test.ts`'s drift alarm asserts
 * this ∪ {@link VIEWPORT_DRIVEN_BATTLE_COMMANDS} **equals** `commandsArea.ts`'s own set of
 * `BattleFrame` exclusions, so a battle command added upstream fails a test here instead of
 * silently widening the banner (or, worse, silently producing a blank bar).
 *
 * The labels say WHAT is owed, never WHY it is owed or who owes it — the same discipline
 * `reportUnitDropMiss` follows one surface over. Deriving the actor is specifically forbidden:
 * `awaitingEndOfDestroyChoice` holds the ability OWNER's side while the player who must choose is
 * that side's opponent (`PendingBattleDecision.java:45-47`; `BattleDecider.java:2127-2133`'s own
 * `NotYourTurn` guard), so a viewport that named a side from that field would tell the wrong player
 * to act. The banner only ever names the *decision*, and it only ever renders it for the seat whose
 * own `legal` carries it.
 *
 * The label is also the heading the decision panel groups this type's buttons under, so a
 * Use/Decline pair (`UseRecharge`/`DeclineRecharge`, the Infest Command Center pair) shares ONE
 * label and renders as one decision with both answers beside each other.
 */
export const PANEL_BATTLE_COMMANDS: Readonly<
  Record<string, { label: string; where: BattleCommandSurface }>
> = {
  // ⚠ Step 2's four card-bearing abilities — `UseStartOfBattleAbility`, `UseConsume`,
  // `UseEventCardStartOfBattleAbility`, `UseRetreatEventCard` — USED to be here (the first three at
  // the head of this table, the fourth at its foot). All four are now in
  // `VIEWPORT_DRIVEN_BATTLE_COMMANDS`; see their entry there for the maintainer report that moved
  // them and why keeping them here would have printed "use the console panel" beside a working
  // tile for the very same ability.
  // Steps 4/5 — the from-deck placement (KEY-BG-050's Cancel replacement also reaches it).
  PlaceCombatCardFromDeck: { label: 'place a combat card from your deck', where: 'panel' },
  // Step 7's pending-decision facets (doc 01 §A.3) that stay here.
  //
  // ⚠ `ChooseSkirmishTarget` and `ChooseEndOfDestroyUnitsCasualty` USED to be in this table and
  // are now in `VIEWPORT_DRIVEN_BATTLE_COMMANDS` — Iteration 10's in-scene chooser drives both.
  // The cloak pair used to stay here too — see this section's own CORRECTION (this task) below for
  // why it moved: it is a genuinely DIFFERENT shape from the unit choosers above it (the unit is
  // named by the server and the player picks a **destination area index**, or declines, so folding
  // it into the unit chooser would still be wrong — doc 02 §F.6 **H16**'s own corollary holds), but
  // that shape is exactly `Retreat`'s, which already has a real map-pick surface. See
  // `VIEWPORT_DRIVEN_BATTLE_COMMANDS`'s own entry for the full derivation.
  // Step 8 — the stall with `pending === null` (see this section's second box). The in-scene
  // chooser DOES drive this command, but it stays classified here on purpose: `ChooseSplashCasualty`
  // is battle-scoped (no `skirmishIndex`) and its candidates can be units in no skirmish at all,
  // which the overlay cannot reach until C.5 makes the staging tiles pickable. Keeping the banner
  // means such a choice always has at least one honest way out. See the step-7/8 chooser section's
  // CORRECTION item 2.
  ChooseSplashCasualty: { label: 'choose a splash casualty', where: 'panel' },
  // Adaptive Strategy — optional to enter, REQUIRED to exit, and `pending` is null throughout.
  UseAdaptiveStrategy: { label: 'use Adaptive Strategy', where: 'panel' },
  ChooseAdaptiveStrategyCard: { label: 'choose an Adaptive Strategy card', where: 'panel' },
  // ── Brood War (engine BW2–BW11) — the ten battle commands the expansion adds ────────────────
  // None has a viewport gesture, so every one of them is named by the stall banner rather than
  // leaving the bar blank at a step the player cannot otherwise get past. Labels say WHAT is owed
  // and nothing else, the same discipline the rows above follow — in particular a FORCED destroy
  // names the decision, never the side, because the ability's owner and the player who must
  // choose are opposites (this table's own header note).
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

  // ⚠ `Retreat` USED to be here, and was the only `where: 'map'` row in this table. It is now in
  // `VIEWPORT_DRIVEN_BATTLE_COMMANDS` — see the comment on its entry there for why R.1 moved it.
  // `WithdrawCloakedUnit`/`DeclineCloakWithdrawal` followed it there this task, for the same reason.
  // `BattleCommandSurface`'s `'map'` member is deliberately KEPT even though nothing uses it today:
  // a future battle command with a genuine map destination is the next candidate, and deleting a
  // union member to re-add it is churn. A row's `where` is still asserted per-row by
  // `commandBridge.test.ts`.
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
 * the honest stall signal (doc 01 §A.4).
 *
 * A set difference over server output, in four arms and no rules:
 *  1. in {@link VIEWPORT_DRIVEN_BATTLE_COMMANDS} ⇒ skipped; a button exists for it.
 *  2. in {@link PANEL_BATTLE_COMMANDS} ⇒ **reported**, with its label and surface.
 *  3. classified by `commandsArea.ts` (either table) but in neither of the two above ⇒ skipped: it
 *     is a real, NON-battle command (`PassMobilizeStep`, `DeclineEventCards`, …) that has nothing
 *     to do with this bar. Without this arm every ordinary out-of-battle legal command would light
 *     the banner.
 *  4. **known to nobody** ⇒ **reported**, by its bare type name. That is the runtime half of the
 *     drift alarm: a command type added upstream that no table in this repo has seen appears in the
 *     banner as an unrecognised name rather than as silence — the opposite of today's failure, where
 *     the unknown produces a blank screen. (The compile-time half is `commandBridge.test.ts`'s
 *     alarm, which fails the build first.)
 *
 * Pure, order-preserving, de-duplicated by type. Reads nothing but `legal` — an empty `legal`
 * returns `[]` regardless of step, pending or awaiting, and that is asserted directly.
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

// ── Battle: the step-7/8 UNIT choosers (Iteration 10, milestones C.2/C.1/C.3) ──────────────────
//
// APPEND-ONLY section, per this file's own top-of-file rule. Own import line immediately below;
// nothing above this line is touched **except** two entries that MOVED between the two allowlist
// tables above — see the CORRECTION box at the end of this header for exactly which, and why that
// one edit could not be additive.
//
// ## What this section is: the whole candidate derivation for three of the four step-7/8 choosers
//
// Doc 01 §A.5's measurement, restated: **the four choosers are three shapes, and two of the three
// are the same one.** `ChooseSkirmishTarget` (`GVF-BG-040`), `ChooseEndOfDestroyUnitsCasualty`
// (`BTL-BG-210`) and `ChooseSplashCasualty` (`BTL-BG-240`/`KEY-BG-190`) all ask the identical
// question — *"pick ONE of my own units, out of a set the server has already enumerated"* — and all
// three carry that unit in the same field, `target: UnitId`. So they share one derivation here and
// one affordance in the scene (`hud/combat/CombatChoiceOverlay.tsx`), rather than three of each.
//
// The fourth, `WithdrawCloakedUnit`/`DeclineCloakWithdrawal` (`KEY-BG-020`), is **deliberately not
// here**: the unit is named by the SERVER (`pending.awaitingCloakWithdrawal`'s map value) and the
// player picks a **destination area index**, not a unit. Doc 02 §F.6's **H16** states the corollary
// explicitly — *"do not over-unify: the cloak decision is a destination + decline, not a unit pick,
// and forcing it into the unit chooser would offer the wrong gesture."* H16 still holds — this pair
// never joins `CombatChoiceOverlay.tsx` — but it is no longer a stall: it moved to
// {@link VIEWPORT_DRIVEN_BATTLE_COMMANDS} (this task), driven by its own map-pick surface
// (`hud/combat/CombatCloakWithdrawalPrompt.tsx` + `scene/map/CloakWithdrawalDestinationMarkers.tsx`,
// the same shape `Retreat`'s R.1/R.2/R.3 sections built), not by the unit chooser and not by the
// console. See this section's "Combat step 7: the cloak withdrawal's destination + decline" section
// near the bottom of this file.
//
// ## ⚠⚠ The trap this section exists to NOT fall into: owner-vs-actor
//
// `PendingBattleDecision.SkirmishResolution.awaitingEndOfDestroyChoice` holds the **ability
// owner's** side. The player who must actually choose the casualty is that side's **OPPONENT**.
// Verified directly against `rulesEngine` HEAD while writing this section:
//
//  - `PendingBattleDecision.java:45-47` — *"the side whose Spawn Broodling-style ability triggered
//    a forced casualty **the opposing side still owes** via `Command.ChooseEndOfDestroyUnitsCasualty`"*.
//  - `LegalCommandGenerator.legalChooseEndOfDestroyUnitsCasualties` (`:1337-1374`) does the flip
//    itself, in the generator: `BattleSide abilityOwner = pending.awaitingEndOfDestroyChoice().get();`
//    `BattleSide opponentSide = abilityOwner == ATTACKER ? DEFENDER : ATTACKER;`
//    `PlayerId expected = opponentSide == ATTACKER ? frame.attacker() : frame.defender();`
//    `if (!player.equals(expected)) return List.of();` — and then enumerates the **opponent's** own
//    front-line unit plus that skirmish's supporters as candidates.
//
// **Therefore nothing in this section — or in anything downstream of it — ever reads that field.**
// The functions below take `legal` and a `ProjectionIndex` and NOTHING ELSE: there is no `pending`
// parameter, no `CombatState` parameter, no side parameter, so there is structurally nowhere for an
// actor to be derived from. `combatChoiceCandidateIds.length === 2` is asserted in
// `commandBridge.test.ts` for exactly that reason. `legal` is already per-seat (the generator
// refused every other seat), so *"is it me who must choose"* reduces to *"does my own `legal` carry
// one of these three commands"* — which is what the whole repo's R6/§3.1 rule says anyway, and what
// makes the trap unreachable rather than merely avoided.
//
// The same per-seat property holds for the other two: `legalChooseSkirmishTargets` (`:1496-1518`)
// returns `List.of()` unless `player` is the attacker or the defender and a skirmish is resolving,
// then lets `Decider.decide` filter down to the sides actually in `pending.awaitingTargetChoice`;
// `legalChooseSplashCasualties` (`:1599-1622`) returns `List.of()` unless `player` equals
// `BattleQuery.affectedPlayer(frame, nextSplashEntry(...))`.
//
// ## ⚠⚠ The four facets are CONCURRENT, so the candidate set is a UNION, not a switch
//
// `PendingBattleDecision.java:14-22`, the engine's own Javadoc: *"the four Step-7 concerns are not
// mutually exclusive alternatives … `resolveDestruction` can, within one skirmish, open a
// cloak-withdrawal pause for one side and a `GVF-BG-040` target choice for the other in the very
// same `decide` call — both are genuinely outstanding at once, on the very same `skirmishIndex`."*
// One seat can therefore owe a `ChooseSkirmishTarget` **and** a `ChooseEndOfDestroyUnitsCasualty`
// at the same instant, on the same skirmish.
//
// {@link combatChoiceCommandsByUnit} models that shape directly: it is a `Map<CombatUnit.id,
// Command[]>` accumulated across ALL THREE types in one pass, so
//
//  - a unit offered by only one facet has a one-entry bucket and one-click submits it;
//  - a unit offered by TWO facets has a two-entry bucket, and the caller's own
//    `submitCombatCandidates` opens the SHARED CHOOSER (`liveGestures.ts`'s established 0/1/>1
//    contract) rather than picking one arbitrarily — the ambiguity is real, and guessing which
//    decision the player meant would be inventing an answer the gesture does not carry;
//  - two facets naming DIFFERENT units simply produce two independently-clickable highlights.
//
// A model that narrowed this to "the current question" would be able to show only one of two things
// that are simultaneously true.
//
// ## The candidate set and the submit cannot disagree — by construction, not by convention
//
// {@link combatChoiceCandidateIds} is literally `combatChoiceCommandsByUnit(...).keys()` and
// {@link matchCombatChoice} is literally `combatChoiceCommandsByUnit(...).get(unit)`. Both read the
// SAME function, so *"the overlay highlights a unit"* and *"the submit finds a candidate for that
// unit"* are the same predicate rather than two equivalent ones — hookup guide §5.2's invariant,
// the same reasoning `combatAcceptsUnitDrop`'s "by reference, never re-wrapped" note makes one
// layer up. A test asserts the equivalence over a fixture rather than trusting the phrasing.
//
// ## Never constructed, never re-derived
//
// The buckets hold the **exact `Command` objects out of `legal`**; `matchCombatChoice` returns them
// unchanged, so `liveGestures.submitCombatChoice` submits an object that was already in `legal` —
// pinned by `toBe` referential identity in the tests, never `toEqual`. The id-space bridge is
// `ProjectionIndex.battle.unitIdByCombatUnitId` (A.1's, hookup guide §2.2), inverted here through
// `idKey` rather than by parsing a `bu-…` string (`projectBattle.ts`'s own rule: *"the string is
// never parsed back"*). Inverting the index rather than calling `combatUnitId(c.target)` forward is
// deliberate: it guarantees every candidate is a unit **the viewport actually knows about**, so an
// unresolvable/dangling target degrades to zero candidates (A.2's shipped convention) instead of
// producing a ui id nothing on the board can be positioned at.
//
// > ### ⚠ CORRECTION (as built) to doc 02 §F.2's stage-1 ownership table — TWO rows
// >
// > **1 — `src/hud/combat/combatChoice.ts` (C.2's row) was never created; C.2's derivation landed
// > HERE.** The task that built the choosers owned `commandBridge.ts` (append-only) and a new
// > component under `hud/combat/`, not a new pure module. `commandBridge.ts` is already *the* pure,
// > `legal`-reading module in this repo, and it carries the matcher discipline and the
// > `toBe`-referential-identity test convention this derivation wants to inherit — the identical
// > argument S.2 made when `battleAffordances.ts` was folded in here rather than created (doc 01
// > §A.4's own CORRECTION, item 1). Putting the derivation in `hud/combat/` would additionally have
// > pushed a `legal`-reading module to the wrong side of the `live/**` boundary.
// >
// > **2 — two entries MOVED from {@link PANEL_BATTLE_COMMANDS} to
// > {@link VIEWPORT_DRIVEN_BATTLE_COMMANDS}, which is the one non-additive edit in this file.**
// > `ChooseSkirmishTarget` and `ChooseEndOfDestroyUnitsCasualty` are now genuinely driven by this
// > viewport, so leaving them classified as console-only would have made the stall banner say
// > *"open the console panel"* at the very moment the scene was highlighting the answer — a false
// > statement in a table whose entire documented purpose is *"the battle command @types this
// > viewport can itself issue"*. The union of the two tables is unchanged, so `commandBridge.test.ts`'s
// > drift alarm (allowlist ∪ deferred **equals** `commandsArea.ts`'s 25 `BattleFrame` exclusions)
// > still holds in both directions, and no other test moved.
// >
// > **`ChooseSplashCasualty` deliberately did NOT move, even though this section drives it too.**
// > It is battle-scoped — the command carries no `skirmishIndex` (`commands.ts:354-357`) and
// > `BattleQuery.splashCasualtyCandidates` may name units in **no skirmish at all**, i.e. units
// > this viewport renders in `CombatStagingArea`'s 2D panels rather than at a `combatSlots()`
// > position. The in-scene overlay can only reach the ones that are on the board; making the
// > staging tiles pickable is a **separate milestone (C.5)** that owns `CombatStagingArea.tsx`.
// > Until that lands, a splash choice whose only candidates are staged units would have **no
// > affordance and no banner** if this entry moved — the exact silent stall this iteration exists
// > to remove. So it stays here, the banner keeps offering the console as a guaranteed way out, and
// > the overlay is an additional, faster path for the candidates it can reach. **When C.5 lands,
// > move this entry and delete this paragraph.**
import type {
  ChooseEndOfDestroyUnitsCasualty,
  ChooseSkirmishTarget,
  ChooseSplashCasualty,
} from 'sc-console/core'

/**
 * The three battle commands that ask *"pick one of your own units"* — each carrying that unit in a
 * `target: UnitId` field, which is the whole reason they share one derivation and one affordance.
 *
 * `WithdrawCloakedUnit`/`DeclineCloakWithdrawal` is **not** one of them (see this section's header):
 * its unit is named by the server and its choice is a destination area.
 */
export type CombatChoiceCommand =
  | ChooseSkirmishTarget
  | ChooseEndOfDestroyUnitsCasualty
  | ChooseSplashCasualty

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
 * **The one derivation.** Every unit this seat may currently choose, mapped to the legal command(s)
 * that would choose it — accumulated across all three {@link COMBAT_CHOICE_COMMAND_TYPES} in a
 * single pass, because the step-7 facets are concurrent (this section's header).
 *
 * Keys are opaque `CombatUnit.id`s (the id space the viewport renders in); values are the **exact
 * `Command` objects out of `legal`**, in `legal`'s own order. A bucket of length >1 means two
 * genuinely different decisions name the same unit — the caller opens the shared chooser; see the
 * header.
 *
 * Pure. Reads `legal` and the id index and nothing else — no `pending`, no `CombatState`, no side,
 * no step. An empty/absent `index.battle` (no battle projected) or a `target` unknown to it
 * degrades to zero entries rather than throwing, this file's standing rule.
 */
export function combatChoiceCommandsByUnit(
  legal: readonly Command[],
  index: ProjectionIndex,
): ReadonlyMap<string, CombatChoiceCommand[]> {
  const byUnit = new Map<string, CombatChoiceCommand[]>()
  const battle = index.battle
  if (!battle) return byUnit
  // The inverse of A.1's one reverse lookup, keyed by the same composite `idKey` every identity
  // matcher in this file already uses. Built per call: the map is bounded by the units in the
  // contested area (a handful), and caching it would need an invalidation story the reseed does not
  // currently provide.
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
 * The units the chooser overlay must highlight — exactly {@link combatChoiceCommandsByUnit}'s keys,
 * in `legal` order.
 *
 * This is the *only* source of the highlighted set, and {@link matchCombatChoice} is the only
 * source of the submitted command; both read the one function above, so the overlay can never offer
 * a unit the submit would refuse (hookup guide §5.2's invariant applied to a choice instead of a
 * drop).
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
 *
 * 0 candidates is a real outcome (a reseed landed between render and click, or the unit was never a
 * candidate) and the caller reports it honestly; >1 means two concurrent facets both name this unit
 * and the caller opens the shared chooser. Neither case is decided here — this is a filter.
 */
export function matchCombatChoice(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { unit: string },
): GestureMatch {
  return match([...(combatChoiceCommandsByUnit(legal, index).get(gesture.unit) ?? [])])
}

// ── Combat step 9: the retreat's DESTINATIONS (Iteration 10, milestone R.1) ────────────────────
//
// APPEND-ONLY section, per this file's standing rule. No new imports: `Command` and `Retreat` are
// already named by this file's own top import block (`matchRetreatDrop` above uses both).
//
// **Why a second retreat matcher exists beside `matchRetreatDrop`, and why it is not a duplicate.**
// `matchRetreatDrop` answers *"the player dropped a unit HERE — which `Retreat`s could that mean?"*
// It is keyed on a destination the player already named spatially, on the map. This one answers the
// strictly weaker question the viewport has to ask: *"which destinations are on offer at all?"* —
// because the combat viewport covers the map, so there is no drop to key on (doc 02 §F.4's measured
// occlusion problem). Same `legal`, same collapse, different question; neither can be expressed as
// the other without inventing a destination the player did not name.
//
// **The collapse is `matchRetreatDrop`'s own, deliberately identical**, down to the key format:
// `${route ?? 'same'}|${destAreaIndex}`. `LegalCommandGenerator.legalRetreats` (`:1538-1587`,
// re-measured for this milestone) enumerates the full cross product of **every unit combination**
// (`combinations(ownUnits, pending.requiredCount())`) **× every destination** (each non-contested
// area of the battle's own planet, plus every area across a route the player has a transport on),
// so `legal` routinely holds dozens of `Retreat`s that differ only in their `units` field. Offering
// one row per distinct destination is what makes the choice the player actually faces — WHERE —
// visible; the WHICH-UNITS half is then answered by the shipped `live/hud/RetreatPicker.tsx` over
// core's `retreatUnitChoices`/`withRetreatUnits`, exactly as it already is for a map drag.
//
// ⚠ **The representative that survives the collapse is a real `legal` element, by identity.** The
// first one seen for a destination is kept as-is — never rebuilt, never merged — so the object this
// returns is `toBe`-identical to an entry in `legal`, and `RetreatPicker`'s `withRetreatUnits`
// substitutes exactly one field of it (`retreatPickerStore.ts`'s own header pins that). The opaque
// `order`, the `route` and the `destAreaIndex` are the server's own values throughout.
//
// **No seat derivation, and none is possible or needed.** `legalRetreats` returns `List.of()` for
// any player who is not the side `frame.pendingRetreat()` names (`:1547-1551`), so the mere
// PRESENCE of a `Retreat` in this seat's `legal` is the server's own answer to "do I owe a
// retreat". Reading `pending.side` and comparing it to a client-derived battle side would be the
// `awaitingEndOfDestroyChoice` trap one facet over (this file's `PANEL_BATTLE_COMMANDS`
// header) — and `actingBattleSide` is the wrong instrument for a resolution-phase affordance in any
// case (`CombatChoiceOverlay.tsx`'s own gate note).

/**
 * Every DESTINATION a retreat is currently offered to, as one representative `Retreat` per distinct
 * `(route, destAreaIndex)` — **selected from `legal`, never constructed**.
 *
 * `[]` whenever no retreat is owed by this seat, which is also the whole of the "is a retreat owed"
 * predicate: there is no second question to ask and nothing to derive (see this section's header).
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

// ── Combat step 9: is a destination's retreat UNAMBIGUOUS? ── REMOVED (retreat task) ──────────
//
// `retreatDestinationCandidates` stood here — the UNCOLLAPSED per-destination candidate list that
// let a click on a highlighted map area submit a retreat outright when exactly one unit combination
// survived for it. Its only caller was `liveGestures.submitRetreatClick`, and that whole flow is
// deleted: *"When retreating units there still is the option IN the combat ui to select where to
// retreat to — remove that! Retreating should only be happening via the map (drag and drop)."*
//
// The engine reading it was built on is NOT lost, only unused, and is worth keeping in view because
// it is the reason `RetreatPicker` cannot be optimised away: `legalRetreats` (`:1538-1587`) tries
// `combinations(ownUnits, requiredCount) × destinations`, and `BTL-BG-290`'s full mandatory retreat
// has `requiredCount === ownUnits.size()` — one combination, unambiguous — while `BTL-BG-260`'s
// excess-only retreat has `requiredCount < ownUnits.size()`, leaving `C(n,k)` equally-sized
// combinations with no "largest" to prefer. That second shape is a real WHICH-UNITS choice, which is
// exactly what the surviving drag → `submitAndReport` → `RetreatPicker` path answers.
//
// `matchRetreatDrop` (above) is untouched — it is the map drag's own matcher and was never part of
// the pick flow — and so is `matchRetreatDestinations`, which `liveGestures.combatRetreatDestinations`
// still uses to answer *"does this seat owe a retreat right now"*.

// ── Combat step 7: the cloak withdrawal's destination + decline (this task) ────────────────────
//
// APPEND-ONLY section, per this file's standing rule. No new imports beyond `WithdrawCloakedUnit`/
// `DeclineCloakWithdrawal`, added to this file's own top import block.
//
// ## What this closes
//
// `awaitingCloakWithdrawal` (`state/combatTypes.ts`'s `CombatPendingSkirmishResolution`) had NO
// chooser in the combat view — a real game raising it would show the generic "This decision cannot
// be made in the combat view" dead end (`CombatCommands.tsx`'s stall banner, `undrivenBattleCommands`
// arm 2). Measured against `rulesEngine` HEAD before writing anything here:
//
//  - `BattleDecider.destroyOrCloak` (`:1503-1519`) is what RAISES the decision: a cloaked-and-
//    undetected unit that would be destroyed is spared IF its controller has at least one legal
//    withdrawal destination (`hasFriendlyOrEmptyAreaOtherThan`) — otherwise it is destroyed after
//    all (`RuleId.KEY_BG_030`), so the decision, when it exists, always has at least one destination.
//  - `Command.WithdrawCloakedUnit` (`ui-console/src/core/model/commands.ts:351-355`) carries
//    `order, skirmishIndex, destAreaIndex` — **no `unit` field at all**. The unit is the server's own
//    `pending.awaitingCloakWithdrawal[side]` value; the player answers with a PLACE, exactly the
//    shape `Retreat` already has, never a unit pick (`CombatChoiceOverlay.tsx`'s own header, H16).
//  - `Command.DeclineCloakWithdrawal` (`:356-359`) carries only `order, skirmishIndex` — a plain
//    action with no payload to choose at all.
//  - `LegalCommandGenerator.legalWithdrawCloakedUnits` (`:1384-1409`) tries every area index of
//    `frame.planet()` — the BATTLE's own planet, never a route, unlike `legalRetreats` — and keeps
//    only the ones `Decider.decide` accepts. `legalDeclineCloakWithdrawals` (`:1413-1424`) offers at
//    most one `DeclineCloakWithdrawal`. Both are gated on the same `currentCloakWithdrawal`
//    (`BattleDecider.java:2465-2482`): `player` must be one of the battle's two combatants AND
//    `frame.resolvingSkirmish().awaitingCloakWithdrawal()` must contain `sideOf(frame, player)`.
//
// ## ⚠⚠ The keys mean the ACTOR directly — this is NOT the `awaitingEndOfDestroyChoice` trap
//
// Read the engine rather than assumed by analogy, because the doc comment on
// `awaitingEndOfDestroyChoice` (this file's own section above, and `combatTypes.ts`) warns that field
// holds the ability OWNER's side while the ACTOR is that side's opponent — a real trap one facet
// over. `awaitingCloakWithdrawal` does NOT share it. Traced end to end:
//
//  1. `destroyOrCloak` (`:1503-1519`) is called with `victimSide` — the side whose unit is about to
//     die — and appends `Event.CloakWithdrawalAwaited(order, skirmishIndex, victimSide, victim)`
//     (`:1519`), i.e. the event's own `side` field IS the victim's controller's side.
//  2. `BattleApplier.applyCloakWithdrawalAwaited` (`:349-353`) writes that event's `side` straight
//     into the map: `pending.awaitingCloakWithdrawal().plus(event.side(), event.unit())` — no flip.
//  3. `currentCloakWithdrawal` (`BattleDecider.java:2465-2482`) requires
//     `sideOf(frame, player) == side` for the SAME `side` that indexes the map — i.e. the player who
//     may answer is the side named by the key, not its opponent.
//
// So the side named by `awaitingCloakWithdrawal[side]` is the side that CONTROLS the endangered unit
// and is the one who gets to decide its fate — the actor, directly, no inversion. (Consistent with
// the rule in plain English too: it is always your own call whether your own cloaked unit runs.)
//
// **This still changes nothing about how the functions below are gated.** Exactly like the retreat
// and unit-chooser sections above, nothing here reads `pending` — not even to look up a side, let
// alone flip one — because `legal` is already computed per-seat and is the one honest source
// (`currentCloakWithdrawal`'s own guard makes any OTHER seat's `legal` empty for both commands). The
// paragraph above is recorded so a future reader does not "fix" this into matching the OTHER facet's
// shape; a component test in `CombatCloakWithdrawalPrompt.test.tsx` pins the actor directly (a
// fixture where `pending.awaitingCloakWithdrawal` names the OPPONENT's side while `legal` offers the
// command to the viewer — the prompt must still render, because it is not the field being read).
//
// ## Why this needs none of R.3's "raw vs collapsed" machinery
//
// `matchRetreatDestinations`/`retreatDestinationCandidates` exist as a PAIR because `Retreat` has a
// real unit-combination dimension (`combinations(ownUnits, requiredCount)`) that can leave more than
// one raw candidate per destination. `WithdrawCloakedUnit` has no such dimension — the unit is fixed
// by the server and `destAreaIndex` is the command's only variable field — so
// `legalWithdrawCloakedUnits`'s own loop can never produce two candidates for the same area (each
// iteration tries a DIFFERENT `area`). One function, uncollapsed by construction, serves as both the
// "what destinations are offered" read and the "what does this exact area mean" filter.

/**
 * Every `WithdrawCloakedUnit` this seat is currently offered — one per destination area, selected
 * from `legal`, never constructed. `[]` is also the whole of "is a cloak withdrawal owed by me right
 * now": `legalWithdrawCloakedUnits` returns nothing to any player whose side is not named in
 * `pending.awaitingCloakWithdrawal` (see this section's header).
 */
export function matchCloakWithdrawalDestinations(legal: readonly Command[]): GestureMatch {
  return match(
    legal.filter((c): c is WithdrawCloakedUnit => c['@type'] === 'WithdrawCloakedUnit'),
  )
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
 * Every legal `WithdrawCloakedUnit` landing on exactly `areaIndex` — always 0 or 1 (see this
 * section's header: the generator's own loop can never produce two for the same area). The SAME
 * predicate answers both "should this area highlight as a destination" and "what does a click on it
 * submit", so a highlight can never promise a destination the click then refuses (the guide §5.2
 * invariant `CombatChoiceOverlay.tsx`/`RetreatDestinationMarkers.tsx` both already follow).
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

// ── Event card unit gifts: GainUnitsChoice (Iteration 11, M7 — doc ────────────────────────────
//    `.../iteration11/03-resolution-kinds/01-gainUnits.md`) ──────────────────────────────────────
//
// Own import line, own section at the BOTTOM of this file, added ADDITIVELY per this file's
// append-only rule while sibling milestones append their own matchers concurrently. No existing
// import line or function above is touched.
//
// **Why one drag is the whole answer** (decision D4, verified against the engine for this
// milestone): `EventCardResolution.GainUnitsChoice` is `(optionIndex, planet, areaIndex)` — ONE
// planet, ONE area — `UnitGiftOption` bundles every unit/count a branch grants so they all land in
// the same area atomically, and `LegalCommandGenerator.gainUnitsChoices` crosses every printed
// option with every friendly-or-empty area of the galaxy before offering it. So each offered
// candidate is already a complete, self-contained answer: one drag, one drop, one submit. There is
// nothing to compose, and consequently no compose-then-confirm store anywhere in this milestone.
//
// **`optionIndex` is opaque and stays opaque.** It indexes the card definition's printed OR-branch
// list; nothing here ever infers a unit type from it (`06-open-questions.md` Q2). What a branch
// GRANTS is display data, resolved separately in `live/grantedUnits.ts` from the definition itself.

/** The ui `CardId` a wire `EventCardId` is namespaced to — `projectView.ts` maps every projected
 *  event card through the same function, so comparing a tray selection against a `legal` command's
 *  resolution key needs no second, inverse table (and no chance of one drifting). */
function uiCardIdOf(card: EventCardId): number {
  return uiEventCardId(card)
}

/** The `GainUnitsChoice` a legal `PlayEventCard` carries for one specific (ui card, option,
 *  destination), or `undefined`. The single structural predicate both `matchGainUnitsChoice` and
 *  `grantedUnitOptionIndexesFromLegal` are written against, so the tile list and the drop can never
 *  disagree about what counts as a match — the same one-predicate discipline
 *  `cardFundedTechnologyChoiceIn` established one command over.
 *
 *  `planet` is compared in UI id space (`engineToUiPlanetId`), because that is what a map drop
 *  reports; the wire value itself is never rewritten. */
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
 *
 * **Disjoint from `matchBuildUnitDrop` by `@type`, in both directions** (05-testing.md §2.6): both
 * gestures put a unit in a planet area, and both are DOM→scene drops onto the same `AreaMarkers`
 * targets, so the only thing separating them is that one selects `PlayEventCard` and the other
 * `BuildUnit`. Neither can ever see the other's command, and a legal set holding both is the
 * fixture that proves it.
 *
 * `>1` is reachable exactly as it is for `matchCardFundedTechnologyPurchase`: `PlayEventCard.cards`
 * is a BATCH (Versatile Strategy can raise the per-turn execution limit above one), so two distinct
 * batches may each carry a resolution for the same card/option/area. The caller defers to the
 * shared chooser rather than picking a batch on the player's behalf.
 *
 * No legality is evaluated here and no limit is applied: an area that is not offered simply
 * produces no candidate, because `gainUnitsChoices` already crossed out every area the player may
 * not use.
 */
export function matchGainUnitsChoice(
  legal: readonly Command[],
  gesture: { cardId: number; optionIndex: number; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(legal.filter((c) => gainUnitsChoiceIn(c, gesture) !== undefined))
}

/**
 * The printed option indexes `legal` is currently offering a `GainUnitsChoice` for, for one ui
 * `CardId` — `legal`'s own order, de-duplicated. This is the ENTIRE gate on whether a staging tile
 * exists at all: a presence check over `legal`, never a frame field and never a card-definition
 * read (the definition says what a branch LOOKS like, `legal` says whether it is on offer). The
 * same `cardFundedTechnologiesFromLegal` idiom one command over.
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

// ── Regrouping Step 8: playing an Event card from the board (Iteration 11, M3/M4, doc
//    `.../iteration11/01-architecture.md` §4.2) ─────────────────────────────────────────────────
//
// APPEND-ONLY section — its own import line is at the top of this file's import block, added
// additively; nothing above this line is touched (this file's standing extension convention,
// iteration6 doc 05 §1.1).
//
// Three commands are in scope and they get three matchers. All three SELECT from `legal` — none
// constructs a card list, a resolution, or a batch. `PlayEventCard`/`ResolveDrawnEventCard` both
// carry `editable: ['eventCardResolution']`, so `needsConfirm` comes back honestly `true`; the
// caller (`liveGestures.submitEventCardOption`) deliberately does NOT route them through
// `openConfirmFor`, for the two reasons `01-architecture.md` §4.4 records — the mailbox path's
// `candidates` is `undefined` for `PlayEventCard` (`src/console/ConfirmSend.tsx:35-39`), which
// would degrade every sub-form to blind manual entry, and it opens the console panel, the redirect
// this iteration exists to remove.
//
// **`resolvedCardsOf` is the ONLY place either command's card list is read** (`sc-console/core`'s
// `resolutionEditor.ts:394-398`). `PlayEventCard` is `groupBy: ['cards']`, `ResolveDrawnEventCard`
// is `groupBy: ['card']` — SINGULAR — and a hand-rolled `cmd.cards ?? [cmd.card]` is exactly how
// the two drift apart. There is not one in this section.
//
// **Disjointness is a real hazard here, not a formality.** After rulesEngine `cf028d6` the same
// `EventCardId` can be on offer under BOTH `@type`s at once (played from hand, or finishing an
// Accelerated Progress draw), and those are two different offers that must not merge. Each matcher
// filters on its own `@type` FIRST, and `commandBridge.test.ts` puts both commands in one legal set
// and asserts each matcher sees only its own (05-testing.md §2.6's third pair).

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

/** The legal `DeclineEventCards`, if the engine is still waiting on this seat's decision.
 *
 *  **This matcher exists for the R7 VERIFICATION test and for nothing else.** `DeclineEventCards`
 *  has no board target, so the Commands bar is its one correct surface and it already reaches it
 *  unaided (`commandsArea.ts:107` `'prompted'`, prompted at `RegroupingFrame`/`PLAY_EVENT_CARDS`,
 *  `:307-311`). **No tray or options-row affordance may submit it** — a second Decline surface is
 *  the `UseIndustrialStrategy` defect for the third time in this repo's history
 *  (`12-live-map.md:736-753`) and the `DeclineBasePlacement` decision for the second
 *  (`14-setup-phase.md:434-446`). See README D2. */
export function matchDeclineEventCards(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c) => c['@type'] === 'DeclineEventCards'))
}

/** The legal `ResolveDrawnEventCard` naming `cardId` — Accelerated Progress's second half
 *  (rulesEngine `cf028d6`). At most one is ever offered: `EventCardTurnQuery
 *  .pendingRecursiveResolution` names exactly one card, and `legalResolveDrawnEventCard` generates
 *  only while it does. Its card list is read through `resolvedCardsOf` like its sibling's — the
 *  `groupBy: ['card']` singular shape is never special-cased here. */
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

// ── Iteration 12, M7 — Surprise Assault: RelocateUnitsChoice (doc
//    `.../iteration12/04-milestones.md` §2 Wave 3, `07-implementation-seams.md` §§1-3) ────────────
//
// Own import lines, appended at the bottom of this file per its own append-only rule; nothing
// above this line is touched. Registered as the FOURTH (last) entry of `liveGestures.ts`'s
// `UNIT_DROP_MATCHERS` — disjoint from the three matchers already there by `@type`
// (`PlayEventCard`/`ResolveDrawnEventCard`, never `MoveUnit`/`TransportUnit`/`Retreat`/`UseRecall`).
//
// **Why this composes instead of selecting verbatim, unlike M2/M3's area/route clicks.** A
// `RelocateUnitsChoice` candidate's own `units` is whichever subset the engine happened to print
// (`RelocatesUpToNUnitsToAnyPlanet`, `resolutionEditor.ts:764-790` — Surprise Assault offers units
// from every area at once), not necessarily the exact unit(s) the player just dragged. Requiring a
// byte-identical match would make the gesture only work when the drag happens to name the SAME
// subset the engine listed first. So this follows `matchRetreatDrop`'s own precedent one section up
// this file (see its doc comment): the drag's membership in an OFFERED candidate's `units` decides
// whether the gesture means a relocation AT ALL — "membership, not identity" — and once it does,
// `units` is rewritten WHOLESALE to the dragged group via core's own `withResolution`, exactly the
// way the Retreat picker rewrites `units` wholesale via `withRetreatUnits`. The discarded
// server-offered subset differs from the dragged one only in the one field about to be replaced.
//
// **No `ResolutionModel`/`toResolution` here.** `RelocateUnitsChoice`'s wire shape
// (`{'@kind', units, planet, areaIndex}`) is built directly, the same directness `withRetreatUnits`
// uses for `Retreat.units` — there is no split-effect kind-mismatch to guard against reading a
// single, already-`@type`-filtered resolution kind by hand, so building the object literal is
// clearer than routing through a model this matcher has no other use for. H11 does not apply here
// either: this reads `legal`'s own candidates directly, never `ResolutionModel.units.items` (which
// `resolutionModelsFor` caps at `RESOLUTION_LIST_CAP` for display only).
//
// **The composed command still reaches `submitAndReport`'s existing `commandTypeNeedsConfirm`
// branch — `openConfirmFor`, the console's pre-existing `ResolutionEditor` — exactly like an
// ordinary `BuildUnit`.** That is deliberate and out of this milestone's file scope:
// `submitAndReport` is not this matcher's file, and `UNIT_DROP_MATCHERS`'s whole extension contract
// (this file's own doc comment on the array, `liveGestures.ts`) is "a new mover adds one entry here
// and one pure matcher in `commandBridge.ts`, and touches nothing else" — there is no dedicated
// scene handler to add, unlike M2/M3's click-driven `submitEventCardOption` bypass, because there is
// no new scene registration here at all: the drag already reaches `submitUnitDrop` through
// `AreaMarkers.tsx`'s existing, untouched `onDrop`. The console panel that opens is pre-loaded with
// the composed command — the dragged units are already sitting in its `RelocateUnitsChoice.units`
// field — so its own, already-shipped Confirm control is what finishes the submit.
import type { ResolveDrawnEventCard } from 'sc-console/core'
import { withResolution } from 'sc-console/core'

/**
 * A unit-group drag onto a destination area → the legal `PlayEventCard`/`ResolveDrawnEventCard`
 * candidates that would relocate the dragged units there, each with its `RelocateUnitsChoice`
 * substituted to carry exactly the dragged group (see this section's header for why this composes
 * rather than selecting verbatim).
 *
 * Destination resolution mirrors every other planet-targeted matcher in this file:
 * `index.planetIdMap.toUi(offered.planet)` maps the candidate's OWN engine planet forward for
 * comparison — the ui id is never parsed back into an engine one (07-implementation-seams.md §2).
 *
 * `gesture.memberIndex`, when present, narrows the drag to the ONE named unit — otherwise the whole
 * dragged group — the identical fallback `matchUnitDrop`'s own doc comment records: an absent or
 * out-of-range index degrades toward OFFERING more, never toward an inert map.
 *
 * `>1` is reachable exactly as it is for `matchGainUnitsChoice`/`matchCardFundedTechnologyPurchase`:
 * a batch (`PlayEventCard.cards`) can carry more than one card's resolution, and two distinct
 * legal commands can each offer a relocation to the same destination. The caller defers to the
 * shared chooser rather than picking one on the player's behalf.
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

// ── Combat step 2: the card-bearing start-of-battle abilities ─────────────────────────────────
//
// APPEND-ONLY section, per this file's standing rule. Own header, own import block immediately
// below; nothing above this line is touched except the two allowlist tables, which is the whole
// point of the change (see `VIEWPORT_DRIVEN_BATTLE_COMMANDS`'s own step-2 block for the maintainer
// report and the measured reason those four types were unreachable).
//
// **This is a re-export, not a second derivation.** The classification itself — which command types
// are card-shaped, which UI `CardId` each names, how a tile is keyed and captioned — lives in the
// pure `live/startOfBattleAbilities.ts`, and that module is where the reasoning is written down. A
// matcher lives HERE because that is where every other gesture→command lookup in this repo lives,
// and because `liveGestures.ts` reaches the command layer through this file by convention. It adds
// exactly one thing of its own: the `GestureMatch` shape, so the caller sees the same
// `candidates`/`needsConfirm` pair every other gesture does.
//
// ⚠ `needsConfirm` comes out `true` for `UseStartOfBattleAbility` — `COMMAND_SPECS` declares
// `editable: ['payment']` on it. The caller deliberately does NOT route it through the console's
// confirm/editor flow, for the SAME documented reason `matchPurchaseTechnology`'s own doc comment
// gives: the surface that asked the question is this viewport, and handing the answer to the
// console panel would be both the wrong flow and a console redirect (README §5, decision 5). The
// payment is the server's own, submitted verbatim; nothing here edits it.
import { startOfBattleOffersFromLegal } from './startOfBattleAbilities'
import type { LabelCtx } from 'sc-console/core'

/**
 * The legal start-of-battle ability commands for this seat, one candidate per TILE the card surface
 * will render — `legal`'s own order, indistinguishable duplicates already collapsed.
 *
 * Presence-only in the same sense `matchPassStartOfBattleAbilities` is: it filters `legal` and
 * translates nothing. Whose turn it is, whether step 2 is open, and whether the viewer is a
 * spectator are all questions this never asks — an empty result covers every one of them, honestly
 * and indistinguishably (decision D1).
 */
export function matchStartOfBattleAbilities(
  legal: readonly Command[],
  ctx: LabelCtx,
): GestureMatch {
  return match(startOfBattleOffersFromLegal(legal, ctx).map((o) => o.command))
}

// ── In-play card panels: units held on Leadership cards (Covert Operations, Conclave Fleet) ───
//
// APPEND-ONLY section, per this file's standing rule. Three commands move units on and off a
// Leadership card's off-board holding area (`UnitLocation.HeldOnLeadershipCard`, Decision D11):
//  - `BuildUnitOntoLeadershipCard` — a build cart unit released onto the card in the player's
//    in-play panel. Same payment composition as `BuildUnit`; the card replaces the area.
//  - `MoveUnitsFromLeadershipCard` — Covert Operations, during the holder's own Mobilize order.
//  - `UseConclaveFleetReaction` — Conclave Fleet, a reaction to any Mobilize reveal.
// The engine offers both moves as ONE canonical candidate per destination carrying every unit the
// card holds ("move them all together", `LegalCommandGenerator.legalMoveUnitsFromLeadershipCard`),
// so the gesture drags the card's whole stack and these matchers only ever compare against it.
import type {
  BuildUnitOntoLeadershipCard,
  MoveUnitsFromLeadershipCard,
  UseConclaveFleetReaction,
} from 'sc-console/core'
import { findFrame } from 'sc-console/core'
import { leadershipCardKey } from '../engine/types'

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
export function leadershipCardKeysAcceptingBuild(legal: readonly Command[], unitDefId: string): ReadonlySet<string> {
  const keys = new Set<string>()
  for (const c of legal) {
    if (c['@type'] === 'BuildUnitOntoLeadershipCard' && c.unit === unitDefId) keys.add(leadershipCardKey(c.card))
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
  const held = new Set(heldUnitIdsOnCard(wireView, gesture.cardKey).map(idKey))
  if (held.size === 0) return match([])
  const fromThisCard = (units: readonly UnitId[]) => units.length > 0 && units.every((u) => held.has(idKey(u)))
  const mobilizePlanet = findFrame(wireView, 'MobilizeFrame')?.planet
  const candidates = legal.filter((c): c is MoveUnitsFromLeadershipCard | UseConclaveFleetReaction => {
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
  })
  return match(candidates)
}

/** Whether any legal command would move units off the card named by `cardKey` at all — the
 *  presence check that makes a held-units tile draggable. */
export function heldUnitsMovableFromCard(
  legal: readonly Command[],
  wireView: WirePlayerView,
  cardKey: string,
): boolean {
  const held = new Set(heldUnitIdsOnCard(wireView, cardKey).map(idKey))
  if (held.size === 0) return false
  return legal.some(
    (c) =>
      (c['@type'] === 'MoveUnitsFromLeadershipCard' || c['@type'] === 'UseConclaveFleetReaction') &&
      c.units.length > 0 &&
      c.units.every((u) => held.has(idKey(u))),
  )
}

// ── Heroes: placing a revealed hero, and the Torrasque respawn ────────────────────────────────
//
// APPEND-ONLY section (sc-boardgame/ui-browser, "place heroes from the staging area"). A revealed
// Stage II hero card opens `RegroupingFrame.pendingHeroPlacements` (`HERO-BW-020`) and the engine
// offers one `PlaceHero` per legal (area, figure-to-destroy) pair; Torrasque's end-of-Regrouping
// respawn offers `RespawnHero`s plus `DeclineHeroRespawn` (`HERO-BW-030`). The hero staging tile
// (`hud/hero/HeroStaging.tsx`) is dragged onto an area; these matchers answer that drop.
import type { DeclineHeroRespawn, PlaceHero, RespawnHero } from 'sc-console/core'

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
      (c) => engineToUiPlanetId(c.planet) === gesture.toUiPlanetId && c.areaIndex === gesture.toAreaIndex,
    ),
  )
}

/** The legal `DeclineHeroRespawn`, when Torrasque's respawn may be refused right now. */
export function matchDeclineHeroRespawn(legal: readonly Command[]): GestureMatch {
  return match(legal.filter((c): c is DeclineHeroRespawn => c['@type'] === 'DeclineHeroRespawn'))
}

// ── Brood War installation tokens: `PlaceInstallation` (sc-boardgame/ui-browser#100) ───────────
//
// APPEND-ONLY section, per this file's standing rule. A Leadership card that "places an
// installation" — The Overmind / Warp Gate after their holder's starting units land at Setup,
// Cerebrate Doggath when it is revealed at Regrouping (BW10.9) — leaves a
// `pendingInstallationDecision` on the `SetupFrame`/`RegroupingFrame`, and the engine then offers
// the owing player one `PlaceInstallation{player, planet, areaIndex}` per legal area
// (`LegalCommandGenerator.legalPlaceInstallations`: every area of every placed planet that its own
// `Decider` accepts — friendly, no base/installation, not a flying area). There is no decline: the
// placement is mandatory. So the whole gesture is "which area", and the matcher below is a pure
// presence filter on that, never a restatement of the area rule.
import type { PlaceInstallation } from 'sc-console/core'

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
  const words = type.replace(/_token$/, '').split('_').filter(Boolean)
  return words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ') || 'Installation'
}

// ── Brood War owed board tokens: `PlaceConquestPointToken` (Tactical Mastery) ───────────────────
//
// APPEND-ONLY section, per this file's standing rule — the installation section's sibling.
// Tactical Mastery (BW10.12) owes its holder special conquest-point tokens at Regrouping, and the
// engine offers one `PlaceConquestPointToken{player, planet, areaIndex}` per area that still
// provides no conquest points. Mandatory, no decline. So the gesture is again "which area", and the
// matcher below is a presence filter on that, never a restatement of the area rule. The debt is not
// stored on any frame (rulesEngine `docs/api-reference.md` §3.16) — the engine derives it live as
// the card's printed `tokens` minus the tokens this player already placed, capped by how many areas
// could still take one; `conquestPointTokenOffer` reads the same three facts off the wire to show
// the count still owed.
import type { LeadershipCardId, PlaceConquestPointToken } from 'sc-console/core'

/** The catalog lookups this section needs — `CatalogIndex.leadershipCard`, narrowed so tests can
 *  pass a two-line fake. */
export interface LeadershipCardLookup {
  leadershipCard(id: LeadershipCardId): { printedName?: string; effects?: readonly { kind: string; [k: string]: unknown }[] } | undefined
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
 * `LeadershipChoiceQuery.conquestPointTokensOwed` does: the printed `tokens` of the viewer's chosen
 * card whose first effect is `PlacesConquestPointTokensAtResolution`, minus the tokens he already
 * placed (`GameState.conquestPointTokens` entries he owns), capped by the areas still eligible —
 * which is exactly the offered area count, since the engine offers every eligible area.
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
    if (effect?.kind === 'PlacesConquestPointTokensAtResolution' && typeof effect.tokens === 'number') {
      printed = effect.tokens
      break
    }
  }
  if (printed === null) return { owed: null, areaCount }
  const placed = (wireView?.state.conquestPointTokens ?? []).filter((e) => e.value.id.owner === viewer).length
  const owed = Math.min(printed - placed, areaCount)
  return { owed: owed > 0 ? owed : null, areaCount }
}

// ── Brood War: the Defend order & guard tokens (BW6) ───────────────────────────────────────────
//
// APPEND-ONLY section. The board side of the Defend order (`DEF-BW-010`…`040`):
//  - `UseDefendOrder{planet, areaIndex}` — a planet click's chooser picks "Defend order" for the
//    planet, then the Defend token dragged out of `hud/staging/DefendOrderStaging.tsx` onto one of
//    its areas selects the server's offer for that area.
//  - `MoveUnitForDefend{unit}` / `TransportUnitForDefend{unit, route}` — an ordinary unit drag into
//    the defended area. Neither command names a destination (`DEF-BW-030`: every move lands in the
//    open `DefendFrame`'s own area), so the drop is matched against the FRAME's planet and area.
//  - `PassDefendMoveUnits` — the staging panel's "Done" (or automatic once no unit can move in),
//    which places the guard token on the defended area and closes the order.
// Every match is a structural filter over `legal`; nothing here decides legality.
import type { DefendFrame, MoveUnitForDefend, PassDefendMoveUnits, TransportUnitForDefend, UseDefendOrder } from 'sc-console/core'

/** The open `DefendFrame`, when it is the top frame — the Planning path (`UseDefendOrder`) and
 *  Fortified Position's Regrouping path alike. `undefined` otherwise. */
export function openDefendFrame(wireView: WirePlayerView | null | undefined): DefendFrame | undefined {
  if (!wireView) return undefined
  const frame = safeTopFrame(wireView)
  return frame?.['@kind'] === 'DefendFrame' ? (frame as DefendFrame) : undefined
}

/** Every `UseDefendOrder` the server offers — one per area of the viewer's that may take it. */
export function defendOrderOffersFromLegal(legal: readonly Command[] | null | undefined): UseDefendOrder[] {
  return (legal ?? []).filter((c): c is UseDefendOrder => c['@type'] === 'UseDefendOrder')
}

/** The legal `UseDefendOrder`s on a planet (one per offered area) — whether a planet click's
 *  chooser shows its "Defend order" row. */
export function matchUseDefendOrderOnPlanet(
  legal: readonly Command[],
  gesture: { uiPlanetId: string },
): GestureMatch {
  return match(defendOrderOffersFromLegal(legal).filter((c) => engineToUiPlanetId(c.planet) === gesture.uiPlanetId))
}

/** The Defend coin released on (or dropped into) an area → the legal `UseDefendOrder` for it. */
export function matchUseDefendOrder(
  legal: readonly Command[],
  gesture: { toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  return match(
    defendOrderOffersFromLegal(legal).filter(
      (c) => c.areaIndex === gesture.toAreaIndex && engineToUiPlanetId(c.planet) === gesture.toUiPlanetId,
    ),
  )
}

/** Whether `(toUiPlanetId, toAreaIndex)` is the open Defend order's own area. */
function isDefendedArea(frame: DefendFrame, gesture: { toUiPlanetId: string; toAreaIndex: number }): boolean {
  return frame.areaIndex === gesture.toAreaIndex && engineToUiPlanetId(frame.planet) === gesture.toUiPlanetId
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
      return memberKeys.has(idKey(c.unit)) && routeTouchesPlanet(index, c.route, gesture.toUiPlanetId)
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
    canMoveMore: legal.some((c) => c['@type'] === 'MoveUnitForDefend' || c['@type'] === 'TransportUnitForDefend'),
  }
}
