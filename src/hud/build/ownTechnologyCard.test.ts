import { describe, expect, it } from 'vitest'
import { ownTechnologyCardId } from './ownTechnologyCard'
import { cardId } from '../../engine/types'
import type { TechnologyCardIdSources } from './ownTechnologyCard'

/**
 * The reported defect, as data: the catalog lays each faction's pool out in blocks, so for every
 * zerg design the OVERMIND's copy carries a lower `CardId` than KERRIGAN's. `Catalog.
 * technologyCardIds` keeps the lowest id per name globally, so a Queen of Blades player asking for
 * "Burrow" by name got the Overmind's card — and, since technology art became per-faction, the
 * Overmind's art with it.
 */
const sources: TechnologyCardIdSources = {
  cards: {
    21: { name: 'Burrow' },
    22: { name: 'Burrow' }, // the Overmind's second printed copy
    25: { name: 'Consume' },
    61: { name: 'Burrow' },
    62: { name: 'Burrow' }, // Kerrigan's second printed copy
    65: { name: 'Consume' },
    101: { name: 'Bunker' }, // a terran design neither zerg faction prints
  },
  factionTechnologyCardIds: {
    OVERMIND: [21, 22, 25].map(cardId),
    KERRIGAN: [61, 62, 65].map(cardId),
    RAYNOR: [101].map(cardId),
  },
  technologyCardIds: {
    // The global lowest-id-per-name bridge — the Overmind's copies win every zerg name.
    Burrow: cardId(21),
    Consume: cardId(25),
    Bunker: cardId(101),
  },
}

describe('ownTechnologyCardId', () => {
  it('resolves within the VIEWER`s own faction — the reported Queen of Blades / Overmind bug', () => {
    expect(ownTechnologyCardId('Burrow', 'KERRIGAN', sources)).toBe(cardId(61))
    expect(ownTechnologyCardId('Consume', 'KERRIGAN', sources)).toBe(cardId(65))
  })

  it('still resolves the other faction`s own copies for that faction', () => {
    expect(ownTechnologyCardId('Burrow', 'OVERMIND', sources)).toBe(cardId(21))
    expect(ownTechnologyCardId('Consume', 'OVERMIND', sources)).toBe(cardId(25))
  })

  it('never returns the same id to two different factions printing the same design', () => {
    expect(ownTechnologyCardId('Burrow', 'KERRIGAN', sources)).not.toBe(
      ownTechnologyCardId('Burrow', 'OVERMIND', sources),
    )
  })

  it('returns the FIRST of a design`s several printed copies — all a bare name can determine', () => {
    // 61 and 62 are both Kerrigan's Burrow. A caller that knows WHICH copy it means passes the
    // CardId directly and never comes here.
    expect(ownTechnologyCardId('Burrow', 'KERRIGAN', sources)).toBe(cardId(61))
  })

  it('falls back to the global bridge when the faction pool cannot answer', () => {
    // A design this faction does not print at all.
    expect(ownTechnologyCardId('Bunker', 'KERRIGAN', sources)).toBe(cardId(101))
    // An unrecognized faction.
    expect(ownTechnologyCardId('Burrow', 'NOT_A_FACTION', sources)).toBe(cardId(21))
    // No faction known at all (e.g. no local player resolved yet).
    expect(ownTechnologyCardId('Burrow', undefined, sources)).toBe(cardId(21))
  })

  it('falls back to the global bridge in mock mode, which projects no faction pool', () => {
    const mockish: TechnologyCardIdSources = { ...sources, factionTechnologyCardIds: undefined }
    expect(ownTechnologyCardId('Burrow', 'KERRIGAN', mockish)).toBe(cardId(21))
  })

  it('degrades to undefined when neither step can answer — never a guessed id', () => {
    expect(ownTechnologyCardId('Not A Real Technology', 'KERRIGAN', sources)).toBeUndefined()
    expect(ownTechnologyCardId('Burrow', 'KERRIGAN', { cards: {} })).toBeUndefined()
  })

  it('skips a pool id the catalog does not recognize rather than throwing', () => {
    const stale: TechnologyCardIdSources = {
      ...sources,
      factionTechnologyCardIds: { KERRIGAN: [999, 61].map(cardId) },
    }
    expect(ownTechnologyCardId('Burrow', 'KERRIGAN', stale)).toBe(cardId(61))
  })
})
