import { describe, expect, it } from 'vitest'
import type { LeadershipChoiceInfo } from '../../live/setupLeadership'
import { cardId } from '../../engine/types'
import type { LeadershipCardModel } from './leadershipDeckModel'
import {
  HINT_CONSOLE_ONLY,
  HINT_NOT_OFFERED,
  HINT_OPTIONAL_POWERS_DECLINED,
  leadershipChoiceCards,
  seatsStillChoosing,
} from './leadershipChoiceModel'

function card(
  index: number,
  name: string,
  extraChoice: LeadershipCardModel['extraChoice'] = 'none',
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
    expect(cards[0]!.hint).toBe(HINT_OPTIONAL_POWERS_DECLINED)
    expect(cards[1]!.hint).toBeUndefined()
  })

  it('awaiting me but a card is missing from the legal set: a mandatory-resolution card is console-only, any other is "not offered"', () => {
    const deck = [
      card(0, 'Covert Operations'),
      card(1, 'Storage Facilities', 'mandatory'),
      card(2, 'Unauthored'),
    ]
    const cards = leadershipChoiceCards(deck, new Set(['MENGSK|I|0']), roster())
    expect(cards.map((c) => c.state)).toEqual(['choosable', 'consoleOnly', 'unavailable'])
    expect(cards[1]!.hint).toBe(HINT_CONSOLE_ONLY)
    expect(cards[2]!.hint).toBe(HINT_NOT_OFFERED)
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

  it('a roster that does not await me and holds no commit of mine: inert, never console-only or unavailable', () => {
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
