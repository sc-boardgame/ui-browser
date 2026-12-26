import { describe, expect, it } from 'vitest'
import type { Catalog, LeadershipCardInfo } from '../../engine/types'
import { cardId, unitDefId } from '../../engine/types'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { LEADERSHIP_TRAIT_LABEL, forcesLine, leadershipDeck } from './leadershipDeckModel'

function card(over: Partial<LeadershipCardInfo>): LeadershipCardInfo {
  return {
    faction: 'RAYNOR',
    stage: 'I',
    index: 0,
    cardId: cardId(2_000_000 + (over.index ?? 0)),
    name: 'Card',
    text: 'Text.',
    startingUnits: [],
    startingWorkers: 0,
    startingTransports: 0,
    specialVictoryTrait: false,
    heroTrait: false,
    keepInPlayArea: false,
    extraChoice: 'none',
    ...over,
  }
}

/** Raynor's real three Stage I cards plus one Stage II card, in catalog order. */
const RAYNOR_CARDS: LeadershipCardInfo[] = [
  card({
    index: 0,
    name: 'Covert Operations',
    startingUnits: [
      'terran_marine',
      'terran_marine',
      'terran_marine',
      'terran_firebat',
      'terran_firebat',
    ],
    startingWorkers: 7,
    startingTransports: 1,
    keepInPlayArea: true,
  }),
  card({
    index: 1,
    name: 'Storage Facilities',
    startingUnits: ['terran_marine', 'terran_marine', 'terran_marine', 'terran_vulture'],
    startingWorkers: 9,
    startingTransports: 1,
    keepInPlayArea: true,
    extraChoice: 'mandatory',
  }),
  card({
    index: 2,
    name: "Raynor's Raiders",
    startingUnits: ['terran_marine', 'terran_marine', 'terran_vulture', 'terran_firebat'],
    startingWorkers: 8,
    startingTransports: 1,
    specialVictoryTrait: true,
    keepInPlayArea: true,
  }),
  card({ stage: 'II', index: 0, name: 'Jim Raynor', heroTrait: true, keepInPlayArea: true }),
]

const CATALOG: Catalog = {
  ...mockCatalog,
  units: {
    ...mockCatalog.units,
    [unitDefId('terran_marine')]: { id: unitDefId('terran_marine'), name: 'Marine' },
    [unitDefId('terran_firebat')]: { id: unitDefId('terran_firebat'), name: 'Firebat' },
    [unitDefId('terran_vulture')]: { id: unitDefId('terran_vulture'), name: 'Vulture' },
  },
  leadershipCards: {
    RAYNOR: RAYNOR_CARDS,
    MENGSK: [],
    KERRIGAN: [],
    OVERMIND: [],
    ALDARIS: [],
    TASSADAR: [],
  },
}

describe('leadershipDeck', () => {
  it('is undefined (not []) when the catalog carries no leadershipCards at all — the honest absence', () => {
    expect(leadershipDeck(mockCatalog, 'RAYNOR', 'I')).toBeUndefined()
  })

  it('is [] for a faction the catalog lists no card for at that stage', () => {
    expect(leadershipDeck(CATALOG, 'MENGSK', 'I')).toEqual([])
    expect(leadershipDeck(CATALOG, 'RAYNOR', 'III')).toEqual([])
  })

  it('filters to the requested stage and keeps catalog (printed) order', () => {
    const deck = leadershipDeck(CATALOG, 'RAYNOR', 'I')!
    expect(deck.map((c) => c.name)).toEqual([
      'Covert Operations',
      'Storage Facilities',
      "Raynor's Raiders",
    ])
    expect(leadershipDeck(CATALOG, 'RAYNOR', 'II')!.map((c) => c.name)).toEqual(['Jim Raynor'])
  })

  it('keys every card with leadershipCardKey so a legal ChooseLeadershipCard can be matched to it', () => {
    const deck = leadershipDeck(CATALOG, 'RAYNOR', 'I')!
    expect(deck.map((c) => c.key)).toEqual(['RAYNOR|I|0', 'RAYNOR|I|1', 'RAYNOR|I|2'])
  })

  it("carries the card's Catalog.cards id through untouched — what <Card> renders the real face from", () => {
    const deck = leadershipDeck(CATALOG, 'RAYNOR', 'I')!
    expect(deck.map((c) => c.cardId)).toEqual([
      cardId(2_000_000),
      cardId(2_000_001),
      cardId(2_000_002),
    ])
  })

  it('groups the printed roster by name in first-occurrence order, resolving names via Catalog.units', () => {
    const covert = leadershipDeck(CATALOG, 'RAYNOR', 'I')![0]!
    expect(covert.startingUnits).toEqual([
      { name: 'Marine', count: 3 },
      { name: 'Firebat', count: 2 },
    ])
    expect(covert.startingWorkers).toBe(7)
    expect(covert.startingTransports).toBe(1)
  })

  it('an unknown unit id falls back to the raw id, never a guessed name', () => {
    const deck = leadershipDeck(
      {
        ...CATALOG,
        leadershipCards: {
          ...CATALOG.leadershipCards!,
          RAYNOR: [card({ startingUnits: ['terran_ghost'] })],
        },
      },
      'RAYNOR',
      'I',
    )!
    expect(deck[0]!.startingUnits).toEqual([{ name: 'terran_ghost', count: 1 }])
  })

  it('derives the printed traits: Special Victory and Hero each imply staying in play, so that chip is only for plain "place in your play area" cards', () => {
    const [covert, storage, raiders] = leadershipDeck(CATALOG, 'RAYNOR', 'I')!
    expect(covert!.traits).toEqual(['staysInPlay'])
    expect(storage!.traits).toEqual(['staysInPlay'])
    expect(raiders!.traits).toEqual(['specialVictory'])
    expect(leadershipDeck(CATALOG, 'RAYNOR', 'II')![0]!.traits).toEqual(['hero'])
    const oneShot = leadershipDeck(
      {
        ...CATALOG,
        leadershipCards: { ...CATALOG.leadershipCards!, RAYNOR: [card({ keepInPlayArea: false })] },
      },
      'RAYNOR',
      'I',
    )!
    expect(oneShot[0]!.traits).toEqual([])
  })

  it('carries extraChoice through untouched — the projection decided it', () => {
    expect(leadershipDeck(CATALOG, 'RAYNOR', 'I')!.map((c) => c.extraChoice)).toEqual([
      'none',
      'mandatory',
      'none',
    ])
  })

  it('every trait has a printed label', () => {
    expect(LEADERSHIP_TRAIT_LABEL.specialVictory).toBe('Special Victory')
    expect(LEADERSHIP_TRAIT_LABEL.hero).toBe('Hero')
    expect(LEADERSHIP_TRAIT_LABEL.staysInPlay.length).toBeGreaterThan(0)
  })
})

describe('forcesLine — the caption under a card', () => {
  it('lists the grouped roster, then workers and transports, pluralised', () => {
    const [covert] = leadershipDeck(CATALOG, 'RAYNOR', 'I')!
    expect(forcesLine(covert!)).toBe(
      '3×\u00a0Marine · 2×\u00a0Firebat · 7\u00a0workers · 1\u00a0transport',
    )
  })

  it('is undefined for a card with no printed roster (Stage II/III)', () => {
    expect(forcesLine(leadershipDeck(CATALOG, 'RAYNOR', 'II')![0]!)).toBeUndefined()
  })
})
