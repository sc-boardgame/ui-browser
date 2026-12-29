/**
 * Project the wire `PlayerView` (`sc-console/core`, a per-seat redacted snapshot) into the exact
 * hand-authored UI `PlayerView` shape `gameStore.seed` takes — hookup Phase 3, Stream A, doc 01
 * §1.3–1.5 — plus a `ProjectionIndex` of wire↔ui lookup tables the command bridge needs.
 *
 * The galaxy geometry (positions/rotations/z-axis stubs) is NOT in the wire view — it is derived
 * from the routes by `deriveGalaxyLayout`.
 */
import {
  FACTION_RACE,
  idKey,
  pieceSets,
  topFrame,
  unitArea,
  UNPLAYED_OVERMIND,
} from 'sc-console/core'
import type {
  BaseId,
  CatalogIndex,
  Faction,
  Frame,
  ModuleType,
  OrderId as WireOrderId,
  OrderType as WireOrderType,
  Planet as WirePlanet,
  Player as WirePlayer,
  PlayerView as WirePlayerView,
  ResourceCardId,
  ResourceType as WireResourceType,
  RouteId,
  ScenarioItem,
  TransportId,
  Unit,
  UnitId,
} from 'sc-console/core'
import { cardId, planetId, playerId, unitDefId } from '../../engine/types'
import type {
  BuildingLevels,
  CardId,
  Direction,
  LocalPlayerState,
  OrderSlot,
  PlanetArea,
  PlanetInHand,
  PlanetState,
  PlayerResourceStat,
  PlayerSummary,
  PlayerView as UiPlayerView,
  Race as UiRace,
  ResourceCardState,
  ResourceType as UiResourceType,
  RouteMarkerState,
  Phase as UiPhase,
  Stage,
  UnitDefId,
} from '../../engine/types'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import { LEADER_NAME_BY_FACTION, SLUG_BY_FACTION } from '../../state/factions'
import type { LeaderSlug } from '../../state/factions'
import { playerNameFrom, type PlayerNames } from '../../state/playerNames'
import { pendingLeadershipChoice } from '../setupLeadership'
import { conquestGoal, playsForPoints, scenarioSummary, specialRules, teamOf } from './specialRules'
import { deriveGalaxyLayout, zAxisSnapId } from './galaxyLayout'
import type { GalaxyLayout } from './galaxyLayout'
import { projectBattleIndex } from './projectBattle'
import type { BattleProjectionIndex } from './projectBattle'
import { PLANET_ID_MAPPING, engineToUiPlanetId } from './planetIdMap'
import { uiBaseId } from './baseUiId'
import type { PlanetIdMapping } from './planetIdMap'
import { uiEventCardId } from './projectCatalog'
import { resourceCardArt } from './resourceArtManifest'
import { wireUnitTypeToDefId } from './unitTypeDefId'
import { projectPlayersInPlay } from './projectInPlay'
import { assignZAxisRouteColors } from './zAxisColors'

export interface ProjectionIndex {
  /** ui unit-group id → the wire `UnitId`s in that group (stable order: type then index). */
  unitsByGroup: ReadonlyMap<string, UnitId[]>
  /** ui route DropTarget id (`route-<a>-<b>` / z-axis snap id) → wire `RouteId`. */
  routeIdByUiRoute: ReadonlyMap<string, RouteId>
  /** wire `RouteId` → ui route/snap id (the inverse). */
  uiRouteByRouteId: ReadonlyMap<number, string>
  /** engine `PlanetId` ↔ ui/manifest planet id. */
  planetIdMap: PlanetIdMapping
  /** per-planet derived placement, for anyone needing world math beyond `PlanetState`. */
  layout: GalaxyLayout
  /**
   * ui resource-card id (`res-<uiPlanet>-<n>`, `default-crystal`, `default-gas`) → the wire id
   * it was projected from — an `AreaResourceCardId` for a planet card, a `PermanentResourceId`
   * for a default header. The reverse lookup a composed `BuildUnit` payment needs
   * (`src/live/buildPayment.ts`'s `stagedToPaymentWire`).
   */
  resourceCardIdByUiId: ReadonlyMap<string, ResourceCardId>
  /**
   * ui planet id → the wire `BaseId` of the base on it, when there is one. Populated in the SAME
   * per-planet loop that projects `PlanetState.bases` — no new traversal.
   */
  baseIdByUiBase: ReadonlyMap<string, BaseId>
  /**
   * ui route-marker id (`tr-<owner>-<index>`, plus `…-minor` for a z-axis transport's twin on
   * the route's minor end) → the wire `TransportId` it was projected from. Populated in the SAME
   * `state.transports` loop that already builds `routeMarkers` — no new traversal.
   */
  transportIdByUiMarker: ReadonlyMap<string, TransportId>
  /**
   * The combat viewport's reverse lookup — `CombatUnit.id` → the wire `UnitId` every battle
   * command names — present **only while a `BattleFrame` is the top frame** (`undefined`
   * otherwise), which is exactly when the viewport is open.
   */
  battle?: BattleProjectionIndex
}

export interface ProjectionResult {
  view: UiPlayerView
  index: ProjectionIndex
}

/**
 * Faction → hero/leader logo asset. All six base-game leaders are covered (files under
 * `public/assets/heroes/`, copied by scripts/prep-assets.mjs). An empty string would fall back
 * to `FactionBadge`'s initials — kept only as a defensive default; every listed faction
 * resolves.
 */
const HERO_ART_BY_FACTION: Record<Faction, string> = Object.fromEntries(
  (Object.entries(SLUG_BY_FACTION) as [Faction, LeaderSlug][]).map(([faction, slug]) => [
    faction,
    `/assets/heroes/${slug}.png`,
  ]),
) as Record<Faction, string>

/** The module tracks, in a fixed display order: the base game's three, then Brood War's three
 *  (`MOD-BW-110`). */
const MODULE_TYPES: readonly ModuleType[] = [
  'SUPPLY',
  'RESEARCH_AND_DEVELOPMENT',
  'AIR_SUPPORT',
  'DEFENSIVE',
  'ASSIST',
  'OFFENSIVE',
]

/** Default per-area unit capacity when the wire catalog carries no `unitLimitPerArea` entry. */
const DEFAULT_AREA_CAPACITY = 2

const RESOURCE_BLANK_ART: Record<UiResourceType, string> = {
  crystal: '/assets/resources/crystal-blank.png',
  gas: '/assets/resources/gas-blank.png',
}
const RESOURCE_HEADER_ART: Record<UiResourceType, string> = {
  crystal: '/assets/resources/header-crystal.png',
  gas: '/assets/resources/header-gas.png',
}

/**
 * THE single place the engine word `MINERAL` becomes the UI word `crystal`. Every resource-type
 * projection routes through here.
 */
function wireResourceTypeToUi(t: WireResourceType): UiResourceType {
  return t === 'MINERAL' ? 'crystal' : 'gas'
}

/**
 * TRANSITIONAL — reads a wire `Unit`'s owning player, tolerating BOTH `UnitId` shapes while the
 * `ui-console` mirror catches up to the engine.
 */
function unitOwner(unit: Unit): string {
  const modern = (unit.id as UnitId & { owner?: string }).owner
  const legacy = (unit as Unit & { controller?: string }).controller
  return modern ?? legacy ?? ''
}

/** Map the wire flow's bottom-most phase-bearing frame to the UI `Phase`. */
function phaseOf(view: WirePlayerView): UiPhase {
  const stack = view.state.flow.stack
  for (const frame of stack) {
    const phase = frameToPhase(frame)
    if (phase) return phase
  }
  return 'EXECUTION'
}

function frameToPhase(frame: Frame): UiPhase | undefined {
  switch (frame['@kind']) {
    case 'SetupFrame':
      return 'SETUP'
    case 'PlanningFrame':
      return 'PLANNING'
    case 'ExecutionFrame':
    case 'BuildFrame':
    case 'MobilizeFrame':
    case 'BattleFrame':
      // Build/Mobilize/Battle are sub-frames pushed during a player's Execution turn.
      return 'EXECUTION'
    case 'RegroupingFrame':
      return 'REGROUPING'
    case 'GameOverFrame':
      return 'GAME_OVER'
    default:
      return undefined
  }
}

/** Wire `OrderType` → the UI `OrderSlot.kind` a revealed order of that type projects as. */
const ORDER_TYPE_TO_KIND: Record<WireOrderType, RevealedKind> = {
  BUILD: 'build',
  MOBILIZE: 'mobilize',
  RESEARCH: 'research',
  STAR: 'unknown',
}

type RevealedKind = Exclude<OrderSlot['kind'], undefined>
type RevealedOrder = { kind: RevealedKind; special: boolean }

/** The single planet whose TOP order token belongs to `owner`, or `undefined` when `owner` has no
 *  top token or more than one (ambiguous — the engine deliberately won't tell us which of an
 *  owner's face-down tokens is which, `PLAN-BG-060`). */
function uniqueTopTokenPlanet(wire: WirePlayerView, owner: string): string | undefined {
  let found: string | undefined
  for (const entry of wire.orderStacks) {
    const stack = entry.value
    if (stack.length === 0) continue
    if (stack[stack.length - 1]!.owner !== owner) continue
    if (found !== undefined) return undefined // ambiguous
    found = entry.key
  }
  return found
}

/**
 * `(engine planet id, top-slot index) → revealed order`, for every order the flow stack
 * currently names as revealed. Revealing is a public act (Execution phase, `EXEC-BG-*`) — every
 * viewer sees a revealed order's type and whether it is special — so this is gathered from the
 * full (non-redacted) frame stack.
 * - `BuildFrame` / `MobilizeFrame` / `ResearchFrame` each carry their `planet` directly — the
 *   executing order's slot is the top of that planet's stack, always correct, no
 *   `OrderId`→planet guess.
 * - `ExecutionFrame.revealed` (an order revealed but not yet executing — the pre-Execute window)
 *   carries no planet.
 */
function revealedSlotOrders(wire: WirePlayerView): Map<string, Map<number, RevealedOrder>> {
  const byPlanet = new Map<string, Map<number, RevealedOrder>>()
  const stacksByPlanet = new Map(wire.orderStacks.map((e) => [e.key, e.value]))
  const markTop = (planet: string, order: WireOrderId): void => {
    const stack = stacksByPlanet.get(planet)
    if (!stack || stack.length === 0) return
    const bySlot = byPlanet.get(planet) ?? new Map<number, RevealedOrder>()
    bySlot.set(stack.length - 1, {
      kind: ORDER_TYPE_TO_KIND[order.type],
      special: order.special,
    })
    byPlanet.set(planet, bySlot)
  }

  const stack = wire.state.flow.stack
  let executing = false
  for (const frame of stack) {
    if (
      frame['@kind'] === 'BuildFrame' ||
      frame['@kind'] === 'MobilizeFrame' ||
      frame['@kind'] === 'ResearchFrame'
    ) {
      markTop(frame.planet, frame.order)
      executing = true
    }
  }
  if (!executing) {
    for (const frame of stack) {
      if (frame['@kind'] !== 'ExecutionFrame' || frame.revealed === null) continue
      const planet = uniqueTopTokenPlanet(wire, frame.revealed.owner)
      if (planet !== undefined) markTop(planet, frame.revealed)
    }
  }
  return byPlanet
}

/** Whoever the TOP frame names as acting right now, or null if nobody. */
function activePlayerOf(view: WirePlayerView): string | null {
  const frame = topFrame(view)
  if (!frame) return null
  switch (frame['@kind']) {
    case 'ExecutionFrame':
      return frame.current
    case 'PlanningFrame':
      return frame.pending[0] ?? null
    case 'BattleFrame':
      if (frame.awaiting === 'ATTACKER') return frame.attacker
      if (frame.awaiting === 'DEFENDER') return frame.defender
      return null
    case 'BuildFrame':
    case 'MobilizeFrame':
      // The order's owner is the player resolving this sub-frame.
      return frame.order.owner
    case 'SetupFrame':
      return (
        frame.pendingBaseDecision?.player ??
        frame.pendingZAxisRoutePlacement[0] ??
        frame.pendingStartingForces?.[0]?.player ??
        null
      )
    default:
      // RegroupingFrame / GameOverFrame — nobody has singular priority here.
      return null
  }
}

/**
 * `PlayerId` → how many orders that player still has to place in the CURRENTLY OPEN Planning
 * Phase (`PlayerSummary.ordersRemaining`).
 *
 * In practice nothing nests above a `PlanningFrame` today, but scanning costs nothing and can't
 * be wrong.
 */
function planningOrdersRemaining(wire: WirePlayerView): ReadonlyMap<string, number> {
  const counts = new Map<string, number>()
  for (const frame of wire.state.flow.stack) {
    if (frame['@kind'] !== 'PlanningFrame') continue
    for (const pid of frame.pending) counts.set(pid, (counts.get(pid) ?? 0) + 1)
    break
  }
  return counts
}

/**
 * How many more resources one REAL (per-area) resource card could still yield through force
 * mining, from its area's depletion cell: 2 while undepleted, 1 once partially depleted, 0 once
 * fully depleted (`RES-BG-070`/`090`/`100` — two force mines take a card from full to removed
 * from the game).
 */
function forceMineHeadroom(cell: string | undefined): number {
  if (cell === 'FULLY_DEPLETED') return 0
  if (cell === 'PARTIALLY_DEPLETED') return 1
  return 2
}

/** Workers the player has on resource cards and permanent resources, summed over all of them. */
function workersAtWork(player: WirePlayer | undefined): number {
  return (player?.workerPool.working ?? []).reduce((sum, entry) => sum + entry.value, 0)
}

/**
 * Per-player `{crystal, gas}` `PlayerResourceStat`s, for EVERY player in the game — one pass
 * over `state.resourceCards` plus one pass over each player's own `workerPool.working`,
 * accumulated into a map the `players` loop then reads with a plain lookup (the same "build the
 * reverse lookup once, read it many times" discipline `eventCardsInPlayByPlayer` follows).
 */
function projectPlayerResources(
  wire: WirePlayerView,
  catalog: CatalogIndex,
  playersById: ReadonlyMap<string, WirePlayer>,
  planetsById: ReadonlyMap<string, WirePlanet>,
): ReadonlyMap<string, { crystal: PlayerResourceStat; gas: PlayerResourceStat }> {
  const empty = (): { crystal: PlayerResourceStat; gas: PlayerResourceStat } => ({
    crystal: { available: 0, depletionExtra: 0 },
    gas: { available: 0, depletionExtra: 0 },
  })
  const byPlayer = new Map<string, { crystal: PlayerResourceStat; gas: PlayerResourceStat }>()
  const statsFor = (owner: string) => {
    const existing = byPlayer.get(owner)
    if (existing) return existing
    const fresh = empty()
    byPlayer.set(owner, fresh)
    return fresh
  }

  // Where each player's workers currently stand, keyed the same two ways `workerPool.working` is:
  // per (planet, areaIndex) for a real card, per permanent-resource index for a default one.
  const areaWorkersByPlayer = new Map<string, Map<string, number>>()
  const permWorkersByPlayer = new Map<string, Map<number, number>>()
  for (const [pid, p] of playersById) {
    const area = new Map<string, number>()
    const perm = new Map<number, number>()
    for (const entry of p.workerPool.working) {
      if (entry.key['@kind'] === 'AreaResourceCardId') {
        area.set(`${entry.key.planet}|${entry.key.areaIndex}`, entry.value)
      } else {
        perm.set(entry.key.index, (perm.get(entry.key.index) ?? 0) + entry.value)
      }
    }
    areaWorkersByPlayer.set(pid, area)
    permWorkersByPlayer.set(pid, perm)
  }

  // ── real, per-area resource cards ──
  for (const rce of wire.state.resourceCards) {
    const rc = rce.value
    if (!rc.owner) continue // unowned card — belongs to nobody's card yet
    const stats = statsFor(rc.owner)
    const def = catalog.resourceDef(rc.id.planet, rc.id.areaIndex)
    const type: UiResourceType = def ? wireResourceTypeToUi(def.type) : 'crystal'
    const placed = areaWorkersByPlayer.get(rc.owner)?.get(`${rc.id.planet}|${rc.id.areaIndex}`) ?? 0
    stats[type].available += Math.max(0, (def?.capacity ?? 0) - placed)
    stats[type].depletionExtra += forceMineHeadroom(
      planetsById.get(rc.id.planet)?.depletion?.[rc.id.areaIndex],
    )
  }

  // ── permanent resources: every player owns one instance of each catalog entry (`RES-BG-060`),
  //    plus any their own Leadership cards granted (Endless Hunger, Orbital Platform) ──
  for (const [pid, p] of playersById) {
    const stats = statsFor(pid)
    const perm = permWorkersByPlayer.get(pid)
    for (const def of permanentResourcesOf(catalog, p)) {
      stats[def.type].available += Math.max(0, def.capacity - (perm?.get(def.index) ?? 0))
    }
    // Brood War round resource tokens (`RES-BW-105`, public): each pays one resource of its type,
    // so they count toward what the player can spend. Never force-minable.
    for (const t of p.resourceTokens ?? []) stats[wireResourceTypeToUi(t.key)].available += t.value
  }

  return byPlayer
}

export function projectView(
  wire: WirePlayerView,
  catalog: CatalogIndex,
  names: PlayerNames = {},
): ProjectionResult {
  const state = wire.state

  // ── galaxy layout (geometry) from the routes + placed planets ────────────────
  const routes = state.routes.map((e) => e.value)
  const placedEnginePlanetIds = state.planets
    .filter((e) => e.value.inPlayerHand == null)
    .map((e) => e.value.id)
  const layout = deriveGalaxyLayout(routes, placedEnginePlanetIds)

  // ── z-axis route marker colors (one-pair-one-color — zAxisColors.ts), fanned out to a
  // per-ui-planet-id marker list so each end's PlanetState can be populated directly below ──
  const zAxisColorByRouteId = assignZAxisRouteColors(layout.zAxisRoutes.map((r) => r.id))
  const zAxisMarkersByUiPlanet = new Map<
    string,
    { direction: Direction; colorName: string; end: 'major' | 'minor' }[]
  >()
  for (const route of layout.zAxisRoutes) {
    const colorName = zAxisColorByRouteId.get(route.id)
    if (!colorName) continue // defensive; every id passed in gets an assignment
    for (const end of route.ends) {
      const list = zAxisMarkersByUiPlanet.get(end.uiPlanetId) ?? []
      list.push({ direction: end.direction, colorName, end: end.end })
      zAxisMarkersByUiPlanet.set(end.uiPlanetId, list)
    }
  }

  // ── indexes over the wire state ──────────────────────────────────────────────
  const playersById = new Map(state.players.map((e) => [e.value.id, e.value]))
  const planetsById = new Map(state.planets.map((e) => [e.value.id, e.value]))
  const orderStacksByPlanet = new Map(wire.orderStacks.map((e) => [e.key, e.value]))
  const revealedByPlanet = revealedSlotOrders(wire)

  // ── planets, orders, units, bases ────────────────────────────────────────────
  const unitsByGroup = new Map<string, UnitId[]>()
  // Populated below in the SAME per-planet loop that projects the bases — see
  // `ProjectionIndex.baseIdByUiBase`'s own doc comment.
  const baseIdByUiBase = new Map<string, BaseId>()
  const planets: PlanetState[] = []
  // `wire.player`'s own drawn-and-unplaced planets, collected in the SAME loop below that
  // already skips every held-in-hand planet for the map — no second traversal (the
  // `resourceCardIdByUiId` precedent). See `LocalPlayerState.planetsInHand`'s own doc comment
  // (`engine/types.ts`) for the full story.
  const planetsInHand: PlanetInHand[] = []

  for (const entry of state.planets) {
    const planet = entry.value
    if (planet.inPlayerHand != null) {
      // A held-in-hand planet is never a MAP planet (no layout position exists for it yet) — but
      // if it's MINE, the Setup staging area needs to render it, so it's recorded above before
      // the `continue`.
      if (planet.inPlayerHand === wire.player) {
        const heldEngineId = planet.id
        const heldUiId = engineToUiPlanetId(heldEngineId)
        const heldManifest = heldUiId ? PLANET_MANIFEST_BY_ID.get(heldUiId) : undefined
        // Unknown ui id ⇒ omitted, never defaulted — the SAME "never guess" policy
        // `deriveGalaxyLayout` applies to an unknown route endpoint (and this loop's own
        // `!uiId` skip a few lines below applies to a placed planet).
        if (heldUiId && heldManifest) {
          planetsInHand.push({
            engineId: heldEngineId,
            uiId: heldUiId,
            areaCount: heldManifest.areaCount,
            directions: heldManifest.directions,
            modelUrl: heldManifest.modelUrl,
          })
        }
      }
      continue // held-in-hand planets are not map planets
    }
    const engineId = planet.id
    const uiId = engineToUiPlanetId(engineId)
    if (!uiId) continue // unknown planet — already a layout diagnostic; skip (never throw)
    const placement = layout.planets.get(uiId)
    if (!placement) continue
    const manifest = PLANET_MANIFEST_BY_ID.get(uiId)
    if (!manifest) continue

    const catalogPlanet = catalog.planet(engineId)
    // `depletion` straight off the SAME `planetsById` map the resourceCards loop
    // (`projectLocalPlayer`) already reads for the OWNER-SCOPED `depletionState` — this read is
    // unscoped, a global board fact for every viewer, never guessed to `'NONE'` when the wire
    // array has no cell for this index (`?.[index]`, not `?? []` + index, so a short/absent
    // array yields `undefined`, not a false `'NONE'`).
    const areas: PlanetArea[] = Array.from({ length: manifest.areaCount }, (_, index) => ({
      id: `${uiId}-area-${index}`,
      index,
      capacity: catalogPlanet?.areas[index]?.unitLimit ?? DEFAULT_AREA_CAPACITY,
      // Catalog schemaVersion 65 gave areas a real `restriction` (`UNIT-BW-015`), so the engine
      // DOES have a per-area category restriction now — but only Brood War planets ever carry a
      // non-`ANY` one, and the scene has no ground/flying-only affordance yet. Projected as
      // `'all'` until it does.
      unitCategory: 'all',
      depletion: planetsById.get(engineId)?.depletion?.[index],
    }))

    // Orders: redacted, bottom→top. A still-FACE-DOWN order's type is hidden from EVERYONE
    // including its owner — 'unknown', never inferred.
    const orders = orderStacksByPlanet.get(engineId) ?? []
    const revealedSlots = revealedByPlanet.get(engineId)
    const orderSlots = orders.map((o, i) => ({
      id: `order-${uiId}-${i}`,
      ownerId: playerId(o.owner),
      ...(revealedSlots?.get(i) ?? { kind: 'unknown' as const }),
    }))

    // Unit groups: group this planet's units by (areaIndex, owner, unit TYPE) so each distinct
    // unit type in an area/owner becomes its own group carrying the right `unitDefId` --
    // otherwise every group would collapse onto the scene's race-fallback model. Members
    // recorded in ProjectionIndex.unitsByGroup in stable order (unit type then index).
    const groups = new Map<
      string,
      {
        areaIndex: number
        owner: string
        type: string
        hero: boolean
        mindControlledBy: string | null
        item: ScenarioItem | undefined
        members: UnitId[]
      }
    >()
    const itemOf = (unit: Unit): ScenarioItem | undefined =>
      (state.scenarioItems ?? []).find(
        (e) => e.value['@kind'] === 'CarriedBy' && idKey(e.value.unit) === idKey(unit.id),
      )?.key
    for (const ue of state.units) {
      const unit = ue.value
      // The scene has no off-board holding area yet — see the iteration-17 deferred list — and
      // inventing a position for it would be worse than leaving it out.
      const area = unitArea(unit)
      if (area?.planet !== engineId) continue
      const owner = unitOwner(unit)
      const hero = unit.heroFrom != null
      const mindControlledBy = unit.mindControlledBy ?? null
      const item = itemOf(unit)
      const key = `${area.areaIndex} ${owner} ${unit.id.type}${hero ? ' hero' : ''}${mindControlledBy ? ` mc:${mindControlledBy}` : ''}${item ? ` item:${item}` : ''}`
      let g = groups.get(key)
      if (!g) {
        g = {
          areaIndex: area.areaIndex,
          owner,
          type: unit.id.type,
          hero,
          mindControlledBy,
          item,
          members: [],
        }
        groups.set(key, g)
      }
      g.members.push(unit.id)
    }
    const unitGroups = [...groups.values()]
      .sort(
        (a, b) =>
          a.areaIndex - b.areaIndex ||
          (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0) ||
          (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) ||
          Number(a.hero) - Number(b.hero) ||
          (a.mindControlledBy ?? '').localeCompare(b.mindControlledBy ?? '') ||
          (a.item ?? '').localeCompare(b.item ?? ''),
      )
      .map((g) => {
        const members = [...g.members].sort((x, y) =>
          x.type < y.type ? -1 : x.type > y.type ? 1 : x.index - y.index,
        )
        const defId = wireUnitTypeToDefId(g.type)
        const id = `ug-${uiId}-a${g.areaIndex}-${g.owner}-${defId}${g.hero ? '-hero' : ''}${g.mindControlledBy ? `-mc-${g.mindControlledBy}` : ''}${g.item ? `-${g.item}` : ''}`
        unitsByGroup.set(id, members)
        return {
          id,
          ownerId: playerId(g.owner),
          count: members.length,
          areaIndex: g.areaIndex,
          unitDefId: unitDefId(defId),
          ...(g.hero ? { hero: true } : {}),
          ...(g.mindControlledBy ? { mindControlledBy: playerId(g.mindControlledBy) } : {}),
          ...(g.item ? { item: g.item } : {}),
        }
      })

    // [sc-boardgame/ui-browser#32] EVERY base on this planet, not `.find(...)`'s first one.
    // `areaIndex` comes straight off the wire `BaseEntity` (sc-console core/model/view.ts: `{
    // id, planet, areaIndex }`) — real per-area placement, not derived/guessed here.
    const bases = state.bases
      .filter((b) => b.value.planet === engineId)
      .map((b) => {
        const id = uiBaseId(uiId, b.value.areaIndex)
        if (!baseIdByUiBase.has(id)) baseIdByUiBase.set(id, b.value.id)
        return { id, ownerId: playerId(b.value.id.owner), areaIndex: b.value.areaIndex }
      })

    // [sc-boardgame/ui-browser#100] Brood War board installations on this planet — public board
    // state, read straight off the wire `Installation` (`{ id: {owner, type, index}, planet,
    // areaIndex }`). `?? []` because a wire from before BW4 has no `installations` list at all.
    const installations = (state.installations ?? [])
      .filter((e) => e.value.planet === engineId)
      .map((e) => {
        const { owner, type, index: n } = e.value.id
        return {
          id: `inst-${uiId}-a${e.value.areaIndex}-${type}-${owner}-${n}`,
          ownerId: playerId(owner),
          type,
          areaIndex: e.value.areaIndex,
        }
      })

    // Brood War Tactical Mastery conquest-point tokens and Defend-order guard tokens on this planet —
    // public board state, the same `{ id: {owner, index}, planet, areaIndex }` shape for both.
    // `?? []` because a wire from before BW6/BW10.12 has no such list at all.
    const boardTokens = (
      kind: 'cpt' | 'guard',
      entries:
        | readonly {
            value: { id: { owner: string; index: number }; planet: string; areaIndex: number }
          }[]
        | undefined,
    ) =>
      (entries ?? [])
        .filter((e) => e.value.planet === engineId)
        .map((e) => ({
          id: `${kind}-${uiId}-a${e.value.areaIndex}-${e.value.id.owner}-${e.value.id.index}`,
          ownerId: playerId(e.value.id.owner),
          areaIndex: e.value.areaIndex,
        }))
    const conquestPointTokens = boardTokens('cpt', state.conquestPointTokens)
    const guardTokens = boardTokens('guard', state.guardTokens)
    const scenarioItems = (state.scenarioItems ?? []).flatMap(({ key: item, value: place }) =>
      place['@kind'] === 'InArea' && place.planet === engineId
        ? [{ id: `item-${item}`, item, areaIndex: place.areaIndex }]
        : [],
    )

    planets.push({
      id: planetId(uiId),
      pos: placement.pos,
      directions: placement.printedDirections,
      rotationY: placement.rotationY,
      orderSlots,
      unitGroups,
      bases,
      installations,
      conquestPointTokens,
      guardTokens,
      scenarioItems,
      areaCount: manifest.areaCount,
      areas,
      // Undefined for all but Moria — its ULRD connectors cannot select the moon model.
      modelUrl: manifest.modelUrl,
      // `deriveGalaxyLayout` still computes the real stub set internally (kept for diagnostics /
      // a future real z-axis design), but nothing downstream should render from it, so the field
      // that would drive rendering is honestly emptied here rather than plumbing a value nothing
      // consumes.
      zAxisStubs: [],
      // Real z-axis route markers (distinct from the deprecated zAxisStubs above) — one entry
      // per z-axis connector this planet actually carries, each with the color shared by both
      // ends of its route (zAxisColors.ts).
      zAxisRouteMarkers: zAxisMarkersByUiPlanet.get(uiId) ?? [],
      // conquestMarker: deliberately absent.
    })
  }

  // ── route markers from transports ──
  const routeMarkers: RouteMarkerState[] = []
  // ui route-marker id → the wire `TransportId` it was projected from, populated in this SAME
  // loop — see `ProjectionIndex.transportIdByUiMarker`'s own doc comment.
  const transportIdByUiMarker = new Map<string, TransportId>()
  const minorEndSnapByRouteId = new Map<number, string>()
  for (const route of layout.zAxisRoutes) {
    const minor = route.ends.find((e) => e.end === 'minor')
    if (minor) minorEndSnapByRouteId.set(route.id, zAxisSnapId(minor.uiPlanetId, minor.direction))
  }
  for (const te of state.transports) {
    const t = te.value
    const uiRoute = layout.uiRouteByRouteId.get(t.route)
    if (!uiRoute) continue // route not laid out (shouldn't happen) — skip rather than fake one
    // Owner's leader identity (for the real per-leader transport coin art) — same
    // faction -> HERO_ART_BY_FACTION lookup the players loop below uses, resolved here directly
    // since a transport's owner may not be the local player and this loop runs independently of
    // player ordering.
    const ownerFaction = playersById.get(t.id.owner)?.faction
    const heroArt = ownerFaction ? HERO_ART_BY_FACTION[ownerFaction] : undefined
    const uiMarkerId = `tr-${t.id.owner}-${t.id.index}`
    routeMarkers.push({ id: uiMarkerId, routeId: uiRoute, heroArt })
    transportIdByUiMarker.set(uiMarkerId, t.id)
    // The twin is the same wire transport, so it vanishes with it and a drag of either names the
    // same transport.
    const minor = minorEndSnapByRouteId.get(t.route)
    if (minor) {
      const twinId = `${uiMarkerId}-minor`
      routeMarkers.push({ id: twinId, routeId: minor, heroArt })
      transportIdByUiMarker.set(twinId, t.id)
    }
  }

  // ── in-play event cards, PER PLAYER ──
  // An ALLOWLIST, deliberately, and it is the WHOLE safety argument: `loc['@kind'] ===
  // 'InPlayArea'`, nothing else.
  const eventCardsInPlayByPlayer = new Map<string, CardId[]>()
  for (const entry of state.eventCards) {
    const c = entry.value
    if (c.location['@kind'] !== 'InPlayArea') continue
    const owner = c.location.player
    const list = eventCardsInPlayByPlayer.get(owner) ?? []
    list.push(cardId(uiEventCardId(c.id)))
    eventCardsInPlayByPlayer.set(owner, list)
  }

  // ── players, ordered by turn order ───────────────────────────────────────────
  const activeId = activePlayerOf(wire)
  // The four per-player lookups the redesigned card needs, all built ONCE here rather than per
  // player inside the map below — see each helper's own doc comment (and `PlayerSummary`'s) for
  // why every one of these is public for every seat.
  const ordersRemainingByPlayer = planningOrdersRemaining(wire)
  const inPlayByPlayer = projectPlayersInPlay(wire)
  const resourcesByPlayer = projectPlayerResources(wire, catalog, playersById, planetsById)
  // ⚠ BOTH count sidecars below deliberately OMIT THE VIEWER, because the engine reasons "he can
  // already see this himself" — and both would therefore report 0 for the viewer's OWN card if
  // read naively.
  const handSizes = new Map((wire.handSizes ?? []).map((e) => [e.key, e.value]))
  const drawnEventCardCounts = new Map(
    (wire.drawnEventCardCounts ?? []).map((e) => [e.key, e.value]),
  )
  const drawPileSizes = new Map((wire.combatCardDrawPileSizes ?? []).map((e) => [e.key, e.value]))
  let viewerOwnVisibleEventCards = 0
  for (const entry of state.eventCards) {
    const loc = entry.value.location
    if (
      (loc['@kind'] === 'Revealed' || loc['@kind'] === 'DrawnForImmediateExecution') &&
      loc.player === wire.player
    ) {
      viewerOwnVisibleEventCards += 1
    }
  }
  const teamSummary = (pid: string): PlayerSummary['team'] => {
    const team = teamOf(wire, pid)
    const mate = team[1]
    if (mate === undefined) return undefined
    return {
      mate: mate === wire.player ? 'you' : playerNameFrom(names, mate),
      withViewer: team.includes(wire.player),
      points: team.reduce((sum, id) => sum + (playersById.get(id)?.conquestPoints ?? 0), 0),
      goal: conquestGoal(wire, pid),
    }
  }
  const seated = playersById.has(UNPLAYED_OVERMIND)
    ? [...state.flow.turnOrder, UNPLAYED_OVERMIND]
    : state.flow.turnOrder
  const players: PlayerSummary[] = seated.map((pid, i) => {
    const p = playersById.get(pid)
    const faction = p?.faction
    const buildingLevels: BuildingLevels = {}
    for (const entry of p?.buildingLevels ?? []) buildingLevels[entry.key] = entry.value
    const moduleCounts: Record<string, number> = {}
    for (const t of MODULE_TYPES) moduleCounts[t] = 0
    for (const entry of p?.moduleCounts ?? []) moduleCounts[entry.key] = entry.value
    return {
      id: playerId(pid),
      name: playerNameFrom(names, pid),
      leader: faction ? LEADER_NAME_BY_FACTION[faction] : '',
      race: faction ? (FACTION_RACE[faction].toLowerCase() as UiRace) : 'terran',
      colorIndex: i, // turn-order position, stable across seats
      conquestPoints: p?.conquestPoints ?? 0,
      playsForPoints: playsForPoints(wire, pid),
      team: teamSummary(pid),
      isActive: pid === activeId,
      isFirstPlayer: pid === state.flow.firstPlayer,
      out: outOfGame(wire, pid),
      heroArt: faction ? (HERO_ART_BY_FACTION[faction] ?? '') : '',
      eventCardsInPlay: eventCardsInPlayByPlayer.get(pid) ?? [],
      // Absent from the map ⇒ a real 0 here, not `undefined`: this producer always populates the
      // field (that is the contract `PlayerSummary` states), and 0 IS the truthful value for "no
      // PlanningFrame open" / "nothing placed on this type" / "no cards".
      ordersRemaining: ordersRemainingByPlayer.get(pid) ?? 0,
      workersAvailable: p?.workerPool.available ?? 0,
      workersUnavailable: p?.workerPool.unavailable ?? 0,
      workersAtWork: workersAtWork(p),
      resources: resourcesByPlayer.get(pid) ?? {
        crystal: { available: 0, depletionExtra: 0 },
        gas: { available: 0, depletionExtra: 0 },
      },
      combatCardsInHand: handSizes.get(pid) ?? p?.hand.length ?? 0,
      drawPileSize: drawPileSizes.get(pid) ?? 0,
      discardPile: (p?.discardPile ?? []).map((c) => cardId(c)),
      eventCardsDrawn:
        (drawnEventCardCounts.get(pid) ?? 0) +
        (pid === wire.player ? viewerOwnVisibleEventCards : 0),
      moduleCounts,
      buildingLevels,
      playAreaTechnologies: inPlayByPlayer.get(pid)?.playAreaTechnologies ?? [],
      leadershipCardsInPlay: inPlayByPlayer.get(pid)?.leadershipCardsInPlay ?? [],
      cardHeldUnits: inPlayByPlayer.get(pid)?.cardHeldUnits ?? [],
    }
  })

  // ── connections (ui planet-id pairs) ─────────────────────────────────────────
  const connections = layout.connections.map(
    ([a, b]) =>
      [planetId(a), planetId(b)] as [ReturnType<typeof planetId>, ReturnType<typeof planetId>],
  )

  const { localPlayer: localPlayerBase, resourceCardIdByUiId } = projectLocalPlayer(
    wire,
    catalog,
    playersById,
    planetsById,
  )
  // `planetsInHand` was collected in the planets loop ABOVE (which has `wire.player` directly),
  // not inside `projectLocalPlayer` — merged in here rather than threading it through that
  // helper's own parameter list for one field.
  const localPlayer: LocalPlayerState = {
    ...localPlayerBase,
    planetsInHand,
    pieceSets: pieceSets(wire, wire.player),
  }

  const view: UiPlayerView = {
    phase: phaseOf(wire),
    round: state.flow.round,
    localPlayerId: playerId(wire.player),
    players,
    planets,
    connections,
    localPlayer,
    routeMarkers,
    eventDeckStage: wire.eventDeckTopStage ?? null,
    leadershipChoiceDue: leadershipChoiceDue(wire),
    scenario: scenarioSummary(wire),
    specialRules: specialRules(wire, names),
  }

  const index: ProjectionIndex = {
    unitsByGroup,
    routeIdByUiRoute: layout.routeIdByUiRoute,
    uiRouteByRouteId: layout.uiRouteByRouteId,
    planetIdMap: PLANET_ID_MAPPING,
    layout,
    resourceCardIdByUiId,
    baseIdByUiBase,
    transportIdByUiMarker,
    // `null` — no battle on top — becomes an absent field rather than an empty map, so "is there
    // a battle" is one `?` at every read site instead of a size check.
    battle: projectBattleIndex(wire) ?? undefined,
  }

  return { view, index }
}

function outOfGame(wire: WirePlayerView, player: string): PlayerSummary['out'] {
  if (wire.state.forfeited?.includes(player)) return 'forfeited'
  return wire.state.players.find((e) => e.key === player)?.value.eliminated
    ? 'eliminated'
    : undefined
}

/**
 * ui-browser#139: the stage whose Leadership card the viewer still owes. The deck turning to a new
 * stage mid-round does not open the choice; Regrouping step 5 does (`REGR-BW-107`, `LEAD-BW-020`),
 * so between the two the top bar says the choice is coming instead of leaving the player to wonder
 * why nothing was offered. Stage I is chosen at Setup, so it is never owed here.
 */
export function leadershipChoiceDue(wire: WirePlayerView): Stage | null {
  // Being chosen right now, so no longer something to announce.
  if (pendingLeadershipChoice(wire) !== null) return null
  const stage = wire.eventDeckTopStage
  const ruleset = wire.state.ruleset
  if (!stage || stage === 'I' || !ruleset?.broodWar) return null
  if ((ruleset.variants ?? []).includes('NO_LEADERSHIP_CARDS')) return null
  const me = wire.state.players.find((e) => e.key === wire.player)?.value
  if (!me || outOfGame(wire, wire.player)) return null
  return (me.chosenLeadershipCards ?? []).some((card) => card.stage === stage) ? null : stage
}

/**
 * `wire.player`'s two synthetic default-header ui ids → the `PermanentResourceId` they were
 * projected from, doc 03 §7's reverse lookup, default-header half.
 */
function permanentResourceIdFor(
  catalog: CatalogIndex,
  type: UiResourceType,
  owner: string,
): ResourceCardId | undefined {
  const list = catalog.raw.permanentResources ?? []
  for (let index = 0; index < list.length; index += 1) {
    if (wireResourceTypeToUi(list[index]!.type) === type) {
      return { '@kind': 'PermanentResourceId', owner, index }
    }
  }
  return undefined
}

/**
 * Project the bottom-bar local-player state for `wire.player`, plus the `resourceCardIdByUiId`
 * reverse lookup built alongside the SAME `resourceCards` push loops — no separate traversal.
 */
function projectLocalPlayer(
  wire: WirePlayerView,
  catalog: CatalogIndex,
  playersById: ReadonlyMap<string, WirePlayer>,
  planetsById: ReadonlyMap<string, WirePlanet>,
): { localPlayer: LocalPlayerState; resourceCardIdByUiId: Map<string, ResourceCardId> } {
  const resourceCardIdByUiId = new Map<string, ResourceCardId>()
  const me = playersById.get(wire.player)
  const state = wire.state

  // Combat-card draw pile size: NOT `me.combatCardDrawPile.length` — the engine order-blinds and
  // empties `Player.combatCardDrawPile` in every view, even for the pile's own owner (a
  // face-down pile's contents stay hidden).
  const combatCardDrawPileSizes = new Map(
    (wire.combatCardDrawPileSizes ?? []).map((e) => [e.key, e.value]),
  )

  // ── worker assignments: split area-tied cards from permanent (default header) resources ──
  const areaWorkers = new Map<string, number>() // `${planet}|${areaIndex}` → worker count
  const permWorkers: Record<UiResourceType, number> = { crystal: 0, gas: 0 }
  const grantedWorkers = new Map<number, number>() // Leadership-granted permanent index → workers
  const permanents = permanentResourcesOf(catalog, me)
  for (const entry of me?.workerPool.working ?? []) {
    const key = entry.key
    if (key['@kind'] === 'AreaResourceCardId') {
      areaWorkers.set(`${key.planet}|${key.areaIndex}`, entry.value)
    } else {
      // PermanentResourceId — the catalog's base pair backs the default header cards; an index past
      // them is a Leadership-granted field with its own card (below).
      const def = permanents[key.index]
      if (def?.grantedBy !== undefined) {
        grantedWorkers.set(key.index, (grantedWorkers.get(key.index) ?? 0) + entry.value)
      } else {
        permWorkers[def?.type ?? 'crystal'] += entry.value
      }
    }
  }

  // ── per-planet resource cards owned by me ────────────────────────────────────
  const resourceCards: ResourceCardState[] = []
  for (const rce of state.resourceCards) {
    const rc = rce.value
    if (rc.owner !== wire.player) continue
    const areaId = rc.id
    const uiPlanet = engineToUiPlanetId(areaId.planet)
    if (!uiPlanet) continue // unknown planet — skip rather than emit a broken card
    const def = catalog.resourceDef(areaId.planet, areaId.areaIndex)
    const type = def ? wireResourceTypeToUi(def.type) : 'crystal'
    const depletion = planetsById.get(areaId.planet)?.depletion ?? []
    const cell = depletion[areaId.areaIndex]
    const isDepleted = cell != null && cell !== 'NONE'
    const n = areaId.areaIndex + 1
    resourceCards.push({
      id: `res-${uiPlanet}-${n}`,
      planetId: planetId(uiPlanet),
      areaIndex: areaId.areaIndex,
      type,
      value: def?.capacity ?? 0, // `value` = the card's resource capacity
      art: resourceCardArt(uiPlanet, areaId.areaIndex, isDepleted) ?? RESOURCE_BLANK_ART[type],
      depleted: isDepleted,
      // (sc-boardgame/ui-browser#9) The fine-grained sibling of `depleted` above — same `cell`
      // read, just not collapsed to a boolean, so a partial deplete can be told apart from a full
      // one (see `ResourceDepletionState`'s doc comment, engine/types.ts). `undefined` only when
      // the planet's depletion array didn't have an entry for this area at all.
      depletionState: cell,
      workersPlaced: areaWorkers.get(`${areaId.planet}|${areaId.areaIndex}`) ?? 0,
    })
    // `rc.id` IS the wire `AreaResourceCardId` this card came from — the reverse lookup,
    // populated in the SAME push, zero new traversal.
    resourceCardIdByUiId.set(`res-${uiPlanet}-${n}`, rc.id)
  }

  // ── the two synthetic default-crystal/default-gas header cards (ResourceModal contract) ──
  // Backed by an ordinary ResourceCardState so `gameStore.placeWorkerOnResource` works on them
  // unchanged: `isDefault: true`, `planetId('')` sentinel, workers from the PERMANENT resource
  // entries of workerPool.working. `value` is the total permanent-resource capacity of the type.
  resourceCards.push(
    {
      id: 'default-crystal',
      planetId: planetId(''),
      areaIndex: 0,
      type: 'crystal',
      value: permanentCapacity(catalog, 'crystal'),
      art: RESOURCE_HEADER_ART.crystal,
      workersPlaced: permWorkers.crystal,
      isDefault: true,
    },
    {
      id: 'default-gas',
      planetId: planetId(''),
      areaIndex: 0,
      type: 'gas',
      value: permanentCapacity(catalog, 'gas'),
      art: RESOURCE_HEADER_ART.gas,
      workersPlaced: permWorkers.gas,
      isDefault: true,
    },
  )
  // The default headers' reverse lookup — populated in this SAME push, from the catalog
  // directly. Skipped (not set) if the catalog carries no matching permanent resource at all —
  // `stagedToPaymentWire` drops entries with no index match rather than emitting a broken
  // payment.
  const crystalPermId = permanentResourceIdFor(catalog, 'crystal', wire.player)
  if (crystalPermId) resourceCardIdByUiId.set('default-crystal', crystalPermId)
  const gasPermId = permanentResourceIdFor(catalog, 'gas', wire.player)
  if (gasPermId) resourceCardIdByUiId.set('default-gas', gasPermId)

  // ── Leadership-granted permanent resource fields (Endless Hunger, Orbital Platform) ──
  // One card per granted resource, drawn with the number-free default field art (the field's own
  // value is lettered over it by the resource overview) under its column. Permanent like the
  // headers (`isDefault`: never force mined, never grouped into a planet row), and paid with its
  // own `PermanentResourceId` index so the engine charges the right field.
  for (const def of permanents) {
    if (def.grantedBy === undefined) continue
    const id = `granted-${def.index}`
    resourceCards.push({
      id,
      planetId: planetId(''),
      areaIndex: 0,
      type: def.type,
      value: def.capacity,
      art: RESOURCE_BLANK_ART[def.type],
      workersPlaced: grantedWorkers.get(def.index) ?? 0,
      isDefault: true,
      grantedBy: def.grantedBy,
    })
    resourceCardIdByUiId.set(id, {
      '@kind': 'PermanentResourceId',
      owner: wire.player,
      index: def.index,
    })
  }

  // ── resourceSummary: COMPUTED here. This deliberately deviates from the ──
  // "the UI never computes aggregates" rule (engine/types.ts ResourceSummary): the wire view has
  // no server-side summary yet, so the projection is the single client-side stand-in for it. The
  // spirit holds — the render tree still gets a server-shaped aggregate from ONE seam.
  const resourceSummary = { crystal: { value: 0, workers: 0 }, gas: { value: 0, workers: 0 } }
  for (const c of resourceCards) {
    resourceSummary[c.type].value += c.value
    resourceSummary[c.type].workers += c.workersPlaced
  }

  // ── building levels: the player's own REAL per-track level, straight off the wire ──
  // `Player.buildingLevels`.
  const buildingLevels: BuildingLevels = {}
  for (const entry of me?.buildingLevels ?? []) {
    buildingLevels[entry.key] = entry.value
  }

  // ── technology-unlocked units: Zerg Guardian ──
  // and Protoss Archon have NO unlocking building at all (`BLG-BG-070`/`080`) — the engine's own
  // `ConstructionQuery.unitTypeUnlocked` falls through to a second, independent check
  // (`technologyUnlockFor`) over the player's OWN `playAreaTechnologies` for exactly these two.
  const technologyUnlockedUnitsSet = new Set<string>()
  for (const techCardId of me?.playAreaTechnologies ?? []) {
    const outcome = catalog.technologyOutcome(techCardId)
    if (outcome?.kind === 'PermanentPlayAreaEffect' && outcome.unlock) {
      technologyUnlockedUnitsSet.add(outcome.unlock.unit)
    }
  }
  const technologyUnlockedUnits = Array.from(technologyUnlockedUnitsSet, unitDefId)

  // ── module slots: one filled/empty indicator per module track. `moduleSlots` ──
  // itself stays a boolean UI placeholder grid on purpose (it predates any per-type max and no
  // consumer needs more than filled/empty from it yet — see `ModuleSlots.tsx`'s own
  // `[PLACEHOLDER]` marker).
  const moduleCountByType = new Map((me?.moduleCounts ?? []).map((e) => [e.key, e.value]))
  const moduleSlots = MODULE_TYPES.map((t) => ({
    id: `module-${t.toLowerCase()}`,
    filled: (moduleCountByType.get(t) ?? 0) > 0,
  }))
  // ── moduleCounts: the REAL per-type counts `moduleSlots` above collapses away, off the wire ──
  // `Player.moduleCounts` verbatim. Keyed by the bare module-type string — the SAME key
  // `ModuleCatalogEntry.type`/`moduleCatalogKey` use.
  const moduleCounts: Record<string, number> = {}
  for (const t of MODULE_TYPES) moduleCounts[t] = moduleCountByType.get(t) ?? 0

  // ── buildable units: my race's units, in catalog order ──
  const myRace = me ? FACTION_RACE[me.faction] : undefined
  const buildableUnits = (catalog.raw.units ?? [])
    .filter((u) => u.race === myRace)
    .map((u) => unitDefId(u.id))

  // ── event cards in play: location InPlayArea(me) ONLY, namespaced ids. (Own Revealed cards ──
  // surface through `eventCardsInHand` below, iteration 11 — not this strip.)
  //
  // An ALLOWLIST, deliberately, so a new `EventCardLocation` is excluded until someone decides
  // otherwise rather than leaking in.
  const eventCardsInPlay = state.eventCards
    .map((e) => e.value)
    .filter((c) => c.location['@kind'] === 'InPlayArea' && c.location.player === wire.player)
    .map((c) => cardId(uiEventCardId(c.id)))

  // ── event cards in the common play area: location InCommonPlayArea, namespaced ids. ──
  // `InCommonPlayArea` is ownerless and PUBLIC to every viewer — no `loc.player` check exists
  // for this `@kind` and none is needed, unlike `eventCardsInPlay` above. Split out of that
  // field's allowlist in this same commit so each card renders in exactly one place:
  // `hud/event/CommonPlayArea.tsx`, top-left, display only.
  const eventCardsInCommonPlay = state.eventCards
    .map((e) => e.value)
    .filter((c) => c.location['@kind'] === 'InCommonPlayArea')
    .map((c) => cardId(uiEventCardId(c.id)))

  // ── event cards in hand: location Revealed(me) only, namespaced ids. [Iteration 11] ──
  // DISPLAY ONLY: this says what art is on the tray, never whether a card may be played —
  // `liveStore.legal` decides that.
  const eventCardsInHand = state.eventCards
    .map((e) => e.value)
    .filter((c) => c.location['@kind'] === 'Revealed' && c.location.player === wire.player)
    .map((c) => cardId(uiEventCardId(c.id)))

  // ── pending event card resolution: the single card at DrawnForImmediateExecution(me), if any. ──
  // Same DISPLAY ONLY contract as `eventCardsInHand` above — its presence is not the legality
  // signal, a legal `ResolveDrawnEventCard` is.
  const pendingEventCardResolutionCard = state.eventCards
    .map((e) => e.value)
    .find(
      (c) =>
        c.location['@kind'] === 'DrawnForImmediateExecution' && c.location.player === wire.player,
    )
  const pendingEventCardResolution = pendingEventCardResolutionCard
    ? cardId(uiEventCardId(pendingEventCardResolutionCard.id))
    : undefined

  // ── play-area technologies: the wire `Player. ──
  // playAreaTechnologies` mapped straight through — verbatim order, no dedup, no filtering. This
  // projection NEVER reads `catalog.technologyOutcome` to decide whether an id belongs here; the
  // sibling `technologyUnlockedUnitsSet` derivation above also reads `playAreaTechnologies`, but
  // for a different question entirely (which UNITS are buildable), not placement.
  const playAreaTechnologies = (me?.playAreaTechnologies ?? []).map((c) => cardId(c))

  // ── technologyDeck: the player's OWN real technology deck ──
  // mapped straight through — verbatim order, no dedup, same shape as `playAreaTechnologies`
  // above. Today's wire still redacts `Player.technologyDeck` to `[]` for every viewer including
  // its own owner, so this is `[]` on every real connection right now;
  // `hud/build/technologyInventory.ts` is the one place that degrades for it.
  const technologyDeck = (me?.technologyDeck ?? []).map((c) => cardId(c))

  // ── unitCounts: per-unit-type IN-PLAY counts ──
  // how many of each unit type this player currently has on the board, counted directly off the
  // full `state.units` list and keyed by the RAW wire `UnitDefId` (`unit.id.type`, e.g.
  // 'terran_marine') — the SAME id space `Catalog.unitComponentCounts` uses, NOT the stripped
  // model-registry id the `unitGroups` loop above computes via `wireUnitTypeToDefId` for a
  // completely different purpose (selecting a 3D model).
  const unitCounts: Record<UnitDefId, number> = {}
  for (const ue of state.units) {
    const unit = ue.value
    if (unitOwner(unit) !== wire.player) continue
    const id = unitDefId(unit.id.type)
    unitCounts[id] = (unitCounts[id] ?? 0) + 1
  }

  // ── raceBuildCounts: worker/transport/base IN-PLAY counts, the ──
  // counterpart to `Catalog.raceBuildComponentCounts`'s maximums.
  const raceBuildCounts = {
    worker: (me?.workerPool.available ?? 0) + (me?.workerPool.unavailable ?? 0) + workersAtWork(me),
    transport: state.transports.filter((t) => t.value.id.owner === wire.player).length,
    base: state.bases.filter((b) => b.value.id.owner === wire.player).length,
  }

  const resourceTokens = { crystal: 0, gas: 0 }
  for (const t of me?.resourceTokens ?? []) resourceTokens[wireResourceTypeToUi(t.key)] += t.value

  const localPlayer: LocalPlayerState = {
    resourceTokens,
    buildableUnits,
    moduleSlots,
    resourceCards,
    hand: (me?.hand ?? []).map((c) => cardId(c)), // own hand full; others' zeroed server-side
    eventCardsInPlay,
    eventCardsInCommonPlay,
    eventCardsInHand,
    pendingEventCardResolution,
    playAreaTechnologies,
    technologyDeck,
    drawCount: combatCardDrawPileSizes.get(wire.player) ?? 0,
    // discardCount: the discard pile IS public/face-up (unlike the draw pile above), so its wire
    // `discardPile` array is the real, un-redacted contents for every viewer — `.length` is correct.
    discardCount: me?.discardPile.length ?? 0,
    // discardTopId: the discard is PUBLIC/face-up (a combat discard is not secret, unlike a hand
    // or draw pile), so the product wants a real card shown, not an empty-slot placeholder.
    discardTopId: me?.discardPile.length
      ? cardId(me.discardPile[me.discardPile.length - 1])
      : undefined,
    workers: {
      available: me?.workerPool.available ?? 0,
      unavailable: me?.workerPool.unavailable ?? 0,
    },
    resourceSummary,
    buildingLevels,
    moduleCounts,
    technologyUnlockedUnits,
    unitCounts,
    raceBuildCounts,
  }

  return { localPlayer, resourceCardIdByUiId }
}

/** One permanent resource a player owns, numbered the way the engine numbers its
 *  `PermanentResourceId.index`. `grantedBy` is the printed name of the Leadership card that granted
 *  it, absent for the catalog's own base pair. */
interface OwnedPermanentResource {
  index: number
  type: UiResourceType
  capacity: number
  grantedBy?: string
}

/**
 * Every permanent resource `player` owns: the catalog's base pair (`CORE-BG-150`, indices 0 and
 * 1) followed by whatever their own chosen Leadership cards grant (Endless Hunger, Orbital
 * Platform), numbered on from there.
 */
function permanentResourcesOf(
  catalog: CatalogIndex,
  player: WirePlayer | undefined,
): OwnedPermanentResource[] {
  const out: OwnedPermanentResource[] = (catalog.raw.permanentResources ?? []).map(
    (def, index) => ({
      index,
      type: wireResourceTypeToUi(def.type),
      capacity: def.capacity,
    }),
  )
  for (const cardId of player?.chosenLeadershipCards ?? []) {
    const def = catalog.leadershipCard(cardId)
    const effect = def?.effects[0]
    if (!def || effect?.kind !== 'GrantsPermanentResources') continue
    const resources = (effect.resources ?? []) as ReadonlyArray<{
      type: WireResourceType
      capacity: number
    }>
    for (const r of resources) {
      out.push({
        index: out.length,
        type: wireResourceTypeToUi(r.type),
        capacity: r.capacity,
        grantedBy: def.printedName,
      })
    }
  }
  return out
}

/** Total permanent-resource capacity of a UI resource type (cosmetic default-header `value`). */
function permanentCapacity(catalog: CatalogIndex, type: UiResourceType): number {
  let total = 0
  for (const pr of catalog.raw.permanentResources ?? []) {
    if (wireResourceTypeToUi(pr.type) === type) total += pr.capacity
  }
  return total
}
