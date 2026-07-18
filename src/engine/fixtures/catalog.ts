/**
 * Hard-coded Catalog fixture (see docs .../06-assets-and-data.md §3, reconciled per
 * docs/agents/tasks/iteration2/01-data-model-and-assets.md §4-§5).
 * Static reference data: buildable units, combat/event card art, planet face art,
 * resource-field default headers.
 */
import { cardId, planetId, unitDefId } from '../types'
import type { Catalog, CardDef, PlanetMeta, UnitDef } from '../types'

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

const cards: Record<number, CardDef> = {}
for (const [idStr, name] of Object.entries(COMBAT_CARD_NAMES)) {
  const id = Number(idStr)
  cards[id] = { id: cardId(id), name, art: `/assets/cards/combat/${id}.jpg` }
}
for (const [idStr, name] of Object.entries(EVENT_CARD_NAMES)) {
  const id = Number(idStr)
  cards[id] = { id: cardId(id), name, art: `/assets/cards/event/${id}.jpg` }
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

export const mockCatalog: Catalog = {
  units,
  cards,
  cardBackArt: '/assets/cards/back/genericcardbg.jpg',
  planetsMeta,
  resourceHeaders: {
    crystal: '/assets/resources/header-crystal.png',
    gas: '/assets/resources/header-gas.png',
  },
}
