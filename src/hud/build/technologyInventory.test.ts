import { describe, it, expect } from 'vitest'
import {
  buildTechnologyInventoryRoster,
  technologyCatalogCost,
  technologyRosterDraggability,
} from './technologyInventory'
import type { Catalog, CardDef, CardId } from '../../engine/types'
import { cardId } from '../../engine/types'
import { mockCatalog } from '../../engine/fixtures/catalog'

/** A minimal, self-contained `Catalog` (mirrors `buildCost.test.ts`/`buildAvailability.test.ts`'s
 *  own hand-built-fixture convention) — `mockCatalog` supplies every field this module never
 *  reads, so only `cards`/`factionTechnologyCardIds` need real content per test. */
function catalogWith(cards: Record<number, CardDef>, factionTechnologyCardIds: Record<string, CardId[]>): Catalog {
  return { ...mockCatalog, cards, factionTechnologyCardIds }
}

const BUNKER: CardDef = { id: cardId(31), name: 'Bunker', cost: { crystal: 1, gas: 0 } }
// The two-design trap doc 13 §2 is entirely about: the SAME printed name, two different CardIds,
// two different costs. Whichever one this player's OWN deck holds is the one that must price.
const CLOAKING_CHEAP: CardDef = { id: cardId(42), name: 'Cloaking Field', cost: { crystal: 0, gas: 1 } }
const CLOAKING_EXPENSIVE: CardDef = { id: cardId(77), name: 'Cloaking Field', cost: { crystal: 0, gas: 2 } }
const AMULET: CardDef = { id: cardId(40), name: 'Khaydarin Amulet', cost: { crystal: 2, gas: 2 } }

describe('technologyCatalogCost — pricing by CardId, never by name', () => {
  it('reads a technology cost off Catalog.cards, keyed by the exact CardId', () => {
    const catalog = catalogWith({ [31]: BUNKER }, {})
    expect(technologyCatalogCost(catalog, cardId(31))).toEqual({ crystal: 1, gas: 0 })
  })

  it('prices the two same-named Cloaking Field designs DIFFERENTLY, by their own CardId', () => {
    const catalog = catalogWith({ [42]: CLOAKING_CHEAP, [77]: CLOAKING_EXPENSIVE }, {})
    expect(technologyCatalogCost(catalog, cardId(42))).toEqual({ crystal: 0, gas: 1 })
    expect(technologyCatalogCost(catalog, cardId(77))).toEqual({ crystal: 0, gas: 2 })
  })

  it('is undefined for a CardId the catalog does not carry a cost for — never a guessed cost', () => {
    const catalog = catalogWith({}, {})
    expect(technologyCatalogCost(catalog, cardId(999))).toBeUndefined()
  })
})

describe('buildTechnologyInventoryRoster — the roster derivation (doc 12 §7.3)', () => {
  const catalog = catalogWith(
    { [31]: BUNKER, [42]: CLOAKING_CHEAP, [77]: CLOAKING_EXPENSIVE, [40]: AMULET },
    { RAYNOR: [cardId(31), cardId(42), cardId(77), cardId(40)] },
  )

  it('"In Deck" is technologyDeck ∪ playAreaTechnologies, deck entries first, each priced by its own CardId', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [cardId(31), cardId(77)], [cardId(40)])
    expect(roster.owned.map((e) => [e.techName, e.cost, e.owned])).toEqual([
      ['Bunker', { crystal: 1, gas: 0 }, false],
      ['Cloaking Field', { crystal: 0, gas: 2 }, false], // the id-77 design, priced at 0/2 — not the id-42 one
      ['Khaydarin Amulet', { crystal: 2, gas: 2 }, true],
    ])
  })

  it('"Available" is the faction roster minus everything owned (deck ∪ play area)', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [cardId(31)], [cardId(40)])
    expect(roster.available.map((e) => e.techName)).toEqual(['Cloaking Field', 'Cloaking Field'])
    expect(roster.available.map((e) => e.cardId)).toEqual([cardId(42), cardId(77)])
  })

  it('"Available" is empty once the deck+play-area owns the whole faction roster — never a stale leftover', () => {
    const roster = buildTechnologyInventoryRoster(
      catalog,
      'RAYNOR',
      [cardId(31), cardId(42), cardId(77)],
      [cardId(40)],
    )
    expect(roster.available).toEqual([])
    expect(roster.degraded).toBe(false)
  })

  it('an unrecognized CardId (e.g. a stale catalog) is skipped, never fabricated into a roster entry', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [cardId(999)], [])
    expect(roster.owned).toEqual([])
  })

  it('a faction with no factionTechnologyCardIds entry at all degrades "Available" to empty, not a throw', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'KERRIGAN', [cardId(31)], [])
    expect(roster.available).toEqual([])
  })
})

describe('buildTechnologyInventoryRoster — the degraded empty-deck path (doc 13 §2, the state that ships today)', () => {
  const catalog = catalogWith(
    { [31]: BUNKER, [40]: AMULET },
    { RAYNOR: [cardId(31), cardId(40)] },
  )

  it('an empty technologyDeck is degraded — the wire-redacted state on every connection right now', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [], [])
    expect(roster.degraded).toBe(true)
  })

  it('an ABSENT technologyDeck (e.g. mock mode, which never projects it) degrades identically to an empty one', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', undefined, [])
    expect(roster.degraded).toBe(true)
  })

  it('while degraded, "In Deck" still shows playAreaTechnologies — that field is never redacted', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [], [cardId(40)])
    expect(roster.owned).toEqual([{ cardId: cardId(40), techName: 'Khaydarin Amulet', cost: { crystal: 2, gas: 2 }, owned: true }])
  })

  it('while degraded, "Available" is suppressed entirely rather than computed against a false-empty deck', () => {
    // Without the degraded guard this would wrongly list 'Bunker' as "available" — it is really
    // just sitting in the (redacted) deck, not up for grabs. Suppressing it is the honest answer.
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [], [cardId(40)])
    expect(roster.available).toEqual([])
  })

  it('a genuinely non-empty deck (the post-un-redaction shape) is NOT degraded', () => {
    const roster = buildTechnologyInventoryRoster(catalog, 'RAYNOR', [cardId(31)], [])
    expect(roster.degraded).toBe(false)
  })
})

describe('technologyRosterDraggability — pure, no `legal` parameter (doc 12 §1.1.1)', () => {
  it('an OWNED (already-purchased) entry is not draggable — nothing left to buy', () => {
    expect(technologyRosterDraggability({ owned: true }).draggable).toBe(false)
  })

  it('a still-in-deck entry is draggable UNCONDITIONALLY — no `legal` involved', () => {
    expect(technologyRosterDraggability({ owned: false }).draggable).toBe(true)
  })
})
