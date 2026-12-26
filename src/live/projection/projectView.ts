/**
 * Project the wire `PlayerView` (`sc-console/core`, a per-seat redacted snapshot) into the exact
 * hand-authored UI `PlayerView` shape `gameStore.seed()` takes — hookup Phase 3, Stream A,
 * doc 01 §1.3–1.5 — plus a `ProjectionIndex` of wire↔ui lookup tables the command bridge
 * (Stream C) needs.
 *
 * Pure and total: `(wireView, catalog) -> {view, index}`. No React, no I/O, no store access.
 * Every lookup degrades (skip/fallback) rather than throwing, mirroring `CatalogIndex` and the
 * galaxy-layout derivation. Same input ⇒ same output (stable ids + deterministic ordering) so
 * React keys and in-flight drags stay coherent across re-seeds.
 *
 * The galaxy geometry (positions/rotations/z-axis stubs) is NOT in the wire view — it is derived
 * from the routes by `deriveGalaxyLayout` (M0). This module consumes that placement and fills the
 * remaining entity/player/local-player fields.
 */
import { FACTION_RACE, topFrame, unitArea } from 'sc-console/core'
import type {
  BaseId,
  CatalogIndex,
  Faction,
  Frame,
  ModuleType,
  OrderType as WireOrderType,
  Planet as WirePlanet,
  Player as WirePlayer,
  PlayerView as WirePlayerView,
  ResourceCardId,
  ResourceType as WireResourceType,
  RouteId,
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
  /** [Iteration 4, doc 03 §7] ui resource-card id (`res-<uiPlanet>-<n>`, `default-crystal`,
   *  `default-gas`) → the wire id it was projected from — an `AreaResourceCardId` for a planet
   *  card, a `PermanentResourceId` for a default header. The reverse lookup a composed
   *  `BuildUnit` payment needs (`src/live/buildPayment.ts`'s `stagedToPaymentWire`). Populated in
   *  the same two loops that already build `resourceCards` — no new traversal. */
  resourceCardIdByUiId: ReadonlyMap<string, ResourceCardId>
  /** [Iter. 6, doc 08 §3] ui planet id → the wire `BaseId` of the base on it, when there is one.
   *  Populated in the SAME per-planet loop that projects `PlanetState.bases` — no new traversal.
   *  The reverse lookup `matchDestroyBase` needs to turn a clicked base marker into the wire id
   *  `DestroyBase.base` names (`commandBridge.ts`). Keyed per BASE (`baseUiId.ts`'s `uiBaseId`),
   *  not per planet: a planet holds one base per area, so a planet-keyed map could only ever
   *  address one of them — sc-boardgame/ui-browser#32. */
  baseIdByUiBase: ReadonlyMap<string, BaseId>
  /** [Iter. 6, doc 08 §3] ui route-marker id (`tr-<owner>-<index>`, plus `…-minor` for a z-axis
   *  transport's twin on the route's minor end) → the wire `TransportId` it
   *  was projected from. Mirrors `resourceCardIdByUiId` (Iteration 4): the ui id ENCODES the
   *  parts but is not delimiter-safe (a `PlayerId` may contain a `-`), so it is never parsed back
   *  — same reasoning as `commandBridge.ts`'s `sourceUiPlanetOf`. Populated in the SAME
   *  `state.transports` loop that already builds `routeMarkers` — no new traversal. */
  transportIdByUiMarker: ReadonlyMap<string, TransportId>
  /** [Iter. 9, doc 01 §A.9] The combat viewport's reverse lookup — `CombatUnit.id` → the wire
   *  `UnitId` every battle command names — present **only while a `BattleFrame` is the top frame**
   *  (`undefined` otherwise), which is exactly when the viewport is open. Additive and optional, per
   *  `liveStore.ts`'s "frozen shape, additive only" discipline for the bridge-facing store: no
   *  existing consumer or index assertion changes.
   *
   *  Built by `projectBattle.ts`'s `projectBattleIndex` — the SAME derivation `projectBattle` uses
   *  for the state it hands `openCombat`, shared rather than re-rolled so the two id spaces cannot
   *  drift. It needs no catalog, which is why it can be called from here (this function holds the
   *  *wire* `CatalogIndex`, not the projected ui `Catalog` that `projectBattle` takes). */
  battle?: BattleProjectionIndex
}

export interface ProjectionResult {
  view: UiPlayerView
  index: ProjectionIndex
}

/**
 * Faction → hero/leader logo asset. All six base-game leaders are covered (files under
 * `public/assets/heroes/`, copied by scripts/prep-assets.mjs). An empty string would fall back to
 * `FactionBadge`'s initials — kept only as a defensive default; every listed faction resolves.
 *
 * [Iteration 7, Stream 0, doc 01 §4 Gap 4] Built from `state/factions.ts`'s `SLUG_BY_FACTION` —
 * the ONE shared faction→slug table — rather than a second hand-typed `Faction -> URL` map, so
 * this hero-art path and `scripts/prep-assets.mjs`'s `PORTRAIT_FILES` (same slug, different
 * public subfolder) can never disagree about which leader a faction resolves to.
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
 * THE single place the engine word `MINERAL` becomes the UI word `crystal` (doc 01 §1.5). Every
 * resource-type projection routes through here.
 */
function wireResourceTypeToUi(t: WireResourceType): UiResourceType {
  return t === 'MINERAL' ? 'crystal' : 'gas'
}

/**
 * TRANSITIONAL — reads a wire `Unit`'s owning player, tolerating BOTH `UnitId` shapes while the
 * `ui-console` mirror catches up to the engine (doc 13 §1; rulesEngine `aaee8ec`, "Gap-fix plan
 * Step 0: give UnitId a real, permanent owner", 2026-07-27 13:48).
 *
 * - OLD wire shape (today — `server/.engine-ref` still pins `3298dac`, an ancestor of `aaee8ec`):
 *   `Unit.controller: PlayerId`; `UnitId` carries no owner. This is also the shape the
 *   `sc-console` TS types this file compiles against still declare, since the mirror PR
 *   (github.com/sc-boardgame/ui-console/pull/4) hasn't merged — hence the widening casts below
 *   rather than a plain `unit.id.owner` read.
 * - NEW wire shape (the moment `server/.engine-ref` re-pins past `aaee8ec`): `Unit.controller` is
 *   gone; `UnitId.owner: PlayerId` is the permanent, mint-time owner (`UnitId.java:15`).
 *
 * DELETE this helper — and read `unit.id.owner` directly at its one call site in the unit-group
 * loop below — once BOTH: (1) ui-console PR #4 is merged (so the imported `Unit`/`UnitId` types
 * carry the new shape) AND (2) the server has re-pinned past `aaee8ec` (so the wire actually sends
 * it). Until both are true, either shape may arrive and must be read correctly.
 */
function unitOwner(unit: Unit): string {
  const modern = (unit.id as UnitId & { owner?: string }).owner
  const legacy = (unit as Unit & { controller?: string }).controller
  return modern ?? legacy ?? ''
}

/** Map the wire flow's bottom-most phase-bearing frame to the UI `Phase` (doc 01 §1.4). */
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

/**
 * Wire `OrderType` → the UI `OrderSlot.kind` a revealed order of that type projects as.
 *
 * ⚠ `STAR` maps to `'unknown'`, and that is the honest answer rather than a gap: Mengsk's Brood
 * War Star order has NO fixed effect until its owner picks one at execution time
 * (`ExecuteOrder.starEffectiveType`), so a revealed Star token genuinely is not a build, a mobilize
 * or a research order yet. `'unknown'` is the value a face-down token already projects as, and
 * every consumer downstream already renders it.
 */
const ORDER_TYPE_TO_KIND: Record<WireOrderType, RevealedKind> = {
  BUILD: 'build',
  MOBILIZE: 'mobilize',
  RESEARCH: 'research',
  STAR: 'unknown',
}

type RevealedKind = Exclude<OrderSlot['kind'], undefined>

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
 * `(engine planet id, top-slot index) → revealed UI kind`, for every order the flow stack currently
 * names as revealed. Revealing is a public act (Execution phase, `EXEC-BG-*`) — every viewer sees a
 * revealed order's type — so this is gathered from the full (non-redacted) frame stack. The token's
 * slot is always the TOP of its planet's stack (`EXEC-BG-020`: only a top-of-stack order is
 * revealed/executed).
 *
 * Locating the token WITHOUT rulesEngine PR #4's rejected `orderLocations` field (which would have
 * leaked a face-down order's type↔planet binding, `PLAN-BG-060`):
 *  - `BuildFrame` / `MobilizeFrame` / `ResearchFrame` each carry their `planet` directly — the
 *    executing order's slot is the top of that planet's stack, always correct, no `OrderId`→planet
 *    guess. (`ResearchFrame` was missing here until the defect-#4 regression pass; the engine does
 *    push one — `engine/reduce/applier/ResearchApplier.java` on `Event.ResearchStarted`, shape
 *    `Frame.ResearchFrame(OrderId order, PlanetId planet, ResearchStep step, …)` — so a Research
 *    order's execution is exactly as unambiguous as a Build's, and leaving it out was what made a
 *    revealed Research order fall through to the guess below and stay face-down all the way to
 *    `OrderReturned`.)
 *  - `ExecutionFrame.revealed` (an order revealed but not yet executing — the pre-Execute window)
 *    carries no planet. Its planet is public (it's face-up), but the redacted view doesn't expose
 *    which planet and we must not fabricate the binding. It's the acting player's top-of-stack
 *    token, so we resolve it only when that player owns a UNIQUE top token, else leave it
 *    face-down until execution. During execution a sub-frame already covers the same order, so
 *    this branch is skipped entirely then.
 *
 * When the guess above stays ambiguous — the ordinary case, since a player usually has several
 * order stacks topped by their own token — the slot is left `'unknown'` HERE and the missing
 * planet is supplied downstream by the redacted event log, gated on this same
 * `ExecutionFrame.revealed`: see `orderRevealSignal.ts` and `OrderSlots.tsx`.
 */
function revealedSlotKinds(wire: WirePlayerView): Map<string, Map<number, RevealedKind>> {
  const byPlanet = new Map<string, Map<number, RevealedKind>>()
  const stacksByPlanet = new Map(wire.orderStacks.map((e) => [e.key, e.value]))
  const markTop = (planet: string, type: WireOrderType): void => {
    const stack = stacksByPlanet.get(planet)
    if (!stack || stack.length === 0) return
    const bySlot = byPlanet.get(planet) ?? new Map<number, RevealedKind>()
    bySlot.set(stack.length - 1, ORDER_TYPE_TO_KIND[type])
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
      markTop(frame.planet, frame.order.type)
      executing = true
    }
  }
  if (!executing) {
    for (const frame of stack) {
      if (frame['@kind'] !== 'ExecutionFrame' || frame.revealed === null) continue
      const planet = uniqueTopTokenPlanet(wire, frame.revealed.owner)
      if (planet !== undefined) markTop(planet, frame.revealed.type)
    }
  }
  return byPlanet
}

/** Whoever the TOP frame names as acting right now (doc 01 §1.4), or null if nobody. */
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
      return frame.pendingBaseDecision?.player ?? frame.pendingZAxisRoutePlacement[0] ?? null
    default:
      // RegroupingFrame / GameOverFrame — nobody has singular priority here.
      return null
  }
}

/**
 * [Iteration 16, player cards] `PlayerId` → how many orders that player still has to place in the
 * CURRENTLY OPEN Planning Phase (`PlayerSummary.ordersRemaining`).
 *
 * `Frame.PlanningFrame.pending` is not a roster of players — it is the round's whole remaining
 * PLACEMENT SCHEDULE, one entry per placement, with repeats: `RegroupingDecider.resolveStep10`
 * builds it as `RoundQuery.fullPlacementSchedule(seatingOrder, catalog.ordersPerRound())` and
 * `PlanningApplier` pops index 0 on every `PlaceOrder` (`rulesEngine` `PlanningApplier.java:37`).
 * So a player's remaining-order count is simply how many times his id still appears — NOT
 * `pending.length`, and NOT a `has` check.
 *
 * Returns an EMPTY map when no `PlanningFrame` is open at all, which every caller reads as 0 for
 * everybody. The frame is looked up over the whole `flow.stack` (not just `topFrame`) for the same
 * reason `phaseOf` above scans it: a sub-frame can sit on top of the phase frame. In practice
 * nothing nests above a `PlanningFrame` today, but scanning costs nothing and can't be wrong.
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

/** How many more resources one REAL (per-area) resource card could still yield through force
 *  mining, from its area's depletion cell: 2 while undepleted, 1 once partially depleted, 0 once
 *  fully depleted (`RES-BG-070`/`090`/`100` — two force mines take a card from full to removed from
 *  the game). An absent/unknown cell is read as undepleted, matching the wire default
 *  (`Depletion.NONE`) rather than guessing a card worse than it is. Permanent resources never reach
 *  this function: they can never be force mined (`RES-BG-060`). */
function forceMineHeadroom(cell: string | undefined): number {
  if (cell === 'FULLY_DEPLETED') return 0
  if (cell === 'PARTIALLY_DEPLETED') return 1
  return 2
}

/**
 * [Iteration 16, player cards] Per-player `{crystal, gas}` `PlayerResourceStat`s, for EVERY player
 * in the game — one pass over `state.resourceCards` plus one pass over each player's own
 * `workerPool.working`, accumulated into a map the `players` loop then reads with a plain lookup
 * (the same "build the reverse lookup once, read it many times" discipline
 * `eventCardsInPlayByPlayer` follows).
 *
 * Every input is PUBLIC for every viewer — `ResourceCard.owner`, `Player.workerPool`,
 * `Planet.depletion` and the catalog's printed capacities are none of them redacted (see
 * `PlayerSummary`'s own doc block for the full argument) — so this is safe to compute for
 * opponents, not just `wire.player`.
 *
 * This is a client-side AGGREGATE, and so is the pre-existing `resourceSummary` a few hundred lines
 * below; both deviate from `engine/types.ts`'s "the UI never computes totals" rule for the same
 * stated reason: the wire view ships no server-side summary, and the projection is the ONE seam
 * where a server-shaped aggregate may be stood in for. Marked, visible, and tested — never done in
 * a component.
 *
 * Permanent resources (`RES-BG-060`) are folded into `available` exactly like the two synthetic
 * default-header cards are folded into `resourceSummary`, and contribute 0 to `depletionExtra`.
 * So are the player's round resource tokens (`RES-BW-105`), one resource each.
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
  const revealedByPlanet = revealedSlotKinds(wire)

  // ── planets, orders, units, bases ────────────────────────────────────────────
  const unitsByGroup = new Map<string, UnitId[]>()
  // [Iter. 6, doc 08 §3] Populated below in the SAME per-planet loop that projects the bases —
  // see `ProjectionIndex.baseIdByUiBase`'s own doc comment.
  const baseIdByUiBase = new Map<string, BaseId>()
  const planets: PlanetState[] = []
  // [Iteration 7, Stream 0, doc 01 §4 Gap 2] `wire.player`'s own drawn-and-unplaced planets,
  // collected in the SAME loop below that already skips every held-in-hand planet for the map —
  // no second traversal (the `resourceCardIdByUiId` precedent). See `LocalPlayerState
  // .planetsInHand`'s own doc comment (`engine/types.ts`) for the full story.
  const planetsInHand: PlanetInHand[] = []

  for (const entry of state.planets) {
    const planet = entry.value
    if (planet.inPlayerHand != null) {
      // A held-in-hand planet is never a MAP planet (no layout position exists for it yet) — but
      // if it's MINE, the Setup staging area (doc 03) needs to render it, so it's recorded above
      // before the `continue`. An opponent's held planet is simply not mine — skip with no
      // further work, same as before this field existed.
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
    // [Iteration 12, R-C] `depletion` straight off the SAME `planetsById` map the resourceCards
    // loop (`projectLocalPlayer`) already reads for the OWNER-SCOPED `depletionState` — this read
    // is unscoped, a global board fact for every viewer, never guessed to `'NONE'` when the wire
    // array has no cell for this index (`?.[index]`, not `?? []` + index, so a short/absent array
    // yields `undefined`, not a false `'NONE'`).
    const areas: PlanetArea[] = Array.from({ length: manifest.areaCount }, (_, index) => ({
      id: `${uiId}-area-${index}`,
      index,
      capacity: catalogPlanet?.areas[index]?.unitLimit ?? DEFAULT_AREA_CAPACITY,
      // Catalog schemaVersion 65 gave areas a real `restriction` (`UNIT-BW-015`), so the engine
      // DOES have a per-area category restriction now — but only Brood War planets ever carry a
      // non-`ANY` one, and the scene has no ground/flying-only affordance yet. Projected as
      // `'all'` until it does. See docs/agents/tasks/iteration17/03-new-surfaces.md §8.
      unitCategory: 'all',
      depletion: planetsById.get(engineId)?.depletion?.[index],
    }))

    // Orders: redacted, bottom→top. A still-FACE-DOWN order's type is hidden from EVERYONE
    // including its owner — 'unknown', never inferred (doc 01 §1.3). A REVEALED order is
    // different: revealing is a PUBLIC act (Execution phase), so once the flow stack names an
    // order as revealed (`revealedSlotKinds` — `ExecutionFrame.revealed` /
    // `BuildFrame`/`MobilizeFrame.order`), its real type surfaces to every viewer here. This is
    // what lets `OrderSlots.tsx`'s reveal-flip animation ever fire — it triggers on a slot's
    // `kind` transitioning from `'unknown'` to a revealed kind across a re-seed.
    const orders = orderStacksByPlanet.get(engineId) ?? []
    const revealedSlots = revealedByPlanet.get(engineId)
    const orderSlots = orders.map((o, i) => ({
      id: `order-${uiId}-${i}`,
      ownerId: playerId(o.owner),
      kind: revealedSlots?.get(i) ?? ('unknown' as const),
    }))

    // Unit groups: group this planet's units by (areaIndex, owner, unit TYPE) so each
    // distinct unit type in an area/owner becomes its own group carrying the right
    // `unitDefId` -- otherwise every group would collapse onto the scene's race-fallback model
    // (see this file's header + `wireUnitTypeToDefId`'s doc comment). Members recorded in
    // ProjectionIndex.unitsByGroup in stable order (unit type then index). Owner comes from
    // `unitOwner` (above), not a bare `unit.controller`/`unit.id.owner` read, because the wire
    // shape is mid-transition — see that helper's doc comment.
    // A hero (`heroFrom` set) gets a group of its own — it must never merge with ordinary units of
    // its figure's type, or it could not be drawn on its hero token (ui-browser#101).
    // Likewise a mind-controlled unit (`mindControlledBy` set, Brood War `KEY-BW-260`): its group
    // carries the controller, so the marker beside it is drawn on exactly those units.
    const groups = new Map<
      string,
      {
        areaIndex: number
        owner: string
        type: string
        hero: boolean
        mindControlledBy: string | null
        members: UnitId[]
      }
    >()
    for (const ue of state.units) {
      const unit = ue.value
      // Brood War (Decision D11): a unit held off-board on a Leadership card has no planet or
      // area, so it belongs to no group here. The scene has no off-board holding area yet — see
      // the iteration-17 deferred list — and inventing a position for it would be worse than
      // leaving it out.
      const area = unitArea(unit)
      if (area?.planet !== engineId) continue
      const owner = unitOwner(unit)
      const hero = unit.heroFrom != null
      const mindControlledBy = unit.mindControlledBy ?? null
      const key = `${area.areaIndex} ${owner} ${unit.id.type}${hero ? ' hero' : ''}${mindControlledBy ? ` mc:${mindControlledBy}` : ''}`
      let g = groups.get(key)
      if (!g) {
        g = {
          areaIndex: area.areaIndex,
          owner,
          type: unit.id.type,
          hero,
          mindControlledBy,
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
          (a.mindControlledBy ?? '').localeCompare(b.mindControlledBy ?? ''),
      )
      .map((g) => {
        const members = [...g.members].sort((x, y) =>
          x.type < y.type ? -1 : x.type > y.type ? 1 : x.index - y.index,
        )
        const defId = wireUnitTypeToDefId(g.type)
        const id = `ug-${uiId}-a${g.areaIndex}-${g.owner}-${defId}${g.hero ? '-hero' : ''}${g.mindControlledBy ? `-mc-${g.mindControlledBy}` : ''}`
        unitsByGroup.set(id, members)
        return {
          id,
          ownerId: playerId(g.owner),
          count: members.length,
          areaIndex: g.areaIndex,
          unitDefId: unitDefId(defId),
          ...(g.hero ? { hero: true } : {}),
          ...(g.mindControlledBy ? { mindControlledBy: playerId(g.mindControlledBy) } : {}),
        }
      })

    // [sc-boardgame/ui-browser#32] EVERY base on this planet, not `.find(...)`'s first one. A
    // planet holds one base per AREA, so two players contesting one planet each have their own —
    // the reported case had player1 on Antiga Prime area 1 and player2 on area 2, and only the
    // first of the two ever reached the map. `areaIndex` comes straight off the wire `BaseEntity`
    // (sc-console core/model/view.ts: `{ id, planet, areaIndex }`) — real per-area placement, not
    // derived/guessed here.
    //
    // The reverse lookup ([Iter. 6, doc 08 §3], re-keyed for #32) is populated in the SAME pass —
    // no new traversal. Keyed per BASE now rather than per planet, which is what lets a click on
    // one of two bases resolve the one actually clicked. First writer wins for a (planet, area)
    // pair: the engine places at most one base per area, so a collision would be a wire
    // contradiction, and silently preferring the later entry would make WHICH base a click
    // destroys depend on list order.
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
      areaCount: manifest.areaCount,
      areas,
      // Undefined for all but Moria — its ULRD connectors cannot select the moon model.
      modelUrl: manifest.modelUrl,
      // [Live-testing bug fix] zAxisStubs is deliberately projected empty: the z-axis half-disc
      // render path (`<ZAxisMarker>`) was removed entirely (it rendered on every printed
      // connector with no route yet, which during live Setup is every still-open connector —
      // semantically wrong). `deriveGalaxyLayout` still computes the real stub set internally
      // (kept for diagnostics / a future real z-axis design), but nothing downstream should
      // render from it, so the field that would drive rendering is honestly emptied here rather
      // than plumbing a value nothing consumes. See docs/design/ui-design/10-known-limitations.md.
      zAxisStubs: [],
      // Real z-axis route markers (distinct from the deprecated zAxisStubs above) — one entry
      // per z-axis connector this planet actually carries, each with the color shared by both
      // ends of its route (zAxisColors.ts).
      zAxisRouteMarkers: zAxisMarkersByUiPlanet.get(uiId) ?? [],
      // conquestMarker: deliberately absent (deprecated field, doc 01 §1.3).
    })
  }

  // ── route markers from transports (NOT draggable in live mode — Stream C gates that) ─────
  const routeMarkers: RouteMarkerState[] = []
  // [Iter. 6, doc 08 §3] ui route-marker id → the wire `TransportId` it was projected from,
  // populated in this SAME loop — see `ProjectionIndex.transportIdByUiMarker`'s own doc comment.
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
    // A transport on a z-axis route stands on its major end (`MOB-BG-110`), but is ALSO drawn on
    // the minor end, so it reads from both planets (the maintainer's call on #29). The twin is the
    // same wire transport, so it vanishes with it and a drag of either names the same transport.
    const minor = minorEndSnapByRouteId.get(t.route)
    if (minor) {
      const twinId = `${uiMarkerId}-minor`
      routeMarkers.push({ id: twinId, routeId: minor, heroArt })
      transportIdByUiMarker.set(twinId, t.id)
    }
  }

  // ── in-play event cards, PER PLAYER (Iteration 12, M5, R-A, doc
  // `.../iteration12/03-new-surfaces.md` §1.2) — one pass over `state.eventCards`, accumulated into
  // a `Map<PlayerId, CardId[]>` BEFORE the `players` loop below, so that loop does a plain lookup
  // rather than a second traversal per player — the same "populate the reverse lookup in the same
  // push" discipline `resourceCardIdByUiId` follows, one level up (built once, read many).
  //
  // An ALLOWLIST, deliberately, and it is the WHOLE safety argument (`PlayerSummary
  // .eventCardsInPlay`'s own doc comment): `loc['@kind'] === 'InPlayArea'`, nothing else.
  // `InPlayArea` is PUBLIC — `PlayerView.withoutHiddenEventCards` never hides it, for any viewer —
  // so, unlike `projectLocalPlayer`'s OWN `eventCardsInPlay` a few hundred lines below (which
  // filters to `wire.player` alone, for the bottom-bar strip), this one is safe to populate for
  // EVERY seat. It is NOT safe to relax the `@kind` check by one character: `Revealed(p)`/
  // `DrawnForImmediateExecution(p)` are hidden from non-owners and `DrawnUnread(p)` is hidden from
  // EVERYONE including its owner, and all three carry the identical `player` field `InPlayArea`
  // does — the six-location redaction fixture in `projectView.test.ts` is built to catch exactly
  // that one-character mistake.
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
  // [Iteration 16, player cards] The four per-player lookups the redesigned card needs, all built
  // ONCE here rather than per player inside the map below — see each helper's own doc comment (and
  // `PlayerSummary`'s) for why every one of these is public for every seat.
  const ordersRemainingByPlayer = planningOrdersRemaining(wire)
  const inPlayByPlayer = projectPlayersInPlay(wire)
  const resourcesByPlayer = projectPlayerResources(wire, catalog, playersById, planetsById)
  // ⚠ BOTH count sidecars below deliberately OMIT THE VIEWER, because the engine reasons "he can
  // already see this himself" — and both would therefore report 0 for the viewer's OWN card if read
  // naively. Verified against the engine source, not assumed:
  //   `PlayerView.handSizes` (`rulesEngine` `engine/view/PlayerView.java:269`) — *"Hand sizes for
  //   all players except `viewer` (whose hand is already visible in full)"*: an explicit
  //   `if (!player.id().equals(viewer))`. The viewer's own `Player.hand` is un-redacted, so its
  //   `.length` is the answer for him and only for him (a non-owner's `hand` is `[]`, which is why
  //   the fallback below can be unconditional and still never fabricate an opponent's count).
  //   `PlayerView.drawnEventCardCounts` (same file, :296) counts `DrawnUnread` for EVERYONE but
  //   skips the viewer's own `Revealed`/`DrawnForImmediateExecution` — exactly the two locations
  //   `projectLocalPlayer` surfaces to him as real cards (`eventCardsInHand`,
  //   `pendingEventCardResolution`). Adding those back is what makes the viewer's card mean the
  //   same thing an opponent's does; without it, holding two revealed event cards reads as "0".
  const handSizes = new Map((wire.handSizes ?? []).map((e) => [e.key, e.value]))
  const drawnEventCardCounts = new Map(
    (wire.drawnEventCardCounts ?? []).map((e) => [e.key, e.value]),
  )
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
  const players: PlayerSummary[] = state.flow.turnOrder.map((pid, i) => {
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
      colorIndex: i, // turn-order position, stable across seats (doc 01 §1.4)
      conquestPoints: p?.conquestPoints ?? 0,
      isActive: pid === activeId,
      heroArt: faction ? (HERO_ART_BY_FACTION[faction] ?? '') : '',
      eventCardsInPlay: eventCardsInPlayByPlayer.get(pid) ?? [],
      // [Iteration 16, player cards] Absent from the map ⇒ a real 0 here, not `undefined`: this
      // producer always populates the field (that is the contract `PlayerSummary` states), and 0 IS
      // the truthful value for "no PlanningFrame open" / "nothing placed on this type" / "no cards".
      ordersRemaining: ordersRemainingByPlayer.get(pid) ?? 0,
      workersAvailable: p?.workerPool.available ?? 0,
      workersUnavailable: p?.workerPool.unavailable ?? 0,
      resources: resourcesByPlayer.get(pid) ?? {
        crystal: { available: 0, depletionExtra: 0 },
        gas: { available: 0, depletionExtra: 0 },
      },
      combatCardsInHand: handSizes.get(pid) ?? p?.hand.length ?? 0,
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
  // [Iteration 7, Stream 0, doc 01 §4 Gap 2] `planetsInHand` was collected in the planets loop
  // ABOVE (which has `wire.player` directly), not inside `projectLocalPlayer` — merged in here
  // rather than threading it through that helper's own parameter list for one field.
  const localPlayer: LocalPlayerState = { ...localPlayerBase, planetsInHand }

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
    // [Iter. 9, doc 01 §A.9] `null` — no battle on top — becomes an absent field rather than an
    // empty map, so "is there a battle" is one `?` at every read site instead of a size check.
    battle: projectBattleIndex(wire) ?? undefined,
  }

  return { view, index }
}

/**
 * ui-browser#139: the stage whose Leadership card the viewer still owes. The deck turning to a new
 * stage mid-round does not open the choice; Regrouping step 5 does (`REGR-BW-107`, `LEAD-BW-020`),
 * so between the two the top bar says the choice is coming instead of leaving the player to wonder
 * why nothing was offered. Stage I is chosen at Setup, so it is never owed here.
 */
export function leadershipChoiceDue(wire: WirePlayerView): Stage | null {
  const stage = wire.eventDeckTopStage
  const ruleset = wire.state.ruleset
  if (!stage || stage === 'I' || !ruleset?.broodWar) return null
  if ((ruleset.variants ?? []).includes('NO_LEADERSHIP_CARDS')) return null
  const me = wire.state.players.find((e) => e.key === wire.player)?.value
  if (!me || me.eliminated) return null
  return (me.chosenLeadershipCards ?? []).some((card) => card.stage === stage) ? null : stage
}

/** `wire.player`'s two synthetic default-header ui ids → the `PermanentResourceId` they were
 *  projected from — Iteration 4, doc 03 §7's reverse lookup, default-header half. Constructed
 *  from the catalog's `permanentResources` list directly (not from `workerPool.working`, which
 *  may have NO entry at all for a type nobody has staged/worked yet) so the mapping exists
 *  unconditionally, the same way the default header ui cards themselves always render. Assumes
 *  (verified against the fixture + `permanentCapacity`'s own comment) at most one permanent
 *  resource entry per type — the first match wins, mirroring `permanentCapacity`'s own summation
 *  order. */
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

/** Project the bottom-bar local-player state (doc 01 §1.5) for `wire.player`, plus (Iteration 4,
 *  doc 03 §7) the `resourceCardIdByUiId` reverse lookup built alongside the SAME `resourceCards`
 *  push loops — no separate traversal. */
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
  // empties `Player.combatCardDrawPile` in every view, even for the pile's own owner (a face-down
  // pile's contents stay hidden). The real remaining count lives on the sibling opaque-count field
  // `PlayerView.combatCardDrawPileSizes`, keyed by player id, the same "count, not identity" shape
  // `handSizes` already uses (see `sc-console` `PlayerView`, mirroring engine
  // `engine/view/PlayerView.java`'s `combatCardDrawPileSizes`).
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
      value: def?.capacity ?? 0, // `value` = the card's resource capacity (doc 01 §1.5)
      // Bug C (live-testing fix): the hand-verified per-(planet, area) manifest, honoring the
      // depleted flag (a depleted card's OWN `_depleted` art variant, never the normal one) —
      // falls back to the type blank for any (planet, area) outside the 38 verified real cards
      // (was 26 — the twelve Brood War cards were added 2026-08-23, which is what stopped Moria &
      // co. rendering generic blanks; a future planet the manifest hasn't covered yet still lands
      // here, and Erebus Station never will: it has no resource areas at all).
      art: resourceCardArt(uiPlanet, areaId.areaIndex, isDepleted) ?? RESOURCE_BLANK_ART[type],
      depleted: isDepleted,
      // (sc-boardgame/ui-browser#9) The fine-grained sibling of `depleted` above — same `cell`
      // read, just not collapsed to a boolean, so a partial deplete can be told apart from a full
      // one (see `ResourceDepletionState`'s doc comment, engine/types.ts). `undefined` only when
      // the planet's depletion array didn't have an entry for this area at all.
      depletionState: cell,
      workersPlaced: areaWorkers.get(`${areaId.planet}|${areaId.areaIndex}`) ?? 0,
    })
    // [Iteration 4, doc 03 §7] `rc.id` IS the wire `AreaResourceCardId` this card came from —
    // the reverse lookup, populated in the SAME push, zero new traversal.
    resourceCardIdByUiId.set(`res-${uiPlanet}-${n}`, rc.id)
  }

  // ── the two synthetic default-crystal/default-gas header cards (ResourceModal contract) ──
  // Backed by an ordinary ResourceCardState so `gameStore.placeWorkerOnResource` works on them
  // unchanged: `isDefault: true`, `planetId('')` sentinel, workers from the PERMANENT resource
  // entries of workerPool.working. `value` (cosmetic — the modal renders the header art, not
  // this) is the total permanent-resource capacity of the type.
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
  // [Iteration 4, doc 03 §7] The default headers' reverse lookup — populated in this SAME push,
  // from the catalog directly (see `permanentResourceIdFor`'s header comment for why not from
  // `workerPool.working`). Skipped (not set) if the catalog carries no matching permanent
  // resource at all — `stagedToPaymentWire` drops entries with no index match rather than
  // emitting a broken payment.
  const crystalPermId = permanentResourceIdFor(catalog, 'crystal', wire.player)
  if (crystalPermId) resourceCardIdByUiId.set('default-crystal', crystalPermId)
  const gasPermId = permanentResourceIdFor(catalog, 'gas', wire.player)
  if (gasPermId) resourceCardIdByUiId.set('default-gas', gasPermId)

  // ── Leadership-granted permanent resource fields (Endless Hunger, Orbital Platform) ──
  // One card per granted resource, drawn with the number-free default field art (the field's own
  // value is lettered over it by the resource overview) under its column. Permanent
  // like the headers (`isDefault`: never force mined, never grouped into a planet row), and paid
  // with its own `PermanentResourceId` index so the engine charges the right field.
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

  // ── resourceSummary: COMPUTED here (doc 01 §1.5). This deliberately deviates from the
  // "the UI never computes aggregates" rule (engine/types.ts ResourceSummary): the wire view has
  // no server-side summary yet, so the projection is the single client-side stand-in for it. The
  // spirit holds — the render tree still gets a server-shaped aggregate from ONE seam. Sums the
  // final resourceCards (real + default) per type. Marked, visible, and tested.
  const resourceSummary = { crystal: { value: 0, workers: 0 }, gas: { value: 0, workers: 0 } }
  for (const c of resourceCards) {
    resourceSummary[c.type].value += c.value
    resourceSummary[c.type].workers += c.workersPlaced
  }

  // ── building levels: the player's own REAL per-track level, straight off the wire
  // `Player.buildingLevels` (never redacted for your own player — api-reference.md §7/§8.3). A
  // track absent here means level 0 (not built yet); this is the one authority
  // `availableBuildTracks` (`src/hud/build/buildAvailability.ts`) filters `Catalog.buildTracks`
  // against — fixes a live defect where the build modal showed every unit on every track as
  // though it were built to its max level, because this per-player data was never projected.
  const buildingLevels: BuildingLevels = {}
  for (const entry of me?.buildingLevels ?? []) {
    buildingLevels[entry.key] = entry.value
  }

  // ── technology-unlocked units (Iteration 6, Stream U2, doc 13 §4 / doc 12 §3.3): Zerg Guardian
  // and Protoss Archon have NO unlocking building at all (`BLG-BG-070`/`080`) — the engine's own
  // `ConstructionQuery.unitTypeUnlocked` falls through to a second, independent check
  // (`technologyUnlockFor`) over the player's OWN `playAreaTechnologies` (already public — never
  // redacted, api-reference.md §7/§8.3) for exactly these two. Mirrors that same scan client-side:
  // for each technology card the player owns, `catalog.technologyOutcome` resolves its `outcome`;
  // when it is a `'PermanentPlayAreaEffect'` carrying a present `unlock` (a `TechRequiredUnitUnlock`
  // — `null` means "no tech-required unlock", not every `PermanentPlayAreaEffect` has one), that
  // unlock's `.unit` is a wire unit id this player may build regardless of building level. A plain
  // deduplicated SET of unlocked unit ids — never a boolean/comparison; the actual `unlocked`
  // verdict (this OR the building-level check) stays `availableBuildTracks`
  // (`src/hud/build/buildAvailability.ts`)'s job, not the projection's (doc 12 §3.3).
  const technologyUnlockedUnitsSet = new Set<string>()
  for (const techCardId of me?.playAreaTechnologies ?? []) {
    const outcome = catalog.technologyOutcome(techCardId)
    if (outcome?.kind === 'PermanentPlayAreaEffect' && outcome.unlock) {
      technologyUnlockedUnitsSet.add(outcome.unlock.unit)
    }
  }
  const technologyUnlockedUnits = Array.from(technologyUnlockedUnitsSet, unitDefId)

  // ── module slots: one filled/empty indicator per module track (doc 01 §1.5). `moduleSlots`
  // itself stays a boolean UI placeholder grid on purpose (it predates any per-type max and no
  // consumer needs more than filled/empty from it yet — see `ModuleSlots.tsx`'s own
  // `[PLACEHOLDER]` marker). The comment that used to justify the boolean collapse here —
  // "the wire view / catalog carry no true per-track slot capacity" — is FALSE as of Iteration 6
  // Stream U2 (doc 13 §4): `Player.moduleCounts` carries the real per-type count, and
  // `ModuleDef.componentCount`/`Catalog.moduleSpaceLimit` now project the true maximums (see
  // `projectCatalog.ts`'s `projectModuleComponentCounts`/`projectModuleSpaceLimit`). The real count
  // is projected below, as `moduleCounts` — a NEW sibling field, not folded into `moduleSlots`, so
  // `moduleSlots`'s own pinned exact-shape test stays byte-identical.
  const moduleCountByType = new Map((me?.moduleCounts ?? []).map((e) => [e.key, e.value]))
  const moduleSlots = MODULE_TYPES.map((t) => ({
    id: `module-${t.toLowerCase()}`,
    filled: (moduleCountByType.get(t) ?? 0) > 0,
  }))
  // ── moduleCounts: the REAL per-type counts `moduleSlots` above collapses away, off the wire
  // `Player.moduleCounts` verbatim (doc 13 §4). Keyed by the bare module-type string — the SAME key
  // `ModuleCatalogEntry.type`/`moduleCatalogKey` use. Doc 12 §5.2's `<inPlay>` annotation sums this
  // (Σ moduleCounts) in the projection layer of a LATER milestone, beside `resourceSummary` — never
  // here, and never in a component.
  const moduleCounts: Record<string, number> = {}
  for (const t of MODULE_TYPES) moduleCounts[t] = moduleCountByType.get(t) ?? 0

  // ── buildable units: my race's units, in catalog order (true buildability is Stream C's
  // legality overlay, not projection data — doc 01 §1.5).
  const myRace = me ? FACTION_RACE[me.faction] : undefined
  const buildableUnits = (catalog.raw.units ?? [])
    .filter((u) => u.race === myRace)
    .map((u) => unitDefId(u.id))

  // ── event cards in play: location InPlayArea(me) ONLY, namespaced ids. (Own Revealed cards
  // surface through `eventCardsInHand` below, iteration 11 — not this strip.)
  //
  // An ALLOWLIST, deliberately, so a new `EventCardLocation` is excluded until someone decides
  // otherwise rather than leaking in. `DrawnForImmediateExecution` (rulesEngine cf028d6 —
  // Accelerated Progress's drawn-but-not-yet-resolved card) is the first such addition and stays
  // out on purpose: it is not IN PLAY, it is mid-resolution, and the only thing that can be done
  // with it is `pendingEventCardResolution`/`ResolveDrawnEventCard` below — the same reason
  // `Revealed` is out.
  //
  // [Iteration 12, M6, R-B, H8] `InCommonPlayArea` used to be allowed in here too (merged
  // alongside the viewer's own `InPlayArea` cards, nothing to tell them apart). REMOVED, on
  // purpose, in the SAME commit that adds `eventCardsInCommonPlay` below — leaving it in both
  // would draw every common card twice (the bottom-bar strip AND the new top-left corner). See
  // `LocalPlayerState.eventCardsInPlay`'s own doc comment.
  const eventCardsInPlay = state.eventCards
    .map((e) => e.value)
    .filter((c) => c.location['@kind'] === 'InPlayArea' && c.location.player === wire.player)
    .map((c) => cardId(uiEventCardId(c.id)))

  // ── event cards in the common play area: location InCommonPlayArea, namespaced ids.
  // [Iteration 12, M6, R-B] `InCommonPlayArea` is ownerless and PUBLIC to every viewer — no
  // `loc.player` check exists for this `@kind` and none is needed, unlike `eventCardsInPlay`
  // above. Split out of that field's allowlist in this same commit (H8) so each card renders in
  // exactly one place: `hud/event/CommonPlayArea.tsx`, top-left, display only.
  const eventCardsInCommonPlay = state.eventCards
    .map((e) => e.value)
    .filter((c) => c.location['@kind'] === 'InCommonPlayArea')
    .map((c) => cardId(uiEventCardId(c.id)))

  // ── event cards in hand: location Revealed(me) only, namespaced ids. [Iteration 11]
  //
  // DISPLAY ONLY (`LocalPlayerState.eventCardsInHand`'s own doc comment): this says what art is
  // on the tray, never whether a card may be played — `liveStore.legal` decides that. Keyed on
  // `location.player === wire.player` the SAME way `eventCardsInPlay` above is, but note the kind
  // check is load-bearing: without it, `DrawnUnread(me)` (never named for anyone, not even its own
  // owner — engine-redacted) would leak in, since it too carries `player === wire.player`.
  const eventCardsInHand = state.eventCards
    .map((e) => e.value)
    .filter((c) => c.location['@kind'] === 'Revealed' && c.location.player === wire.player)
    .map((c) => cardId(uiEventCardId(c.id)))

  // ── pending event card resolution: the single card at DrawnForImmediateExecution(me), if any.
  // [Iteration 11] Same DISPLAY ONLY contract as `eventCardsInHand` above — its presence is not
  // the legality signal, a legal `ResolveDrawnEventCard` is (M4).
  const pendingEventCardResolutionCard = state.eventCards
    .map((e) => e.value)
    .find(
      (c) =>
        c.location['@kind'] === 'DrawnForImmediateExecution' && c.location.player === wire.player,
    )
  const pendingEventCardResolution = pendingEventCardResolutionCard
    ? cardId(uiEventCardId(pendingEventCardResolutionCard.id))
    : undefined

  // ── play-area technologies (Iteration 6, Stream H3, doc 10 §9): the wire `Player.
  // playAreaTechnologies` mapped straight through — verbatim order, no dedup, no filtering. This
  // projection NEVER reads `catalog.technologyOutcome` to decide whether an id belongs here; the
  // sibling `technologyUnlockedUnitsSet` derivation above also reads `playAreaTechnologies`, but
  // for a different question entirely (which UNITS are buildable), not placement. Card ids here
  // share the ordinary `catalog.cards` id space (§9.2 item 3) — no offset, unlike the separate
  // event-card namespace `uiEventCardId` exists for.
  const playAreaTechnologies = (me?.playAreaTechnologies ?? []).map((c) => cardId(c))

  // ── technologyDeck (Iteration 6, Stream J6, doc 13 §2): the player's OWN real technology deck,
  // mapped straight through — verbatim order, no dedup, same shape as `playAreaTechnologies` above.
  // Today's wire still redacts `Player.technologyDeck` to `[]` for every viewer including its own
  // owner (`server/.engine-ref` predates the merged un-redaction PR — see `LocalPlayerState.
  // technologyDeck`'s own doc comment for the exact commits), so this is `[]` on every real
  // connection right now; `hud/build/technologyInventory.ts` is the one place that degrades for it.
  const technologyDeck = (me?.technologyDeck ?? []).map((c) => cardId(c))

  // ── unitCounts (Iteration 6, Stream J4, doc 12 §5.2 / doc 13 §1): per-unit-type IN-PLAY counts
  // — how many of each unit type this player currently has on the board, counted directly off the
  // full `state.units` list (not the per-planet grouping above, which only needs a per-planet
  // subset) and keyed by the RAW wire `UnitDefId` (`unit.id.type`, e.g. 'terran_marine') — the
  // SAME id space `Catalog.unitComponentCounts` uses, NOT the stripped model-registry id the
  // `unitGroups` loop above computes via `wireUnitTypeToDefId` for a completely different purpose
  // (selecting a 3D model). Ownership goes through `unitOwner` (this file's transitional dual-shape
  // helper, doc 13 §1) — the SAME helper the unit-group loop above already uses — so counting
  // survives the `UnitId.owner` mirror-fix re-pin with no second owner comparison anywhere.
  const unitCounts: Record<UnitDefId, number> = {}
  for (const ue of state.units) {
    const unit = ue.value
    if (unitOwner(unit) !== wire.player) continue
    const id = unitDefId(unit.id.type)
    unitCounts[id] = (unitCounts[id] ?? 0) + 1
  }

  // ── raceBuildCounts (doc 12 §5.2's third table row): worker/transport/base IN-PLAY counts, the
  // counterpart to `Catalog.raceBuildComponentCounts`'s maximums (doc 13 §4). `worker` is the FULL
  // pool (available + unavailable + every worker placed on a resource in `working` — the same total
  // the engine's `ComponentLimitQuery.workersInPlay` checks `WorkerComponentLimitExceeded` against;
  // leaving `working` out under-counted mid-Build, after paying, as if more workers could be built);
  // `transport`/`base` are counted by real wire ownership. Neither `TransportId` nor `BaseId` has
  // the `UnitId` mirror gap (doc 13 §1) — both ALREADY carry a real `owner` on today's wire — so
  // no `unitOwner`-style transitional helper is needed for either.
  const raceBuildCounts = {
    worker:
      (me?.workerPool.available ?? 0) +
      (me?.workerPool.unavailable ?? 0) +
      (me?.workerPool.working ?? []).reduce((sum, entry) => sum + entry.value, 0),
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
    // discardTopId: the discard is PUBLIC/face-up (a combat discard is not secret, unlike a
    // hand or draw pile), so the product wants a real card shown, not an empty-slot placeholder.
    // The wire discard is an unordered set (no semantically-ordered "top card"), so this is a
    // representative face-up card for display purposes only — deterministically the LAST element
    // of `me.discardPile` — not a claim about which card was discarded most recently. `undefined`
    // only when the discard is genuinely empty, so a truly empty pile still shows the empty slot.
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
 * Every permanent resource `player` owns: the catalog's base pair (`CORE-BG-150`, indices 0 and 1)
 * followed by whatever their own chosen Leadership cards grant (Endless Hunger, Orbital Platform),
 * numbered on from there. Mirrors the engine's `LeadershipChoiceQuery.grantedPermanentResources`,
 * which walks `chosenLeadershipCards` and reads only each card's FIRST effect, so the indices this
 * returns are the ones `ResourcePaymentQuery` accepts in a payment. No grants for a base-game player
 * or for a card the catalog doesn't know.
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
