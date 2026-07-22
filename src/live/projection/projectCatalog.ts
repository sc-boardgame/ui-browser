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
 * are a single shared neutral deck, not per-faction copies). Technology-card art remains a
 * separately-landable follow-up — see docs/design/ui-design/10-known-limitations.md.
 */
import type { CatalogIndex, Faction } from 'sc-console/core'
import { cardId, planetId, unitDefId } from '../../engine/types'
import type { Catalog, CardDef, PlanetMeta, UnitDef } from '../../engine/types'
import { engineToUiPlanetId } from './planetIdMap'
import { combatCardArt, isCombatCardLeader } from './cardArtManifest'
import type { CombatCardLeader } from './cardArtManifest'
import { eventCardArt } from './eventCardArtManifest'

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
      const art = combatCardArt(leaderSlug, def.printedName)
      if (art) byId.set(id, art)
    }
  }
  return byId
}

export function projectCatalog(catalog: CatalogIndex): Catalog {
  const units: Record<string, UnitDef> = {}
  for (const u of catalog.raw.units ?? []) {
    const id = unitDefId(u.id)
    units[id] = { id, name: u.printedName }
  }

  const artByCardId = combatCardArtById(catalog)
  const cards: Record<number, CardDef> = {}
  for (const c of catalog.raw.cards ?? []) {
    // attack/defense come from a Standard card's MAJOR values; Reinforcement/Technology cards
    // have no such values (left undefined). `art` resolves via the combat-card manifest (Bug B);
    // Technology/Event cards (no factionCardPool printed-name match) stay undefined (see header).
    const isStandard = c.kind === 'Standard'
    cards[c.id] = {
      id: cardId(c.id),
      name: c.printedName,
      attack: isStandard ? c.majorAttack : undefined,
      defense: isStandard ? c.majorHealth : undefined,
      art: artByCardId.get(c.id),
    }
  }
  // Event cards share the single `cards` map under their NAMESPACED ids (see uiEventCardId).
  // `art` resolves via the Event-card manifest, keyed by (printedName, stage); a Brood War or
  // otherwise-unrecognized card degrades to `undefined` (placeholder face) rather than guessing.
  for (const e of catalog.raw.eventCards ?? []) {
    const id = uiEventCardId(e.id)
    cards[id] = { id: cardId(id), name: e.printedName, art: eventCardArt(e.printedName, e.stage) }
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
  }
}
