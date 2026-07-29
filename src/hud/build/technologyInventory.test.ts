import { describe, it, expect } from 'vitest'
import { buildTechnologyInventoryRoster, technologyCatalogCost } from './technologyInventory'
import type { Catalog, CardDef } from '../../engine/types'
import { cardId } from '../../engine/types'
import { mockCatalog } from '../../engine/fixtures/catalog'

/** A minimal, self-contained `Catalog` (mirrors `buildCost.test.ts`/`buildAvailability.test.ts`'s
 *  own hand-built-fixture convention) — `mockCatalog` supplies every field this module never
 *  reads, so only `cards` needs real content per test. */
function catalogWith(cards: Record<number, CardDef>): Catalog {
  return { ...mockCatalog, cards }
}

const BUNKER: CardDef = { id: cardId(31), name: 'Bunker', cost: { crystal: 1, gas: 0 } }
// The two-design trap doc 13 §2 is entirely about: the SAME printed name, two different CardIds,
// two different costs. Whichever one this player's OWN deck holds is the one that must price.
const CLOAKING_CHEAP: CardDef = { id: cardId(42), name: 'Cloaking Field', cost: { crystal: 0, gas: 1 } }
const CLOAKING_EXPENSIVE: CardDef = { id: cardId(77), name: 'Cloaking Field', cost: { crystal: 0, gas: 2 } }
const AMULET: CardDef = { id: cardId(40), name: 'Khaydarin Amulet', cost: { crystal: 2, gas: 2 } }

describe('technologyCatalogCost — pricing by CardId, never by name', () => {
  it('reads a technology cost off Catalog.cards, keyed by the exact CardId', () => {
    const catalog = catalogWith({ [31]: BUNKER })
    expect(technologyCatalogCost(catalog, cardId(31))).toEqual({ crystal: 1, gas: 0 })
  })

  it('prices the two same-named Cloaking Field designs DIFFERENTLY, by their own CardId', () => {
    const catalog = catalogWith({ [42]: CLOAKING_CHEAP, [77]: CLOAKING_EXPENSIVE })
    expect(technologyCatalogCost(catalog, cardId(42))).toEqual({ crystal: 0, gas: 1 })
    expect(technologyCatalogCost(catalog, cardId(77))).toEqual({ crystal: 0, gas: 2 })
  })

  it('is undefined for a CardId the catalog does not carry a cost for — never a guessed cost', () => {
    const catalog = catalogWith({})
    expect(technologyCatalogCost(catalog, cardId(999))).toBeUndefined()
  })
})

/**
 * `buildTechnologyInventoryRoster` — ONE roster, the technology deck only (maintainer request,
 * post-iteration-6: *"Remove the separation of 'In Deck' and 'Available' — we only want to display
 * all technology cards that are currently in the technology deck."*). `playAreaTechnologies` is no
 * longer read at all, and there is no `owned` flag or draggability predicate left to test: every
 * entry is a still-in-the-pile copy. See the module header for why `technologyDeck` alone is both
 * the right and the complete source.
 */
describe('buildTechnologyInventoryRoster — the deck, and only the deck', () => {
  const catalog = catalogWith({ [31]: BUNKER, [42]: CLOAKING_CHEAP, [77]: CLOAKING_EXPENSIVE, [40]: AMULET })

  it('lists exactly the technologyDeck, in deck order, priced by each copy`s own CardId', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [cardId(31), cardId(77)])
    expect(roster.degraded).toBe(false)
    expect(roster.cards).toEqual([
      { cardId: cardId(31), techName: 'Bunker', cost: { crystal: 1, gas: 0 } },
      // the id-77 design, priced at 0/2 — not the id-42 one that shares its printed name
      { cardId: cardId(77), techName: 'Cloaking Field', cost: { crystal: 0, gas: 2 } },
    ])
  })

  it('takes only the deck — a play-area technology is not in this roster and cannot be passed in', () => {
    // The signature itself is the assertion: there is no second pile parameter to pass any more.
    expect(buildTechnologyInventoryRoster.length).toBe(2)
  })

  it('an unrecognized CardId (e.g. a stale catalog) is skipped, never fabricated into an entry', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [cardId(999), cardId(31)])
    expect(roster.cards.map((e) => e.techName)).toEqual(['Bunker'])
  })

  it('carries a cost of undefined — never a guessed one — for a card the catalog prices nowhere', () => {
    const priceless = catalogWith({ [50]: { id: cardId(50), name: 'Nuke' } })
    expect(buildTechnologyInventoryRoster(priceless, [cardId(50)]).cards[0].cost).toBeUndefined()
  })
})

describe('buildTechnologyInventoryRoster — the degraded empty-deck path (doc 13 §2, the state that ships today)', () => {
  const catalog = catalogWith({ [31]: BUNKER, [40]: AMULET })

  it('an empty technologyDeck is degraded — the wire-redacted state on every connection right now', () => {
    expect(buildTechnologyInventoryRoster(catalog, []).degraded).toBe(true)
  })

  it('an ABSENT technologyDeck (e.g. mock mode, which never projects it) degrades identically', () => {
    expect(buildTechnologyInventoryRoster(catalog, undefined).degraded).toBe(true)
  })

  it('while degraded the roster is suppressed entirely, never shown as a false empty list', () => {
    // An honestly-empty grid reads as "nothing left to buy" — just as fabricated a claim as a
    // guessed roster would be. The page renders a plain notice instead.
    expect(buildTechnologyInventoryRoster(catalog, []).cards).toEqual([])
  })

  it('a genuinely non-empty deck (the post-un-redaction shape) is NOT degraded, and renders', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [cardId(31)])
    expect(roster.degraded).toBe(false)
    expect(roster.cards.map((e) => e.techName)).toEqual(['Bunker'])
  })
})
