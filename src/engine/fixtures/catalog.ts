/**
 * Hard-coded Catalog fixture (see docs .../06-assets-and-data.md §3, reconciled per
 * docs/agents/tasks/iteration2/01-data-model-and-assets.md §4-§5).
 * Static reference data: buildable units, combat/event card art, planet face art,
 * resource-field default headers.
 */
import { cardId, planetId, unitDefId } from '../types'
import type {
  BuildableUnitDef,
  BuildingTrack,
  Catalog,
  CardDef,
  PlanetMeta,
  Race,
  RaceBuildComponentCounts,
  RaceBuildCosts,
  ResourceCost,
  UnitDef,
} from '../types'

// --- buildable units (names only, per doc — no stats modeled this iteration) ---
const UNIT_NAMES = [
  'Marine',
  'Firebat',
  'Medic',
  'Ghost',
  'Vulture',
  'Goliath',
  'Siege Tank',
  'Wraith',
  'Science Vessel',
  'Valkyrie',
  'Battlecruiser',
] as const

const units: Record<string, UnitDef> = Object.fromEntries(
  UNIT_NAMES.map((name) => {
    const id = unitDefId(name.toLowerCase().replace(/\s+/g, ''))
    return [id, { id, name } satisfies UnitDef]
  }),
)

// --- combat cards (hand) — files 0.jpg..6.jpg from assets/main/terran/arcturusmengsk/cards/combat ---
const COMBAT_CARD_NAMES: Record<number, string> = {
  0: 'Marine Push',
  1: 'Firebat Sweep',
  2: 'Ghost Snipe',
  3: 'Vulture Raid',
  4: 'Siege Barrage',
  5: 'Wraith Strike',
  6: 'Battlecruiser Yamato',
}

// --- event cards (in play) — individual high-quality phase-sorted files, no longer a
// sliced sprite sheet (event/new/ was removed; see 01 §4.5). 2-3 example cards, any
// phase — these are just sample art. Ids live in a separate numeric range (100+) from
// combat card ids (0-20) so both share the single Catalog.cards lookup without collision.
const EVENT_CARD_NAMES: Record<number, string> = {
  101: 'Aggressive Strategy', // phase 1
  102: 'Advanced Reconnaissance', // phase 1
  103: 'Air Support', // phase 2
}

// --- technology cards (play area) — Iteration 6, Stream H3 (doc 10 §9.2). Mock mode has no
// live catalog scan and no art manifest wiring (that's `projectCatalog.ts`'s job, live-only), so
// these render `<Card>`'s data-driven placeholder face (`art` left unset) — the same honest
// fallback every other art-less card in this fixture already uses. Ids in their own 200+ range,
// matching `fixtures/playerView.ts`'s `playAreaTechnologies` entries.
const TECHNOLOGY_CARD_NAMES: Record<number, string> = {
  201: 'Bunker',
  202: 'Siege Mode',
}

const cards: Record<number, CardDef> = {}
for (const [idStr, name] of Object.entries(COMBAT_CARD_NAMES)) {
  const id = Number(idStr)
  cards[id] = { id: cardId(id), name, art: `/assets/cards/combat/${id}.jpg` }
}
for (const [idStr, name] of Object.entries(EVENT_CARD_NAMES)) {
  const id = Number(idStr)
  cards[id] = { id: cardId(id), name, art: `/assets/cards/event/${id}.jpg` }
}
for (const [idStr, name] of Object.entries(TECHNOLOGY_CARD_NAMES)) {
  const id = Number(idStr)
  cards[id] = { id: cardId(id), name }
}

// --- planets meta (name + 2D face texture; model is derived from directions, see scene/constants.ts) ---
// Reduced to the 4-planet prototype cluster (01 §5.1) — see playerView.ts header for
// why the extra off-screen panning planets from iteration 1 were dropped.
const PLANET_META: Record<string, PlanetMeta> = {
  erebusstation: { name: 'Erebus Station', faceArt: '/assets/planets/erebusstation.jpg' },
  vyctorv: { name: 'Vyctor V', faceArt: '/assets/planets/vyctorv.jpg' },
  tarsonis: { name: 'Tarsonis', faceArt: '/assets/planets/tarsonis.jpg' },
  bhekarro: { name: 'Bhekar Ro', faceArt: '/assets/planets/bhekarro.jpg' },
}
const planetsMeta: Record<string, PlanetMeta> = Object.fromEntries(
  Object.entries(PLANET_META).map(([id, meta]) => [planetId(id), meta]),
)

// --- build-modal data (buildTracks / raceBuildCosts) ---
// MIRRORS the real rulesEngine wire catalog (see `catalog.golden.json` in the rulesEngine repo,
// under src/test/java/engine/catalog/): mock/dev mode has no live `CatalogIndex` to project from,
// so these values are hand-transcribed from the same source of truth the live projection
// (`src/live/projection/projectCatalog.ts`) derives its `buildTracks`/`raceBuildCosts` from at
// runtime. Keep in sync if the rulesEngine catalog's costs/tracks ever change.
// `level` is the unlocking building's own level (1-based) — see `BuildableUnitDef.level`'s own
// doc comment in `engine/types.ts`. Every track below lists its units in ascending level order
// with no gaps (mirroring the real rulesEngine catalog per race — verified against
// `CatalogFixtures.buildings()`), so `level` is always the unit's 1-based position in its track.
function bu(unitDefIdStr: string, name: string, crystal: number, gas: number, level: number): BuildableUnitDef {
  return { unitDefId: unitDefId(unitDefIdStr), name, cost: { crystal, gas }, level }
}

const buildTracks: Record<Race, BuildingTrack[]> = {
  terran: [
    {
      track: 'FIRST',
      buildingName: 'Barracks',
      units: [
        bu('marine', 'Marine', 0, 0, 1),
        bu('firebat', 'Firebat', 1, 1, 2),
        bu('ghost', 'Ghost', 1, 0, 3),
      ],
    },
    {
      track: 'SECOND',
      buildingName: 'Factory',
      units: [
        bu('vulture', 'Vulture', 2, 0, 1),
        bu('goliath', 'Goliath', 1, 1, 2),
        bu('siegetank', 'Siege Tank', 1, 1, 3),
      ],
    },
    {
      track: 'THIRD',
      buildingName: 'Starport',
      units: [
        bu('wraith', 'Wraith', 1, 1, 1),
        bu('sciencevessel', 'Science Vessel', 1, 1, 2),
        bu('battlecruiser', 'Battlecruiser', 1, 1, 3),
      ],
    },
  ],
  protoss: [
    {
      track: 'FIRST',
      buildingName: 'Gateway',
      units: [
        bu('zealot', 'Zealot', 0, 0, 1),
        bu('dragoon', 'Dragoon', 1, 0, 2),
        bu('hightemplar', 'High Templar', 2, 0, 3),
      ],
    },
    {
      track: 'SECOND',
      buildingName: 'Robotics Bay',
      units: [bu('reaver', 'Reaver', 1, 1, 1)],
    },
    {
      track: 'THIRD',
      buildingName: 'Stargate',
      units: [
        bu('scout', 'Scout', 1, 1, 1),
        bu('arbiter', 'Arbiter', 1, 1, 2),
        bu('carrier', 'Carrier', 1, 1, 3),
      ],
    },
  ],
  zerg: [
    {
      track: 'FIRST',
      buildingName: 'Spawning Pool',
      units: [
        bu('zergling', 'Zergling', 0, 0, 1),
        bu('hydralisk', 'Hydralisk', 1, 0, 2),
        bu('ultralisk', 'Ultralisk', 2, 0, 3),
      ],
    },
    {
      track: 'SECOND',
      buildingName: "Queen's Nest",
      units: [bu('queen', 'Queen', 0, 1, 1), bu('defiler', 'Defiler', 0, 2, 2)],
    },
    {
      track: 'THIRD',
      buildingName: 'Spire',
      units: [bu('scourge', 'Scourge', 2, 0, 1), bu('mutalisk', 'Mutalisk', 1, 1, 2)],
    },
  ],
}

const WORKER_TRANSPORT_COST: ResourceCost = { crystal: 1, gas: 0 }
const raceBuildCosts: Record<Race, RaceBuildCosts> = {
  terran: { worker: WORKER_TRANSPORT_COST, transport: WORKER_TRANSPORT_COST, base: { crystal: 2, gas: 0 } },
  protoss: { worker: WORKER_TRANSPORT_COST, transport: WORKER_TRANSPORT_COST, base: { crystal: 2, gas: 0 } },
  zerg: { worker: WORKER_TRANSPORT_COST, transport: WORKER_TRANSPORT_COST, base: { crystal: 1, gas: 0 } },
}

// --- Iteration 6, Stream U2 (doc 13 §4): componentCount / moduleSpaceLimit ---
// MIRRORS the real rulesEngine wire catalog, same convention as buildTracks/raceBuildCosts above
// (hand-transcribed from the same golden values doc 12 §5.2 cites) — these are static rule
// constants, not gated on any per-game `legal` list, so (unlike `buildings`/`modules` below, doc
// 09 §8) mock mode has real, truthful numbers to show.

/** UNIT-BG-050's real per-type stock caps: Zergling 9, Marine 6, Zealot 6, Hydralisk 6, every
 *  other unit 3 (doc 13 §4's own summary of the golden values). */
const UNIT_COMPONENT_COUNT_OVERRIDES: Partial<Record<string, number>> = {
  marine: 6,
  zealot: 6,
  zergling: 9,
  hydralisk: 6,
}
const DEFAULT_UNIT_COMPONENT_COUNT = 3
function unitComponentCount(id: string): number {
  return UNIT_COMPONENT_COUNT_OVERRIDES[id] ?? DEFAULT_UNIT_COMPONENT_COUNT
}
// Every unit id this fixture references, across the top-level `units` map (terran-only) and every
// race's `buildTracks` roster — the same id space `Catalog.unitComponentCounts` is keyed by.
const allUnitIds = new Set<string>([
  ...Object.keys(units),
  ...Object.values(buildTracks).flatMap((tracks) => tracks.flatMap((t) => t.units.map((u) => u.unitDefId as string))),
])
const unitComponentCounts: Record<string, number> = Object.fromEntries(
  [...allUnitIds].map((id) => [id, unitComponentCount(id)]),
)

/** Worker/transport/base stock caps — 15/7/6, identical across races (doc 13 §4). */
const raceBuildComponentCounts: Record<Race, RaceBuildComponentCounts> = {
  terran: { worker: 15, transport: 7, base: 6 },
  protoss: { worker: 15, transport: 7, base: 6 },
  zerg: { worker: 15, transport: 7, base: 6 },
}

/** MOD-BG-010's race-wide module-space cap — Protoss 5, Terran 5, Zerg 3 (doc 13 §4). */
const moduleSpaceLimit: Record<Race, number> = { terran: 5, protoss: 5, zerg: 3 }

export const mockCatalog: Catalog = {
  units,
  cards,
  cardBackArt: '/assets/cards/back/genericcardbg.jpg',
  planetsMeta,
  resourceHeaders: {
    crystal: '/assets/resources/header-crystal.png',
    gas: '/assets/resources/header-gas.png',
  },
  buildTracks,
  raceBuildCosts,
  // Doc 09 §8: the Buildings/Modules/Base pages are LIVE-ONLY — mock mode has no `legal` list to
  // build a tile from in the first place, so there is nothing truthful for these maps to hold.
  buildings: {},
  modules: {},
  unitComponentCounts,
  // Same "nothing truthful" reasoning as `modules` above — `moduleComponentCounts` is
  // `modules`'s direct sibling (same `moduleCatalogKey` space), so it stays empty for the same
  // reason, unlike `moduleSpaceLimit` below (a flat race constant, not gated on `legal`).
  moduleComponentCounts: {},
  moduleSpaceLimit,
  raceBuildComponentCounts,
  // Doc 10 §10, same reason one line up: the Technology page is live-only (no `legal` list and no
  // `ResearchFrame` without a seat), so mock mode has no technology to name a card for.
  technologyCardIds: {},
  // [Iteration 6, Stream J6, doc 12 §7/§8] Same reasoning, and the same explicit-empty-object
  // shape as `technologyCardIds` right above (not simply left absent): the Inventory Technology
  // page is live-only — mock mode has no `Player.technologyDeck`/`playAreaTechnologies` and no real
  // faction identity to key this by, so there is nothing truthful for it to hold.
  factionTechnologyCardIds: {},
}
