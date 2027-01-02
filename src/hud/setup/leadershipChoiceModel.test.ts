import { describe, expect, it } from 'vitest'
import type { LeadershipChoiceInfo } from '../../live/setupLeadership'
import { cardId } from '../../engine/types'
import type { LeadershipCardModel } from './leadershipDeckModel'
import {
  EMPTY_ARCTURUS,
  HINT_NOT_OFFERED,
  HINT_NO_SPECIAL_VICTORY,
  HINT_OPTIONAL_POWERS,
  HINT_TOKEN_SPLIT,
  arcturusDraftOf,
  commitDraftFor,
  leadershipChoiceCards,
  seatsStillChoosing,
  toggleStartingPlanet,
} from './leadershipChoiceModel'

function card(
  index: number,
  name: string,
  extraChoice: LeadershipCardModel['extraChoice'] = 'none',
  gameStartTokens?: number,
): LeadershipCardModel {
  return {
    key: `MENGSK|I|${index}`,
    cardId: cardId(2_000_000 + index),
    faction: 'MENGSK',
    stage: 'I',
    index,
    name,
    text: '',
    traits: [],
    startingUnits: [],
    startingWorkers: 8,
    startingTransports: 1,
    extraChoice,
    ...(gameStartTokens !== undefined ? { gameStartTokens } : {}),
  }
}

const DECK = [
  card(0, 'Emperor Arcturus I', 'optional'),
  card(1, 'Terran Dominion'),
  card(2, 'The Sons Of Korhal'),
]

function roster(over: Partial<LeadershipChoiceInfo> = {}): LeadershipChoiceInfo {
  return {
    stage: 'I',
    viewer: 'p1',
    roster: [
      { player: 'p1', committed: false },
      { player: 'p2', committed: false },
    ],
    awaitingMe: true,
    myCommittedCard: null,
    largerGalaxy: false,
    ...over,
  }
}

describe('leadershipChoiceCards — the per-card state', () => {
  it('no roster at all (the faction-detail preview): every card inert, no hint', () => {
    const cards = leadershipChoiceCards(DECK, new Set(), null)
    expect(cards.map((c) => c.state)).toEqual(['inert', 'inert', 'inert'])
    expect(cards.every((c) => c.hint === undefined)).toBe(true)
  })

  it('awaiting me: offered cards are choosable, the optional-resolution card carries its honest hint', () => {
    const cards = leadershipChoiceCards(
      DECK,
      new Set(['MENGSK|I|0', 'MENGSK|I|1', 'MENGSK|I|2']),
      roster(),
    )
    expect(cards.map((c) => c.state)).toEqual(['choosable', 'choosable', 'choosable'])
    expect(cards[0]!.hint).toBe(HINT_OPTIONAL_POWERS)
    expect(cards[1]!.hint).toBeUndefined()
  })

  it('awaiting me but a card is missing from the legal set: a mandatory-resolution card is composed on the board, any other is "not offered"', () => {
    const deck = [
      card(0, 'Covert Operations'),
      card(1, 'Storage Facilities', 'mandatory', 3),
      card(2, 'Unauthored'),
    ]
    const cards = leadershipChoiceCards(deck, new Set(['MENGSK|I|0']), roster())
    expect(cards.map((c) => c.state)).toEqual(['choosable', 'choosable', 'unavailable'])
    expect(cards[1]!.hint).toBe(HINT_TOKEN_SPLIT)
    expect(cards[2]!.hint).toBe(HINT_NOT_OFFERED)
  })

  it('in a Larger Galaxy the Special Victory card says why it cannot be chosen', () => {
    const deck = [
      card(0, 'The Sons Of Korhal'),
      { ...card(1, 'Terran Dominion'), traits: ['specialVictory' as const] },
      card(2, 'Unauthored'),
    ]
    const hints = (largerGalaxy: boolean) =>
      leadershipChoiceCards(deck, new Set(['MENGSK|I|0']), roster({ largerGalaxy })).map(
        (c) => c.hint,
      )
    expect(hints(true)).toEqual([undefined, HINT_NO_SPECIAL_VICTORY, HINT_NOT_OFFERED])
    expect(hints(false)).toEqual([undefined, HINT_NOT_OFFERED, HINT_NOT_OFFERED])
  })

  it('a mandatory-resolution card stays unavailable while nothing at all is offered (legal cache catching up), or without a known token total', () => {
    const deck = [card(0, 'Storage Facilities', 'mandatory', 3), card(1, 'Odd', 'mandatory')]
    expect(leadershipChoiceCards(deck, new Set(), roster()).map((c) => c.state)).toEqual([
      'unavailable',
      'unavailable',
    ])
    expect(
      leadershipChoiceCards(deck, new Set(['MENGSK|I|2']), roster()).map((c) => c.state),
    ).toEqual(['choosable', 'unavailable'])
  })

  it('after my commit: my card is committed, the others inert — whatever the (now empty) legal set says', () => {
    const cards = leadershipChoiceCards(
      DECK,
      new Set(),
      roster({ awaitingMe: false, myCommittedCard: { faction: 'MENGSK', stage: 'I', index: 1 } }),
    )
    expect(cards.map((c) => c.state)).toEqual(['inert', 'committed', 'inert'])
  })

  it('a committed card wins even over a stale legal set that still lists it', () => {
    const cards = leadershipChoiceCards(
      DECK,
      new Set(['MENGSK|I|1']),
      roster({ awaitingMe: true, myCommittedCard: { faction: 'MENGSK', stage: 'I', index: 1 } }),
    )
    expect(cards[1]!.state).toBe('committed')
    expect(cards[0]!.state).toBe('inert')
  })

  it('a roster that does not await me and holds no commit of mine: inert, never choosable or unavailable', () => {
    const cards = leadershipChoiceCards(DECK, new Set(), roster({ awaitingMe: false }))
    expect(cards.map((c) => c.state)).toEqual(['inert', 'inert', 'inert'])
  })

  it('never reorders or drops a card — the output is the deck, decorated', () => {
    const cards = leadershipChoiceCards(DECK, new Set(['MENGSK|I|2']), roster())
    expect(cards.map((c) => c.name)).toEqual(DECK.map((c) => c.name))
  })
})

describe('seatsStillChoosing', () => {
  it('counts the seats that have not committed', () => {
    expect(seatsStillChoosing(roster())).toBe(2)
    expect(
      seatsStillChoosing(
        roster({
          roster: [
            { player: 'p1', committed: true },
            { player: 'p2', committed: false },
            { player: 'p3', committed: true },
          ],
        }),
      ),
    ).toBe(1)
  })
})

describe("the in-card editors' drafts", () => {
  it('Storage Facilities: the mineral share is clamped to the card total, the rest is gas', () => {
    const storage = card(1, 'Storage Facilities', 'mandatory', 3)
    expect(commitDraftFor(storage, Number.MAX_SAFE_INTEGER, EMPTY_ARCTURUS, 2)).toEqual({
      kind: 'tokens',
      mineral: 3,
      gas: 0,
    })
    expect(commitDraftFor(storage, 1, EMPTY_ARCTURUS, 2)).toEqual({
      kind: 'tokens',
      mineral: 1,
      gas: 2,
    })
    expect(commitDraftFor(storage, -4, EMPTY_ARCTURUS, 2)).toEqual({
      kind: 'tokens',
      mineral: 0,
      gas: 3,
    })
  })

  it('a card that takes no resolution commits without a draft', () => {
    expect(commitDraftFor(card(1, 'Terran Dominion'), 0, EMPTY_ARCTURUS, 2)).toBeUndefined()
  })

  it('Emperor Arcturus I: no planet picked draws at random, one is incomplete, two are sent', () => {
    expect(arcturusDraftOf(EMPTY_ARCTURUS, 2)).toEqual({
      kind: 'arcturus',
      planets: null,
      newFirstPlayer: null,
    })
    expect(arcturusDraftOf({ planets: ['Aiur'], newFirstPlayer: 'p2' }, 2)).toBeNull()
    expect(arcturusDraftOf({ planets: ['Aiur', 'Char'], newFirstPlayer: 'p2' }, 2)).toEqual({
      kind: 'arcturus',
      planets: ['Aiur', 'Char'],
      newFirstPlayer: 'p2',
    })
  })

  it('Emperor Arcturus I takes three planets where everybody starts with three', () => {
    expect(arcturusDraftOf({ planets: ['a', 'b'], newFirstPlayer: null }, 3)).toBeNull()
    expect(arcturusDraftOf({ planets: ['a', 'b', 'c'], newFirstPlayer: null }, 3)).toEqual({
      kind: 'arcturus',
      planets: ['a', 'b', 'c'],
      newFirstPlayer: null,
    })
    expect(toggleStartingPlanet(['a', 'b'], 'c', 3)).toEqual(['a', 'b', 'c'])
  })

  it('picking a planet again puts it back, and a third pick replaces the older one', () => {
    expect(toggleStartingPlanet([], 'a', 2)).toEqual(['a'])
    expect(toggleStartingPlanet(['a', 'b'], 'a', 2)).toEqual(['b'])
    expect(toggleStartingPlanet(['a', 'b'], 'c', 2)).toEqual(['b', 'c'])
  })
})
