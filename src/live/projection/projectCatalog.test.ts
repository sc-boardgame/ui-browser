import { describe, it, expect } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson } from 'sc-console/core'
import { cardId, moduleCatalogKey, planetId, unitDefId } from '../../engine/types'
import type { Race } from '../../engine/types'
import { projectCatalog, EVENT_CARD_ID_OFFSET, uiEventCardId, uiRaceToWireRace, wireRaceToUiRace } from './projectCatalog'
import { sampleCatalog } from './__fixtures__/sampleWireView'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { UNIT_MODEL_DEFS } from '../../scene/map/tokens/unitModels'
import { wireUnitTypeToDefId } from './unitTypeDefId'

const catalog = sampleCatalog()

describe('projectCatalog', () => {
  it('projects units as id + printedName', () => {
    const c = projectCatalog(catalog)
    expect(c.units[unitDefId('terran_marine')]).toEqual({ id: 'terran_marine', name: 'Marine' })
    expect(Object.keys(c.units).sort()).toEqual(['terran_firebat', 'terran_marine', 'zerg_zergling'])
  })

  it('projects planetsMeta keyed by ui planet id with the manifest-backed face art path', () => {
    const c = projectCatalog(catalog)
    expect(c.planetsMeta[planetId('bhekarro')]).toEqual({ name: 'Bhekar Ro', faceArt: '/assets/planets/bhekarro.jpg' })
    expect(c.planetsMeta[planetId('tarsonis')]).toEqual({ name: 'Tarsonis', faceArt: '/assets/planets/tarsonis.jpg' })
  })

  it('uses the existing static header + card-back paths', () => {
    const c = projectCatalog(catalog)
    expect(c.cardBackArt).toBe('/assets/cards/back/genericcardbg.jpg')
    expect(c.resourceHeaders).toEqual({
      crystal: '/assets/resources/header-crystal.png',
      gas: '/assets/resources/header-gas.png',
    })
  })

  it('maps Standard cards to major attack/defense and leaves art undefined (no guessed path)', () => {
    const c = projectCatalog(catalog)
    expect(c.cards[cardId(5)]).toEqual({ id: 5, name: 'Assault', attack: 3, defense: 2 })
    expect(c.cards[cardId(5)].art).toBeUndefined()
  })

  it('leaves attack/defense undefined for non-Standard cards', () => {
    const c = projectCatalog(catalog)
    expect(c.cards[cardId(8)]).toEqual({ id: 8, name: 'Backup', attack: undefined, defense: undefined })
  })

  it('resolves a real combat card to its leader-specific art via factionCardPool (Bug B)', () => {
    const c = projectCatalog(catalog)
    // id 30 = "Terran Combat 1", riding in RAYNOR's factionCardPool -> jimraynor's ordinal 1.
    expect(c.cards[cardId(30)]).toEqual({
      id: 30,
      name: 'Terran Combat 1',
      attack: 6,
      defense: 4,
      art: '/assets/cards/combat/jimraynor/1.jpg',
    })
  })

  it('never resolves art for a Technology card sharing the same factionCardPool entry', () => {
    const c = projectCatalog(catalog)
    expect(c.cards[cardId(31)].art).toBeUndefined()
  })

  it('namespaces event cards so they never collide with a real combat CardId', () => {
    const c = projectCatalog(catalog)
    // Combat card 5 and event card 5 both exist; the event card lives at the offset id.
    expect(c.cards[cardId(5)].name).toBe('Assault') // combat card, untouched
    expect(c.cards[cardId(uiEventCardId(5))]).toMatchObject({ name: 'Aggressive Strategy' })
    expect(c.cards[cardId(uiEventCardId(20))]).toMatchObject({ name: 'Air Support' })
    // No real wire CardId reaches the offset range → no collision possible.
    for (const wire of catalog.raw.cards) expect(wire.id).toBeLessThan(EVENT_CARD_ID_OFFSET)
    for (const ev of catalog.raw.eventCards) expect(ev.id).toBeLessThan(EVENT_CARD_ID_OFFSET)
  })

  it('resolves a real base-game Event card to its manifest-backed art (event-card-art-mapping task)', () => {
    const c = projectCatalog(catalog)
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
type TrackSpec = { track: 'FIRST' | 'SECOND' | 'THIRD'; building: string; units: readonly TrackUnitSpec[] }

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
          supportValue: null,
        })
        buildings.push({
          id: `${race.toLowerCase()}_${spec.track.toLowerCase()}_${index + 1}`,
          race,
          printedName: spec.building,
          level: index + 1,
          cost: { mineral: 1, gas: 0 }, // building cost itself is irrelevant to buildTracks/raceBuildCosts
          unlocksUnit: wireId,
          track: spec.track,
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
    schemaVersion: 16,
    cards: [],
    units,
    planets: [],
    normalOrderTokenCounts: [],
    specialOrderTokenCounts: [],
    buildings,
    workers,
    transports,
    bases,
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    combatCardHandLimit: [],
    ordersPerRound: 0,
    factionCardPool: [],
    startingUnits: [],
    startingWorkers: [],
    startingTransports: [],
    eventDeckRemovalCounts: [],
    moduleSpaceLimit: [],
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

describe('projectCatalog buildTracks / raceBuildCosts', () => {
  const buildCatalog = buildTracksCatalog()
  const projected = projectCatalog(buildCatalog)

  it('projects exactly 3 tracks per race with the expected building names', () => {
    expect(projected.buildTracks.terran.map((t) => t.buildingName)).toEqual(['Barracks', 'Factory', 'Starport'])
    expect(projected.buildTracks.protoss.map((t) => t.buildingName)).toEqual(['Gateway', 'Robotics Bay', 'Stargate'])
    expect(projected.buildTracks.zerg.map((t) => t.buildingName)).toEqual(['Spawning Pool', "Queen's Nest", 'Spire'])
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
    expect(Object.prototype.hasOwnProperty.call(UNIT_MODEL_DEFS, wireUnitTypeToDefId(siegeTank!.unitDefId))).toBe(
      true,
    )
  })

  it("orders each track's units by the unlocking building's level", () => {
    const barracks = projected.buildTracks.terran.find((t) => t.track === 'FIRST')
    expect(barracks?.units.map((u) => u.name)).toEqual(['Marine', 'Firebat', 'Ghost'])
  })

  it('projects raceBuildCosts (worker/transport {1,0} for all races; base per race)', () => {
    expect(projected.raceBuildCosts).toEqual({
      terran: { worker: { crystal: 1, gas: 0 }, transport: { crystal: 1, gas: 0 }, base: { crystal: 2, gas: 0 } },
      protoss: { worker: { crystal: 1, gas: 0 }, transport: { crystal: 1, gas: 0 }, base: { crystal: 2, gas: 0 } },
      zerg: { worker: { crystal: 1, gas: 0 }, transport: { crystal: 1, gas: 0 }, base: { crystal: 1, gas: 0 } },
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
            Object.prototype.hasOwnProperty.call(UNIT_MODEL_DEFS, wireUnitTypeToDefId(unit.unitDefId)),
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
    { id: { race: 'TERRAN', type: 'SUPPLY' }, cost: { mineral: 1, gas: 0 }, componentCount: 4, abilities: [] },
    { id: { race: 'PROTOSS', type: 'SUPPLY' }, cost: { mineral: 1, gas: 0 }, componentCount: 3, abilities: [] },
    // Zerg has NO Supply module entry at all (MOD-BG-020) — the fixture deliberately omits it,
    // mirroring the real catalog rather than special-casing an empty cost.
  ]
  const raw: CatalogJson = {
    schemaVersion: 16,
    cards: [],
    units: [],
    planets: [],
    normalOrderTokenCounts: [],
    specialOrderTokenCounts: [],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules,
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    combatCardHandLimit: [],
    ordersPerRound: 0,
    factionCardPool: [],
    startingUnits: [],
    startingWorkers: [],
    startingTransports: [],
    eventDeckRemovalCounts: [],
    moduleSpaceLimit: [],
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

describe('projectCatalog modules', () => {
  const projected = projectCatalog(moduleCatalog())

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
    schemaVersion: 16,
    cards,
    units: [],
    planets: [],
    normalOrderTokenCounts: [],
    specialOrderTokenCounts: [],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    combatCardHandLimit: [],
    ordersPerRound: 0,
    factionCardPool: [],
    startingUnits: [],
    startingWorkers: [],
    startingTransports: [],
    eventDeckRemovalCounts: [],
    moduleSpaceLimit: [],
    specialVictoryObjectives: [],
  }
  return new CatalogIndex(raw)
}

const techCard = (id: number, name: string, mineral: number, gas: number): CatalogJson['cards'][number] => ({
  kind: 'TechnologyCard',
  id,
  printedName: name,
  techName: name,
  cost: { mineral, gas },
  outcome: { kind: 'PermanentPlayAreaEffect' },
  cardText: '',
})

describe('projectCatalog technologyCardIds (doc 10 §5.1)', () => {
  it('maps a technology card`s techName to its CardId', () => {
    const c = projectCatalog(catalog)
    // The sample catalog's one TechnologyCard: 'Bunker', id 31, riding in RAYNOR's own pool.
    expect(c.technologyCardIds?.['Bunker']).toBe(cardId(31))
  })

  it('names only TECHNOLOGY cards — a Standard/Reinforcement card never enters this map', () => {
    const c = projectCatalog(catalog)
    expect(Object.keys(c.technologyCardIds ?? {})).toEqual(['Bunker'])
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
    const c = projectCatalog(catalog)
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
      technologyCatalog([techCard(77, 'Cloaking Field', 0, 2), techCard(42, 'Cloaking Field', 0, 1)]),
    )
    expect(projected.technologyCardIds?.['Cloaking Field']).toBe(cardId(42))
  })

  it('mock mode carries an empty map (the Technology page is live-only, doc 10 §10)', () => {
    expect(mockCatalog.technologyCardIds).toEqual({})
  })
})
