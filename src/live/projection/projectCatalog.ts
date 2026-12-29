/**
 * Project the wire catalog (`sc-console/core` `CatalogIndex`, backed by the engine's own
 * `CatalogExporter` JSON) into the hand-authored UI `Catalog` shape that `gameStore.seed` takes
 * — hookup Phase 3, Stream A, doc 01 §1.6.
 */
import { FACTION_RACE } from 'sc-console/core'
import type {
  CatalogIndex,
  Faction,
  LeadershipCardDefJson,
  Race as WireRace,
} from 'sc-console/core'
import {
  leadershipCardArt,
  leadershipCardBackPath,
  LEADERSHIP_STAGE_DIR,
} from './leadershipCardArtManifest'
import { cardId, moduleCatalogKey, planetId, unitDefId } from '../../engine/types'
import type {
  BuildableUnitDef,
  BuildingCatalogEntry,
  BuildingTrack,
  CardDef,
  CardId,
  Catalog,
  Faction as UiFaction,
  FactionStartingForces,
  LeadershipCardInfo,
  ModuleCatalogEntry,
  PlanetMeta,
  Race,
  RaceBuildComponentCounts,
  RaceBuildCosts,
  ResourceCost,
  Stage,
  UnitDef,
  UnitDefId,
  UnitType,
} from '../../engine/types'
import { engineToUiPlanetId } from './planetIdMap'
import { combatCardArt, isCombatCardLeader } from './cardArtManifest'
import type { CombatCardLeader } from './cardArtManifest'
import { eventCardArt } from './eventCardArtManifest'
import { assignTechnologyArtVariants } from './technologyArtManifest'
import type { TechnologyCopy } from './technologyArtManifest'

/**
 * Wire `EventCardId`s and combat/tech `CardId`s are SEPARATE integer namespaces on the wire (a
 * neutral shared event deck vs. per-player combat/tech cards), but the UI `Catalog.cards` is ONE
 * map keyed by a bare number. Namespace every event card through this single documented mapping
 * so the two never collide in that map.
 */
export const EVENT_CARD_ID_OFFSET = 1_000_000
export function uiEventCardId(wireEventCardId: number): number {
  return EVENT_CARD_ID_OFFSET + wireEventCardId
}

/**
 * The exact inverse of {@link uiEventCardId} — `undefined` for a ui `CardId` that is not in the
 * event-card namespace at all (a combat or technology card), so a caller can never mistake one
 * for the other.
 */
export function wireEventCardId(uiCardId: number): number | undefined {
  return uiCardId >= EVENT_CARD_ID_OFFSET ? uiCardId - EVENT_CARD_ID_OFFSET : undefined
}

/**
 * The ui `CardId` namespace for Brood War Leadership cards — a third, disjoint range beside the
 * raw combat/technology ids (small ints) and `EVENT_CARD_ID_OFFSET`'s event range, so
 * `Catalog.cards` can hold all three families in one map for the shared `<Card>` component.
 */
export const LEADERSHIP_CARD_ID_OFFSET = 2_000_000
const STAGE_ORDINAL: Record<Stage, number> = { I: 0, II: 1, III: 2 }
export function uiLeadershipCardId(faction: Faction, stage: Stage, index: number): number {
  return (
    LEADERSHIP_CARD_ID_OFFSET +
    WIRE_FACTIONS.indexOf(faction) * 100 +
    STAGE_ORDINAL[stage] * 10 +
    index
  )
}

// Static asset paths — identical to the mock catalog fixture (src/engine/fixtures/catalog.ts).
const CARD_BACK_ART = '/assets/cards/back/genericcardbg.jpg'
const RESOURCE_HEADERS = {
  crystal: '/assets/resources/header-crystal.png',
  gas: '/assets/resources/header-gas.png',
} as const

/** `Faction` -> combat-card-art leader slug (mirrors `HERO_ART_BY_FACTION` in `projectView.ts` /
 *  `orderMarkerAssets.ts`'s per-leader keying — the one base-game leader roster, re-derived here
 *  rather than imported so `cardArtManifest.ts` stays free of the wire `Faction` type). */
const FACTION_TO_COMBAT_CARD_LEADER: Record<Faction, CombatCardLeader> = {
  MENGSK: 'arcturusmengsk',
  RAYNOR: 'jimraynor',
  ALDARIS: 'aldaris',
  TASSADAR: 'tassadar',
  KERRIGAN: 'queenofblades',
  OVERMIND: 'theovermind',
}

/**
 * Every real combat `CardId` -> its resolved art path, keyed off `catalog.raw.factionCardPool`
 * (each faction's own card-id list — `CatalogFixtures.factionDecks`'s combat cards come first,
 * followed by that faction's technology cards).
 */
function combatCardArtById(catalog: CatalogIndex): ReadonlyMap<number, string> {
  const byId = new Map<number, string>()
  for (const entry of catalog.raw.factionCardPool ?? []) {
    const leaderSlug = FACTION_TO_COMBAT_CARD_LEADER[entry.id]
    if (!leaderSlug || !isCombatCardLeader(leaderSlug)) continue
    for (const id of entry.value) {
      const def = catalog.card(id)
      if (!def) continue
      // Brood War reprinted 13 of the 18 designs per race WITHOUT renaming them, so the printed
      // name alone names two different cards; `availability` is what separates them.
      const art = combatCardArt(leaderSlug, def.printedName, def.availability)
      if (art) byId.set(id, art)
    }
  }
  return byId
}

/**
 * A technology card's own printed MAJOR combat values, when it has any — i.e. when its
 * `TechnologyOutcome` is `JoinsCombatDeckAsStandard` (`RCH-BG-060`/`070`: a card that joins the
 * Combat deck IS a Combat card once there, so it carries that card's printed face directly).
 */
function technologyPrintedMajor(
  outcome: { kind: string; [field: string]: unknown } | undefined,
): { attack: number; health: number } | undefined {
  if (!outcome || outcome.kind !== 'JoinsCombatDeckAsStandard') return undefined
  const attack = outcome.majorAttack
  const health = outcome.majorHealth
  if (typeof attack !== 'number' || typeof health !== 'number') return undefined
  return { attack, health }
}

/**
 * Every real Technology `CardId` -> its resolved art path. The sibling of `combatCardArtById`
 * above: same `catalog.raw.factionCardPool` walk (a faction's pool carries its combat cards
 * FIRST, then that faction's technology cards), same leader resolution, same "degrade to no
 * entry rather than guess" shape.
 */
function technologyCardArtById(catalog: CatalogIndex): ReadonlyMap<number, string> {
  const byId = new Map<number, string>()
  for (const entry of catalog.raw.factionCardPool ?? []) {
    const leaderSlug = FACTION_TO_COMBAT_CARD_LEADER[entry.id]
    if (!leaderSlug || !isCombatCardLeader(leaderSlug)) continue

    // Group this faction's technology cards by printed name, preserving catalog order within a
    // group — the copy order `assignTechnologyArtVariants` assigns against.
    const groups = new Map<string, { id: number; copy: TechnologyCopy }[]>()
    for (const id of entry.value) {
      const def = catalog.card(id)
      if (def?.kind !== 'TechnologyCard') continue
      const group = groups.get(def.printedName) ?? []
      // `availability` rides along so the resolver can tell a BASE_ONLY copy from the Brood War
      // reprint sharing its printed name — both are in this group.
      group.push({
        id,
        copy: { major: technologyPrintedMajor(def.outcome), availability: def.availability },
      })
      groups.set(def.printedName, group)
    }

    for (const [printedName, copies] of groups) {
      const paths = assignTechnologyArtVariants(
        leaderSlug,
        printedName,
        copies.map((c) => c.copy),
      )
      paths.forEach((path, i) => {
        if (path) byId.set(copies[i].id, path)
      })
    }
  }
  return byId
}

/**
 * `techName` → the `CardId` of that design's LOWEST-id copy in the catalog.
 *
 * **What this is for, and what it must never be used for.**
 */
function technologyCardIdsByTechName(catalog: CatalogIndex): Record<string, CardId> {
  const byName: Record<string, CardId> = {}
  for (const c of catalog.raw.cards ?? []) {
    if (c.kind !== 'TechnologyCard') continue
    const existing = byName[c.techName]
    if (existing === undefined || c.id < existing) byName[c.techName] = cardId(c.id)
  }
  return byName
}

/** every faction's own TECHNOLOGY-card roster, `Faction` -> `CardId[]`. */
function factionTechnologyCardIds(catalog: CatalogIndex): Partial<Record<string, CardId[]>> {
  const byFaction: Partial<Record<string, CardId[]>> = {}
  for (const entry of catalog.raw.factionCardPool ?? []) {
    const ids: CardId[] = []
    for (const id of entry.value) {
      const def = catalog.card(id)
      if (def?.kind === 'TechnologyCard') ids.push(cardId(id))
    }
    byFaction[entry.id] = ids
  }
  return byFaction
}

/**
 * The three playable races, wire-side, in a stable iteration order — used to build every
 * `Record<Race,...>` below so all three keys are always present (never a partial record).
 */
const WIRE_RACES: WireRace[] = ['TERRAN', 'PROTOSS', 'ZERG']

/** Every wire `Faction`, in a stable order. */
const WIRE_FACTIONS: Faction[] = ['RAYNOR', 'MENGSK', 'KERRIGAN', 'OVERMIND', 'ALDARIS', 'TASSADAR']

/** Wire `Race` ('TERRAN'/'PROTOSS'/'ZERG') -> UI `Race` ('terran'/'protoss'/'zerg'). */
export function wireRaceToUiRace(race: WireRace): Race {
  return WIRE_RACE_TO_UI[race]
}

const WIRE_RACE_TO_UI: Record<WireRace, Race> = {
  TERRAN: 'terran',
  PROTOSS: 'protoss',
  ZERG: 'zerg',
}

/**
 * The reverse of `WIRE_RACE_TO_UI` — UI `Race` -> wire `Race`. Exported (unlike its sibling)
 * because a caller outside this file needs it: `live/liveGestures.ts`'s
 * `submitPurchaseBuildingOrModulePlacement` converts a `PlacementDrag`'s UI-side
 * `moduleDefId.race` back to the wire shape `matchPurchaseBuildingOrModule` structurally
 * compares against.
 */
export function uiRaceToWireRace(race: Race): WireRace {
  return race === 'terran' ? 'TERRAN' : race === 'protoss' ? 'PROTOSS' : 'ZERG'
}

const ZERO_COST: ResourceCost = { crystal: 0, gas: 0 }

/** Wire `{mineral, gas}` -> UI `{crystal, gas}`. Missing/undefined degrades to `{0, 0}` rather
 *  than throwing, per this file's "never throw" convention. */
function toResourceCost(cost: { mineral: number; gas: number } | undefined): ResourceCost {
  if (!cost) return ZERO_COST
  return { crystal: cost.mineral, gas: cost.gas }
}

/**
 * Whether a catalog component belongs to the ruleset this game is being played under (catalog
 * schemaVersion 65's `availability`).
 */
function availableUnder(availability: string | undefined, broodWar: boolean): boolean {
  return (availability ?? 'BOTH') !== (broodWar ? 'BASE_ONLY' : 'BROOD_WAR_ONLY')
}

/**
 * Build the build-modal's per-race `BuildingTrack[]` LIVE from `catalog.raw.buildings`: group by
 * race, then by track (`FIRST`/`SECOND`/`THIRD`), ordered by building `level` (`BLG-BG-050`'s "a
 * higher-level building's own unlock stacks with the lower level's" — the whole reason a track
 * lists more than one unit).
 */
function projectBuildTracks(
  catalog: CatalogIndex,
  broodWar: boolean,
): Record<Race, BuildingTrack[]> {
  const buildingsByRace = new Map<WireRace, CatalogIndex['raw']['buildings']>()
  for (const b of catalog.raw.buildings ?? []) {
    const list = buildingsByRace.get(b.race)
    if (list) list.push(b)
    else buildingsByRace.set(b.race, [b])
  }

  const result = {} as Record<Race, BuildingTrack[]>
  for (const wireRace of WIRE_RACES) {
    const buildings = (buildingsByRace.get(wireRace) ?? [])
      .slice()
      .sort((a, b) => a.level - b.level)
    const tracks: BuildingTrack[] = []
    for (const track of ['FIRST', 'SECOND', 'THIRD'] as const) {
      // Availability filter (catalog schemaVersion 65) — see `availableUnder` above. Projecting
      // both printings would list this game's OTHER ruleset in the Inventory: a base game
      // offering the Medic and Valkyrie that only the Brood War barracks/starport unlock, and a
      // Brood War game offering the families its own revision list removes.
      const trackBuildings = buildings.filter(
        (b) => b.track === track && availableUnder(b.availability, broodWar),
      )
      if (trackBuildings.length === 0) continue
      // ⚠ Keyed by unit, not by building level. `unlocksUnits` is a LIST since the engine's
      // Brood War catalog (`BLG-BW-095`) — one level can print several unit images (Terran
      // Barracks III shows Marine/Firebat/Medic/Ghost) — and successive levels of the same track
      // RE-PRINT the units the level below already unlocked.
      const unitsByDefId = new Map<string, BuildableUnitDef>()
      for (const building of trackBuildings) {
        for (const unlockedId of building.unlocksUnits) {
          const unit = catalog.unit(unlockedId)
          if (!unit || unitsByDefId.has(unit.id)) continue
          unitsByDefId.set(unit.id, {
            // RAW wire id (`terran_marine`), matching `Catalog.units` and the wire
            // `BuildUnit.unit`/`legal-commands` id space `useBuildableNow`/`matchBuildUnitDrop`
            // compare against.
            unitDefId: unitDefId(unit.id),
            name: unit.printedName,
            cost: toResourceCost(unit.cost),
            // The unlocking building's own level (1-based) — carried through so
            // `availableBuildTracks` (`src/hud/build/buildAvailability.ts`) can filter this
            // STATIC, catalog-wide roster down to what one player has actually built, without
            // re-deriving level from array position.
            level: building.level,
          })
        }
      }
      const units: BuildableUnitDef[] = [...unitsByDefId.values()]
      // The track's own tab label is its (lowest-level, i.e. first-listed) building's printed
      // name — e.g. Terran FIRST is always 'Barracks' regardless of how many levels are built.
      tracks.push({ track, buildingName: trackBuildings[0].printedName, units })
    }
    result[WIRE_RACE_TO_UI[wireRace]] = tracks
  }
  return result
}

/** Build the per-race flat worker/transport/base costs LIVE from the catalog's `RaceDefJson`
 *  accessors. A race missing one of the three (should not happen for a real catalog) degrades to
 *  `{0, 0}` rather than throwing. */
function projectRaceBuildCosts(catalog: CatalogIndex): Record<Race, RaceBuildCosts> {
  const result = {} as Record<Race, RaceBuildCosts>
  for (const wireRace of WIRE_RACES) {
    result[WIRE_RACE_TO_UI[wireRace]] = {
      worker: toResourceCost(catalog.workerDef(wireRace)?.cost),
      transport: toResourceCost(catalog.transportDef(wireRace)?.cost),
      base: toResourceCost(catalog.baseDef(wireRace)?.cost),
    }
  }
  return result
}

/**
 * The Buildings-page display map: every catalog `BuildingDefJson` OF THIS GAME'S RULESET, keyed
 * by its own wire id — the SAME id `PurchaseBuildingOrModule.upgrade.id` carries, so a
 * Buildings-page tile built from a `legal` offer can look its printed name/level/cost up with
 * one map read, no derivation.
 */
function projectBuildingCatalog(
  catalog: CatalogIndex,
  broodWar: boolean,
): Record<string, BuildingCatalogEntry> {
  const result: Record<string, BuildingCatalogEntry> = {}
  for (const b of catalog.raw.buildings ?? []) {
    if (!availableUnder(b.availability, broodWar)) continue
    result[b.id] = {
      id: b.id,
      race: WIRE_RACE_TO_UI[b.race],
      printedName: b.printedName,
      level: b.level,
      cost: toResourceCost(b.cost),
    }
  }
  return result
}

/**
 * The Modules-page display map: every catalog `ModuleDefJson`, keyed by `moduleCatalogKey(race,
 * type)` — a `ModuleDefId` is the composite `{race, type}` the wire `Upgrade.Module.id` carries,
 * so a bare `type` key would collide across races.
 */
function projectModuleCatalog(
  catalog: CatalogIndex,
  broodWar: boolean,
): Record<string, ModuleCatalogEntry> {
  const result: Record<string, ModuleCatalogEntry> = {}
  for (const m of catalog.raw.modules ?? []) {
    // Same `availableUnder` filter the buildings map applies, for the milder half of the same
    // reason: no two module entries ever share a `(race, type)` key, so nothing here can pick the
    // wrong printing — but the Brood War module types (Defensive, Assist, Offensive) are real
    // catalog entries that a BASE game must not show as purchasable.
    if (!availableUnder(m.availability, broodWar)) continue
    const race = WIRE_RACE_TO_UI[m.id.race]
    result[moduleCatalogKey(race, m.id.type)] = {
      race,
      type: m.id.type,
      cost: toResourceCost(m.cost),
    }
  }
  return result
}

/**
 * per-unit-type stock-cap maximums (`UNIT-BG-050`'s `UnitDef.componentCount`) — a NEW sibling
 * map, keyed by the same `UnitDefId` space `units` and every `BuildTracks`
 * `BuildableUnitDef.unitDefId` already use, rather than a field added to either of those (which
 * would perturb their existing pinned exact-shape tests).
 */
function projectUnitComponentCounts(catalog: CatalogIndex): Record<UnitDefId, number> {
  const result: Record<UnitDefId, number> = {}
  for (const u of catalog.raw.units ?? []) {
    // Through the index, for the same reason the `units` map above is — see its comment.
    result[unitDefId(u.id)] = (catalog.unit(u.id) ?? u).componentCount
  }
  return result
}

/**
 * per-module-type stock-cap maximums (wire `ModuleDef.componentCount`), keyed by
 * `moduleCatalogKey(race, type)` — the SAME key `projectModuleCatalog` uses for `modules`, so a
 * Modules-page tile can read cost and cap off the one key. A NEW sibling map (not folded into
 * `ModuleCatalogEntry`) for the same pinned-shape reason as `projectUnitComponentCounts`.
 */
function projectModuleComponentCounts(catalog: CatalogIndex): Record<string, number> {
  const result: Record<string, number> = {}
  for (const m of catalog.raw.modules ?? []) {
    result[moduleCatalogKey(WIRE_RACE_TO_UI[m.id.race], m.id.type)] = m.componentCount
  }
  return result
}

/**
 * each race's combined module-space cap (`MOD-BG-010` — Protoss 5, Terran 5, Zerg 3), read live
 * rather than hard-coded.
 *
 * ⚠ The engine moved this cap from a per-RACE top-level table onto the per-FACTION Faction
 * Sheet.
 */
function projectModuleSpaceLimit(catalog: CatalogIndex): Partial<Record<Race, number>> {
  const result: Partial<Record<Race, number>> = {}
  for (const wireRace of WIRE_RACES) {
    const factions = WIRE_FACTIONS.filter((f) => FACTION_RACE[f] === wireRace)
    const limits = factions.map((f) => catalog.moduleSpaceLimit(f))
    const [first] = limits
    if (first === undefined || !limits.every((l) => l === first)) continue
    result[WIRE_RACE_TO_UI[wireRace]] = first
  }
  return result
}

/**
 * the per-race worker/transport/base stock-cap maximums (wire
 * `WorkerDef`/`TransportDef`/`BaseDef.componentCount` — 15 / 7 / 6, identical across races but
 * read live, never hard-coded), the `RaceBuildComponentCounts` sibling of
 * `projectRaceBuildCosts` above — see that type's own doc comment in `engine/types.ts` for why
 * it is a sibling rather than a field folded into `RaceBuildCosts`.
 */
function projectRaceBuildComponentCounts(
  catalog: CatalogIndex,
): Record<Race, RaceBuildComponentCounts> {
  const result = {} as Record<Race, RaceBuildComponentCounts>
  for (const wireRace of WIRE_RACES) {
    result[WIRE_RACE_TO_UI[wireRace]] = {
      worker: catalog.workerDef(wireRace)?.componentCount ?? 0,
      transport: catalog.transportDef(wireRace)?.componentCount ?? 0,
      base: catalog.baseDef(wireRace)?.componentCount ?? 0,
    }
  }
  return result
}

/**
 * `Catalog.startingForces` — see that field's own doc comment (`engine/types.ts`) for the full
 * sourcing story and the "`live/` must not read this" rule. Reads
 * `CatalogIndex.startingUnits`/`startingWorkers`/`startingTransports` for all SIX factions
 * (never just the ones some player has chosen — the picker needs every card before anyone has).
 */
function projectStartingForces(catalog: CatalogIndex): Record<UiFaction, FactionStartingForces> {
  const result = {} as Record<UiFaction, FactionStartingForces>
  for (const faction of WIRE_FACTIONS) {
    result[faction] = {
      units: catalog.startingUnits(faction),
      workers: catalog.startingWorkers(faction) ?? 0,
      transports: catalog.startingTransports(faction) ?? 0,
    }
  }
  return result
}

/**
 * `Catalog.leadershipCards` — see that field's own doc comment (`engine/types.ts`). Reads the
 * catalog's `leadershipCards` table for all SIX factions, every stage, in the catalog's own
 * (printed) order — the Setup picker previews any faction's Stage I deck before anyone has
 * chosen, so every faction is projected, not just the viewer's.
 */
function extraChoiceOf(card: LeadershipCardDefJson): LeadershipCardInfo['extraChoice'] {
  const kind = card.effects[0]?.kind
  if (kind === 'SelectsOwnStartingPlanetsAndMayReassignFirstPlayer') return 'optional'
  if (kind === 'GrantsResourceTokensAtGameStartAndEachRegroupingPhase') return 'mandatory'
  return 'none'
}

/** Storage Facilities' `atGameStart` — the token total its game-start resolution splits. */
function gameStartTokensOf(card: LeadershipCardDefJson): { gameStartTokens?: number } {
  const effect = card.effects[0]
  if (effect?.kind !== 'GrantsResourceTokensAtGameStartAndEachRegroupingPhase') return {}
  return typeof effect.atGameStart === 'number' ? { gameStartTokens: effect.atGameStart } : {}
}

function projectLeadershipCards(catalog: CatalogIndex): Record<UiFaction, LeadershipCardInfo[]> {
  const result = {} as Record<UiFaction, LeadershipCardInfo[]>
  for (const faction of WIRE_FACTIONS) {
    result[faction] = (catalog.raw.leadershipCards ?? [])
      .filter((c) => c.faction === faction)
      .map((c) => ({
        faction,
        stage: c.stage,
        index: c.id.index,
        cardId: cardId(uiLeadershipCardId(faction, c.stage, c.id.index)),
        name: c.printedName,
        text: c.cardText,
        startingUnits: [...c.startingUnits],
        startingWorkers: c.startingWorkers,
        startingTransports: c.startingTransports,
        specialVictoryTrait: c.specialVictoryTrait,
        heroTrait: c.heroTrait,
        keepInPlayArea: c.keepInPlayArea,
        extraChoice: extraChoiceOf(c),
        ...gameStartTokensOf(c),
      }))
  }
  return result
}

/** `Catalog.leadershipCardBacks` — every faction's three stage backs, straight from the manifest
 *  (no catalog input: a back is per faction and stage, not per card). */
function projectLeadershipCardBacks(): Record<UiFaction, Partial<Record<Stage, string>>> {
  const result = {} as Record<UiFaction, Partial<Record<Stage, string>>>
  for (const faction of WIRE_FACTIONS) {
    result[faction] = {}
    for (const stage of Object.keys(LEADERSHIP_STAGE_DIR) as Stage[]) {
      result[faction][stage] = leadershipCardBackPath(faction, stage)
    }
  }
  return result
}

export function projectCatalog(catalog: CatalogIndex, broodWar: boolean): Catalog {
  const units: Record<string, UnitDef> = {}
  for (const u of catalog.raw.units ?? []) {
    const id = unitDefId(u.id)
    // `catalog.unit(id)`, not the raw row it came from: `catalog.raw.units` is the BASE
    // printing, and a Brood War game reprints some units outright (`broodWarUnitOverlays` — the
    // Archon's cost and support value, the Scourge's Sacrifice). The index applies that overlay;
    // the raw array cannot.
    const def = catalog.unit(u.id) ?? u
    const hits: UnitType[] = []
    if (def.canTargetGround) hits.push('GROUND')
    if (def.canTargetFlying) hits.push('FLYING')
    units[id] = { id, name: def.printedName, assist: def.assist, type: def.type, hits }
  }

  const artByCardId = combatCardArtById(catalog)
  const technologyArtByCardId = technologyCardArtById(catalog)
  const cards: Record<number, CardDef> = {}
  for (const c of catalog.raw.cards ?? []) {
    // attack/defense come from a Standard card's MAJOR values; Reinforcement/Technology cards
    // have no such values (left undefined).
    const isStandard = c.kind === 'Standard'
    cards[c.id] = {
      id: cardId(c.id),
      name: c.printedName,
      attack: isStandard ? c.majorAttack : undefined,
      defense: isStandard ? c.majorHealth : undefined,
      art: artByCardId.get(c.id) ?? technologyArtByCardId.get(c.id),
      // Keyed by THIS CardId, never by name — see `CardDef.cost`'s own doc comment for why a
      // name-keyed cost would be wrong here. `undefined` for every non-technology card (they
      // carry no printed resource cost at all).
      cost: c.kind === 'TechnologyCard' ? toResourceCost(c.cost) : undefined,
    }
  }
  // Event cards share the single `cards` map under their NAMESPACED ids (see uiEventCardId).
  // `art` resolves via the Event-card manifest, keyed by (printedName, stage); an
  // unrecognized card degrades to `undefined` (placeholder face) rather than guessing.
  for (const e of catalog.raw.eventCards ?? []) {
    const id = uiEventCardId(e.id)
    cards[id] = { id: cardId(id), name: e.printedName, art: eventCardArt(e.printedName, e.stage) }
  }
  // Leadership cards (Brood War, `LEAD-BW-*`) share the same `cards` map under their own
  // namespaced ids (see `uiLeadershipCardId`), so the shared `<Card>` renders the real scanned
  // face for the Setup picker.
  for (const c of catalog.raw.leadershipCards ?? []) {
    const id = uiLeadershipCardId(c.faction, c.stage, c.id.index)
    cards[id] = {
      id: cardId(id),
      name: c.printedName,
      art: leadershipCardArt(c.faction, c.stage, c.id.index),
    }
  }

  // Planet face art + printed name, keyed by the UI/manifest planet id. Planets whose engine id
  // is not a known galaxy tile (no manifest mapping) are skipped rather than guessed.
  const planetsMeta: Record<string, PlanetMeta> = {}
  for (const p of catalog.raw.planets ?? []) {
    const uiId = engineToUiPlanetId(p.id)
    if (!uiId) continue
    planetsMeta[planetId(uiId)] = {
      name: p.printedName,
      faceArt: `/assets/planets/${uiId}.jpg`,
    }
  }

  return {
    units,
    cards,
    cardBackArt: CARD_BACK_ART,
    planetsMeta,
    resourceHeaders: { ...RESOURCE_HEADERS },
    buildTracks: projectBuildTracks(catalog, broodWar),
    raceBuildCosts: projectRaceBuildCosts(catalog),
    buildings: projectBuildingCatalog(catalog, broodWar),
    modules: projectModuleCatalog(catalog, broodWar),
    unitComponentCounts: projectUnitComponentCounts(catalog),
    moduleComponentCounts: projectModuleComponentCounts(catalog),
    moduleSpaceLimit: projectModuleSpaceLimit(catalog),
    raceBuildComponentCounts: projectRaceBuildComponentCounts(catalog),
    technologyCardIds: technologyCardIdsByTechName(catalog),
    factionTechnologyCardIds: factionTechnologyCardIds(catalog),
    startingForces: projectStartingForces(catalog),
    leadershipCards: projectLeadershipCards(catalog),
    leadershipCardBacks: projectLeadershipCardBacks(),
  }
}
