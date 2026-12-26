/**
 * eventCardTargets — the PURE "what does this offered resolution ask the player to point at?"
 * projection.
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
 * One board thing an offered resolution names. Every member carries WIRE ids verbatim, exactly
 * as the candidate printed them — nothing here is constructed, parsed or translated into a ui
 * id. Translation to ui ids happens at the hit-test seam (`eventCardTargeting.ts`), through
 * `ProjectionIndex`, never by string surgery.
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

/**
 * The target kinds the BOARD can express — i.e. everything except the two that are not board
 * gestures at all (`'overlay'` hands off to a shipped surface, `'none'` is a button).
 */
export type EventCardBoardTargetKind = Exclude<EventCardTarget['kind'], 'none' | 'overlay'>

/**
 * Target kinds whose board wiring is actually **SHIPPED**.
 *
 * A plan only becomes `{kind:'target'}` for a kind listed here; every other kind falls through
 * to the pre-iteration-12 behaviour (`pick`, or `unsupported` with its existing reason string).
 */
export const WIRED_TARGET_KINDS: ReadonlySet<EventCardTarget['kind']> = new Set<
  EventCardTarget['kind']
>([
  // Landed in the same commit as its map wiring: `src/scene/map/AreaMarkers.tsx`'s live-mode
  // click handler and highlight hook, `src/live/liveGestures.ts`'s `handleEventCardAreaClick`.
  'area',
  // Landed in the same commit as its map wiring: `src/scene/map/RouteMarkers.tsx`'s live-mode
  // click handler and highlight hook, `src/live/liveGestures.ts`'s `handleEventCardRouteClick`.
  'route',
  // Landed in the same commit as its display wiring: `src/hud/event/
  // OpponentPlayAreaPicker.tsx`'s click handler and `src/live/liveReact.ts`'s
  // `useOpponentEventCardTargets` hook.
  'inPlayCard',
  // Landed in the same commit as its map wiring: `src/live/commandBridge.ts`'s
  // `matchRelocateUnitsDrop` and its registration as the last entry of
  // `src/live/liveGestures.ts`'s `UNIT_DROP_MATCHERS`.
  'unitsToArea',
  'transportMoves',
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
 * **Total; never throws; unknown `@kind` ⇒ `null`**. A non-`null` result is never empty.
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
        res.areas.map((a): EventCardTarget => ({
          kind: 'area',
          planet: a.planet,
          areaIndex: a.areaIndex,
        })),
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
        : [
            {
              kind: 'transportMoves',
              moves: res.moves.map((m) => ({ transport: m.key, route: m.value })),
            },
          ]
    case 'ChooseRouteChoice':
      return [{ kind: 'route', route: res.route }]
    case 'SwapZAxisRouteEndpointsChoice':
      // Two ends, in the candidate's OWN (A, B) slot order.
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
      // …and its other branch, which DOES name a card.
      return [{ kind: 'inPlayCard', card: res.card }]
    case 'ReceiveResourceTokensAndFreeTechnologyChoice':
    case 'DefendOrderChoice':
    case 'ExecuteLeadershipCardChoice':
      // The three BW11 variants (Encrypted Data Chip / Xel'Naga Artifact, Fortified Position,
      // Inspiring Leadership).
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
