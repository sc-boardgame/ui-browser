/**
 * Hard-coded PlayerView fixture. A hand-built mid-game snapshot: local player = Arcturus Mengsk
 * (terran), 3 opponents (matching the mockup's three left-rail cards, conquest 5/6/7), and the
 * 4-planet prototype cluster from the mockup (Erebus Station - Vyctor V - Tarsonis - Bhekar Ro).
 *
 * Their old `directions` conflicted with the new filename-encoded manifest, and 01 §5.1's
 * recommended cluster only requires the 4 planets below — extending panning coverage is
 * explicitly optional ("may keep 1-2 extra").
 */
import { uiBaseId } from '../../live/projection/baseUiId'
import { cardId, planetId, playerId, unitDefId } from '../types'
import type {
  AreaCount,
  PlanetArea,
  PlanetId,
  PlanetState,
  PlayerSummary,
  PlayerView,
  ResourceCardState,
  RouteMarkerState,
} from '../types'
import { PLANET_MANIFEST_BY_ID } from './planetManifest'

const ARCTURUS = playerId('arcturusmengsk')
const ALDARIS = playerId('aldaris')
const QUEEN_OF_BLADES = playerId('queenofblades')
const JIM_RAYNOR = playerId('jimraynor')

/** Two deliberate choices worth stating, since neither is derivable from the numbers. */
const players: PlayerSummary[] = [
  {
    id: ARCTURUS,
    name: 'Arcturus Mengsk',
    leader: 'Arcturus Mengsk',
    race: 'terran',
    colorIndex: 0, // red
    conquestPoints: 4,
    isActive: false,
    heroArt: '/assets/heroes/arcturusmengsk.png',
    ordersRemaining: 2,
    workersAvailable: 3,
    workersUnavailable: 2,
    workersAtWork: 4,
    resources: {
      crystal: { available: 4, depletionExtra: 3 },
      gas: { available: 3, depletionExtra: 2 },
    },
    combatCardsInHand: 7,
    eventCardsDrawn: 2,
    // Terran's five module spaces (`MOD-BG-010`), two of them taken — and Supply taken TWICE, the
    // repeat the card must render as two separate fields rather than one badge with a ×2.
    moduleCounts: { SUPPLY: 2, RESEARCH_AND_DEVELOPMENT: 1, AIR_SUPPORT: 0 },
    buildingLevels: { FIRST: 3, SECOND: 3, THIRD: 3 },
  },
  {
    id: ALDARIS,
    name: 'Aldaris',
    leader: 'Aldaris',
    race: 'protoss',
    colorIndex: 1, // blue
    conquestPoints: 5,
    isActive: true,
    heroArt: '/assets/heroes/aldaris.png',
    ordersRemaining: 1,
    workersAvailable: 6,
    workersUnavailable: 1,
    workersAtWork: 2,
    resources: {
      crystal: { available: 7, depletionExtra: 2 },
      gas: { available: 2, depletionExtra: 4 },
    },
    combatCardsInHand: 4,
    eventCardsDrawn: 1,
    moduleCounts: { SUPPLY: 0, RESEARCH_AND_DEVELOPMENT: 1, AIR_SUPPORT: 1 },
    // A partially-built player: the free starting Gateway plus one purchased Robotics Bay, and
    // Stargate not built at all (an absent track is level 0 — see `BuildingLevels`).
    buildingLevels: { FIRST: 1, SECOND: 2 },
  },
  {
    id: QUEEN_OF_BLADES,
    name: 'Queen of Blades',
    leader: 'Queen of Blades',
    race: 'zerg',
    colorIndex: 2, // green
    conquestPoints: 6,
    isActive: false,
    heroArt: '/assets/heroes/queenofblades.png',
    ordersRemaining: 4,
    workersAvailable: 7,
    workersUnavailable: 3,
    workersAtWork: 0,
    resources: {
      crystal: { available: 5, depletionExtra: 3 },
      gas: { available: 3, depletionExtra: 2 },
    },
    combatCardsInHand: 7,
    eventCardsDrawn: 2,
    // Zerg print no Supply module at all (`MOD-BG-020`) and have three module spaces, not five.
    moduleCounts: { SUPPLY: 0, RESEARCH_AND_DEVELOPMENT: 1, AIR_SUPPORT: 1 },
    buildingLevels: { FIRST: 2, SECOND: 1, THIRD: 2 },
  },
  {
    id: JIM_RAYNOR,
    name: 'Jim Raynor',
    leader: 'Jim Raynor',
    race: 'terran',
    colorIndex: 3, // yellow
    conquestPoints: 7,
    isActive: false,
    heroArt: '/assets/heroes/jimraynor.png',
    ordersRemaining: 0,
    workersAvailable: 0,
    workersUnavailable: 0,
    workersAtWork: 0,
    // A wiped-out player: nothing left to harvest and nothing left to force mine — the "all zeros"
    // case, seeded on purpose so the card's empty states are visible in mock mode too.
    resources: {
      crystal: { available: 0, depletionExtra: 0 },
      gas: { available: 0, depletionExtra: 0 },
    },
    combatCardsInHand: 0,
    eventCardsDrawn: 0,
    moduleCounts: { SUPPLY: 0, RESEARCH_AND_DEVELOPMENT: 0, AIR_SUPPORT: 0 },
    buildingLevels: { FIRST: 1 },
  },
]

/** Looks up a planet's manifest entry (directions + areaCount), or throws — a missing
 *  entry means this fixture drifted from planetManifest.ts and must be fixed, not
 *  silently defaulted. */
function manifestOf(id: string) {
  const entry = PLANET_MANIFEST_BY_ID.get(id)
  if (!entry) throw new Error(`playerView fixture: no planetManifest entry for planet "${id}"`)
  return entry
}

/** Builds placeholder PlanetArea[] from a manifest areaCount — real capacity/unitCategory
 *  values come from the rules engine later (see 01 §5.1). */
function areasFor(planetIdStr: string, areaCount: AreaCount): PlanetArea[] {
  return Array.from({ length: areaCount }, (_, index) => ({
    id: `${planetIdStr}-area-${index}`,
    index,
    capacity: 2,
    unitCategory: 'all',
  }))
}

const EREBUSSTATION = manifestOf('erebusstation')
const VYCTORV = manifestOf('vyctorv')
const TARSONIS = manifestOf('tarsonis')
const BHEKARRO = manifestOf('bhekarro')

/* Connection graph (undirected). */
const planets: PlanetState[] = [
  {
    id: planetId('erebusstation'),
    pos: { x: 0, z: 0 },
    directions: EREBUSSTATION.directions, // R -> vyctorv (real); L is an unconnected stub
    orderSlots: [{ id: 'erebusstation-slot0', ownerId: ARCTURUS, kind: 'mobilize' }],
    unitGroups: [
      { id: 'ug1', ownerId: ARCTURUS, count: 2, areaIndex: 0, unitDefId: unitDefId('marine') },
    ], // area 0 (of 2)
    bases: [{ id: uiBaseId('erebusstation', 0), ownerId: ARCTURUS }],
    areaCount: EREBUSSTATION.areaCount,
    areas: areasFor('erebusstation', EREBUSSTATION.areaCount),
    zAxisStubs: ['L'],
  },
  {
    id: planetId('vyctorv'),
    pos: { x: 1, z: 0 },
    directions: VYCTORV.directions, // L -> erebusstation, R -> tarsonis (both real)
    orderSlots: [
      { id: 'vyctorv-slot0', ownerId: ARCTURUS, kind: 'build' },
      { id: 'vyctorv-slot1', ownerId: ALDARIS, kind: 'unknown' },
    ],
    unitGroups: [
      { id: 'ug2', ownerId: ALDARIS, count: 1, areaIndex: 1, unitDefId: unitDefId('dragoon') },
    ], // area 1 (of 2)
    bases: [{ id: uiBaseId('vyctorv', 0), ownerId: ALDARIS }],
    areaCount: VYCTORV.areaCount,
    areas: areasFor('vyctorv', VYCTORV.areaCount),
    zAxisStubs: ['D'], // mockup's yellow half-circle below Vyctor V
    // Real z-axis route marker (distinct from the deprecated zAxisStubs above): vyctorv's D
    // connector and tarsonis's U connector are the mockup's two yellow half-circles and form the
    // SAME z-axis route pair, so they share the SAME color (one-pair-one-color).
    zAxisRouteMarkers: [{ direction: 'D', colorName: 'yellow' }],
  },
  {
    id: planetId('tarsonis'),
    pos: { x: 2, z: 0 },
    directions: TARSONIS.directions, // L -> vyctorv, D -> bhekarro (both real); U dangles
    orderSlots: [
      { id: 'tarsonis-slot0', ownerId: ARCTURUS, kind: 'build' },
      { id: 'tarsonis-slot1', ownerId: QUEEN_OF_BLADES, kind: 'unknown' },
      { id: 'tarsonis-slot2', ownerId: ALDARIS, kind: 'research' },
    ],
    // Two groups seeded in DIFFERENT areas (0 and 1) of the SAME planet — directly exercises the
    // per-area membership / same-planet area→area move fix.
    unitGroups: [
      { id: 'ug3', ownerId: ARCTURUS, count: 2, areaIndex: 0, unitDefId: unitDefId('siegetank') },
      {
        id: 'ug4',
        ownerId: QUEEN_OF_BLADES,
        count: 1,
        areaIndex: 1,
        unitDefId: unitDefId('hydralisk'),
      },
    ],
    bases: [{ id: uiBaseId('tarsonis', 0), ownerId: ARCTURUS }],
    areaCount: TARSONIS.areaCount,
    areas: areasFor('tarsonis', TARSONIS.areaCount),
    zAxisStubs: ['U'], // mockup's yellow half-circle above Tarsonis
    // Real z-axis route marker — the other end of the SAME route as vyctorv's D above; same
    // color (yellow).
    zAxisRouteMarkers: [{ direction: 'U', colorName: 'yellow' }],
  },
  {
    id: planetId('bhekarro'),
    pos: { x: 2, z: 1 },
    directions: BHEKARRO.directions, // U -> tarsonis (real); D is an unconnected stub
    orderSlots: [
      { id: 'bhekarro-slot0', ownerId: JIM_RAYNOR, kind: 'mobilize' },
      { id: 'bhekarro-slot1', ownerId: QUEEN_OF_BLADES, kind: 'build' },
    ],
    // Two groups in different areas (1 and 2) of Bhekar Ro (areaCount 3).
    unitGroups: [
      { id: 'ug5', ownerId: JIM_RAYNOR, count: 2, areaIndex: 2, unitDefId: unitDefId('firebat') },
      {
        id: 'ug6',
        ownerId: QUEEN_OF_BLADES,
        count: 3,
        areaIndex: 1,
        unitDefId: unitDefId('zergling'),
      },
    ],
    bases: [{ id: uiBaseId('bhekarro', 0), ownerId: JIM_RAYNOR }],
    areaCount: BHEKARRO.areaCount,
    areas: areasFor('bhekarro', BHEKARRO.areaCount),
    zAxisStubs: ['D'],
  },
]

const connections: [PlanetId, PlanetId][] = [
  [planetId('erebusstation'), planetId('vyctorv')],
  [planetId('vyctorv'), planetId('tarsonis')],
  [planetId('tarsonis'), planetId('bhekarro')],
]

// One placeholder route marker per real connection, so every route snappoint starts with
// something to drag.
const routeMarkers: RouteMarkerState[] = [
  ...connections.map(([a, b], i) => ({
    id: `routemarker-${i}`,
    routeId: `route-${a}-${b}`,
  })),
  // one transport sitting on vyctorv's D z-axis connector, so the new z-axis snappoint
  // (scene/map/routes.ts's `zAxisSnappoints`) has something real to show it rendering/dragging
  // exactly like a normal route marker. `routeId` follows the same `zaxis-<planet>-<direction>`
  // convention live mode already produces (see `zAxisSnapId` in
  // live/projection/galaxyLayout.ts).
  { id: 'routemarker-zaxis-vyctorv-D', routeId: 'zaxis-vyctorv-D' },
]

// Resource cards for bhekarro/vyctorv/tarsonis. Type (crystal/gas) is NOT encoded in the
// filename — each was determined by opening the actual JPG and reading the colored strip +
// printed value (blue strip = crystal/"mineral deposit", green strip = gas/"vespene gas
// pocket"): Bhekar Ro 1.jpg -> crystal, "1" Bhekar Ro 2.jpg -> crystal, "2"
const resourceCards: ResourceCardState[] = [
  {
    id: 'res-bhekarro-1',
    planetId: planetId('bhekarro'),
    areaIndex: 0,
    type: 'crystal',
    value: 1,
    art: '/assets/resources/bhekarro-1.jpg',
    workersPlaced: 1,
  },
  {
    id: 'res-bhekarro-2',
    planetId: planetId('bhekarro'),
    areaIndex: 1,
    type: 'crystal',
    value: 2,
    art: '/assets/resources/bhekarro-2.jpg',
    workersPlaced: 0,
  },
  {
    id: 'res-bhekarro-3',
    planetId: planetId('bhekarro'),
    areaIndex: 2,
    type: 'gas',
    value: 3,
    art: '/assets/resources/bhekarro-3.jpg',
    workersPlaced: 0,
  },
  {
    id: 'res-vyctorv-1',
    planetId: planetId('vyctorv'),
    areaIndex: 0,
    type: 'gas',
    value: 1,
    art: '/assets/resources/vyctorv-1.jpg',
    workersPlaced: 0,
  },
  {
    id: 'res-tarsonis-1',
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type: 'crystal',
    value: 2,
    art: '/assets/resources/tarsonis-1.jpg',
    workersPlaced: 0,
  },
  {
    id: 'res-tarsonis-2',
    planetId: planetId('tarsonis'),
    areaIndex: 1,
    type: 'gas',
    value: 2,
    art: '/assets/resources/tarsonis-2.jpg',
    workersPlaced: 2,
  },
  // 1, item 6B: the two synthetic cards backing the always-present crystal/gas HEADER so a
  // worker can be dropped on the header itself via the SAME `placeWorkerOnResource` path as any
  // per-planet card. `planetId('')` is the documented not-a-real-planet sentinel; `areaIndex` is
  // unused.
  {
    id: 'default-crystal',
    planetId: planetId(''),
    areaIndex: 0,
    type: 'crystal',
    value: 4,
    art: '/assets/resources/header-crystal.png',
    workersPlaced: 0,
    isDefault: true,
  },
  {
    id: 'default-gas',
    planetId: planetId(''),
    areaIndex: 0,
    type: 'gas',
    value: 2,
    art: '/assets/resources/header-gas.png',
    workersPlaced: 0,
    isDefault: true,
  },
]

export const mockPlayerView: PlayerView = {
  phase: 'EXECUTION',
  round: 3,
  localPlayerId: ARCTURUS,
  players,
  planets,
  connections,
  routeMarkers,
  localPlayer: {
    buildableUnits: [
      'marine',
      'firebat',
      'medic',
      'ghost',
      'vulture',
      'goliath',
      'siegetank',
      'wraith',
      'sciencevessel',
      'valkyrie',
      'battlecruiser',
    ].map(unitDefId),
    moduleSlots: [
      { id: 'module0', filled: false },
      { id: 'module1', filled: false },
      { id: 'module2', filled: true },
      { id: 'module3', filled: false },
      { id: 'module4', filled: false },
      { id: 'module5', filled: false },
    ],
    resourceCards,
    hand: [0, 1, 2, 3, 4, 5, 6].map(cardId),
    eventCardsInPlay: [101, 102, 103].map(cardId),
    // Mock values so mock and live stay in lock-step — no consumer renders these two fields yet.
    // Ids live in their own small range (110+), distinct from eventCardsInPlay above.
    eventCardsInHand: [110, 111].map(cardId),
    pendingEventCardResolution: cardId(112),
    // Ids live in their own small range (200+), distinct from the combat (0-6) and event
    // (101-103) ranges above — see `fixtures/catalog.ts`'s matching `TECHNOLOGY_CARD_NAMES`
    // entries.
    playAreaTechnologies: [201, 202].map(cardId),
    drawCount: 9,
    discardCount: 3,
    // Mockup shows a reference card face on the discard pile — reuse a combat card art
    // already in the catalog rather than a bare card back.
    discardTopId: cardId(4),
    // Worker pool + resource aggregates — the numbers the compact ResourceSummaryPanel shows
    // verbatim, matching resource-overview.png (unavailable 2 / worker-pool 3; crystal value 5 +
    // worker 1; gas value 6 + worker 3). SERVER-PROVIDED aggregates: the UI never computes them
    // from `resourceCards`.
    workers: { available: 3, unavailable: 2 },
    resourceSummary: {
      crystal: { value: 5, workers: 1 },
      gas: { value: 6, workers: 3 },
    },
    // Mock/dev mode has no live game progressing turn-by-turn, so this hand-authored fixture
    // represents a player who has fully built every one of their (terran) tracks — Barracks/
    // Factory/Starport all at their max level 3 — so the build modal's mock-mode showcase keeps
    // exercising its full unit roster, exactly as it did before `buildingLevels` existed (see
    // `src/hud/build/buildAvailability.ts`, which now filters `catalog.buildTracks` against this
    // field in BOTH live and mock mode — this fixture's value is what keeps mock mode's rendered
    // output unchanged rather than a special-cased mock-only code path).
    buildingLevels: { FIRST: 3, SECOND: 3, THIRD: 3 },
    // mock/dev mode has no real per-type module data — left empty rather than inventing numbers,
    // per this fixture file's "never guess" convention.
    moduleCounts: {},
    // Mock/dev mode's roster is terran-only (see `buildableUnits` above) and models no technology
    // system, so there is nothing truthful to unlock via a play-area technology.
    technologyUnlockedUnits: [],
  },
}
