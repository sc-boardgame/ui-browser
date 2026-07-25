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
  BuildUnit,
  Command,
  CommandType,
  DeclineBasePlacement,
  ExecuteOrder,
  MoveUnit,
  OrderId,
  PlaceBase,
  PlaceOrder,
  PlayerView as WirePlayerView,
  RedactedOrder,
  RevealOrder,
  Rejection,
  SubmitResult,
  TakeEventCardOption,
  TransportUnit,
  MapEntry,
} from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { engineToUiPlanetId, uiToEnginePlanetId } from './projection/planetIdMap'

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
function sourceUiPlanetOf(index: ProjectionIndex, groupId: string): string | undefined {
  for (const uiId of index.planetIdMap.uiIds) {
    if (groupId.startsWith(`ug-${uiId}-a`)) return uiId
  }
  return undefined
}

/** Whether a ui route id (`route-<a>-<b>` or a z-axis snap id) names `uiPlanetId` as an endpoint.
 *  Ui planet ids never contain a `-`, so a segment split is unambiguous. */
function routeTouchesPlanet(uiRouteId: string, uiPlanetId: string): boolean {
  return uiRouteId.split('-').slice(1).includes(uiPlanetId)
}

/**
 * A unit-group drop → the legal `MoveUnit`/`TransportUnit` commands it could mean.
 *  - same planet as the group's source ⇒ `MoveUnit` candidates (one per group member the server
 *    offers a move for, into `toAreaIndex`).
 *  - a different planet ⇒ `TransportUnit` candidates whose route actually reaches the drop planet
 *    (several legal routes for one unit ⇒ several candidates → the chooser).
 * Equality on the composite `UnitId` is via `idKey`. Ui↔engine planet mapping via `index`.
 */
export function matchUnitDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: { groupId: string; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const members = index.unitsByGroup.get(gesture.groupId) ?? []
  if (members.length === 0) return match([])
  const memberKeys = new Set(members.map((u) => idKey(u)))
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
    const uiRoute = index.uiRouteByRouteId.get(c.route)
    return uiRoute !== undefined && routeTouchesPlanet(uiRoute, gesture.toUiPlanetId)
  })
  return match(candidates)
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
 * Look an `OrderId` up in `PlayerView.orderLocations` (structural equality via `idKey`, same as
 * every other composite-id lookup in this module) — the CORRECT resolution the engine's own view
 * now provides directly, for the viewer's own orders only. Returns `undefined` when `locations`
 * is absent/empty or doesn't name this exact `OrderId`, in which case callers fall back to the
 * legacy flatten below.
 */
function findOrderLocation(
  order: OrderId,
  locations: readonly MapEntry<OrderId, string>[] | undefined,
): string | undefined {
  if (!locations) return undefined
  const wanted = idKey(order)
  for (const entry of locations) {
    if (idKey(entry.key) === wanted) return entry.value
  }
  return undefined
}

/**
 * Resolve which engine planet AND stack position an `OrderId` sits on. Two paths, tried in order:
 *
 * 1. **`orderLocations`** (preferred, when supplied and non-empty): a direct per-`OrderId` →
 *    `PlanetId` map from the engine's `PlayerView.orderLocations` (the viewer's own orders only).
 *    Correct by construction — the engine mints `OrderId.index` per `(owner, type, special)`, not
 *    globally per owner, so this is the only reliable resolution once an owner holds orders of
 *    more than one type. Once the planet is known, `slotIndex` is simply the TOP of that planet's
 *    `orderStacks` entry (`stack.value.length - 1`) — the revealed/executable order for a given
 *    `Frame` is always the top of its stack.
 * 2. **Legacy flatten** (fallback, KNOWN BUGGY — kept only until every server serves
 *    `orderLocations`, per a separate not-yet-deployed rulesEngine PR): the convention
 *    `ui-console`'s `commands/labels.ts` (`orderPlanetName`) also uses as its own fallback —
 *    flatten the viewer's `orderStacks` in order, keep only entries owned by `order.owner`, and
 *    the one at `order.index` is on that stack's planet (the same relative order
 *    `LegalCommandGenerator` builds candidate `RevealOrder`s in). `order.index` is a running
 *    counter over OWNER-matching entries across EVERY stack, not a per-stack position — which is
 *    exactly why it collides across order types (a player's first BUILD and first MOBILIZE are
 *    both `index: 0`, on potentially different planets) and must not be trusted once
 *    `orderLocations` is available. `slotIndex` here is the matched entry's own position within
 *    `stack.value` (unfiltered — every owner counts there, matching how `projectView` builds
 *    `orderSlots` via `orders.map((o, i) => ...)`).
 *
 * Returns `undefined` when neither path resolves it (e.g. a stale/out-of-range `order.index` and
 * no `orderLocations` entry either).
 */
export function resolveRevealedOrderSlot(
  order: OrderId,
  orderStacks: readonly MapEntry<string, RedactedOrder[]>[],
  orderLocations?: readonly MapEntry<OrderId, string>[],
): { planet: string; slotIndex: number } | undefined {
  const planetFromLocations = findOrderLocation(order, orderLocations)
  if (planetFromLocations !== undefined) {
    const stack = orderStacks.find((s) => s.key === planetFromLocations)
    const slotIndex = stack ? stack.value.length - 1 : 0
    return { planet: planetFromLocations, slotIndex }
  }

  // Legacy flatten fallback — see doc comment above. Buggy under multiple order types.
  let i = 0
  for (const stack of orderStacks) {
    for (let j = 0; j < stack.value.length; j++) {
      if (stack.value[j].owner !== order.owner) continue
      if (i === order.index) return { planet: stack.key, slotIndex: j }
      i++
    }
  }
  return undefined
}

/**
 * The ENGINE planet id (stack key) half of `resolveRevealedOrderSlot` — the shape
 * `matchRevealOrder` needs. Kept as its own export (rather than inlining the projection at every
 * call site) since it predates `resolveRevealedOrderSlot` and other modules already import it by
 * name. `orderLocations` is optional and threads straight through to
 * `resolveRevealedOrderSlot` — omitting it (as pre-migration callers do) preserves the old
 * flatten-only behavior exactly.
 */
export function resolveRevealOrderPlanet(
  order: OrderId,
  orderStacks: readonly MapEntry<string, RedactedOrder[]>[],
  orderLocations?: readonly MapEntry<OrderId, string>[],
): string | undefined {
  return resolveRevealedOrderSlot(order, orderStacks, orderLocations)?.planet
}

/** An order-stack (top-token) click → the legal `RevealOrder` targeting that planet (see §3.4). */
export function matchRevealOrder(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { uiPlanetId: string },
): GestureMatch {
  const engineId = uiToEnginePlanetId(gesture.uiPlanetId)
  if (engineId === undefined) return match([])
  const candidates = legal.filter(
    (c): c is RevealOrder =>
      c['@type'] === 'RevealOrder' &&
      resolveRevealOrderPlanet(c.order, wireView.orderStacks, wireView.orderLocations) === engineId,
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

// ── the one submit path ────────────────────────────────────────────────────────────────────

/** The three outcomes a map-initiated direct submit resolves to (doc 03 §3.1). */
export type SubmitOutcome =
  | { kind: 'ok' }
  | { kind: 'rejected'; rejection: Rejection }
  | { kind: 'error'; message: string }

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
  try {
    const result = await session.submit(cmd)
    if (result.ok) return { kind: 'ok' }
    return { kind: 'rejected', rejection: result.rejection }
  } catch (err) {
    return { kind: 'error', message: messageForTransportError(err) }
  }
}
