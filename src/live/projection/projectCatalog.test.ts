import { describe, it, expect } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson, Faction } from 'sc-console/core'
import { cardId, moduleCatalogKey, planetId, unitDefId } from '../../engine/types'
import type { Race } from '../../engine/types'
import {
  projectCatalog,
  EVENT_CARD_ID_OFFSET,
  LEADERSHIP_CARD_ID_OFFSET,
  uiEventCardId,
  uiLeadershipCardId,
  uiRaceToWireRace,
  wireRaceToUiRace,
} from './projectCatalog'
import { sampleCatalog } from './__fixtures__/sampleWireView'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { combatCardArt } from './cardArtManifest'
import { UNIT_MODEL_DEFS } from '../../scene/map/tokens/unitModels'
import { wireUnitTypeToDefId } from './unitTypeDefId'

const catalog = sampleCatalog()

describe('projectCatalog', () => {
  it('projects units as id + printedName', () => {
    const c = projectCatalog(catalog, false)
    expect(c.units[unitDefId('terran_marine')]).toEqual({
      id: 'terran_marine',
      name: 'Marine',
      assist: false,
    })
    expect(Object.keys(c.units).sort()).toEqual([
      'terran_firebat',
      'terran_marine',
      'zerg_queen',
      'zerg_zergling',
    ])
  })

  it('projects the assist field: true for Queen (Assist keyword), false for Marine', () => {
    const c = projectCatalog(catalog, false)
    expect(c.units[unitDefId('zerg_queen')]).toMatchObject({
      id: 'zerg_queen',
      name: 'Queen',
      assist: true,
    })
    expect(c.units[unitDefId('terran_marine')]).toMatchObject({
      id: 'terran_marine',
      name: 'Marine',
      assist: false,
    })
  })

  it('projects planetsMeta keyed by ui planet id with the manifest-backed face art path', () => {
    const c = projectCatalog(catalog, false)
    expect(c.planetsMeta[planetId('bhekarro')]).toEqual({
      name: 'Bhekar Ro',
      faceArt: '/assets/planets/bhekarro.jpg',
    })
    expect(c.planetsMeta[planetId('tarsonis')]).toEqual({
      name: 'Tarsonis',
      faceArt: '/assets/planets/tarsonis.jpg',
    })
  })

  it('uses the existing static header + card-back paths', () => {
    const c = projectCatalog(catalog, false)
    expect(c.cardBackArt).toBe('/assets/cards/back/genericcardbg.jpg')
    expect(c.resourceHeaders).toEqual({
      crystal: '/assets/resources/header-crystal.png',
      gas: '/assets/resources/header-gas.png',
    })
  })

  it('maps Standard cards to major attack/defense and leaves art undefined (no guessed path)', () => {
    const c = projectCatalog(catalog, false)
    expect(c.cards[cardId(5)]).toEqual({ id: 5, name: 'Assault', attack: 3, defense: 2 })
    expect(c.cards[cardId(5)].art).toBeUndefined()
  })

  it('leaves attack/defense undefined for non-Standard cards', () => {
    const c = projectCatalog(catalog, false)
    expect(c.cards[cardId(8)]).toEqual({
      id: 8,
      name: 'Backup',
      attack: undefined,
      defense: undefined,
    })
  })

  it('resolves a real combat card to its leader-specific art via factionCardPool (Bug B)', () => {
    const c = projectCatalog(catalog, false)
    // id 30 = "Terran Combat 1", riding in RAYNOR's factionCardPool -> jimraynor's ordinal 1.
    expect(c.cards[cardId(30)]).toEqual({
      id: 30,
      name: 'Terran Combat 1',
      attack: 6,
      defense: 4,
      art: '/assets/cards/combat/jimraynor/1.jpg',
    })
  })

  /**
   * Iteration 6, Stream H3/H4 (doc `.../iteration6/10-technology-purchase.md` §8.0) wired
   * `technologyCardArtById` in, merged into the SAME `art` field `combatCardArtById` (Bug B, above)
   * populates. That legitimately changes this test's outcome: id 31 ('Bunker') is a real base-game
   * technology, and `jimraynor` (RAYNOR's own leader) is the terran source leader
   * `technologyArtManifest.ts` verified 'Bunker' against, so it now resolves real technology art.
   *
   * **What must NOT change, and is re-pinned here rather than merely asserted away**: the ORIGINAL
   * bug this test guarded (a technology card silently inheriting a COMBAT card's art because both
   * ride the same `factionCardPool` entry) is a property of `combatCardArtById`/`combatCardArt`
   * specifically, not of "does this card have art at all". That guarantee is independently pinned by
   * `cardArtManifest.test.ts`'s own `combatCardArt('jimraynor', 'Bunker')` → `undefined` case
   * ("degrades to undefined for a non-combat printed name (Technology/Event cards)") — a test this
   * change does not touch, proven not to depend on `technologyCardArtById` existing at all (it calls
   * the combat manifest directly). This test re-asserts that same fact inline, plus proves the art
   * that DOES resolve is the technology path, never the combat one.
   */
  it('resolves a Technology card via the technology-art manifest, never the combat-card manifest, even though it shares a factionCardPool entry with a combat card', () => {
    const c = projectCatalog(catalog, false)
    // The original Bug B guarantee, unaffected by this stream's wiring: 'Bunker' is not one of
    // jimraynor's 18 real combat-card designs, so the COMBAT resolution path still yields nothing
    // for it.
    expect(combatCardArt('jimraynor', 'Bunker')).toBeUndefined()
    // The NEW, deliberate resolution: id 31 = 'Bunker', a TechnologyCard riding in RAYNOR's
    // factionCardPool right behind combat card 30 — now resolves via the SEPARATE technology-art
    // manifest (doc 10 §8.0). Post-iteration-6 the path is LEADER-keyed and copy-numbered rather
    // than race-keyed (`.../terran/bunker.jpg`): the two leaders of a race have genuinely different
    // scans, and a design has several printed copies — see `technologyArtManifest.ts`'s header.
    expect(c.cards[cardId(31)].art).toBe('/assets/cards/technology/jimraynor/bunker-1.jpg')
    expect(c.cards[cardId(31)].art).not.toMatch(/\/cards\/combat\//)
  })

  /**
   * The negative case doc 10 §8.2 requires: a technology whose printed name is NOT one of the 36
   * hand-verified base-game designs must still degrade to `art: undefined` — never a guessed,
   * possibly-broken path — even though it rides in a real `factionCardPool` entry the resolver
   * walks. Pins the SAME "never guess" contract `combatCardArtById` already has, now for the
   * technology sibling.
   */
  it('leaves art undefined for a Technology card whose printed name has no manifest entry, even when it rides a real factionCardPool entry', () => {
    const raw: CatalogJson = {
      schemaVersion: 65,
      cards: [
        {
          kind: 'TechnologyCard',
          id: 99,
          printedName: 'Not A Real Technology',
          techName: 'Not A Real Technology',
          cost: { mineral: 0, gas: 0 },
          outcome: { kind: 'PermanentPlayAreaEffect' },
          cardText: '',
          availability: 'BOTH',
        },
      ],
      units: [],
      planets: [],
      buildings: [],
      workers: [],
      transports: [],
      bases: [],
      modules: [],
      resourceCards: [],
      permanentResources: [],
      eventCards: [],
      ordersPerRound: 0,
      factionCardPool: [{ id: 'RAYNOR', value: [99] }],
      eventDeckRemovalCounts: [],
      factionSheets: [],
      broodWarFactionSheets: [],
      broodWarUnitOverlays: [],
      installations: [],
      leadershipCards: [],
      guardTokenComponentLimit: 12,
      specialVictoryObjectives: [],
    }
    const c = projectCatalog(new CatalogIndex(raw), false)
    expect(c.cards[cardId(99)].art).toBeUndefined()
  })

  /**
   * Post-iteration-6 (the reported "some technology cards share the same name … they still may have
   * different values and different card assets … in our technology card overview they already
   * appear independently, however they share the same asset"): a faction's pile carries two or
   * three separate `CardId` COPIES of most designs, and each value-bearing copy prints its own
   * combat values. `technologyCardArtById` groups a faction's technology cards by printed name and
   * hands them to `assignTechnologyArtVariants` with those values, so each copy resolves to the
   * on-disk scan that prints ITS numbers — not one arbitrary sibling's, as the old
   * one-file-per-design table forced.
   *
   * `Yamato Gun` is the clean case: jimraynor ships `Yamato Gun 9-9.jpg` and `Yamato Gun 10-9.jpg`,
   * and the catalog carries copies at major 9/9 and 10/9. Note the catalog order here is
   * DELIBERATELY the reverse of the manifest's file order, so a naive positional assignment would
   * pass the "two different paths" half of this test while getting both cards wrong.
   */
  it('gives each same-named Technology COPY its own art, matched to that copy`s printed values', () => {
    /** One printed copy of `Yamato Gun`, carrying its own major values — the real shipped shape
     *  (`TechnologyOutcome.JoinsCombatDeckAsStandard`: a card that joins the Combat deck IS a
     *  Combat card, so it prints that card's face directly). */
    const yamatoCopy = (
      id: number,
      majorAttack: number,
      majorHealth: number,
    ): CatalogJson['cards'][number] => ({
      kind: 'TechnologyCard',
      id,
      printedName: 'Yamato Gun',
      techName: 'Yamato Gun',
      cost: { mineral: 1, gas: 1 },
      outcome: {
        kind: 'JoinsCombatDeckAsStandard',
        majorAttack,
        majorHealth,
        minorAttack: 4,
        minorHealth: 7,
        matchingUnits: { kind: 'Specific', units: [] },
        abilities: [],
      },
      cardText: '',
      availability: 'BOTH',
    })

    const base = sampleCatalog().raw
    const raw: CatalogJson = {
      ...base,
      cards: [...base.cards, yamatoCopy(60, 10, 9), yamatoCopy(61, 9, 9)],
      factionCardPool: [{ id: 'RAYNOR', value: [30, 31, 60, 61] }],
    }
    const c = projectCatalog(new CatalogIndex(raw), false)

    // major 10/9 -> the `Yamato Gun 10-9.jpg` scan (copy 2 in the manifest's ascending order);
    // major 9/9 -> the `Yamato Gun 9-9.jpg` scan (copy 1). Distinct faces, each the right one.
    expect(c.cards[cardId(60)].art).toBe('/assets/cards/technology/jimraynor/yamato-gun-2.jpg')
    expect(c.cards[cardId(61)].art).toBe('/assets/cards/technology/jimraynor/yamato-gun-1.jpg')
    expect(c.cards[cardId(60)].art).not.toBe(c.cards[cardId(61)].art)
  })

  it('namespaces event cards so they never collide with a real combat CardId', () => {
    const c = projectCatalog(catalog, false)
    // Combat card 5 and event card 5 both exist; the event card lives at the offset id.
    expect(c.cards[cardId(5)].name).toBe('Assault') // combat card, untouched
    expect(c.cards[cardId(uiEventCardId(5))]).toMatchObject({ name: 'Aggressive Strategy' })
    expect(c.cards[cardId(uiEventCardId(20))]).toMatchObject({ name: 'Air Support' })
    // No real wire CardId reaches the offset range → no collision possible.
    for (const wire of catalog.raw.cards) expect(wire.id).toBeLessThan(EVENT_CARD_ID_OFFSET)
    for (const ev of catalog.raw.eventCards) expect(ev.id).toBeLessThan(EVENT_CARD_ID_OFFSET)
  })

  it('resolves a real base-game Event card to its manifest-backed art (event-card-art-mapping task)', () => {
    const c = projectCatalog(catalog, false)
    // wire id 5 = "Aggressive Strategy" @ stage I.
    expect(c.cards[cardId(uiEventCardId(5))]).toEqual({
      id: uiEventCardId(5),
      name: 'Aggressive Strategy',
      art: '/assets/cards/event/aggressive-strategy-1.jpg',
    })
    // wire id 20 = "Air Support" @ stage II.
    expect(c.cards[cardId(uiEventCardId(20))]).toEqual({
      id: uiEventCardId(20),
      name: 'Air Support',
      art: '/assets/cards/event/air-support-2.jpg',
    })
  })
})

// --- buildTracks / raceBuildCosts ---
// `sampleCatalog()` above (from sampleWireView.ts) deliberately carries no buildings/workers/
// transports/bases — it's shared with other projection tests unrelated to the build modal. This
// section builds its own compact-but-real `CatalogIndex`, transcribed from the same golden
// values `docs/plans` cites (rulesEngine's `catalog.golden.json`), covering all three races' full
// three-track rosters so `projectBuildTracks`/`projectRaceBuildCosts` (the live data the build
// modal will render) are exercised end to end, not just spot-checked.

/** `[wire unit id, printed name, mineral, gas]` — one building-track unit. Wire ids deliberately
 *  mix the underscored (`terran_siege_tank`) and already-squashed conventions `wireUnitTypeToDefId`
 *  must normalize, matching the real server's own inconsistency (see unitTypeDefId.ts's header). */
type TrackUnitSpec = readonly [wireId: string, printedName: string, mineral: number, gas: number]
type TrackSpec = {
  track: 'FIRST' | 'SECOND' | 'THIRD'
  building: string
  units: readonly TrackUnitSpec[]
}

const BUILD_TRACK_TABLE: Record<'TERRAN' | 'PROTOSS' | 'ZERG', readonly TrackSpec[]> = {
  TERRAN: [
    {
      track: 'FIRST',
      building: 'Barracks',
      units: [
        ['terran_marine', 'Marine', 0, 0],
        ['terran_firebat', 'Firebat', 1, 1],
        ['terran_ghost', 'Ghost', 1, 0],
      ],
    },
    {
      track: 'SECOND',
      building: 'Factory',
      units: [
        ['terran_vulture', 'Vulture', 2, 0],
        ['terran_goliath', 'Goliath', 1, 1],
        ['terran_siege_tank', 'Siege Tank', 1, 1],
      ],
    },
    {
      track: 'THIRD',
      building: 'Starport',
      units: [
        ['terran_wraith', 'Wraith', 1, 1],
        ['terran_science_vessel', 'Science Vessel', 1, 1],
        ['terran_battlecruiser', 'Battlecruiser', 1, 1],
      ],
    },
  ],
  PROTOSS: [
    {
      track: 'FIRST',
      building: 'Gateway',
      units: [
        ['protoss_zealot', 'Zealot', 0, 0],
        ['protoss_dragoon', 'Dragoon', 1, 0],
        ['protoss_high_templar', 'High Templar', 2, 0],
      ],
    },
    { track: 'SECOND', building: 'Robotics Bay', units: [['protoss_reaver', 'Reaver', 1, 1]] },
    {
      track: 'THIRD',
      building: 'Stargate',
      units: [
        ['protoss_scout', 'Scout', 1, 1],
        ['protoss_arbiter', 'Arbiter', 1, 1],
        ['protoss_carrier', 'Carrier', 1, 1],
      ],
    },
  ],
  ZERG: [
    {
      track: 'FIRST',
      building: 'Spawning Pool',
      units: [
        ['zerg_zergling', 'Zergling', 0, 0],
        ['zerg_hydralisk', 'Hydralisk', 1, 0],
        ['zerg_ultralisk', 'Ultralisk', 2, 0],
      ],
    },
    {
      track: 'SECOND',
      building: "Queen's Nest",
      units: [
        ['zerg_queen', 'Queen', 0, 1],
        ['zerg_defiler', 'Defiler', 0, 2],
      ],
    },
    {
      track: 'THIRD',
      building: 'Spire',
      units: [
        ['zerg_scourge', 'Scourge', 2, 0],
        ['zerg_mutalisk', 'Mutalisk', 1, 1],
      ],
    },
  ],
}

/** worker/transport cost {1,0} for every race; base cost is terran/protoss {2,0}, zerg {1,0}
 *  — per the golden reference table this milestone's brief cites. */
const RACE_FLAT_COSTS: Record<'TERRAN' | 'PROTOSS' | 'ZERG', { base: [number, number] }> = {
  TERRAN: { base: [2, 0] },
  PROTOSS: { base: [2, 0] },
  ZERG: { base: [1, 0] },
}

function buildTracksCatalog(): CatalogIndex {
  const units: CatalogJson['units'] = []
  const buildings: CatalogJson['buildings'] = []
  const races = ['TERRAN', 'PROTOSS', 'ZERG'] as const
  for (const race of races) {
    for (const spec of BUILD_TRACK_TABLE[race]) {
      spec.units.forEach(([wireId, printedName, mineral, gas], index) => {
        units.push({
          id: wireId,
          race,
          printedName,
          cost: { mineral, gas },
          componentCount: 1,
          type: 'GROUND',
          canTargetGround: true,
          canTargetFlying: false,
          supportValue: 0,
          assist: false,
          // schemaVersion 36: always present, `[]` for every base-game unit but Terran's
          // Science Vessel (`terran_science_vessel`, `KEY-BG-040`'s printed Detector trait).
          abilities: wireId === 'terran_science_vessel' ? [{ kind: 'GrantsDetector' }] : [],
          availability: 'BOTH',
        })
        buildings.push({
          id: `${race.toLowerCase()}_${spec.track.toLowerCase()}_${index + 1}`,
          race,
          printedName: spec.building,
          level: index + 1,
          cost: { mineral: 1, gas: 0 }, // building cost itself is irrelevant to buildTracks/raceBuildCosts
          unlocksUnits: [wireId],
          track: spec.track,
          availability: 'BOTH',
        })
      })
    }
  }

  const workers: CatalogJson['workers'] = races.map((race) => ({
    id: race,
    race,
    cost: { mineral: 1, gas: 0 },
    componentCount: 1,
  }))
  const transports: CatalogJson['transports'] = races.map((race) => ({
    id: race,
    race,
    cost: { mineral: 1, gas: 0 },
    componentCount: 1,
  }))
  const bases: CatalogJson['bases'] = races.map((race) => ({
    id: race,
    race,
    cost: { mineral: RACE_FLAT_COSTS[race].base[0], gas: RACE_FLAT_COSTS[race].base[1] },
    componentCount: 1,
  }))

  const raw: CatalogJson = {
    schemaVersion: 65,
    cards: [],
    units,
    planets: [],
    buildings,
    workers,
    transports,
    bases,
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    factionSheets: [],
    broodWarFactionSheets: [],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

describe('projectCatalog buildTracks / raceBuildCosts', () => {
  const buildCatalog = buildTracksCatalog()
  const projected = projectCatalog(buildCatalog, false)

  it('projects exactly 3 tracks per race with the expected building names', () => {
    expect(projected.buildTracks.terran.map((t) => t.buildingName)).toEqual([
      'Barracks',
      'Factory',
      'Starport',
    ])
    expect(projected.buildTracks.protoss.map((t) => t.buildingName)).toEqual([
      'Gateway',
      'Robotics Bay',
      'Stargate',
    ])
    expect(projected.buildTracks.zerg.map((t) => t.buildingName)).toEqual([
      'Spawning Pool',
      "Queen's Nest",
      'Spire',
    ])
  })

  it('resolves a spot unit (terran siege tank) to the RAW wire unitDefId, its printed name, and cost', () => {
    const factory = projected.buildTracks.terran.find((t) => t.track === 'SECOND')
    const siegeTank = factory?.units.find((u) => u.name === 'Siege Tank')
    // RAW wire id (`terran_siege_tank`), NOT the stripped model-registry id (`siegetank`) — see
    // `BuildableUnitDef`'s doc in `engine/types.ts`. Stripping only happens at model-lookup time.
    expect(siegeTank).toEqual({
      unitDefId: unitDefId('terran_siege_tank'),
      name: 'Siege Tank',
      cost: { crystal: 1, gas: 1 },
      level: 3, // Factory's third (last) entry — Vulture(1)/Goliath(2)/Siege Tank(3)
    })
    // The 3D model registry only recognizes the STRIPPED id — confirms `wireUnitTypeToDefId`
    // (applied at lookup time, e.g. `buildModels.tsx`'s `ModelView`) still resolves a real model.
    expect(
      Object.prototype.hasOwnProperty.call(
        UNIT_MODEL_DEFS,
        wireUnitTypeToDefId(siegeTank!.unitDefId),
      ),
    ).toBe(true)
  })

  it("orders each track's units by the unlocking building's level", () => {
    const barracks = projected.buildTracks.terran.find((t) => t.track === 'FIRST')
    expect(barracks?.units.map((u) => u.name)).toEqual(['Marine', 'Firebat', 'Ghost'])
  })

  it('projects raceBuildCosts (worker/transport {1,0} for all races; base per race)', () => {
    expect(projected.raceBuildCosts).toEqual({
      terran: {
        worker: { crystal: 1, gas: 0 },
        transport: { crystal: 1, gas: 0 },
        base: { crystal: 2, gas: 0 },
      },
      protoss: {
        worker: { crystal: 1, gas: 0 },
        transport: { crystal: 1, gas: 0 },
        base: { crystal: 2, gas: 0 },
      },
      zerg: {
        worker: { crystal: 1, gas: 0 },
        transport: { crystal: 1, gas: 0 },
        base: { crystal: 1, gas: 0 },
      },
    })
  })

  it('every buildTracks unitDefId, across all races, STRIPS to a known key of UNIT_MODEL_DEFS (live projection)', () => {
    // Live buildTracks ids are RAW wire ids (`terran_siege_tank`), never direct UNIT_MODEL_DEFS
    // keys — a consumer must strip via `wireUnitTypeToDefId` at the point of model lookup (see
    // `buildModels.tsx`'s `ModelView`) exactly as `unitDefSpaces.test.ts` pins as the contract.
    const races: Race[] = ['terran', 'protoss', 'zerg']
    for (const race of races) {
      for (const track of projected.buildTracks[race]) {
        for (const unit of track.units) {
          expect(
            Object.prototype.hasOwnProperty.call(
              UNIT_MODEL_DEFS,
              wireUnitTypeToDefId(unit.unitDefId),
            ),
            `${race}/${track.track}: ${unit.unitDefId} (${unit.name}) missing from UNIT_MODEL_DEFS after stripping`,
          ).toBe(true)
        }
      }
    }
  })

  it('every buildTracks unitDefId, across all races, is a known key of UNIT_MODEL_DEFS (mock fixture)', () => {
    const races: Race[] = ['terran', 'protoss', 'zerg']
    for (const race of races) {
      for (const track of mockCatalog.buildTracks[race]) {
        for (const unit of track.units) {
          expect(
            Object.prototype.hasOwnProperty.call(UNIT_MODEL_DEFS, unit.unitDefId),
            `${race}/${track.track}: ${unit.unitDefId} (${unit.name}) missing from UNIT_MODEL_DEFS`,
          ).toBe(true)
        }
      }
    }
  })

  // ── Iteration 5, Stream 8 part C (doc 09 §3.1/§5): the Buildings-page display map ────────────

  it('projects a flat buildings map keyed by BuildingDefId, carrying printedName/level/cost', () => {
    // buildTracksCatalog() below mints ids `${race}_${track}_${index+1}` — the FIRST track's
    // 3rd (last) unit is Ghost, unlocked by Barracks level 3.
    expect(projected.buildings['terran_first_3']).toEqual({
      id: 'terran_first_3',
      race: 'terran',
      printedName: 'Barracks',
      level: 3,
      cost: { crystal: 1, gas: 0 }, // buildTracksCatalog()'s fixed building cost, see that helper
    })
  })

  it('projects one buildings entry per catalog building, across every race', () => {
    const ids = Object.keys(projected.buildings)
    // 3 races x 3 tracks x 3 levels each (BUILD_TRACK_TABLE, this file's own fixture table).
    expect(ids.length).toBeGreaterThanOrEqual(9)
    expect(projected.buildings['protoss_first_1']?.race).toBe('protoss')
    expect(projected.buildings['zerg_first_1']?.race).toBe('zerg')
  })
})

// ── Iteration 5, Stream 8 part C (doc 09 §3.1/§5): the Modules-page display map ─────────────────

function moduleCatalog(): CatalogIndex {
  const modules: CatalogJson['modules'] = [
    {
      id: { race: 'TERRAN', type: 'SUPPLY' },
      cost: { mineral: 1, gas: 0 },
      componentCount: 4,
      abilities: [],
      availability: 'BOTH',
    },
    {
      id: { race: 'PROTOSS', type: 'SUPPLY' },
      cost: { mineral: 1, gas: 0 },
      componentCount: 3,
      abilities: [],
      availability: 'BOTH',
    },
    // Zerg has NO Supply module entry at all (MOD-BG-020) — the fixture deliberately omits it,
    // mirroring the real catalog rather than special-casing an empty cost.
  ]
  const raw: CatalogJson = {
    schemaVersion: 65,
    cards: [],
    units: [],
    planets: [],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules,
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    factionSheets: [],
    broodWarFactionSheets: [],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

describe('projectCatalog modules', () => {
  const projected = projectCatalog(moduleCatalog(), false)

  it('projects a modules map keyed by moduleCatalogKey(race, type), carrying cost', () => {
    expect(projected.modules[moduleCatalogKey('terran', 'SUPPLY')]).toEqual({
      race: 'terran',
      type: 'SUPPLY',
      cost: { crystal: 1, gas: 0 },
    })
    expect(projected.modules[moduleCatalogKey('protoss', 'SUPPLY')]).toEqual({
      race: 'protoss',
      type: 'SUPPLY',
      cost: { crystal: 1, gas: 0 },
    })
  })

  it('Zerg has no SUPPLY entry at all (MOD-BG-020) — an absence, not a zero-cost stand-in', () => {
    expect(projected.modules[moduleCatalogKey('zerg', 'SUPPLY')]).toBeUndefined()
  })
})

// ── Iteration 6, Stream U2 (doc 13 §4): componentCount / moduleSpaceLimit projections ──────────
// Every one of these is a NEW field the wire catalog already carries and the projection used to
// drop entirely. Each is added as a SIBLING map/field (`unitComponentCounts`,
// `moduleComponentCounts`, `moduleSpaceLimit`, `raceBuildComponentCounts`) rather than folded into
// `units`/`modules`/`raceBuildCosts` themselves, so every exact-shape `toEqual` pinned against
// those maps above stays untouched — see the last test in this block for a direct check of that.

function componentCountsCatalog(): CatalogIndex {
  const units: CatalogJson['units'] = [
    {
      id: 'zerg_zergling',
      race: 'ZERG',
      printedName: 'Zergling',
      cost: { mineral: 0, gas: 0 },
      componentCount: 9, // UNIT-BG-050's real Zergling count — proves this isn't hard-coded to 1
      type: 'GROUND',
      canTargetGround: true,
      canTargetFlying: false,
      supportValue: 0,
      assist: false,
      abilities: [],
      availability: 'BOTH',
    },
    {
      id: 'terran_marine',
      race: 'TERRAN',
      printedName: 'Marine',
      cost: { mineral: 0, gas: 0 },
      componentCount: 6,
      type: 'GROUND',
      canTargetGround: true,
      canTargetFlying: false,
      supportValue: 0,
      assist: false,
      abilities: [],
      availability: 'BOTH',
    },
    {
      id: 'protoss_carrier',
      race: 'PROTOSS',
      printedName: 'Carrier',
      cost: { mineral: 1, gas: 1 },
      componentCount: 3,
      type: 'FLYING',
      canTargetGround: false,
      canTargetFlying: true,
      supportValue: 0,
      assist: false,
      abilities: [],
      availability: 'BOTH',
    },
  ]
  const modules: CatalogJson['modules'] = [
    {
      id: { race: 'TERRAN', type: 'SUPPLY' },
      cost: { mineral: 1, gas: 0 },
      componentCount: 4,
      abilities: [],
      availability: 'BOTH',
    },
    {
      id: { race: 'PROTOSS', type: 'SUPPLY' },
      cost: { mineral: 1, gas: 0 },
      componentCount: 3,
      abilities: [],
      availability: 'BOTH',
    },
    {
      id: { race: 'ZERG', type: 'RESEARCH_AND_DEVELOPMENT' },
      cost: { mineral: 1, gas: 0 },
      componentCount: 3,
      abilities: [],
      availability: 'BOTH',
    },
  ]
  const raceDef = (
    race: 'TERRAN' | 'PROTOSS' | 'ZERG',
    mineral: number,
    componentCount: number,
  ) => ({
    id: race,
    race,
    cost: { mineral, gas: 0 },
    componentCount,
  })
  const workers: CatalogJson['workers'] = [
    raceDef('TERRAN', 1, 15),
    raceDef('PROTOSS', 1, 15),
    raceDef('ZERG', 1, 15),
  ]
  const transports: CatalogJson['transports'] = [
    raceDef('TERRAN', 1, 7),
    raceDef('PROTOSS', 1, 7),
    raceDef('ZERG', 1, 7),
  ]
  const bases: CatalogJson['bases'] = [
    raceDef('TERRAN', 2, 6),
    raceDef('PROTOSS', 2, 6),
    raceDef('ZERG', 1, 6),
  ]

  const raw: CatalogJson = {
    schemaVersion: 65,
    cards: [],
    units,
    planets: [],
    buildings: [],
    workers,
    transports,
    bases,
    modules,
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    specialVictoryObjectives: [],
    // Deliberately omits every ZERG sheet — proves `projectModuleSpaceLimit` records an ABSENCE
    // rather than a guessed 0 for a race the wire catalog carries no Faction Sheet for. Both
    // factions of each present race are given, and they AGREE: the projection publishes a race
    // only when they do (see `projectCatalog.ts`'s own note).
    factionSheets: (['RAYNOR', 'MENGSK', 'ALDARIS', 'TASSADAR'] as const).map((id) => ({
      id,
      normalOrderTokenCounts: [],
      specialOrderTokenCounts: [],
      combatCardHandLimit: 6,
      startingUnits: [],
      startingWorkers: 0,
      startingTransports: 0,
      moduleSpaceLimit: 5,
      defendOrderTokenCount: 0,
    })),
    broodWarFactionSheets: [],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
  }
  return new CatalogIndex(raw)
}

/** A Faction Sheet carrying only the module-space cap the suite above reads. */
function capSheet(id: Faction, moduleSpaceLimit: number): NonNullable<CatalogJson['factionSheets']>[number] {
  return {
    id,
    normalOrderTokenCounts: [],
    specialOrderTokenCounts: [],
    combatCardHandLimit: 0,
    startingUnits: [],
    startingWorkers: 0,
    startingTransports: 0,
    moduleSpaceLimit,
    defendOrderTokenCount: 0,
  }
}

describe('projectCatalog componentCount / moduleSpaceLimit projections (Iteration 6, U2, doc 13 §4)', () => {
  const projected = projectCatalog(componentCountsCatalog(), false)

  it("projects per-unit-type stock-cap maximums (UNIT-BG-050's componentCount), keyed by the same UnitDefId space as `units`", () => {
    expect(projected.unitComponentCounts).toEqual({
      zerg_zergling: 9,
      terran_marine: 6,
      protoss_carrier: 3,
    })
  })

  it('projects per-module-type stock-cap maximums, keyed by moduleCatalogKey(race, type) — the same key `modules` uses', () => {
    expect(projected.moduleComponentCounts).toEqual({
      [moduleCatalogKey('terran', 'SUPPLY')]: 4,
      [moduleCatalogKey('protoss', 'SUPPLY')]: 3,
      [moduleCatalogKey('zerg', 'RESEARCH_AND_DEVELOPMENT')]: 3,
    })
  })

  it('projects the race-wide module-space cap (MOD-BG-010) live from the catalog, not hard-coded', () => {
    expect(projected.moduleSpaceLimit).toEqual({ terran: 5, protoss: 5 })
  })

  it('records a race missing from the wire moduleSpaceLimit as ABSENT, never a guessed 0', () => {
    expect(projected.moduleSpaceLimit?.zerg).toBeUndefined()
    expect(Object.keys(projected.moduleSpaceLimit ?? {}).sort()).toEqual(['protoss', 'terran'])
  })

  it("omits a race whose two factions DISAGREE rather than silently picking one side's number", () => {
    // Catalog schemaVersion 65 made the cap per-faction precisely so a Brood War Leadership card
    // could change it for one faction of a race and not the other. This projection is still keyed
    // by race, so a disagreement has no correct single answer — and inventing one would put a wrong
    // `<inPlay>/<total>` denominator on a player card, which reads as fact.
    const raw = { ...componentCountsCatalog().raw, factionSheets: [capSheet('RAYNOR', 5), capSheet('MENGSK', 6)] }
    expect(projectCatalog(new CatalogIndex(raw), false).moduleSpaceLimit?.terran).toBeUndefined()
  })

  it('projects worker/transport/base stock-cap maximums (15/7/6), identical across races, read live', () => {
    expect(projected.raceBuildComponentCounts).toEqual({
      terran: { worker: 15, transport: 7, base: 6 },
      protoss: { worker: 15, transport: 7, base: 6 },
      zerg: { worker: 15, transport: 7, base: 6 },
    })
  })

  it('never folds componentCount into the existing units map — the pinned {id, name, assist} shape stays untouched', () => {
    for (const u of Object.values(projected.units)) {
      expect(u).not.toHaveProperty('componentCount')
      expect(Object.keys(u).sort()).toEqual(['assist', 'id', 'name'])
    }
  })
})

// ── uiRaceToWireRace / wireRaceToUiRace ──────────────────────────────────────────────────────

describe('uiRaceToWireRace / wireRaceToUiRace', () => {
  it('round-trips every race both directions', () => {
    const races: Race[] = ['terran', 'protoss', 'zerg']
    for (const race of races) {
      expect(wireRaceToUiRace(uiRaceToWireRace(race))).toBe(race)
    }
  })

  it('maps to the expected wire spelling', () => {
    expect(uiRaceToWireRace('terran')).toBe('TERRAN')
    expect(uiRaceToWireRace('protoss')).toBe('PROTOSS')
    expect(uiRaceToWireRace('zerg')).toBe('ZERG')
  })
})

// ── Iteration 6, Stream H2 (doc `.../iteration6/10-technology-purchase.md` §5.1) ────────────────
//
// The id-space bridge, and the two pins the doc asks for by name. A `PurchaseTechnology` gives the
// client ONLY a `techName` (space 1); `<Card>` needs a `CardId` (space 2); the art manifest resolves
// by printed name (space 3). The Iteration-4 postmortem's bug — one consumer keyed on a stripped id
// while everyone else used the raw one — survived a fully green suite, so these are deliberate.

function technologyCatalog(cards: CatalogJson['cards']): CatalogIndex {
  const raw: CatalogJson = {
    schemaVersion: 65,
    cards,
    units: [],
    planets: [],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    factionSheets: [],
    broodWarFactionSheets: [],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

const techCard = (
  id: number,
  name: string,
  mineral: number,
  gas: number,
): CatalogJson['cards'][number] => ({
  kind: 'TechnologyCard',
  id,
  printedName: name,
  techName: name,
  cost: { mineral, gas },
  outcome: { kind: 'PermanentPlayAreaEffect' },
  cardText: '',
  availability: 'BOTH',
})

describe('projectCatalog technologyCardIds (doc 10 §5.1)', () => {
  it('maps a technology card`s techName to its CardId', () => {
    const c = projectCatalog(catalog, false)
    // The sample catalog's one TechnologyCard: 'Bunker', id 31, riding in RAYNOR's own pool.
    expect(c.technologyCardIds?.['Bunker']).toBe(cardId(31))
  })

  it('names only TECHNOLOGY cards — a Standard/Reinforcement card never enters this map', () => {
    const c = projectCatalog(catalog, false)
    // [merge M13←U2] Still EXHAUSTIVE, deliberately: U2 added two more `TechnologyCard`s to the
    // shared `sampleCatalog` fixture (unit-unlocking ones, for `technologyUnlockedUnits`) after
    // this stream branched. The list grows with the fixture's technology cards and with nothing
    // else — which is exactly what this test is pinning.
    expect(Object.keys(c.technologyCardIds ?? {})).toEqual([
      'Bunker',
      'Khaydarin Amulet',
      'Anabolic Synthesis',
    ])
    expect(c.technologyCardIds?.['Assault']).toBeUndefined() // a Standard card in the same catalog
  })

  /**
   * §5.1's identity assumption, pinned: `printedName === techName` for every technology card
   * (`CatalogFixtures` builds each as `new CardDef.TechnologyCard(id, spec.name(), spec.name(), …)`).
   * The art manifest resolves BY PRINTED NAME while `legal` names technologies BY techName — the day
   * those diverge, art silently mis-resolves, so this must fail loudly instead.
   */
  it('pins printedName === techName for every technology card in the catalog', () => {
    for (const card of catalog.raw.cards ?? []) {
      if (card.kind !== 'TechnologyCard') continue
      expect(card.printedName).toBe(card.techName)
    }
  })

  /**
   * Id-space pin (1 → 2): a `techName` resolves to exactly ONE `CardDef`, and that `CardDef` is the
   * one the map names. Mirrors `unitDefSpaces.test.ts`'s role for the unit id spaces.
   */
  it('id-space pin: every named CardId resolves to exactly one CardDef, with the matching name', () => {
    const c = projectCatalog(catalog, false)
    for (const [techName, id] of Object.entries(c.technologyCardIds ?? {})) {
      const matching = Object.values(c.cards).filter((def) => def.id === id)
      expect(matching).toHaveLength(1)
      expect(matching[0]!.name).toBe(techName)
    }
  })

  /**
   * Doc 10 §5's ambiguity, from the id side: the shipped catalog carries several cards for one
   * printed name at DIFFERENT costs. The map picks the LOWEST id — mirroring the engine's own choice
   * of representative copy — so the face shown is the design the engine would price.
   *
   * **This map is display-only.** Nothing reads a cost through it; that is exactly why two designs
   * disagreeing on price is harmless here (the cost comes from the offered command's own payment,
   * `live/technologyCost.ts`). If a future change starts pricing through this map, this comment and
   * `technologyCost`'s own tests are the two places that say why it must not.
   */
  it('picks the LOWEST CardId when one techName has several copies at different costs', () => {
    const projected = projectCatalog(
      technologyCatalog([
        techCard(77, 'Cloaking Field', 0, 2),
        techCard(42, 'Cloaking Field', 0, 1),
      ]),
      false,
    )
    expect(projected.technologyCardIds?.['Cloaking Field']).toBe(cardId(42))
  })

  it('mock mode carries an empty map (the Technology page is live-only, doc 10 §10)', () => {
    expect(mockCatalog.technologyCardIds).toEqual({})
  })
})

describe('projectCatalog — play-area technology CardIds (doc 10 §9.2 item 3)', () => {
  /**
   * `LocalPlayerState.playAreaTechnologies` (a NEW field, Stream H3) carries `CardId`s straight
   * off the wire — `<TechnologiesInPlay>` feeds them directly into `<Card id={…}>`, reading through
   * the SAME `Catalog.cards` map every other card kind already shares. Unlike event cards
   * (`uiEventCardId`/`EVENT_CARD_ID_OFFSET`), a technology `CardId` needs no namespacing: it
   * arrives in the same `catalog.raw.cards` list as combat cards, with its own native id, so this
   * pins that a play-area technology's id (a) resolves to a real `CardDef` and (b) can never
   * collide with the namespaced event range.
   */
  it('a technology CardId resolves to exactly one CardDef, with no collision against combat/event ids', () => {
    const c = projectCatalog(catalog, false)
    // id 31 = 'Bunker', a TechnologyCard riding in RAYNOR's factionCardPool right behind combat
    // card 30 — the same shared pool entry, but a completely distinct CardId, resolving to its
    // own CardDef through the ordinary flat `cards` map (no offset, no second lookup).
    expect(c.cards[cardId(31)]).toMatchObject({ id: 31, name: 'Bunker' })
    expect(cardId(31)).not.toBe(cardId(30)) // distinct from the combat card sharing its pool entry
    expect(31).toBeLessThan(EVENT_CARD_ID_OFFSET) // distinct namespace from any event-card id
  })
})

// ── Iteration 6, Stream J6 (doc `.../iteration6/12-inventory-overlay.md` §7.2, doc
// `.../iteration6/13-upstream-and-mirror-work.md` §2) — CardId-exact technology pricing, and the
// per-faction technology roster the Inventory's "Available" area reads.

describe('projectCatalog — CardDef.cost, keyed by CardId not name (doc 13 §2)', () => {
  it('projects a technology card`s printed cost onto CardDef.cost', () => {
    const c = projectCatalog(catalog, false)
    // id 31 = 'Bunker', cost {mineral: 1, gas: 0} in the sample catalog.
    expect(c.cards[cardId(31)]!.cost).toEqual({ crystal: 1, gas: 0 })
  })

  it('leaves cost undefined for combat/reinforcement cards — they carry no printed resource cost', () => {
    const c = projectCatalog(catalog, false)
    expect(c.cards[cardId(5)]!.cost).toBeUndefined() // 'Assault', a Standard combat card
    expect(c.cards[cardId(8)]!.cost).toBeUndefined() // 'Backup', a Reinforcement card
  })

  it('prices two SAME-NAMED technology designs DIFFERENTLY, by their own CardId — the Cloaking Field trap', () => {
    const c = projectCatalog(
      technologyCatalog([
        techCard(42, 'Cloaking Field', 0, 1),
        techCard(77, 'Cloaking Field', 0, 2),
      ]),
      false,
    )
    expect(c.cards[cardId(42)]!.cost).toEqual({ crystal: 0, gas: 1 })
    expect(c.cards[cardId(77)]!.cost).toEqual({ crystal: 0, gas: 2 })
    // Unlike `technologyCardIds` (display-only, lowest-id-per-name), THIS field disagrees between
    // the two ids on purpose — that disagreement is the whole point.
    expect(c.cards[cardId(42)]!.cost).not.toEqual(c.cards[cardId(77)]!.cost)
  })
})

describe('projectCatalog — factionTechnologyCardIds (doc 12 §7.3)', () => {
  it('lists RAYNOR`s own technology CardIds — a scan of factionCardPool filtered to TechnologyCard', () => {
    const c = projectCatalog(catalog, false)
    // RAYNOR's pool is [30 (combat), 31 (Bunker, technology)] in the sample catalog.
    expect(c.factionTechnologyCardIds?.RAYNOR).toEqual([cardId(31)])
  })

  it('never includes a combat card id, even though it shares the same pool entry', () => {
    const c = projectCatalog(catalog, false)
    expect(c.factionTechnologyCardIds?.RAYNOR).not.toContain(cardId(30))
  })

  it('a faction absent from factionCardPool is simply absent from the map — never a guessed empty array', () => {
    const c = projectCatalog(catalog, false)
    expect(c.factionTechnologyCardIds?.KERRIGAN).toBeUndefined()
  })

  it('mock mode carries an empty map (the Inventory Technology page is live-only, doc 12 §8)', () => {
    expect(mockCatalog.factionTechnologyCardIds).toEqual({})
  })
})

// [Iteration 7, Stream 0, doc 01 §4 Gap 3 / §3.5] `Catalog.startingForces` — for ALL SIX factions,
// read from `CatalogIndex.startingUnits`/`startingWorkers`/`startingTransports` (real wire data,
// not a gap needing an upstream request; see doc 01 §3.5's research). Consumer: the faction picker
// (doc 02) only — `live/**` reads `CatalogIndex` directly instead (doc 06 §1, M0.3).
//
// Catalog schemaVersion 65 (Brood War) moved all three of those tables onto the per-faction
// `factionSheets`, so the fixtures below build sheets instead of three parallel `IdValue` arrays.
// `CatalogIndex`'s accessors kept their names and signatures, which is why nothing under test
// changed shape.
describe('projectCatalog — startingForces (doc 01 §4 Gap 3 / §3.5)', () => {
  /** `sampleCatalog()`'s raw catalog, indexed a SECOND time with real `startingUnits`/
   *  `startingWorkers`/`startingTransports` tables — `CatalogIndex` reads these at CONSTRUCTION
   *  time, so mutating an already-built `CatalogIndex.raw` after the fact wouldn't take effect. */
  function startingForcesCatalog(sheets: CatalogJson['factionSheets']): CatalogIndex {
    return new CatalogIndex({ ...sampleCatalog().raw, factionSheets: sheets })
  }

  /** One Faction Sheet row. The engine's Brood War catalog folded `startingUnits`/
   *  `startingWorkers`/`startingTransports` out of three per-faction top-level tables and onto
   *  this row, so a fixture that omits a faction now omits its whole SHEET rather than three
   *  separate entries — which is what the degrade case below actually exercises. */
  function forcesSheet(
    id: Faction,
    units: string[],
    workers: number,
    transports: number,
  ): CatalogJson['factionSheets'][number] {
    return {
      id,
      normalOrderTokenCounts: [],
      specialOrderTokenCounts: [],
      combatCardHandLimit: 6,
      startingUnits: units,
      startingWorkers: workers,
      startingTransports: transports,
      moduleSpaceLimit: 5,
      defendOrderTokenCount: 0,
    }
  }

  it('projects units/workers/transports for all six factions, keyed by the wire Faction', () => {
    const c = projectCatalog(
      startingForcesCatalog([
        forcesSheet('RAYNOR', ['terran_marine', 'terran_marine', 'terran_firebat'], 8, 1),
        forcesSheet('MENGSK', ['terran_marine'], 8, 1),
        forcesSheet('KERRIGAN', ['zerg_zergling', 'zerg_zergling'], 8, 1),
        forcesSheet('OVERMIND', ['zerg_zergling'], 8, 1),
        forcesSheet('ALDARIS', [], 8, 1),
        forcesSheet('TASSADAR', [], 8, 1),
      ]),
      false,
    )
    expect(Object.keys(c.startingForces!).sort()).toEqual([
      'ALDARIS',
      'KERRIGAN',
      'MENGSK',
      'OVERMIND',
      'RAYNOR',
      'TASSADAR',
    ])
    expect(c.startingForces!.RAYNOR).toEqual({
      units: ['terran_marine', 'terran_marine', 'terran_firebat'],
      workers: 8,
      transports: 1,
    })
    expect(c.startingForces!.ALDARIS).toEqual({ units: [], workers: 8, transports: 1 })
  })

  it('the projected unit ids cross-reference Catalog.units for a printed name — no separate name resolution needed', () => {
    const c = projectCatalog(
      startingForcesCatalog([forcesSheet('RAYNOR', ['terran_marine', 'terran_firebat'], 8, 1)]),
      false,
    )
    const names = c.startingForces!.RAYNOR.units.map((id) => c.units[unitDefId(id)]?.name)
    expect(names).toEqual(['Marine', 'Firebat'])
  })

  it('degrades workers/transports to 0 (never fabricated further) for a faction the catalog omits an entry for', () => {
    const c = projectCatalog(
      startingForcesCatalog([forcesSheet('RAYNOR', [], 8, 1)]), // every other faction's sheet omitted
      false,
    )
    expect(c.startingForces!.KERRIGAN).toEqual({ units: [], workers: 0, transports: 0 })
  })

  it("mock mode's Catalog carries no startingForces (the picker is live-only, doc 02)", () => {
    expect(mockCatalog.startingForces).toBeUndefined()
  })
})

// ── [Iteration 11, M3] `wireEventCardId` — the inverse of `uiEventCardId` ─────────────────────
// APPEND-ONLY section with its own import; nothing above this line is touched.
import { wireEventCardId } from './projectCatalog'

describe('wireEventCardId (iteration 11, M3) — the ui CardId → engine EventCardId inverse', () => {
  it('round-trips every event card in the served catalog', () => {
    for (const ev of catalog.raw.eventCards) {
      expect(wireEventCardId(uiEventCardId(ev.id))).toBe(ev.id)
    }
  })

  it('is `undefined` for a ui CardId outside the event-card namespace, so the two can never be confused', () => {
    for (const wire of catalog.raw.cards) expect(wireEventCardId(wire.id)).toBeUndefined()
    expect(wireEventCardId(EVENT_CARD_ID_OFFSET - 1)).toBeUndefined()
    expect(wireEventCardId(EVENT_CARD_ID_OFFSET)).toBe(0)
  })
})

/**
 * End-to-end for the Brood War reprint split (reported: *"ui-browser uses ONLY combat card assets
 * from broodwar"*). The resolvers are unit-tested in `cardArtManifest.test.ts` /
 * `technologyArtManifest.test.ts`; what this pins is that `projectCatalog` actually FORWARDS each
 * card's `availability`, which is the one wire that, if cut, silently restores the defect — both
 * cards would still resolve, just to the same face.
 */
describe('projectCatalog — base vs Brood War card art', () => {
  // Two cards sharing one printed name, as a schema-65 catalog really carries them: the catalog's
  // own BASE_ONLY/BROOD_WAR_ONLY pair for "Protoss Combat 1", plus a BOTH card the expansion left
  // alone, in one faction's pool.
  const reprintCatalog = new CatalogIndex({
    cards: [
      { kind: 'Standard', id: 1, printedName: 'Protoss Combat 1', availability: 'BASE_ONLY' },
      { kind: 'Standard', id: 2, printedName: 'Protoss Combat 1', availability: 'BROOD_WAR_ONLY' },
      { kind: 'Standard', id: 3, printedName: 'Protoss Combat 3', availability: 'BOTH' },
    ],
    factionCardPool: [{ id: 'ALDARIS' as Faction, value: [1, 2, 3] }],
  } as unknown as CatalogJson)

  it('gives the two printings of one name two different faces', () => {
    const c = projectCatalog(reprintCatalog, false)
    const base = c.cards[cardId(1)]
    const bw = c.cards[cardId(2)]

    expect(base?.art).toBe('/assets/cards/combat/aldaris/1-base.jpg')
    expect(bw?.art).toBe('/assets/cards/combat/aldaris/1.jpg')
    expect(base?.art).not.toBe(bw?.art)
  })

  it('leaves a card the expansion did not reprint on the shared face', () => {
    const c = projectCatalog(reprintCatalog, false)
    expect(c.cards[cardId(3)]?.art).toBe('/assets/cards/combat/aldaris/3.jpg')
  })
})

// [Iteration 17] The live defect this closes: Terran units appeared duplicated in the Inventory.
// Two independent causes, both from the schema-65 catch-up, so both are pinned here against a
// fixture shaped like the real catalog rather than a minimal one. (Ported from the branch that
// first fixed it; the availability half is rewritten against the real `projectCatalog(catalog,
// broodWar)` signature, since `CatalogIndex` has no ruleset of its own to ask.)
describe('projectCatalog buildTracks — Brood War duplication (catalog schemaVersion 65)', () => {
  /**
   * Terran FIRST as the real catalog actually carries it: the base-game levels AND the Brood War
   * ones, at the SAME level numbers, because the Brood War buildings REPLACE base levels rather
   * than extending the track (`SET-BW-007`). The Brood War unlock lists are also CUMULATIVE —
   * level 3 re-lists everything level 2 unlocked (`BLG-BW-095`).
   */
  function terranFirstTrackCatalog(): CatalogIndex {
    const unit = (id: string): CatalogJson['units'][number] => ({
      id,
      race: 'TERRAN',
      printedName: id,
      cost: { mineral: 1, gas: 0 },
      componentCount: 1,
      type: 'GROUND',
      canTargetGround: true,
      canTargetFlying: false,
      supportValue: 0,
      assist: false,
      abilities: [],
      availability: 'BOTH',
    })
    const building = (
      id: string,
      level: number,
      unlocksUnits: string[],
      availability: CatalogJson['buildings'][number]['availability'],
    ): CatalogJson['buildings'][number] => ({
      id,
      race: 'TERRAN',
      printedName: 'Barracks',
      level,
      cost: { mineral: 1, gas: 0 },
      unlocksUnits,
      track: 'FIRST',
      availability,
    })
    return new CatalogIndex({
      ...buildTracksCatalog().raw,
      units: ['terran_marine', 'terran_firebat', 'terran_medic', 'terran_ghost'].map(unit),
      buildings: [
        building('terran_barracks_1', 1, ['terran_marine'], 'BOTH'),
        building('terran_barracks_2', 2, ['terran_firebat'], 'BASE_ONLY'),
        building(
          'terran_barracks_2_bw',
          2,
          ['terran_marine', 'terran_firebat', 'terran_medic'],
          'BROOD_WAR_ONLY',
        ),
        building('terran_barracks_3', 3, ['terran_ghost'], 'BASE_ONLY'),
        building(
          'terran_barracks_3_bw',
          3,
          ['terran_marine', 'terran_firebat', 'terran_medic', 'terran_ghost'],
          'BROOD_WAR_ONLY',
        ),
      ],
    })
  }

  const first = (catalog: CatalogIndex, broodWar: boolean) =>
    projectCatalog(catalog, broodWar).buildTracks.terran.find((t) => t.track === 'FIRST')!

  it('a BASE-ruleset game lists each unit ONCE, from the base buildings only', () => {
    // Cause 1 — the availability filter. The catalog carries BOTH rulesets' buildings; without
    // the filter the base and Brood War buildings at the same level are both projected, and
    // Marine appeared three times, Firebat three times, Medic and Ghost twice. Medic is the
    // load-bearing assertion: it is a `BROOD_WAR_ONLY` unit reachable ONLY through the Brood War
    // barracks, so its presence in a base game is not a duplicate but a unit that does not exist.
    const track = first(terranFirstTrackCatalog(), false)
    expect(track.units.map((u) => u.unitDefId)).toEqual([
      'terran_marine',
      'terran_firebat',
      'terran_ghost',
    ])
    expect(track.units.map((u) => u.level)).toEqual([1, 2, 3])
  })

  it('a BROOD WAR game lists each unit once too, at its LOWEST unlocking level', () => {
    // Cause 2 — the cumulative unlock lists. Even after the availability filter a unit
    // legitimately appears at several levels of one track. `availableBuildTracks` gates on
    // `unit.level <= builtLevel`, so keeping the HIGHER level would leave a unit locked after the
    // player has genuinely unlocked it: lowest-level is the only correct answer, not merely the
    // deduplicating one. Note the base-only levels are gone in exchange.
    const track = first(terranFirstTrackCatalog(), true)
    expect(track.units.map((u) => u.unitDefId)).toEqual([
      'terran_marine',
      'terran_firebat',
      'terran_medic',
      'terran_ghost',
    ])
    expect(track.units.map((u) => u.level)).toEqual([1, 2, 2, 3])
  })

  it('no unit id ever repeats within a track, under either ruleset', () => {
    for (const broodWar of [false, true]) {
      for (const track of projectCatalog(terranFirstTrackCatalog(), broodWar).buildTracks.terran) {
        const ids = track.units.map((u) => u.unitDefId)
        expect(new Set(ids).size, `${track.track} broodWar=${broodWar}: ${ids.join(', ')}`).toBe(
          ids.length,
        )
      }
    }
  })

  /**
   * Issue #65 — the same availability filter, on the OTHER map. `Catalog.buildings` used to keep
   * every printing, which is harmless for a read by id but not for `buildingsModulesRoster.ts`'s
   * search by `(race, printedName, level)`: that triple matched both printings and took the first,
   * so a Brood War game's Buildings page offered `terran_barracks_2` and nothing the player dragged
   * out of it ever matched a legal `PurchaseBuildingOrModule`.
   */
  it("the buildings map carries ONE printing per level — this ruleset's", () => {
    const catalog = terranFirstTrackCatalog()

    const base = projectCatalog(catalog, false).buildings
    expect(Object.keys(base).sort()).toEqual([
      'terran_barracks_1',
      'terran_barracks_2',
      'terran_barracks_3',
    ])

    const broodWar = projectCatalog(catalog, true).buildings
    expect(Object.keys(broodWar).sort()).toEqual([
      'terran_barracks_1',
      'terran_barracks_2_bw',
      'terran_barracks_3_bw',
    ])
  })

  it('never leaves two entries sharing a (race, printedName, level) — the triple the roster searches by', () => {
    for (const broodWar of [false, true]) {
      const entries = Object.values(projectCatalog(terranFirstTrackCatalog(), broodWar).buildings)
      const triples = entries.map((b) => `${b.race}|${b.printedName}|${b.level}`)
      expect(new Set(triples).size, `broodWar=${broodWar}: ${triples.join(', ')}`).toBe(
        triples.length,
      )
    }
  })

  it('keeps every building in the map too when the catalog predates schemaVersion 65', () => {
    const raw = terranFirstTrackCatalog().raw
    const noAvailability = {
      ...raw,
      buildings: raw.buildings.map(({ availability: _availability, ...rest }) => rest),
    } as unknown as CatalogJson
    expect(Object.keys(projectCatalog(new CatalogIndex(noAvailability), false).buildings)).toHaveLength(
      raw.buildings.length,
    )
  })

  it('keeps every building when the catalog predates schemaVersion 65 and carries no availability', () => {
    // The tolerance `projectBuildTracks` documents: `server` may still export a pre-65 catalog.
    // An absent `availability` must read as `BOTH` (keep), never as "filtered out" — the failure
    // mode there is an EMPTY Inventory, which is worse than a duplicated one.
    const raw = terranFirstTrackCatalog().raw
    const noAvailability = {
      ...raw,
      buildings: raw.buildings.map(({ availability: _availability, ...rest }) => rest),
    } as unknown as CatalogJson
    const track = first(new CatalogIndex(noAvailability), false)
    expect(track.units.length).toBeGreaterThan(0)
  })
})

// [Audit follow-up] `projectModuleSpaceLimit` omits a race whose two factions disagree rather
// than silently picking one — the behaviour exists but nothing pinned it.
describe('projectCatalog moduleSpaceLimit — a race whose two factions disagree', () => {
  it('omits the race rather than silently picking one side', () => {
    const raw = buildTracksCatalog().raw
    const sheet = (id: 'RAYNOR' | 'MENGSK', moduleSpaceLimit: number) => ({
      id,
      normalOrderTokenCounts: [],
      specialOrderTokenCounts: [],
      combatCardHandLimit: 8,
      startingUnits: [],
      startingWorkers: 0,
      startingTransports: 0,
      moduleSpaceLimit,
      defendOrderTokenCount: 0,
    })
    const projected = projectCatalog(
      new CatalogIndex({ ...raw, factionSheets: [sheet('RAYNOR', 5), sheet('MENGSK', 4)] }),
      false,
    )
    expect(projected.moduleSpaceLimit?.terran).toBeUndefined()
  })
})

// `Catalog.leadershipCards` — every printed Brood War Leadership card, per faction, all stages, in
// catalog order, read from the raw catalog's `leadershipCards` table. Consumer: the Setup picker
// (`hud/setup/leadershipDeckModel.ts`) — its Stage I preview and the Stage I choice.
describe('projectCatalog — leadershipCards (SET-BW-075 / LEAD-BW-*)', () => {
  // The Leadership library is projected under BOTH rulesets (the catalog carries it regardless);
  // `true` here only names the game these cards are for.
  const projectBroodWar = (catalog: CatalogIndex) => projectCatalog(catalog, true)

  type LeadershipRow = CatalogJson['leadershipCards'][number]
  function row(
    faction: Faction,
    stage: LeadershipRow['stage'],
    index: number,
    printedName: string,
    over: Partial<LeadershipRow> = {},
  ): LeadershipRow {
    return {
      id: { faction, stage, index },
      faction,
      stage,
      printedName,
      startingUnits: [],
      startingWorkers: 0,
      startingTransports: 0,
      cardText: `${printedName} text.`,
      specialVictoryTrait: false,
      heroTrait: false,
      keepInPlayArea: false,
      effects: [],
      ...over,
    }
  }
  function withLeadership(cards: LeadershipRow[]): CatalogIndex {
    return new CatalogIndex({ ...sampleCatalog().raw, leadershipCards: cards })
  }

  it('projects every faction (an empty list for one with no rows), keeping catalog order and every printed field', () => {
    const c = projectBroodWar(
      withLeadership([
        row('RAYNOR', 'I', 0, 'Covert Operations', {
          startingUnits: ['terran_marine', 'terran_marine', 'terran_firebat'],
          startingWorkers: 7,
          startingTransports: 1,
          keepInPlayArea: true,
          effects: [{ kind: 'HoldsUnitsOffBoardMovableDuringMobilizeAndBuildableToCard' }],
        }),
        row('RAYNOR', 'II', 0, 'Jim Raynor', {
          heroTrait: true,
          keepInPlayArea: true,
          effects: [{ kind: 'GrantsHero' }],
        }),
        row('RAYNOR', 'I', 2, "Raynor's Raiders", {
          specialVictoryTrait: true,
          keepInPlayArea: true,
        }),
      ]),
    )
    expect(Object.keys(c.leadershipCards!).sort()).toEqual([
      'ALDARIS',
      'KERRIGAN',
      'MENGSK',
      'OVERMIND',
      'RAYNOR',
      'TASSADAR',
    ])
    expect(c.leadershipCards!.MENGSK).toEqual([])
    expect(c.leadershipCards!.RAYNOR.map((l) => [l.stage, l.index, l.name])).toEqual([
      ['I', 0, 'Covert Operations'],
      ['II', 0, 'Jim Raynor'],
      ['I', 2, "Raynor's Raiders"],
    ])
    expect(c.leadershipCards!.RAYNOR[0]).toEqual({
      faction: 'RAYNOR',
      stage: 'I',
      index: 0,
      cardId: cardId(uiLeadershipCardId('RAYNOR', 'I', 0)),
      name: 'Covert Operations',
      text: 'Covert Operations text.',
      startingUnits: ['terran_marine', 'terran_marine', 'terran_firebat'],
      startingWorkers: 7,
      startingTransports: 1,
      specialVictoryTrait: false,
      heroTrait: false,
      keepInPlayArea: true,
      extraChoice: 'none',
    })
    expect(c.leadershipCards!.RAYNOR[1]!.heroTrait).toBe(true)
    expect(c.leadershipCards!.RAYNOR[2]!.specialVictoryTrait).toBe(true)
  })

  it('classifies extraChoice from the FIRST effect kind: Arcturus optional, Storage Facilities mandatory, everything else none', () => {
    const c = projectBroodWar(
      withLeadership([
        row('MENGSK', 'I', 0, 'Emperor Arcturus I', {
          effects: [{ kind: 'SelectsOwnStartingPlanetsAndMayReassignFirstPlayer' }],
        }),
        row('RAYNOR', 'I', 1, 'Storage Facilities', {
          effects: [
            {
              kind: 'GrantsResourceTokensAtGameStartAndEachRegroupingPhase',
              atGameStart: 3,
              maxPerRegroupingPhase: 3,
            },
          ],
        }),
        row('OVERMIND', 'I', 1, 'Endless Hunger', {
          effects: [{ kind: 'GrantsPermanentResources' }],
        }),
        row('TASSADAR', 'I', 2, 'Domination', { specialVictoryTrait: true }), // no effect at all
      ]),
    )
    expect(c.leadershipCards!.MENGSK[0]!.extraChoice).toBe('optional')
    expect(c.leadershipCards!.RAYNOR[0]!.extraChoice).toBe('mandatory')
    expect(c.leadershipCards!.OVERMIND[0]!.extraChoice).toBe('none')
    expect(c.leadershipCards!.TASSADAR[0]!.extraChoice).toBe('none')
  })

  it('the projected unit ids cross-reference Catalog.units for a printed name — the same convention as startingForces', () => {
    const c = projectBroodWar(
      withLeadership([
        row('RAYNOR', 'I', 0, 'Covert Operations', {
          startingUnits: ['terran_marine', 'terran_firebat'],
        }),
      ]),
    )
    expect(
      c.leadershipCards!.RAYNOR[0]!.startingUnits.map((id) => c.units[unitDefId(id)]?.name),
    ).toEqual(['Marine', 'Firebat'])
  })

  it('a catalog with no leadershipCards table at all projects six empty lists — never a fabricated card', () => {
    const c = projectBroodWar(sampleCatalog())
    expect(Object.values(c.leadershipCards!).every((cards) => cards.length === 0)).toBe(true)
  })

  it('registers every card in Catalog.cards under its namespaced id, with the REAL scan resolved by (faction, stage, index) — never by printed name', () => {
    const c = projectBroodWar(
      withLeadership([
        row('MENGSK', 'I', 2, 'The Sons Of Korhal'),
        row('KERRIGAN', 'I', 1, 'Glimpse Of The Future'), // the scan is worded "Glimpse The Future"
        row('RAYNOR', 'I', 3, 'Not A Printed Card'), // off the manifest
      ]),
    )
    const korhal = c.cards[cardId(uiLeadershipCardId('MENGSK', 'I', 2))]!
    expect(korhal).toEqual({
      id: cardId(uiLeadershipCardId('MENGSK', 'I', 2)),
      name: 'The Sons Of Korhal',
      art: '/assets/cards/leadership/arcturusmengsk/1-2.jpg',
    })
    expect(c.cards[cardId(uiLeadershipCardId('KERRIGAN', 'I', 1))]!.art).toBe(
      '/assets/cards/leadership/queenofblades/1-1.jpg',
    )
    expect(c.cards[cardId(uiLeadershipCardId('RAYNOR', 'I', 3))]!.art).toBeUndefined()
    expect(c.leadershipCards!.MENGSK[0]!.cardId).toBe(korhal.id)
  })

  it('the Leadership-card id namespace is disjoint from combat/technology and event ids, and injective over the printed set', () => {
    expect(LEADERSHIP_CARD_ID_OFFSET).toBeGreaterThan(EVENT_CARD_ID_OFFSET)
    const ids = new Set<number>()
    for (const faction of [
      'RAYNOR',
      'MENGSK',
      'KERRIGAN',
      'OVERMIND',
      'ALDARIS',
      'TASSADAR',
    ] as Faction[]) {
      for (const [stage, count] of [
        ['I', 3],
        ['II', 2],
        ['III', 2],
      ] as const) {
        for (let index = 0; index < count; index++)
          ids.add(uiLeadershipCardId(faction, stage, index))
      }
    }
    expect(ids.size).toBe(42)
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(LEADERSHIP_CARD_ID_OFFSET)
  })

  it('projects every faction’s three stage backs from the manifest', () => {
    const c = projectBroodWar(sampleCatalog())
    expect(c.leadershipCardBacks!.TASSADAR).toEqual({
      I: '/assets/cards/leadership/tassadar/back-1.jpg',
      II: '/assets/cards/leadership/tassadar/back-2.jpg',
      III: '/assets/cards/leadership/tassadar/back-3.jpg',
    })
    expect(Object.keys(c.leadershipCardBacks!).sort()).toEqual([
      'ALDARIS',
      'KERRIGAN',
      'MENGSK',
      'OVERMIND',
      'RAYNOR',
      'TASSADAR',
    ])
  })
})

// ── The Brood War unit overlay reaches the projected maps ─────────────────────────────────────
//
// `catalog.raw.units` is the BASE printing. A Brood War game reprints some units outright
// (`broodWarUnitOverlays` — the real catalog's two entries change the Archon's cost and support
// value and give the Scourge Sacrifice), and `CatalogIndex` applies that overlay when it was built
// for a Brood War game. Reading `raw.units` therefore serves base-game data in a Brood War game.
//
// Neither shipped overlay changes `printedName`, `assist` or `componentCount`, so today the two
// sources agree on everything these maps publish — which is precisely why this is pinned: the
// agreement is a coincidence of the current data, not a property of the projection, and a future
// overlay touching either field would otherwise be dropped silently.

function overlayCatalog(): CatalogJson {
  const archon = (over: Partial<CatalogJson['units'][number]>): CatalogJson['units'][number] =>
    ({
      id: 'protoss_archon',
      race: 'PROTOSS',
      printedName: 'Archon',
      cost: { mineral: 0, gas: 1 },
      componentCount: 3,
      type: 'GROUND',
      canTargetGround: true,
      canTargetFlying: true,
      supportValue: 2,
      assist: false,
      abilities: [],
      availability: 'BOTH',
      ...over,
    }) as CatalogJson['units'][number]

  return {
    schemaVersion: 65,
    cards: [],
    units: [archon({})],
    planets: [],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    specialVictoryObjectives: [],
    factionSheets: [],
    broodWarFactionSheets: [],
    // A hypothetical overlay that DOES touch the two fields these maps publish. The real catalog's
    // two entries do not — that is the point (see this block's header).
    broodWarUnitOverlays: [archon({ printedName: 'Archon (BW)', assist: true, componentCount: 4 })],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
  } as unknown as CatalogJson
}

describe('projectCatalog — units come from the ruleset the index was built for', () => {
  it('a base-game index publishes the base printing', () => {
    const c = projectCatalog(new CatalogIndex(overlayCatalog()), false)
    expect(c.units[unitDefId('protoss_archon')]).toEqual({
      id: unitDefId('protoss_archon'),
      name: 'Archon',
      assist: false,
    })
    expect(c.unitComponentCounts?.[unitDefId('protoss_archon')]).toBe(3)
  })

  it('a Brood War index publishes the overlay, not the raw row underneath it', () => {
    const c = projectCatalog(new CatalogIndex(overlayCatalog(), { broodWar: true }), true)
    expect(c.units[unitDefId('protoss_archon')]).toEqual({
      id: unitDefId('protoss_archon'),
      name: 'Archon (BW)',
      assist: true,
    })
    expect(c.unitComponentCounts?.[unitDefId('protoss_archon')]).toBe(4)
  })
})
