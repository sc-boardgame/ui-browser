/**
 * Hand-authored compact wire `PlayerView` + `CatalogIndex` fixture for the projection tests
 * (hookup Phase 3, Stream A, doc 01 §1.7). Exercises every §1.3–1.6 rule on real base-game
 * planet ids so the projected shapes can be asserted field-by-field:
 *
 *  - viewer = 'raynor' (RAYNOR/terran); opponent 'kerrigan' (KERRIGAN/zerg) with a REDACTED
 *    (emptied) hand/deck per api-reference §7 — never populate a non-owner's hidden lists.
 *  - three placed planets (tarsonis / bhekar_ro / vyctor_v) forming a clean route chain (zero
 *    layout diagnostics) plus one held-in-hand planet (abaddon) that must be EXCLUDED.
 *  - units grouped by (area, controller, TYPE); a two-member same-type group proves stable
 *    ordering, and a second type (firebat) sharing raynor's area 0 on tarsonis proves distinct
 *    unit types split into separate groups (each carrying its own `unitDefId`).
 *  - orders (both kinds hidden → 'unknown'), a base, a transport on a route.
 *  - resource cards: MINERAL→crystal, GAS→gas, a missing-art card (blank fallback), a
 *    snake_case→squashed planet id (bhekar_ro→bhekarro), a not-owned-by-me card (excluded).
 *  - worker assignments: an area-tied card + two PERMANENT (default-header) entries.
 *  - event cards: InPlayArea(me) included in `eventCardsInPlay`; InCommonPlayArea included, but
 *    in the SEPARATE `eventCardsInCommonPlay` field (iteration 12, M6, R-B — split out of
 *    `eventCardsInPlay` so a common card renders in exactly one place, H8); Discarded /
 *    other-player InPlayArea excluded from both; an event id (5) that COLLIDES with a combat
 *    CardId (5) — proves the namespacing offset.
 */
import { BASE_RULESET_EXECUTION, BASE_RULESET_PLAYER, BASE_RULESET_STATE } from '../../../engine/__fixtures__/baseRuleset.js'
import { CatalogIndex } from 'sc-console/core'
import type {
  CatalogJson,
  MapEntry,
  NavigationRoute,
  Planet,
  Player,
  PlayerView,
  RedactedOrder,
  ResourceCard,
  Unit,
} from 'sc-console/core'

function entry<K, V>(key: K, value: V): MapEntry<K, V> {
  return { key, value }
}

/** A unit standing in an area — the only location a base-ruleset unit can have (Decision D11). */
function unitAt(id: Unit['id'], planet: string, areaIndex: number): Unit {
  return {
    id,
    location: { '@kind': 'InArea', planet, areaIndex },
    mindControlledBy: null,
    heroFrom: null,
  }
}

export function sampleWireView(): PlayerView {
  const raynor: Player = {
    id: 'raynor',
    faction: 'RAYNOR',
    conquestPoints: 5,
    workerPool: {
      available: 4,
      unavailable: 2,
      working: [
        entry({ '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }, 2),
        entry({ '@kind': 'PermanentResourceId', owner: 'raynor', index: 0 }, 3), // MINERAL → crystal
        entry({ '@kind': 'PermanentResourceId', owner: 'raynor', index: 1 }, 1), // GAS → gas
      ],
    },
    buildingLevels: [entry('FIRST', 1)],
    moduleCounts: [entry('SUPPLY', 1), entry('AIR_SUPPORT', 2)],
    // Order-blinded/emptied by the engine even for the pile's own owner (PlayerView Javadoc) —
    // the real remaining count lives ONLY on `combatCardDrawPileSizes` below, deliberately a
    // DIFFERENT number (5) than this array's length (0), so a projection bug that reads this
    // array instead can't pass by coincidence.
    combatCardDrawPile: [],
    hand: [8, 15], // own hand, full
    discardPile: [5], // → discardCount 1 (discard is public/face-up, unlike the draw pile)
    technologyDeck: [],
    playAreaTechnologies: [],
    eliminated: false,
    ...BASE_RULESET_PLAYER,
  }

  const kerrigan: Player = {
    id: 'kerrigan',
    faction: 'KERRIGAN',
    conquestPoints: 3,
    workerPool: { available: 5, unavailable: 0, working: [] },
    buildingLevels: [],
    moduleCounts: [],
    combatCardDrawPile: [], // redacted for a non-owner (size lives on combatCardDrawPileSizes)
    hand: [],
    discardPile: [3],
    technologyDeck: [],
    playAreaTechnologies: [],
    eliminated: false,
    ...BASE_RULESET_PLAYER,
  }

  const planets: Planet[] = [
    { id: 'tarsonis', inPlayerHand: null, depletion: ['NONE', 'FULLY_DEPLETED', 'NONE'] },
    { id: 'bhekar_ro', inPlayerHand: null, depletion: ['NONE', 'NONE', 'NONE'] },
    { id: 'vyctor_v', inPlayerHand: null, depletion: ['NONE', 'NONE'] },
    // Held in hand during Setup — NOT a map planet, must be excluded from the projection.
    { id: 'abaddon', inPlayerHand: 'raynor', depletion: ['NONE', 'NONE'] },
  ]

  // Clean chain: tarsonis --D/U-- bhekar_ro --D/R-- vyctor_v (derives with zero diagnostics).
  const routes: NavigationRoute[] = [
    { '@kind': 'NormalRoute', id: 0, a: { planet: 'tarsonis', side: 'SOUTH' }, b: { planet: 'bhekar_ro', side: 'NORTH' } },
    { '@kind': 'NormalRoute', id: 1, a: { planet: 'bhekar_ro', side: 'SOUTH' }, b: { planet: 'vyctor_v', side: 'EAST' } },
  ]

  const units: Unit[] = [
    unitAt({ owner: 'raynor', type: 'terran_marine', index: 5 }, 'tarsonis', 0),
    unitAt({ owner: 'raynor', type: 'terran_marine', index: 2 }, 'tarsonis', 0),
    // Same (planet, area, controller) as the marines above but a DIFFERENT type — proves unit
    // groups split by type, each with its own `unitDefId`, instead of collapsing into one group.
    unitAt({ owner: 'raynor', type: 'terran_firebat', index: 9 }, 'tarsonis', 0),
    unitAt({ owner: 'kerrigan', type: 'zerg_zergling', index: 1 }, 'tarsonis', 1),
  ]

  const bases = [entry({ owner: 'raynor', index: 0 }, { id: { owner: 'raynor', index: 0 }, planet: 'tarsonis', areaIndex: 0 })]
  const transports = [entry({ owner: 'raynor', index: 0 }, { id: { owner: 'raynor', index: 0 }, route: 0 })]

  const resourceCards: ResourceCard[] = [
    { id: { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }, owner: 'raynor' }, // crystal, art present, 2 workers
    { id: { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }, owner: 'raynor' }, // gas, depleted
    { id: { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 2 }, owner: 'raynor' }, // crystal, art MISSING → blank
    { id: { '@kind': 'AreaResourceCardId', planet: 'bhekar_ro', areaIndex: 1 }, owner: 'raynor' }, // snake_case → bhekarro
    { id: { '@kind': 'AreaResourceCardId', planet: 'bhekar_ro', areaIndex: 0 }, owner: null }, // not mine → excluded
  ]

  const state: PlayerView['state'] = {
    flow: {
      round: 2,
      firstPlayer: 'raynor',
      turnOrder: ['raynor', 'kerrigan'],
      stack: [{ '@kind': 'ExecutionFrame', current: 'raynor', revealed: null, ...BASE_RULESET_EXECUTION }],
    },
    rng: null,
    ruleset: { broodWar: false, variants: [] },
    players: [entry('raynor', raynor), entry('kerrigan', kerrigan)],
    planets: planets.map((p) => entry(p.id, p)),
    routes: routes.map((r) => entry(r.id, r)),
    units: units.map((u) => entry(u.id, u)),
    orders: [],
    orderStacks: [],
    bases,
    transports,
    resourceCards: resourceCards.map((c) => entry(c.id, c)),
    eventCards: [
      { key: 5, value: { id: 5, location: { '@kind': 'InPlayArea', player: 'raynor' } } }, // included → 1_000_005
      { key: 12, value: { id: 12, location: { '@kind': 'Discarded' } } }, // excluded
      { key: 20, value: { id: 20, location: { '@kind': 'InCommonPlayArea' } } }, // included → 1_000_020
      { key: 7, value: { id: 7, location: { '@kind': 'InPlayArea', player: 'kerrigan' } } }, // not mine → excluded
    ],
    eventDeck: [],
    ...BASE_RULESET_STATE,
  }

  const tarsonisOrders: RedactedOrder[] = [{ owner: 'raynor' }, { owner: 'kerrigan' }]

  return {
    player: 'raynor',
    state,
    orderStacks: [entry('tarsonis', tarsonisOrders)],
    drawnEventCardCounts: [entry('kerrigan', 1)],
    handSizes: [entry('kerrigan', 4)],
    // The opaque draw-pile-size replacement (see `raynor.combatCardDrawPile`'s comment above) —
    // one entry per player, including the viewer's own.
    combatCardDrawPileSizes: [entry('raynor', 5), entry('kerrigan', 3)],
    technologyDeckSizes: [entry('raynor', 0), entry('kerrigan', 0)],
    eventDeckSize: 40,
  }
}

/** A compact wire catalog covering the fixture: terran+zerg units, the three chain planets with
 *  per-area unit limits, resource defs (MINERAL/GAS), two permanent resources, a Standard +
 *  Reinforcement combat card, and two event cards (one whose id collides with a combat id). */
export function sampleCatalog(): CatalogIndex {
  const raw: CatalogJson = {
    schemaVersion: 65,
    cards: [
      {
        kind: 'Standard',
        id: 5,
        printedName: 'Assault',
        majorAttack: 3,
        majorHealth: 2,
        minorAttack: 1,
        minorHealth: 1,
        matchingUnits: { kind: 'Any' },
        cardText: '',
        abilities: [],
        availability: 'BOTH',
      },
      {
        kind: 'Reinforcement',
        id: 8,
        printedName: 'Backup',
        matchingUnits: { kind: 'Any' },
        matchesSupportUnits: false,
        cardText: '',
        abilities: [],
        availability: 'BOTH',
      },
      // A real combat-card printed name (RAYNOR/jimraynor's own ordinal-1 design) — proves
      // projectCatalog resolves `art` via the factionCardPool -> leader -> cardArtManifest chain
      // (Bug B, live-testing fix). Deliberately a DIFFERENT id (30) than the "Assault"/"Backup"
      // stand-ins above, which keep their placeholder-art (id-only, non-matching printed name)
      // coverage untouched.
      {
        kind: 'Standard',
        id: 30,
        printedName: 'Terran Combat 1',
        majorAttack: 6,
        majorHealth: 4,
        minorAttack: 2,
        minorHealth: 5,
        matchingUnits: { kind: 'Any' },
        cardText: '',
        abilities: [],
        availability: 'BOTH',
      },
      // A Technology card sharing RAYNOR's pool — proves a non-combat printed name never
      // resolves art even though it rides in the same factionCardPool entry.
      {
        kind: 'TechnologyCard',
        id: 31,
        printedName: 'Bunker',
        techName: 'Bunker',
        cost: { mineral: 1, gas: 0 },
        outcome: { kind: 'PermanentPlayAreaEffect' },
        cardText: '',
        availability: 'BOTH',
      },
      // Iteration 6, Stream U2 (doc 13 §4 / doc 12 §3.3): two REAL tech-required-unit-unlock
      // designs. Zerg Guardian and Protoss Archon have NO unlocking BUILDING at all
      // (`BLG-BG-070`/`080`) — a technology's `PermanentPlayAreaEffect.unlock` is the ONLY way
      // either is ever buildable, mirroring `ConstructionQuery.technologyUnlockFor`. `id 31`
      // ('Bunker', above) is a `PermanentPlayAreaEffect` tech WITHOUT a unit unlock — the negative
      // case proving not every `PermanentPlayAreaEffect` grants a build permission.
      {
        kind: 'TechnologyCard',
        id: 40,
        printedName: 'Khaydarin Amulet',
        techName: 'Khaydarin Amulet',
        cost: { mineral: 2, gas: 2 },
        outcome: {
          kind: 'PermanentPlayAreaEffect',
          unlock: {
            unit: 'protoss_archon',
            cost: { mineral: 0, gas: 0 },
            destroys: 'protoss_high_templar',
            destroyCount: 2,
          },
        },
        cardText: '',
        availability: 'BOTH',
      },
      {
        kind: 'TechnologyCard',
        id: 41,
        printedName: 'Anabolic Synthesis',
        techName: 'Anabolic Synthesis',
        cost: { mineral: 2, gas: 2 },
        outcome: {
          kind: 'PermanentPlayAreaEffect',
          unlock: { unit: 'zerg_guardian', cost: { mineral: 0, gas: 0 }, destroys: 'zerg_mutalisk', destroyCount: 1 },
        },
        cardText: '',
        availability: 'BOTH',
      },
    ],
    units: [
      unit('terran_marine', 'TERRAN', 'Marine'),
      unit('terran_firebat', 'TERRAN', 'Firebat'),
      unit('zerg_zergling', 'ZERG', 'Zergling'),
      unit('zerg_queen', 'ZERG', 'Queen', true),
    ],
    planets: [
      planet('tarsonis', 'Tarsonis', 3, ['NORTH', 'WEST', 'SOUTH'], [3, 2, 4]),
      planet('bhekar_ro', 'Bhekar Ro', 3, ['NORTH', 'SOUTH'], [2, 2, 2]),
      planet('vyctor_v', 'Vyctor V', 2, ['WEST', 'EAST', 'SOUTH'], [2, 2]),
    ],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules: [],
    resourceCards: [
      resourceDef('tarsonis', 0, 'MINERAL', 2),
      resourceDef('tarsonis', 1, 'GAS', 3),
      resourceDef('tarsonis', 2, 'MINERAL', 1),
      resourceDef('bhekar_ro', 1, 'MINERAL', 2),
    ],
    permanentResources: [
      { type: 'MINERAL', capacity: 4 }, // index 0 → crystal
      { type: 'GAS', capacity: 2 }, // index 1 → gas
    ],
    eventCards: [
      // 'Aggressive Strategy' is one of the 8 Strategy designs (M11.2) → strategy: true.
      { id: 5, printedName: 'Aggressive Strategy', kind: 'NORMAL', stage: 'I', keepInPlayArea: true, cardText: '', abilities: [], strategy: true, effects: [] },
      { id: 20, printedName: 'Air Support', kind: 'NORMAL', stage: 'II', keepInPlayArea: false, cardText: '', abilities: [], strategy: false, effects: [] },
    ],
    ordersPerRound: 0,
    // RAYNOR's pool: the real combat card (id 30) then a technology card (id 31) — mirrors
    // CatalogFixtures.factionDecks()'s "combat cards first, then technology cards" append order,
    // though projectCatalog.ts resolves by PRINTED NAME, not position, so order isn't load-bearing.
    factionCardPool: [{ id: 'RAYNOR', value: [30, 31] }],
    eventDeckRemovalCounts: [],
    specialVictoryObjectives: [],
    // The seven per-faction/per-race top-level tables the engine's Brood War catalog folded into
    // one Faction Sheet row (`sc-console/core`'s `catalog.ts` header). Only the Terran pair is
    // filled in — `projectModuleSpaceLimit` publishes a race only when BOTH its factions agree,
    // so this fixture deliberately exercises that: terran resolves to 5, the other two are absent.
    factionSheets: [factionSheet('RAYNOR', 5), factionSheet('MENGSK', 5)],
    broodWarFactionSheets: [],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [],
    guardTokenComponentLimit: 12,
  }
  return new CatalogIndex(raw)
}

function unit(id: string, race: 'TERRAN' | 'ZERG' | 'PROTOSS', printedName: string, assist: boolean = false): CatalogJson['units'][number] {
  return {
    id,
    race,
    printedName,
    cost: { mineral: 1, gas: 0 },
    componentCount: 1,
    type: 'GROUND',
    canTargetGround: true,
    canTargetFlying: false,
    supportValue: 0,
    assist,
    availability: 'BOTH',
    // schemaVersion 36: always present, `[]` for every base-game unit but Terran's Science
    // Vessel (`KEY-BG-040`'s printed Detector) — none of this fixture's callers build one.
    abilities: [],
  }
}

function planet(
  id: string,
  printedName: string,
  areaCount: number,
  connectorSides: CatalogJson['planets'][number]['connectorSides'],
  unitLimitPerArea: number[],
): CatalogJson['planets'][number] {
  // One `AreaDefJson` per area since the engine's Brood War catalog — the three parallel
  // index-aligned lists (`areaCount`/`conquestPointValues`/`unitLimitPerArea`) collapsed into
  // `areas`. This helper keeps its old, more convenient parameters and builds the list.
  const areas = Array.from({ length: areaCount }, (_, i) => ({
    unitLimit: unitLimitPerArea[i] ?? 0,
    restriction: 'ANY' as const,
    strategic: false,
    conquestPoints: 0,
  }))
  return { id, printedName, areas, connectorSides, availability: 'BOTH' }
}

/** One Faction Sheet row — the shape that replaced the per-faction/per-race top-level tables. */
function factionSheet(id: 'RAYNOR' | 'MENGSK', moduleSpaceLimit: number): CatalogJson['factionSheets'][number] {
  return {
    id,
    normalOrderTokenCounts: [],
    specialOrderTokenCounts: [],
    combatCardHandLimit: 8,
    startingUnits: [],
    startingWorkers: 0,
    startingTransports: 0,
    moduleSpaceLimit,
    defendOrderTokenCount: 0,
  }
}

function resourceDef(
  planetId: string,
  areaIndex: number,
  type: 'MINERAL' | 'GAS',
  capacity: number,
): CatalogJson['resourceCards'][number] {
  return { id: { kind: 'AreaResourceCardId', planet: planetId, areaIndex }, type, capacity }
}
