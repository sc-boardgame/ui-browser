/**
 * Units held on Leadership cards (Covert Operations, Conclave Fleet): the public projection the
 * in-play panel draws from (`projectPlayersInPlay`), and the legal-set matchers behind its drops
 * (`commandBridge.ts`'s card-held section).
 */
import { describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView, UnitId } from 'sc-console/core'
import {
  heldUnitIdsOnCard,
  heldUnitsMovableFromCard,
  leadershipCardKeysAcceptingBuild,
  matchBuildUnitOntoLeadershipCard,
  matchHeldUnitsDrop,
} from './commandBridge'
import { projectPlayersInPlay } from './projection/projectInPlay'
import { uiLeadershipCardId } from './projection/projectCatalog'

const COVERT = { faction: 'RAYNOR', stage: 'I', index: 2 }
const OTHER = { faction: 'RAYNOR', stage: 'II', index: 0 }
const COVERT_KEY = 'RAYNOR|I|2'
const order = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 0 }

const u = (type: string, index: number, owner = 'p1'): UnitId => ({ owner, type, index })
const held = (id: UnitId, card = COVERT) => ({
  key: id,
  value: { id, location: { '@kind': 'HeldOnLeadershipCard', card } },
})
const onBoard = (id: UnitId) => ({
  key: id,
  value: { id, location: { '@kind': 'InArea', planet: 'tarsonis', areaIndex: 0 } },
})

function wire(
  units: unknown[],
  opts: { mobilizePlanet?: string; players?: unknown[] } = {},
): WirePlayerView {
  const stack = opts.mobilizePlanet
    ? [{ '@kind': 'MobilizeFrame', order, planet: opts.mobilizePlanet, recallUsed: false }]
    : []
  return {
    state: { units, players: opts.players ?? [], flow: { stack } },
  } as unknown as WirePlayerView
}

const cmd = (c: Record<string, unknown>) => ({ player: 'p1', ...c }) as unknown as Command

describe('projectPlayersInPlay', () => {
  it('lists technologies, Leadership cards in play and armed, and groups held units per card and type', () => {
    const view = wire(
      [
        held(u('marine', 0)),
        held(u('marine', 1)),
        held(u('ghost', 0)),
        onBoard(u('marine', 2)),
        held(u('zergling', 0, 'p2'), OTHER),
      ],
      {
        players: [
          {
            key: 'p1',
            value: {
              id: 'p1',
              playAreaTechnologies: ['tech-a'],
              leadershipCardsInPlayArea: [COVERT],
              armedLeadershipCards: [
                { key: COVERT, value: 1 },
                { key: OTHER, value: 1 },
              ],
            },
          },
          { key: 'p2', value: { id: 'p2' } },
        ],
      },
    )
    const out = projectPlayersInPlay(view)
    const p1 = out.get('p1')!
    expect(p1.playAreaTechnologies).toEqual(['tech-a'])
    // Deduplicated: COVERT is both in the play area and armed.
    expect(p1.leadershipCardsInPlay).toEqual([
      uiLeadershipCardId('RAYNOR', 'I', 2),
      uiLeadershipCardId('RAYNOR', 'II', 0),
    ])
    expect(p1.cardHeldUnits).toEqual([
      {
        card: uiLeadershipCardId('RAYNOR', 'I', 2),
        cardKey: COVERT_KEY,
        units: [
          { unitDefId: 'ghost', count: 1 },
          { unitDefId: 'marine', count: 2 },
        ],
      },
    ])

    // A card holding units is listed even when the play area omits it.
    const p2 = out.get('p2')!
    expect(p2.playAreaTechnologies).toEqual([])
    expect(p2.leadershipCardsInPlay).toEqual([uiLeadershipCardId('RAYNOR', 'II', 0)])
    expect(p2.cardHeldUnits[0].units).toEqual([{ unitDefId: 'zergling', count: 1 }])
  })
})

describe('card-held unit matchers', () => {
  const view = wire(
    [
      held(u('marine', 0)),
      held(u('marine', 1)),
      held(u('ghost', 0), OTHER),
      onBoard(u('marine', 2)),
    ],
    {
      mobilizePlanet: 'tarsonis',
    },
  )

  it('heldUnitIdsOnCard returns only the units on that card', () => {
    expect(heldUnitIdsOnCard(view, COVERT_KEY)).toEqual([u('marine', 0), u('marine', 1)])
  })

  it('matchBuildUnitOntoLeadershipCard matches unit type and card', () => {
    const legal = [
      cmd({ '@type': 'BuildUnitOntoLeadershipCard', unit: 'marine', card: COVERT }),
      cmd({ '@type': 'BuildUnitOntoLeadershipCard', unit: 'marine', card: OTHER }),
      cmd({ '@type': 'BuildUnitOntoLeadershipCard', unit: 'ghost', card: COVERT }),
    ]
    const m = matchBuildUnitOntoLeadershipCard(legal, { unitDefId: 'marine', cardKey: COVERT_KEY })
    expect(m.candidates).toEqual([legal[0]])
    expect(leadershipCardKeysAcceptingBuild(legal, 'marine')).toEqual(
      new Set([COVERT_KEY, 'RAYNOR|II|0']),
    )
    expect(leadershipCardKeysAcceptingBuild(legal, 'firebat').size).toBe(0)
  })

  it('matchHeldUnitsDrop matches a move off this card into the active Mobilize planet area', () => {
    const legal = [
      cmd({
        '@type': 'MoveUnitsFromLeadershipCard',
        order,
        units: [u('marine', 0), u('marine', 1)],
        areaIndex: 1,
      }),
      cmd({
        '@type': 'MoveUnitsFromLeadershipCard',
        order,
        units: [u('marine', 0), u('marine', 1)],
        areaIndex: 0,
      }),
      // A unit not on this card: never this card's move.
      cmd({ '@type': 'MoveUnitsFromLeadershipCard', order, units: [u('ghost', 0)], areaIndex: 1 }),
    ]
    const m = matchHeldUnitsDrop(legal, view, {
      cardKey: COVERT_KEY,
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 1,
    })
    expect(m.candidates).toEqual([legal[0]])
    // Another planet than the Mobilize frame's is never a target.
    expect(
      matchHeldUnitsDrop(legal, view, {
        cardKey: COVERT_KEY,
        toUiPlanetId: 'braken',
        toAreaIndex: 1,
      }).candidates,
    ).toEqual([])
  })

  it('matchHeldUnitsDrop matches a Conclave Fleet reaction on its own planet and area', () => {
    const legal = [
      cmd({
        '@type': 'UseConclaveFleetReaction',
        units: [u('marine', 0)],
        planet: 'braken',
        areaIndex: 2,
      }),
    ]
    const noFrame = wire([held(u('marine', 0))])
    expect(
      matchHeldUnitsDrop(legal, noFrame, {
        cardKey: COVERT_KEY,
        toUiPlanetId: 'braken',
        toAreaIndex: 2,
      }).candidates,
    ).toEqual(legal)
    expect(
      matchHeldUnitsDrop(legal, noFrame, {
        cardKey: COVERT_KEY,
        toUiPlanetId: 'braken',
        toAreaIndex: 1,
      }).candidates,
    ).toEqual([])
  })

  it('heldUnitsMovableFromCard is true only when a legal move takes units off that card', () => {
    const legal = [
      cmd({ '@type': 'MoveUnitsFromLeadershipCard', order, units: [u('marine', 0)], areaIndex: 0 }),
    ]
    expect(heldUnitsMovableFromCard(legal, view, COVERT_KEY)).toBe(true)
    expect(heldUnitsMovableFromCard(legal, view, 'RAYNOR|II|0')).toBe(false)
    expect(heldUnitsMovableFromCard([], view, COVERT_KEY)).toBe(false)
  })
})
