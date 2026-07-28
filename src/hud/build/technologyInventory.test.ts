import { describe, it, expect } from 'vitest'
import {
  buildTechnologyInventoryRoster,
  technologyCatalogCost,
  technologyRosterDraggability,
} from './technologyInventory'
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
 * `buildTechnologyInventoryRoster` (doc 12 §7.3, CORRECTED — see `technologyInventory.ts`'s
 * header for the full account of why the split flips). The maintainer's model, verified against
 * `rulesEngine`: `Player.technologyDeck` is this player's own not-yet-purchased pile — the exact
 * set `legal`'s `PurchaseTechnology` draws from — and `playAreaTechnologies` is what has already
 * been bought out of it (the permanent-play-area-effect subset). So:
 *
 *  - "In Deck" = `playAreaTechnologies` only (already bought).
 *  - "Available" = `technologyDeck` only (still in the pile, purchasable).
 *
 * No faction/catalog-pool parameter is needed any more — both areas come straight off this
 * player's own two piles.
 */
describe('buildTechnologyInventoryRoster — the roster derivation (doc 12 §7.3, corrected)', () => {
  const catalog = catalogWith({ [31]: BUNKER, [42]: CLOAKING_CHEAP, [77]: CLOAKING_EXPENSIVE, [40]: AMULET })

  it('"In Deck" is playAreaTechnologies only — already bought, priced by its own CardId', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [cardId(31), cardId(77)], [cardId(40)])
    expect(roster.owned.map((e) => [e.techName, e.cost, e.owned])).toEqual([
      ['Khaydarin Amulet', { crystal: 2, gas: 2 }, true],
    ])
  })

  it('"Available" is technologyDeck only — still in the pile, not yet bought, priced by its own CardId', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [cardId(31), cardId(77)], [cardId(40)])
    expect(roster.available.map((e) => [e.techName, e.cost, e.owned])).toEqual([
      ['Bunker', { crystal: 1, gas: 0 }, false],
      ['Cloaking Field', { crystal: 0, gas: 2 }, false], // the id-77 design, priced at 0/2 — not the id-42 one
    ])
  })

  it('an unrecognized CardId (e.g. a stale catalog) is skipped, never fabricated into a roster entry', () => {
    const rosterOwned = buildTechnologyInventoryRoster(catalog, [], [cardId(999)])
    expect(rosterOwned.owned).toEqual([])
    const rosterAvailable = buildTechnologyInventoryRoster(catalog, [cardId(999)], [])
    expect(rosterAvailable.available).toEqual([])
  })
})

describe('buildTechnologyInventoryRoster — the degraded empty-deck path (doc 13 §2, the state that ships today)', () => {
  const catalog = catalogWith({ [31]: BUNKER, [40]: AMULET })

  it('an empty technologyDeck is degraded — the wire-redacted state on every connection right now', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [], [])
    expect(roster.degraded).toBe(true)
  })

  it('an ABSENT technologyDeck (e.g. mock mode, which never projects it) degrades identically to an empty one', () => {
    const roster = buildTechnologyInventoryRoster(catalog, undefined, [])
    expect(roster.degraded).toBe(true)
  })

  it('while degraded, "In Deck" still shows playAreaTechnologies in full — that field is never redacted', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [], [cardId(40)])
    expect(roster.owned).toEqual([{ cardId: cardId(40), techName: 'Khaydarin Amulet', cost: { crystal: 2, gas: 2 }, owned: true }])
  })

  it('while degraded, "Available" is suppressed entirely rather than shown as a false empty list', () => {
    // Without the degraded guard, an empty technologyDeck array would render an "Available" grid
    // with nothing in it — which reads as "nothing left to buy", just as fabricated a claim as
    // the pre-fix bug's "almost my whole faction roster" was. Suppressing it is the honest answer.
    const roster = buildTechnologyInventoryRoster(catalog, [], [cardId(40)])
    expect(roster.available).toEqual([])
  })

  it('"In Deck" itself is NEVER degraded, even while the roster overall reports degraded: true', () => {
    // The corrected owned side reads only playAreaTechnologies, which is never redacted — so it
    // renders identically whether technologyDeck is real or wire-redacted-empty.
    const degradedRoster = buildTechnologyInventoryRoster(catalog, [], [cardId(40)])
    const liveRoster = buildTechnologyInventoryRoster(catalog, [cardId(31)], [cardId(40)])
    expect(degradedRoster.owned).toEqual(liveRoster.owned)
  })

  it('a genuinely non-empty deck (the post-un-redaction shape) is NOT degraded, and "Available" renders it', () => {
    const roster = buildTechnologyInventoryRoster(catalog, [cardId(31)], [])
    expect(roster.degraded).toBe(false)
    expect(roster.available.map((e) => e.techName)).toEqual(['Bunker'])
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
