/**
 * Hard-coded PlayerView fixture (see docs .../06-assets-and-data.md §3.1, reconciled per
 * docs/agents/tasks/iteration2/01-data-model-and-assets.md §5).
 * A hand-built mid-game snapshot: local player = Arcturus Mengsk (terran), 3 opponents
 * (matching the mockup's three left-rail cards, conquest 5/6/7), and the 4-planet
 * prototype cluster from the mockup (Erebus Station - Vyctor V - Tarsonis - Bhekar Ro).
 *
 * Iteration 2 deviation: the iteration-1 fixture also carried 3 extra off-screen
 * planets (antigaprime, chausara, paladinobelt) purely to demonstrate panning. Their
 * old `directions` conflicted with the new filename-encoded manifest (01 §5), and 01
 * §5.1's recommended cluster only requires the 4 planets below — extending panning
 * coverage is explicitly optional ("may keep 1-2 extra"). Dropped them to keep this
 * reconciliation minimal and unambiguous; every planet's `directions`/`areaCount` here
 * comes directly from `planetManifest.ts` (the authoritative source per 01 §1).
 *
 * Grid convention (see scene/constants.ts): col -> +X (R), row -> +Z (D). Every planet's
 * `directions` is consistent with `connections` (see the comment block below) and
 * resolves to a real World*.obj file: {L,R} (WorldLR.obj), {L,R,D} (WorldLRD.obj),
 * {U,L,D} (WorldULD.obj), {U,D} (WorldUD.obj).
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

/**
 * [Iteration 16, player cards] Every `PlayerSummary` below carries the full per-player set the
 * redesigned card (`hud/left/PlayerCard.tsx`) reads — hookup guide §1.2's lockstep rule ("extend
 * the fixtures in the same commit, or mock mode renders an empty region forever").
 *
 * Two deliberate choices worth stating, since neither is derivable from the numbers:
 *  - The LOCAL player (Arcturus) is seeded CONSISTENTLY with `mockPlayerView.localPlayer` below,
 *    because in mock mode both surfaces are on screen at once and a viewer would read a
 *    disagreement as a bug: `workersAvailable: 3` matches `localPlayer.workers.available`;
 *    `combatCardsInHand: 7` matches `localPlayer.hand.length`; `resources.*.available` is
 *    `localPlayer.resourceSummary`'s printed total MINUS the workers already standing on it
 *    (crystal 5−1, gas 6−3), which is exactly what `PlayerResourceStat.available` means; and
 *    `buildingLevels` matches `localPlayer.buildingLevels`'s fully-built terran tracks.
 *  - `ordersRemaining` is seeded NON-ZERO for everyone even though `mockPlayerView.phase` is
 *    `'EXECUTION'`, where the real answer is 0. `PlayerCard` gates the orders badge on the phase,
 *    so mock mode does not render (and therefore cannot misreport) these today — they are seeded so
 *    that flipping this fixture's `phase` to `'PLANNING'` exercises the badge with no second edit.
 */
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

/*
 * Connection graph (undirected). Each entry below is annotated with which side of
 * which planet it uses, to keep `directions` <-> `connections` consistency auditable:
 *
 *   erebusstation(0,0) --R/L-- vyctorv(1,0) --R/L-- tarsonis(2,0) --D/U-- bhekarro(2,1)
 *
 * Dangling stubs (no neighbor at that grid cell) carry a z-axis marker where flagged in
 * `zAxisStubs` (see 01 §5.1): vyctorv's D and tarsonis's U are the mockup's two yellow
 * half-circles; erebusstation's L and bhekarro's D are additional bare/optional stubs.
 */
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
    // Two groups seeded in DIFFERENT areas (0 and 1) of the SAME planet — directly
    // exercises the per-area membership / same-planet area→area move fix.
    // [Cosmetic, doc .../iteration5/07 §B1 cross-check (b)] ug4's areaIndex was 2 (rendering
    // bottom-right under the OLD, buggy anticlockwise CENTROIDS[3]); the B1 fix makes index 1 the
    // clockwise bottom-right, so this is now 1 to keep depicting the same bottom-right position
    // rather than silently flipping to bottom-left — no behavior here depends on which specific
    // area is used, only that it differs from ug3's.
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
    // [Cosmetic, doc .../iteration5/07 §B1 cross-check (b)] the B1 fix swaps what indices 1/2
    // mean for a 3-area planet (bottom-right/bottom-left, now clockwise not anticlockwise) — ug5
    // and ug6 swap their areaIndex values too, so each still renders on the same visual side as
    // before (firebat stays bottom-left, zergling stays bottom-right); the SET of areas used
    // ({1, 2}) is unchanged.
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

// [Iteration 3, A5] One placeholder route marker per real connection, so every route
// snappoint starts with something to drag (01 §A5 "Where markers spawn"). `routeId` MUST
// equal that connection's `RouteSnap.id` (`route-<a>-<b>`, see scene/map/routes.ts's
// `routeSnappoints` — built from this same `connections` list) so the marker renders at the
// right snappoint and the drag-origin lookup in useDragToken.ts resolves directly.
const routeMarkers: RouteMarkerState[] = [
  ...connections.map(([a, b], i) => ({
    id: `routemarker-${i}`,
    routeId: `route-${a}-${b}`,
  })),
  // [Z-axis snappoints demo] one transport sitting on vyctorv's D z-axis connector, so the new
  // z-axis snappoint (scene/map/routes.ts's `zAxisSnappoints`) has something real to show it
  // rendering/dragging exactly like a normal route marker. `routeId` follows the same
  // `zaxis-<planet>-<direction>` convention live mode already produces (see `zAxisSnapId` in
  // live/projection/galaxyLayout.ts).
  { id: 'routemarker-zaxis-vyctorv-D', routeId: 'zaxis-vyctorv-D' },
]

// Resource cards for bhekarro/vyctorv/tarsonis (see 01 §5.2). Type (crystal/gas) is NOT
// encoded in the filename — each was determined by opening the actual JPG and reading
// the colored strip + printed value (blue strip = crystal/"mineral deposit", green
// strip = gas/"vespene gas pocket"):
//   Bhekar Ro 1.jpg -> crystal, "1"   Bhekar Ro 2.jpg -> crystal, "2"
//   Bhekar Ro 3.jpg -> gas, "3"       Vyctor V.jpg    -> gas, "1"
//   Tarsonis 1.jpg  -> crystal, "2"   Tarsonis 2.jpg  -> gas, "2"
// Bhekar Ro's two crystal cards (1 and 2) deliberately exercise the same-planet
// same-type overlap/stacking rule (see docs .../04 §2).
//
// `workersPlaced` (iteration 3, 03 §2) is a SERVER-PROVIDED per-card count. A few are
// seeded nonzero so the modal has something to show (one bhekarro crystal card, one
// tarsonis gas card); the rest are 0. IMPORTANT: these per-card counts are deliberately
// NOT summed to derive the compact `resourceSummary` below — the summary is an independent
// server aggregate (the "UI computes nothing" cardinal rule). The two need not agree.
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
  // Iteration 3.1, item 6B: the two synthetic cards backing the always-present crystal/gas
  // HEADER (see ResourceModal's header row + types.ts's `isDefault` doc comment) so a worker
  // can be dropped on the header itself via the SAME `placeWorkerOnResource` path as any
  // per-planet card. `planetId('')` is the documented not-a-real-planet sentinel; `areaIndex`
  // is unused. `value` is cosmetic (the modal never shows it — the header art's own baked-in
  // number is what's visible) but set to the number actually printed on each header asset
  // (resource-crystal-default-processed.png -> 4, resource-gas-default-processed.png -> 2)
  // so it's not a meaningless placeholder if it's ever read. `art` mirrors
  // `catalog.resourceHeaders` (unused by the modal, which renders the header via
  // `resourceHeaders.crystal`/`.gas` directly, not `card.art`).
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
    // [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M1] Mock values so mock and live
    // stay in lock-step (hookup guide §1.3) — no consumer renders these two fields yet (M2 is the
    // first). Ids live in their own small range (110+), distinct from the eventCardsInPlay (101-
    // 103) and technology (200+) ranges above; unlike those, `fixtures/catalog.ts` has no matching
    // entries for 110-112 yet (the honest-degradation placeholder face until a later milestone
    // needs real art for the tray — hookup guide §1.4).
    eventCardsInHand: [110, 111].map(cardId),
    pendingEventCardResolution: cardId(112),
    // Iteration 6, Stream H3 (doc 10 §9.2): a couple of hand-authored technology-in-play entries
    // so mock mode actually renders the region (`TechnologiesInPlay.tsx`) rather than leaving it
    // permanently empty and untested visually — hookup guide §1.2's frozen-contract lockstep rule
    // ("extend the fixtures in the same commit, or mock mode renders an empty region forever").
    // Ids live in their own small range (200+), distinct from the combat (0-6) and event (101-103)
    // ranges above — see `fixtures/catalog.ts`'s matching `TECHNOLOGY_CARD_NAMES` entries.
    playAreaTechnologies: [201, 202].map(cardId),
    drawCount: 9,
    discardCount: 3,
    // Mockup shows a reference card face on the discard pile — reuse a combat card art
    // already in the catalog rather than a bare card back.
    discardTopId: cardId(4),
    // Worker pool + resource aggregates (iteration 3, 03 §2) — the numbers the compact
    // ResourceSummaryPanel shows verbatim, matching resource-overview.png (unavailable 2 /
    // worker-pool 3; crystal value 5 + worker 1; gas value 6 + worker 3). SERVER-PROVIDED
    // aggregates: the UI never computes them from `resourceCards` (they are intentionally
    // independent of the per-card `workersPlaced` seeded above).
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
    // Iteration 6, Stream U2 (doc 13 §4): mock/dev mode has no real per-type module data (the
    // decorative `moduleSlots` grid above predates any per-type count and doesn't model one either
    // — see its own comment) — left empty rather than inventing numbers, per this fixture file's
    // "never guess" convention.
    moduleCounts: {},
    // Mock/dev mode's roster is terran-only (see `buildableUnits` above) and models no technology
    // system, so there is nothing truthful to unlock via a play-area technology.
    technologyUnlockedUnits: [],
  },
}
