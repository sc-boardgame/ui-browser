/**
 * Project the wire catalog (`sc-console/core` `CatalogIndex`, backed by the engine's own
 * `CatalogExporter` JSON) into the hand-authored UI `Catalog` shape that `gameStore.seed()`
 * takes — hookup Phase 3, Stream A, doc 01 §1.6.
 *
 * Pure: `(CatalogIndex) -> UiCatalog`. No React, no I/O, no store access. Every lookup degrades
 * (raw id fallback) rather than throwing, mirroring `CatalogIndex` itself.
 *
 * The art gap (doc 01 §1.6) is CLOSED for combat cards as of a live-testing bug fix (Bug B):
 * `cardArtManifest.ts`'s hand-verified table maps a combat card's printed name, resolved to its
 * owning leader via `catalog.raw.factionCardPool` (each faction gets its own globally-unique
 * `CardId` copies of its race's 18-card deck — `CatalogFixtures.factionDecks()`), to a real
 * on-disk file. A card whose printed name doesn't match any of that leader's 18 real designs
 * (any Technology or Event card, or an unrecognized faction) gets `art: undefined` — `<Card>`
 * renders a data-driven placeholder face (printed name + major values) instead of a guessed,
 * possibly-wrong `<img>`.
 *
 * The art gap is ALSO closed for Event cards (event-card-art-mapping task):
 * `eventCardArtManifest.ts`'s hand-verified table maps a wire Event card's (`printedName`,
 * `stage`) pair directly to a real on-disk file (no per-faction resolution needed — Event cards
 * are a single shared neutral deck, not per-faction copies).
 *
 * The art gap is ALSO closed for Technology cards (Iteration 6, Stream H3/H4, doc
 * `.../iteration6/10-technology-purchase.md` §8.0; reworked post-iteration-6):
 * `technologyArtManifest.ts`'s hand-verified table maps a technology's (FACTION, printed name) to
 * that faction's own on-disk scans — one per printed COPY — and `technologyCardArtById` below
 * assigns them per `CardId` using each copy's own printed combat values. A technology whose design
 * isn't in the table gets `art: undefined`, same placeholder-face fallback as everything else here.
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
} from '../../engine/types'
import { engineToUiPlanetId } from './planetIdMap'
import { combatCardArt, isCombatCardLeader } from './cardArtManifest'
import type { CombatCardLeader } from './cardArtManifest'
import { eventCardArt } from './eventCardArtManifest'
import { assignTechnologyArtVariants } from './technologyArtManifest'
import type { TechnologyCopy } from './technologyArtManifest'

/**
 * Wire `EventCardId`s and combat/tech `CardId`s are SEPARATE integer namespaces on the wire
 * (a neutral shared event deck vs. per-player combat/tech cards), but the UI `Catalog.cards` is
 * ONE map keyed by a bare number. Namespace every event card through this single documented
 * mapping so the two never collide in that map. The offset is far larger than any real engine
 * `CardId` (asserted by projectCatalog.test.ts against the served catalog's ids).
 */
export const EVENT_CARD_ID_OFFSET = 1_000_000
export function uiEventCardId(wireEventCardId: number): number {
  return EVENT_CARD_ID_OFFSET + wireEventCardId
}

/**
 * [Iteration 11, M3] The exact inverse of {@link uiEventCardId} — `undefined` for a ui `CardId`
 * that is not in the event-card namespace at all (a combat or technology card), so a caller can
 * never mistake one for the other. Added here, beside its inverse, so the offset is stated in one
 * place and the round trip is pinned by `projectCatalog.test.ts` rather than re-derived at a call
 * site: `live/hud`'s event-card options row has to go the OTHER way (a tray selection is a ui
 * `CardId`; `legal` names engine `EventCardId`s).
 */
export function wireEventCardId(uiCardId: number): number | undefined {
  return uiCardId >= EVENT_CARD_ID_OFFSET ? uiCardId - EVENT_CARD_ID_OFFSET : undefined
}

/**
 * The ui `CardId` namespace for Brood War Leadership cards — a third, disjoint range beside the raw
 * combat/technology ids (small ints) and `EVENT_CARD_ID_OFFSET`'s event range, so `Catalog.cards`
 * can hold all three families in one map for the shared `<Card>` component. The id packs the wire
 * `LeadershipCardId` triple positionally: `OFFSET + faction·100 + stage·10 + index` (faction in
 * `WIRE_FACTIONS` order, stage I/II/III as 0/1/2) — 42 cards, `index` < 10 and stage < 10 by
 * construction, so the packing is collision-free and `uiLeadershipCardId` is injective.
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
 * (each faction's own card-id list — `CatalogFixtures.factionDecks()`'s combat cards come first,
 * followed by that faction's technology cards). Resolution is BY PRINTED NAME, not position, so a
 * Technology/Event card interleaved in the same pool (or a future catalog reordering) can never
 * collide with a combat-card art path — `combatCardArt` only ever matches one of a leader's real
 * 18 combat-card designs (see cardArtManifest.ts's header for the verification pass).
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
 * `undefined` for a reinforcement-shaped or permanent-play-area-effect outcome, which print no
 * values at all.
 *
 * The wire's `TechnologyOutcomeJson` is deliberately open (`{ kind: string; [field: string]:
 * unknown }` in `sc-console/core`), so the two numbers are read defensively rather than typed —
 * a catalog that stops carrying them degrades to "no values", which
 * `assignTechnologyArtVariants`'s pass 2 already handles.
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
 * Every real Technology `CardId` -> its resolved art path (Iteration 6, Stream H3/H4, doc 10 §8.0;
 * reworked post-iteration-6 alongside `technologyArtManifest.ts`'s own two corrections — read that
 * file's header first). The sibling of `combatCardArtById` above: same
 * `catalog.raw.factionCardPool` walk (a faction's pool carries its combat cards FIRST, then that
 * faction's technology cards), same leader resolution, same "degrade to no entry rather than
 * guess" shape.
 *
 * **What changed: art is now resolved per printed COPY, not per design name.** A faction's pile
 * carries two or three separate `CardId` copies of most designs, and every value-bearing design's
 * copies print DIFFERENT combat values (`Yamato Gun` 9/9 and 10/9, `Increased Carrier Capacity`
 * 9/8 · 9/9 · 10/9, …). Resolving by printed name alone gave every copy of a design the same face.
 * So this walk now GROUPS a faction's technology cards by printed name, in catalog order, and hands
 * each group to `assignTechnologyArtVariants` together with each copy's own printed major values —
 * which matches a copy to the file whose `<attack>-<health>` suffix is its own, then fills the rest
 * in order. Art is still keyed to real, verified on-disk files only; a design the manifest doesn't
 * carry yields no entry at all, `<Card>`'s placeholder face.
 *
 * A combat/event/other card sharing the same pool entry can never collide with a technology-art
 * path: only `kind === 'TechnologyCard'` cards are collected into a group at all. The pre-existing
 * guarantee this must never break — a technology card silently inheriting a COMBAT card's art via
 * this shared pool entry (Bug B's original bug) — stays pinned by `cardArtManifest.test.ts`'s own
 * `combatCardArt('jimraynor', 'Bunker')` case, unaffected by this function existing.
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
 * `techName` → the `CardId` of that design's LOWEST-id copy in the catalog (Iteration 6, Stream H2
 * — doc 10 §5.1's id-space bridge, spaces 1 → 2).
 *
 * **What this is for, and what it must never be used for.** An offered `PurchaseTechnology` gives
 * the client ONLY a `techName` — a bare printed design name (space 1). `<Card>` needs a `CardId`
 * (space 2), and there is no `technologyByName()` accessor on `CatalogIndex`, so the only route is
 * a scan of `catalog.raw.cards` for a `TechnologyCard` with a matching `techName`. Doing it once
 * here, rather than per component, is doc 10 §5.1's own instruction — the Iteration-4 id-space
 * postmortem is what that instruction is defending against.
 *
 * **DISPLAY ONLY. Never read `.cost` through this map.** A technology's price is *not* determined
 * by its name — the shipped catalog carries two `Cloaking Field` designs at different costs and the
 * engine prices from the lowest-`CardId` copy in the player's own (redacted) deck. The cost the UI
 * shows and pays comes from the offered command's own payment (`live/technologyCost.ts`, doc 10
 * §5); nothing anywhere resolves a cost through this map, and a reviewer should treat any
 * `technologyCardIds[...]`-then-`.cost` as a defect.
 *
 * Lowest id wins for a name with several copies, mirroring the engine's own choice of representative
 * copy — so the card face shown is the design the engine would price, not an arbitrary sibling.
 * `printedName === techName` in the shipped data (`CatalogFixtures` constructs every technology card
 * as `new CardDef.TechnologyCard(id, spec.name(), spec.name(), …)`), which is what lets the art
 * manifest (doc 10 §8, a sibling stream) resolve by printed name against the SAME `CardDef` this
 * map points at — pinned by `projectCatalog.test.ts` so the day that stops being true it fails
 * loudly rather than silently mis-resolving art.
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

/**
 * Iteration 6, Stream J6 (doc `.../iteration6/12-inventory-overlay.md` §7.3, doc 13 §2) — every
 * faction's own TECHNOLOGY-card roster, `Faction` -> `CardId[]`. The sibling walk to
 * `combatCardArtById`/`technologyCardArtById` above: same `catalog.raw.factionCardPool` scan (a
 * faction's pool interleaves its combat cards with its technology cards), just collecting ids
 * instead of resolving art, filtered to `kind === 'TechnologyCard'` so a combat/event card sharing
 * the same pool entry never leaks in. This is the Inventory Technology page's "Available" roster
 * (`engine/types.ts`'s `Catalog.factionTechnologyCardIds` — see that field's own doc comment for
 * why, unlike `technologyCardIdsByTechName` above, THESE ids may be priced by `CardId`).
 */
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

/** The three playable races, wire-side, in a stable iteration order — used to build every
 *  `Record<Race, ...>` below so all three keys are always present (never a partial record). */
const WIRE_RACES: WireRace[] = ['TERRAN', 'PROTOSS', 'ZERG']

/** Every wire `Faction`, in a stable order. Sibling of `WIRE_RACES` above; used to build
 *  `Catalog.startingForces` (`Record<Faction, ...>`) and to fold the per-faction Faction Sheets
 *  back into the per-race shapes this projection publishes. */
const WIRE_FACTIONS: Faction[] = ['RAYNOR', 'MENGSK', 'KERRIGAN', 'OVERMIND', 'ALDARIS', 'TASSADAR']

/** Wire `Race` ('TERRAN'/'PROTOSS'/'ZERG') -> UI `Race` ('terran'/'protoss'/'zerg'). Exported (in
 *  addition to the private table this wraps) because `live/liveReact.ts`'s `useModulesOnOffer`
 *  needs the same conversion `projectModuleCatalog` uses below, converting `legal`'s wire-shaped
 *  `ModuleDefId`s into the UI-shaped race `hud/build/**` compares against — kept as one function
 *  here (the one place the wire<->UI race mapping already lives) rather than a second copy. */
export function wireRaceToUiRace(race: WireRace): Race {
  return WIRE_RACE_TO_UI[race]
}

const WIRE_RACE_TO_UI: Record<WireRace, Race> = {
  TERRAN: 'terran',
  PROTOSS: 'protoss',
  ZERG: 'zerg',
}

/** The reverse of `WIRE_RACE_TO_UI` — UI `Race` -> wire `Race`. Exported (unlike its sibling)
 *  because a caller outside this file needs it: `live/liveGestures.ts`'s
 *  `submitPurchaseBuildingOrModulePlacement` converts a `PlacementDrag`'s UI-side `moduleDefId.race`
 *  back to the wire shape `matchPurchaseBuildingOrModule` structurally compares against. Kept here
 *  (the one place the wire<->UI race mapping already lives) rather than a second copy. */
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
 * schemaVersion 65's `availability`). The catalog is ruleset-NEUTRAL: it carries both printings,
 * and a Brood War entry REPLACES a base level rather than extending the track (`SET-BW-007`) —
 * Terran FIRST holds `terran_barracks_2` (`BASE_ONLY`) and `terran_barracks_2_bw`
 * (`BROOD_WAR_ONLY`) at the same race, printed name and level. So "which of these two is the real
 * one right now" is a question only `GameState.ruleset.broodWar` answers, and every projection
 * that groups or looks components up by anything OTHER than their own id has to ask it.
 *
 * `?? 'BOTH'` is deliberate tolerance, not defensiveness: `server` may still export a
 * pre-schema-65 catalog whose entries carry no `availability` at all, and a base game is exactly
 * what such a payload describes — keep every entry rather than silently emptying the Inventory.
 * Mirrors `workerAssignmentsOf`'s own pre-BW2 tolerance in `core`.
 */
function availableUnder(availability: string | undefined, broodWar: boolean): boolean {
  return (availability ?? 'BOTH') !== (broodWar ? 'BASE_ONLY' : 'BROOD_WAR_ONLY')
}

/**
 * Build the build-modal's per-race `BuildingTrack[]` LIVE from `catalog.raw.buildings`: group by
 * race, then by track (`FIRST`/`SECOND`/`THIRD`), ordered by building `level` (`BLG-BG-050`'s "a
 * higher-level building's own unlock stacks with the lower level's" — the whole reason a track
 * lists more than one unit). Each building's `unlocksUnit` (a wire unit id) resolves to a
 * self-contained `BuildableUnitDef` — the RAW wire unit id (e.g. `terran_marine`; see this file's
 * `units` loop below and `BuildableUnitDef`'s doc in `engine/types.ts` for why this must be the
 * wire id, not `wireUnitTypeToDefId`'s stripped model-registry id), printed name, and cost
 * (mineral -> crystal) — so the modal never has to cross-look-up `Catalog.units` (see
 * `BuildingTrack`'s own doc comment in `engine/types.ts` for why that matters). Degrades
 * gracefully: a building whose `unlocksUnit` doesn't resolve to a known catalog unit is skipped,
 * and a race with no buildings for a given track simply omits that track, rather than throwing.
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
      // both printings would list this game's OTHER ruleset in the Inventory: a base game offering
      // the Medic and Valkyrie that only the Brood War barracks/starport unlock, and a Brood War
      // game offering the families its own revision list removes. The dedup below cannot catch it:
      // these are genuinely different units, not a re-print.
      const trackBuildings = buildings.filter(
        (b) => b.track === track && availableUnder(b.availability, broodWar),
      )
      if (trackBuildings.length === 0) continue
      // ⚠ Keyed by unit, not by building level. `unlocksUnits` is a LIST since the engine's
      // Brood War catalog (`BLG-BW-095`) — one level can print several unit images (Terran
      // Barracks III shows Marine/Firebat/Medic/Ghost) — and successive levels of the same track
      // RE-PRINT the units the level below already unlocked. Emitting one entry per
      // (building, unit) pair would therefore list Marine three times on the Terran first track.
      // `trackBuildings` is sorted by level, so the first sighting of a unit is the LOWEST level
      // that unlocks it, which is exactly what `availableBuildTracks` filters a player's built
      // level against — later re-prints are skipped rather than overwriting it with a higher one.
      const unitsByDefId = new Map<string, BuildableUnitDef>()
      for (const building of trackBuildings) {
        for (const unlockedId of building.unlocksUnits) {
          const unit = catalog.unit(unlockedId)
          if (!unit || unitsByDefId.has(unit.id)) continue
          unitsByDefId.set(unit.id, {
            // RAW wire id (`terran_marine`), matching `Catalog.units` (below) and the wire
            // `BuildUnit.unit`/`legal-commands` id space `useBuildableNow`/`matchBuildUnitDrop`
            // compare against. Stripping to the bare model-registry id (`wireUnitTypeToDefId`)
            // happens ONLY at the point of model lookup (`buildModels.tsx`'s `ModelView`), never
            // here — carrying the stripped id this far was the root cause of a live bug where a
            // unit parked via the Building modal could never be dragged to the map (its
            // `useBuildableNow`/`matchBuildUnitDrop` gate compared a stripped id against the raw
            // wire ids in `legal`, so it never matched).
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
 * The Buildings-page display map (doc 09 §3.1/§5): every catalog `BuildingDefJson` OF THIS GAME'S
 * RULESET, keyed by its own wire id — the SAME id `PurchaseBuildingOrModule.upgrade.id` carries,
 * so a Buildings-page tile built from a `legal` offer can look its printed name/level/cost up with
 * one map read, no derivation. Unlike `projectBuildTracks` (grouped by track, filtered to a
 * resolvable `unlocksUnit`), this is a flat re-keying — every surviving entry is kept, including a
 * level-1 starting building, never offered by `legal` but harmless to carry.
 *
 * **The `availableUnder` filter is what makes the map's OTHER access pattern sound** (issue #65).
 * Reads by id are unambiguous with or without it, but `buildingsModulesRoster.ts` searches this
 * map by `(race, printedName, level)` to find the next level a track can buy — and under Brood War
 * that triple matches TWO entries, the base printing and its Brood War replacement. It took
 * whichever the catalog listed first, which is the base one, so the Buildings page offered
 * `terran_starport_2` in a Brood War game: a tile that looked normal, dragged normally, and then
 * matched no legal `PurchaseBuildingOrModule` at all, because the server only ever offers
 * `terran_starport_2_bw`. Filtering here leaves exactly one entry per triple, so that search cannot
 * pick the wrong printing — rather than teaching every caller to disambiguate.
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

/** The Modules-page display map (doc 09 §3.1/§5): every catalog `ModuleDefJson`, keyed by
 *  `moduleCatalogKey(race, type)` — a `ModuleDefId` is the composite `{race, type}` the wire
 *  `Upgrade.Module.id` carries, so a bare `type` key would collide across races. */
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
 * Iteration 6, Stream U2 (doc 13 §4): per-unit-type stock-cap maximums (`UNIT-BG-050`'s
 * `UnitDef.componentCount`) — a NEW sibling map, keyed by the same `UnitDefId` space `units`
 * (above) and every `BuildTracks` `BuildableUnitDef.unitDefId` already use, rather than a field
 * added to either of those (which would perturb their existing pinned exact-shape tests). Every
 * `catalog.raw.units` entry always carries `componentCount` on the wire, so no degrade branch is
 * needed here — a unit id simply absent from the returned map was itself absent from the catalog.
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
 * Iteration 6, Stream U2 (doc 13 §4): per-module-type stock-cap maximums (wire
 * `ModuleDef.componentCount`), keyed by `moduleCatalogKey(race, type)` — the SAME key
 * `projectModuleCatalog` (above) uses for `modules`, so a Modules-page tile can read cost and cap
 * off the one key. A NEW sibling map (not folded into `ModuleCatalogEntry`) for the same
 * pinned-shape reason as `projectUnitComponentCounts`.
 */
function projectModuleComponentCounts(catalog: CatalogIndex): Record<string, number> {
  const result: Record<string, number> = {}
  for (const m of catalog.raw.modules ?? []) {
    result[moduleCatalogKey(WIRE_RACE_TO_UI[m.id.race], m.id.type)] = m.componentCount
  }
  return result
}

/**
 * Iteration 6, Stream U2 (doc 13 §4): each race's combined module-space cap (`MOD-BG-010` — Protoss
 * 5, Terran 5, Zerg 3), read live rather than hard-coded.
 *
 * ⚠ The engine moved this cap from a per-RACE top-level table onto the per-FACTION Faction Sheet
 * (`sc-console/core`'s `catalog.ts` header). The UI's own shape stays per-race, because every
 * consumer of it is (`playerCardModel`, `inPlayCount` — both key off `player.race`), so this
 * derives one from the other: the two factions of a race are read and the value is published only
 * when they AGREE. Where they disagree the race is left absent rather than resolved by picking one
 * — this file's standing "never throw, never invent a default" convention, and the only reading
 * that stays honest if a future expansion gives the two factions of a race different sheets. In
 * the shipped catalog they agree in both rulesets.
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
 * Iteration 6, Stream U2 (doc 13 §4): the per-race worker/transport/base stock-cap maximums (wire
 * `WorkerDef`/`TransportDef`/`BaseDef.componentCount` — 15 / 7 / 6, identical across races but read
 * live, never hard-coded), the `RaceBuildComponentCounts` sibling of `projectRaceBuildCosts` above
 * — see that type's own doc comment in `engine/types.ts` for why it is a sibling rather than a
 * field folded into `RaceBuildCosts`. Same degrade-to-0 convention as `projectRaceBuildCosts`
 * (a race missing one of the three "should not happen for a real catalog").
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
 * [Iteration 7, Stream 0, doc 01 §4 Gap 3 / §3.5] `Catalog.startingForces` — see that field's own
 * doc comment (`engine/types.ts`) for the full sourcing story and the "`live/**` must not read
 * this" rule. Reads `CatalogIndex.startingUnits`/`startingWorkers`/`startingTransports` for all
 * SIX factions (never just the ones some player has chosen — the picker needs every card before
 * anyone has). `workers`/`transports` degrade to `0` for a faction the running catalog didn't
 * carry an entry for (mirrors `projectRaceBuildComponentCounts`'s `?? 0` above); `units` degrades
 * to `[]` the same way `CatalogIndex.startingUnits` itself already does — never fabricated further
 * than either degrade.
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
 * (printed) order — the Setup picker previews any faction's Stage I deck before anyone has chosen,
 * so every faction is projected, not just the viewer's. A faction the running catalog carries no
 * cards for (a partial/stub catalog) projects `[]` — the honest absence, never a fabricated deck.
 *
 * `extraChoice` is the one derived field: the card's FIRST effect kind decides whether a bare
 * `ChooseLeadershipCard` can commit it (`LeadershipDecider.validResolution`, rulesEngine — Emperor
 * Arcturus I's resolution is optional, Storage Facilities' game-start grant is mandatory, every
 * other card takes none). Named by effect kind, not by printed name, so a future card sharing an
 * effect classifies itself. It tells the picker which in-card editor a card needs (Storage
 * Facilities' token split, Emperor Arcturus I's optional powers).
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
    // `catalog.unit(id)`, not the raw row it came from: `catalog.raw.units` is the BASE printing,
    // and a Brood War game reprints some units outright (`broodWarUnitOverlays` — the Archon's
    // cost and support value, the Scourge's Sacrifice). The index applies that overlay; the raw
    // array cannot. Neither of today's two overlays changes `printedName` or `assist`, so this
    // publishes the same map either way right now — which is exactly why it is worth reading from
    // the ruleset-aware source rather than leaving the agreement to coincidence, the same reason
    // `projectBuildTracks` below already resolves its units through `catalog.unit`.
    const def = catalog.unit(u.id) ?? u
    units[id] = { id, name: def.printedName, assist: def.assist }
  }

  const artByCardId = combatCardArtById(catalog)
  const technologyArtByCardId = technologyCardArtById(catalog)
  const cards: Record<number, CardDef> = {}
  for (const c of catalog.raw.cards ?? []) {
    // attack/defense come from a Standard card's MAJOR values; Reinforcement/Technology cards
    // have no such values (left undefined). `art` resolves via the combat-card manifest (Bug B)
    // first, then the technology-card manifest (Stream H3/H4, doc 10 §8.0) — the two never
    // overlap on the same id (a card is either a real combat design or a real technology design,
    // never both), so the fallback order is immaterial; either finds it or neither does. A card
    // matching neither (an Event card — always undefined here; a Reinforcement/unrecognized
    // Standard/Technology design) stays `undefined`, `<Card>`'s placeholder face.
    const isStandard = c.kind === 'Standard'
    cards[c.id] = {
      id: cardId(c.id),
      name: c.printedName,
      attack: isStandard ? c.majorAttack : undefined,
      defense: isStandard ? c.majorHealth : undefined,
      art: artByCardId.get(c.id) ?? technologyArtByCardId.get(c.id),
      // [Iteration 6, Stream J6, doc 13 §2] Keyed by THIS CardId, never by name — see
      // `CardDef.cost`'s own doc comment for why a name-keyed cost would be wrong here. `undefined`
      // for every non-technology card (they carry no printed resource cost at all).
      cost: c.kind === 'TechnologyCard' ? toResourceCost(c.cost) : undefined,
    }
  }
  // Event cards share the single `cards` map under their NAMESPACED ids (see uiEventCardId).
  // `art` resolves via the Event-card manifest, keyed by (printedName, stage); a Brood War or
  // otherwise-unrecognized card degrades to `undefined` (placeholder face) rather than guessing.
  for (const e of catalog.raw.eventCards ?? []) {
    const id = uiEventCardId(e.id)
    cards[id] = { id: cardId(id), name: e.printedName, art: eventCardArt(e.printedName, e.stage) }
  }
  // Leadership cards (Brood War, `LEAD-BW-*`) share the same `cards` map under their own namespaced
  // ids (see `uiLeadershipCardId`), so the shared `<Card>` renders the real scanned face for the
  // Setup picker. `art` resolves by the wire `(faction, stage, index)` triple through
  // `leadershipCardArtManifest.ts` — never by printed name (one scan's title is worded differently
  // from the engine's) — and degrades to `undefined` (placeholder face) for an id off the manifest.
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
