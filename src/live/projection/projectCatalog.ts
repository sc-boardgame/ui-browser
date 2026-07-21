/**
 * Project the wire catalog (`sc-console/core` `CatalogIndex`, backed by the engine's own
 * `CatalogExporter` JSON) into the hand-authored UI `Catalog` shape that `gameStore.seed()`
 * takes — hookup Phase 3, Stream A, doc 01 §1.6.
 *
 * Pure: `(CatalogIndex) -> UiCatalog`. No React, no I/O, no store access. Every lookup degrades
 * (raw id fallback) rather than throwing, mirroring `CatalogIndex` itself.
 *
 * The art gap (doc 01 §1.6, decided policy): engine `CardId`s cannot be honestly mapped to the
 * on-disk numeric per-leader card files today (nothing verifies `combat/3.jpg` *is* card #3), so
 * every projected `CardDef.art` is left UNDEFINED — `<Card>` renders a data-driven placeholder
 * face (printed name + major values) instead of a guessed, possibly-wrong `<img>`. A
 * hand-verified per-faction card-art manifest is a separately-landable follow-up, after which
 * `art` fills in and the placeholder path stops triggering.
 */
import type { CatalogIndex } from 'sc-console/core'
import { cardId, planetId, unitDefId } from '../../engine/types'
import type { Catalog, CardDef, PlanetMeta, UnitDef } from '../../engine/types'
import { engineToUiPlanetId } from './planetIdMap'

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

export function projectCatalog(catalog: CatalogIndex): Catalog {
  const units: Record<string, UnitDef> = {}
  for (const u of catalog.raw.units ?? []) {
    const id = unitDefId(u.id)
    units[id] = { id, name: u.printedName }
  }

  const cards: Record<number, CardDef> = {}
  for (const c of catalog.raw.cards ?? []) {
    // attack/defense come from a Standard card's MAJOR values; Reinforcement/Technology cards
    // have no such values (left undefined). `art` is left undefined for EVERY card (see header).
    const isStandard = c.kind === 'Standard'
    cards[c.id] = {
      id: cardId(c.id),
      name: c.printedName,
      attack: isStandard ? c.majorAttack : undefined,
      defense: isStandard ? c.majorHealth : undefined,
    }
  }
  // Event cards share the single `cards` map under their NAMESPACED ids (see uiEventCardId).
  for (const e of catalog.raw.eventCards ?? []) {
    const id = uiEventCardId(e.id)
    cards[id] = { id: cardId(id), name: e.printedName }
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
