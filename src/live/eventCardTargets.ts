/**
 * eventCardTargets — the PURE "what does this offered resolution ask the player to point at?"
 * projection (iteration 12, M1; doc `.../iteration12/02-architecture.md` §1.1).
 *
 * ── Why this is a switch over 16 wire variants and NOT a 38-row card table ────────────────────
 * A per-card table of gestures would rot the first time the engine prints a new design, and it
 * would be a client-side rulebook — the thing `docs/ui-element-hookup-guide.md` forbids outright.
 * It does not need to be one: **a gesture is a function of the offered resolution's `@kind`, and
 * nothing else.** `EventCardResolution` has exactly 16 variants (13 until the BW11 trio, ui-console 8b26927)
 * (`ui-console/src/core/model/commands.ts:71-93`), each already carrying the ids of exactly the
 * board things it names. So there is no card name anywhere in this file, and a new design built
 * from an existing resolution kind becomes contextual for free.
 *
 * ── `null` is the fail-safe, and `[]` is NEVER returned ──────────────────────────────────────
 * An unrecognised `@kind` returns **`null`**, meaning *"this build does not know what this names"*,
 * which the classifier degrades to the existing `{kind:'unsupported'}` + console path. Returning
 * `[]` instead would silently read as *"no targets ⇒ nothing to point at ⇒ show a confirm button"*
 * — the same polarity inversion `needsResolution(undefined) === false` already caused once and that
 * `eventCardPlay.ts` guards against by construction (see its header). This module mirrors that
 * guard, and `eventCardTargets.test.ts` pins it with the same style of negative test.
 *
 * The invariant follows from that: **a non-`null` result is never empty.** An offered resolution
 * that names nothing on the board is an ABSTENTION — a real option the player may take, with no
 * board referent — and it projects to `[{kind:'none'}]`, i.e. a BUTTON, never to a missing target.
 * That covers `UndepleteAreaChoice{area: null}` ("don't un-deplete anything"), `DepleteAreasChoice
 * {areas: []}` ("deplete nothing", the `optional: true` case), `GainConquestPointChoice` ("take 1
 * conquest point instead"), and — defensively, for shapes the engine does not currently emit — any
 * list-valued variant that arrives empty.
 *
 * ── The three `kind` vocabularies (doc `07-implementation-seams.md` §1) ──────────────────────
 * Three different `kind` strings describe the same concept and they never match each other: the
 * WIRE `EventCardResolution['@kind']` (16 variants, what this file switches on), the CORE
 * model/selection `kind` (15 — `sc-console/core`'s `ResolutionModel`/`ResolutionSelection`, what
 * the composers speak), and this module's own {@link EventCardTarget}`['kind']` (8 — what the
 * board understands). The 16 → 15 collapse is in this switch: `GainConquestPointChoice`
 * and `ExecuteAnotherEventCardChoice` are TWO wire variants but ONE model kind (`endDrawsNear`,
 * distinguished by whether `executeCard` is `null`). **Do not collapse the two switches.**
 *
 * No React, no store, no `await`, no I/O — see the colocated `eventCardTargets.test.ts`.
 */
import { idKey } from 'sc-console/core'
import type {
  EventCardId,
  EventCardResolution,
  PlanetId,
  RouteId,
  TransportId,
  UnitId,
} from 'sc-console/core'

/**
 * One board thing an offered resolution names. Every member carries WIRE ids verbatim, exactly as
 * the candidate printed them — nothing here is constructed, parsed or translated into a ui id.
 * Translation to ui ids happens at the hit-test seam (`eventCardTargeting.ts`), through
 * `ProjectionIndex`, never by string surgery (`07-implementation-seams.md` §2).
 */
export type EventCardTarget =
  /** A planet area — `GainUnitsChoice`, `DepleteAreasChoice`, `UndepleteAreaChoice`. */
  | { kind: 'area'; planet: PlanetId; areaIndex: number }
  /** A transport route — `ChooseRouteChoice`, `GainTransportsChoice`. */
  | { kind: 'route'; route: RouteId }
  /** One END of a z-axis route — `SwapZAxisRouteEndpointsChoice` names two. */
  | { kind: 'routeEnd'; route: RouteId; majorEnd: boolean }
  /** An event card sitting in somebody's play area — `ChooseOpponentsEventCardChoice`,
   *  `ExecuteAnotherEventCardChoice`. */
  | { kind: 'inPlayCard'; card: EventCardId }
  /** A set of unit tokens dragged to an area — `RelocateUnitsChoice`. */
  | { kind: 'unitsToArea'; units: readonly UnitId[]; planet: PlanetId; areaIndex: number }
  /** Transport tokens dragged route→route — `RelocateTransportsChoice`. */
  | { kind: 'transportMoves'; moves: readonly { transport: TransportId; route: RouteId }[] }
  /** Composed in the Build overlay, which is already shipped — the two purchase variants. */
  | { kind: 'overlay' }
  /** An ABSTENTION: a real, offered option with no board referent. Stays in the button area. */
  | { kind: 'none' }

/** The target kinds the BOARD can express — i.e. everything except the two that are not board
 *  gestures at all (`'overlay'` hands off to a shipped surface, `'none'` is a button). */
export type EventCardBoardTargetKind = Exclude<EventCardTarget['kind'], 'none' | 'overlay'>

/**
 * Target kinds whose board wiring is actually **SHIPPED** (`04-milestones.md` §1).
 *
 * This is iteration 12's load-bearing piece of process, not a convenience constant. A plan only
 * becomes `{kind:'target'}` for a kind listed here; every other kind falls through to the
 * pre-iteration-12 behaviour (`pick`, or `unsupported` with its existing reason string). The
 * obvious decomposition — classify everything, then wire each kind — has a hole in the middle: the
 * moment `eventCardPlay.ts` starts returning `{kind:'target'}` for a kind whose map wiring has not
 * landed, those designs stop rendering buttons and the player can do **nothing at all** with them.
 * A half-wired board is worse than the button list it replaces.
 *
 * **Each wiring milestone adds exactly ONE entry, in the same commit as the wiring it names** —
 * never earlier, never in a batch:
 *
 *   M2 `'area'` · M3 `'route'` · M5 `'inPlayCard'` · M7 `'unitsToArea'` ·
 *   M10 `'transportMoves'` · M11 `'routeEnd'`
 *
 * **CORRECTION over an earlier draft of this line.** It read "M9/M10 `'transportMoves'`", but M9
 * ships no `WIRED_TARGET_KINDS` edit at all — verified against `eventCardPlay.ts`'s own shipped
 * `branchModelKind` mapping (`gainTransports` → `'route'`, already wired since M3;
 * `relocateTransports` → `'transportMoves'`, this milestone's own addition below). M9's own section
 * in `liveGestures.ts` explains why in full: Emergency Rerouting's "gain" branch and Invasion
 * Preparation's transport gift both bypass `eventCardTargeting.ts`'s `WIRED_TARGET_KINDS` gate
 * entirely (neither ever produces a `{kind:'target'}` plan), so adding `'transportMoves'` in M9
 * would have been both premature (M10 owns it, per `04-milestones.md` §1's "each wiring milestone
 * adds exactly ONE entry" rule) and inert for M9's own gesture either way.
 *
 * M1 ships it **empty**, which is why M1 is a pure no-op on screen and why every pre-existing
 * `eventCardPlay.test.ts` case passes unmodified — this repo's own proof-of-faithful-extraction
 * idiom. It is also the single fact that decides BOTH classification and reachability, so a kind
 * can never be "classified but unreachable" and the two can never drift (hazard H2: one `legal`
 * fact, one surface — a kind is either board-wired **or** button-listed, never both).
 */
export const WIRED_TARGET_KINDS: ReadonlySet<EventCardTarget['kind']> = new Set<EventCardTarget['kind']>([
  // M2 (iteration 12) — area targeting (Refinery Bombardement, Rich Vein). Landed in the same
  // commit as its map wiring: `src/scene/map/AreaMarkers.tsx`'s live-mode click handler and
  // highlight hook, `src/live/liveGestures.ts`'s `handleEventCardAreaClick`.
  'area',
  // M3 (iteration 12) — route targeting (**Stellar Maelstrom**, the card the maintainer actually
  // reported). Landed in the same commit as its map wiring: `src/scene/map/RouteMarkers.tsx`'s
  // live-mode click handler and highlight hook, `src/live/liveGestures.ts`'s
  // `handleEventCardRouteClick`.
  'route',
  // M5 (iteration 12, R-A) — the opponents' play-area picker (Saboteur, Informant, The End Draws
  // Near). Landed in the same commit as its display wiring: `src/hud/event/
  // OpponentPlayAreaPicker.tsx`'s click handler (`eventCardCommandForInPlayCard`, already read by
  // this file's own M1-era `eventCardTargeting.ts`) and `src/live/liveReact.ts`'s
  // `useOpponentEventCardTargets` hook.
  'inPlayCard',
  // M7 (iteration 12) — Surprise Assault: drag ≤2 units onto a destination area. Landed in the
  // same commit as its map wiring: `src/live/commandBridge.ts`'s `matchRelocateUnitsDrop` and its
  // registration as the last entry of `src/live/liveGestures.ts`'s `UNIT_DROP_MATCHERS`. Unlike
  // M2/M3 this adds no NEW scene handler — Surprise Assault's design is bucket C
  // (`needsResolutionEditor`), so `eventCardPlay.ts`'s `WIRED_TARGET_KINDS` gate (bucket B only,
  // this file's header) never actually reads this entry today; it is added now, in the same commit
  // as the map wiring it names, so the sequencing rule above holds the day a bucket-C target path
  // starts consulting it too.
  'unitsToArea',
  // M10 (iteration 12) — Emergency Rerouting's "move" branch: drag an existing transport marker
  // route→route, up to `model.max`, then Confirm. Landed in the same commit as its map wiring:
  // `src/scene/map/RouteMarkers.tsx`'s live-mode drag/drop for an existing `routeMarker` token and
  // `src/live/liveGestures.ts`'s own `// ── M10 ──` section (`relocateTransportsSession`,
  // `liveAcceptsRelocateTransportDrop`, `confirmEventCardTransportRelocate`). Like M7's row above,
  // this design is bucket C (Emergency Rerouting is ALWAYS a two-model split effect, so it is
  // ALWAYS `{kind:'branch'}`, never `{kind:'target'}` — see `eventCardPlay.ts`'s `branchPlanFor`
  // header) — this entry documents the mapping this file's header table already states
  // (`relocateTransports` → `'transportMoves'`) rather than arming a `target` plan that never
  // fires for this design today.
  'transportMoves',
  // M11 (iteration 12) — **Navigation Error**: click one z-axis route END, then another, then
  // Confirm. Landed in the same commit as its map wiring: `src/scene/map/RouteMarkers.tsx`'s fifth
  // highlight/accept branch, `src/live/liveGestures.ts`'s own `// ── M11 ──` section
  // (`handleEventCardRouteEndClick`), `src/live/eventCardTargeting.ts`'s ordered-pick read layer,
  // and `src/live/eventCardPlay.ts`'s own `// ── M11 ──` section (`composeSwapZAxisPlanFor`).
  // Unlike M7's and M10's rows above this one is NOT documentation-only: `composeSwapZAxisPlanFor`
  // genuinely gates on this entry (its own step (3), mirroring M4's `composePlanFor`), so deleting
  // it puts Navigation Error straight back on its pre-iteration-12 `unsupported` + console path.
  'routeEnd',
])

/** The single abstention array, shared so the common case allocates nothing. */
const ABSTENTION: readonly EventCardTarget[] = [{ kind: 'none' }]

/** `[{kind:'none'}]` when `targets` came out empty — the never-empty invariant in one place. */
function orAbstention(targets: EventCardTarget[]): EventCardTarget[] {
  return targets.length === 0 ? [...ABSTENTION] : targets
}

/**
 * The board thing(s) one offered resolution names.
 *
 * **Total; never throws; unknown `@kind` ⇒ `null`** (see this file's header for why that is `null`
 * and not `[]`). A non-`null` result is never empty.
 *
 * The table, which is this function's whole body:
 *
 * | `@kind` | Yields |
 * |---|---|
 * | `GainUnitsChoice` | one `area` |
 * | `DepleteAreasChoice` | one `area` per `areas[]` entry — 0 entries ⇒ `none` |
 * | `UndepleteAreaChoice` | one `area`, or `none` when `area === null` |
 * | `ChooseRouteChoice` | one `route` |
 * | `GainTransportsChoice` | one `route` per `routes[]` entry |
 * | `RelocateTransportsChoice` | one `transportMoves` carrying the whole map |
 * | `SwapZAxisRouteEndpointsChoice` | two `routeEnd`s, in the candidate's own (A, B) slot order |
 * | `RelocateUnitsChoice` | one `unitsToArea` carrying the whole unit list |
 * | `ChooseOpponentsEventCardChoice` | one `inPlayCard` |
 * | `ExecuteAnotherEventCardChoice` | one `inPlayCard` |
 * | `GainConquestPointChoice` | `none` (the abstention branch of The End Draws Near) |
 * | `PurchaseTechnologyChoice` | `overlay` |
 * | `PurchaseBuildingOrModuleChoice` | `overlay` |
 */
export function projectResolutionTarget(res: EventCardResolution): EventCardTarget[] | null {
  switch (res['@kind']) {
    case 'GainUnitsChoice':
      return [{ kind: 'area', planet: res.planet, areaIndex: res.areaIndex }]
    case 'GainTransportsChoice':
      return orAbstention(res.routes.map((route): EventCardTarget => ({ kind: 'route', route })))
    case 'DepleteAreasChoice':
      // 0 entries is the `optional: true` designs' real "deplete nothing" candidate — an
      // abstention, i.e. a BUTTON, not a missing target.
      return orAbstention(
        res.areas.map((a): EventCardTarget => ({ kind: 'area', planet: a.planet, areaIndex: a.areaIndex })),
      )
    case 'UndepleteAreaChoice':
      // `Optional<AreaResourceCardId>` → present-but-null on the wire when declined (Rich Vein's
      // "don't un-deplete anything"), never omitted — the codec's documented convention.
      return res.area === null
        ? [...ABSTENTION]
        : [{ kind: 'area', planet: res.area.planet, areaIndex: res.area.areaIndex }]
    case 'RelocateTransportsChoice':
      return res.moves.length === 0
        ? [...ABSTENTION]
        : [{ kind: 'transportMoves', moves: res.moves.map((m) => ({ transport: m.key, route: m.value })) }]
    case 'ChooseRouteChoice':
      return [{ kind: 'route', route: res.route }]
    case 'SwapZAxisRouteEndpointsChoice':
      // Two ends, in the candidate's OWN (A, B) slot order.
      //
      // **CORRECTION (M11, as built) to this line's earlier wording**, which read *"Navigation
      // Error's pick is ORDERED, so the array order is part of the answer"*. It is not, and the
      // engine says so three times over (`rulesEngine`, read for M11 rather than assumed):
      //  - `LegalCommandGenerator.swapZAxisRouteEndpointsChoices` enumerates `for i … for j … if
      //    (i == j) continue` — i.e. BOTH `(r1, r2)` and `(r2, r1)`, so the slot order is a
      //    redundant degree of freedom the server itself offers twice;
      //  - `EventCardDecider.resolveSwapsZAxisRouteEndpoints` computes `oldAChosen`/`oldBChosen` and
      //    emits one `NavigationRouteEndpointsSwapped` giving each route the OTHER's endpoint — a
      //    relation symmetric under swapping the two slots, as are its two `GAL_BG_110` guards;
      //  - `RegroupingApplier.applyNavigationRouteEndpointsSwapped` applies it as two INDEPENDENT
      //    `routes.plus(...)` writes, so `(A, B)` and `(B, A)` produce the identical `GameState`.
      // What IS load-bearing is each end's own `majorEnd` flag — *which* end of that route is being
      // swapped — and that the two ends name DIFFERENT routes (the decider refuses `routeA ===
      // routeB` outright, `RuleId.REGR_BG_140`). So the player's pick is an UNORDERED PAIR of route
      // ends, and `eventCardPlay.ts`'s `matchSwapZAxisSelection` submits the matching candidate's
      // own slot order rather than the click order — see that function's own header.
      return [
        { kind: 'routeEnd', route: res.routeA, majorEnd: res.routeAMajorEnd },
        { kind: 'routeEnd', route: res.routeB, majorEnd: res.routeBMajorEnd },
      ]
    case 'RelocateUnitsChoice':
      return res.units.length === 0
        ? [...ABSTENTION]
        : [{ kind: 'unitsToArea', units: res.units, planet: res.planet, areaIndex: res.areaIndex }]
    case 'PurchaseBuildingOrModuleChoice':
    case 'PurchaseTechnologyChoice':
      return [{ kind: 'overlay' }]
    case 'ChooseOpponentsEventCardChoice':
      return [{ kind: 'inPlayCard', card: res.card }]
    case 'GainConquestPointChoice':
      // The End Draws Near's "take 1 conquest point instead" — the decision NOT to point.
      return [...ABSTENTION]
    case 'ExecuteAnotherEventCardChoice':
      // …and its other branch, which DOES name a card. Two wire variants, one model kind
      // (`endDrawsNear`) — see this file's header on the 16 → 15 collapse.
      return [{ kind: 'inPlayCard', card: res.card }]
    case 'ReceiveResourceTokensAndFreeTechnologyChoice':
    case 'DefendOrderChoice':
    case 'ExecuteLeadershipCardChoice':
      // The three BW11 variants (Encrypted Data Chip / Xel'Naga Artifact, Fortified Position,
      // Inspiring Leadership). Named here rather than left to `default` so the decision is on
      // record: none has a live-HUD surface yet — a token/technology pick, a Defend order whose
      // `DefendFrame` the board cannot drive, and a Leadership card plus its placements — so each
      // degrades to `unsupported` + the console's resolution editor, which has a form for all three.
      return null
    default:
      // The fail-safe. An `@kind` this build has never heard of degrades to `unsupported` + the
      // console, exactly as an unknown DESIGN already does — never to a silent "nothing to point
      // at", which would render as a confirm button for a card that needs a target.
      return null
  }
}

/**
 * A stable structural key for one target — the identity a composer's toggle compares on, and the
 * de-duplication key a highlight set uses.
 *
 * Built on core's own {@link idKey} (which sorts object keys, so two structurally equal wire ids
 * always produce the same string) rather than on `JSON.stringify`, for the same reason
 * `carriesResolution` uses it in `eventCardPlay.ts`: two modules keying the same wire id two
 * different ways is how they come to disagree about which candidate a click named.
 */
export function eventCardTargetKey(target: EventCardTarget): string {
  switch (target.kind) {
    case 'area':
      return `area:${target.planet}#${target.areaIndex}`
    case 'route':
      return `route:${target.route}`
    case 'routeEnd':
      return `routeEnd:${target.route}#${target.majorEnd ? 'major' : 'minor'}`
    case 'inPlayCard':
      return `inPlayCard:${target.card}`
    case 'unitsToArea':
      return `unitsToArea:${target.planet}#${target.areaIndex}#${target.units.map((u) => idKey(u)).join(',')}`
    case 'transportMoves':
      return `transportMoves:${target.moves.map((m) => `${idKey(m.transport)}>${m.route}`).join(',')}`
    case 'overlay':
      return 'overlay'
    case 'none':
      return 'none'
  }
}
