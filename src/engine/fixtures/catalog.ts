/**
 * Hard-coded Catalog fixture (see docs .../06-assets-and-data.md §3).
 * Static reference data: buildable units, combat/event card art, planet face art.
 * Only asset sets A (combat cards), B (card back), C (planet markers), and a couple of
 * sliced E (event card) cells are referenced here — see scripts/prep-assets.mjs.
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

// --- event cards (in play) — sliced from the event sheet, indices chosen in prep-assets.mjs ---
// Names confirmed by visually extracting sheet cells (0,0) and (0,1) during asset prep.
const EVENT_CARD_NAMES: Record<number, string> = {
  101: 'Aggressive Strategy',
  102: 'Advanced Reconnaissance',
}
// Event card ids live in a separate numeric range (100+) from combat card ids (0-20)
// so both can share the single Catalog.cards lookup without collision.
const EVENT_CARD_SHEET_INDEX: Record<number, number> = {
  101: 0,
  102: 1,
}

const cards: Record<number, CardDef> = {}
for (const [idStr, name] of Object.entries(COMBAT_CARD_NAMES)) {
  const id = Number(idStr)
  cards[id] = { id: cardId(id), name, art: `/assets/cards/combat/${id}.jpg` }
}
for (const [idStr, name] of Object.entries(EVENT_CARD_NAMES)) {
  const id = Number(idStr)
  const sheetIndex = EVENT_CARD_SHEET_INDEX[id]
  cards[id] = { id: cardId(id), name, art: `/assets/cards/event/${sheetIndex}.webp` }
}

// --- planets meta (name + 2D face texture; model is derived from directions, see scene/constants.ts) ---
const PLANET_META: Record<string, PlanetMeta> = {
  antigaprime: { name: 'Antiga Prime', faceArt: '/assets/planets/antigaprime.jpg' },
  erebusstation: { name: 'Erebus Station', faceArt: '/assets/planets/erebusstation.jpg' },
  vyctorv: { name: 'Vyctor V', faceArt: '/assets/planets/vyctorv.jpg' },
  tarsonis: { name: 'Tarsonis', faceArt: '/assets/planets/tarsonis.jpg' },
  chausara: { name: 'Chau Sara', faceArt: '/assets/planets/chausara.jpg' },
  bhekarro: { name: 'Bhekar Ro', faceArt: '/assets/planets/bhekarro.jpg' },
  paladinobelt: { name: 'Paladino Belt', faceArt: '/assets/planets/paladinobelt.jpg' },
}
const planetsMeta: Record<string, PlanetMeta> = Object.fromEntries(
  Object.entries(PLANET_META).map(([id, meta]) => [planetId(id), meta]),
)

export const mockCatalog: Catalog = {
  units,
  cards,
  cardBackArt: '/assets/cards/back/genericcardbg.jpg',
  planetsMeta,
}
