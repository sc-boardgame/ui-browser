import { describe, expect, it } from 'vitest'
import type { PlayerView } from 'sc-console/core'
import { customCatalog } from './__fixtures__/customCatalog'
import { sampleWireView } from './__fixtures__/sampleWireView'
import {
  baseLimit,
  conquestGoal,
  playsForPoints,
  scenarioSummary,
  specialRules,
  teamOf,
} from './specialRules'

/** Four seats, `raynor` looking, with `variants` on. */
function view(variants: string[]): PlayerView {
  const wire = sampleWireView()
  wire.state.ruleset = { broodWar: true, variants }
  wire.state.flow.turnOrder = ['raynor', 'p2', 'p3', 'p4']
  return wire
}
const NAMES = { p2: 'Ben', p3: 'Anna', p4: 'Cem' }

describe('special rules', () => {
  it('an ordinary game has none, and everybody is on his own', () => {
    expect(specialRules(view([]), NAMES)).toEqual([])
    expect(teamOf(view([]), 'raynor')).toEqual(['raynor'])
    expect(conquestGoal(view([]), 'raynor')).toBe(15)
  })

  it('Team Play pairs the seats across the table and doubles the points', () => {
    const wire = view(['TEAM_PLAY'])
    expect(teamOf(wire, 'raynor')).toEqual(['raynor', 'p3'])
    expect(teamOf(wire, 'p4')).toEqual(['p4', 'p2'])
    expect(specialRules(wire, NAMES)).toEqual([
      {
        title: 'Team Play',
        text: 'Teams: you and Anna, Ben and Cem. Your team wins with 30 points together.',
      },
    ])
  })

  it('says that teams choose their factions', () => {
    const wire = view(['TEAMS_CHOOSE_FACTIONS', 'TEAM_PLAY', 'AI_FACTIONS_LAST'])
    expect(specialRules(wire, NAMES).map((r) => r.title)).toEqual([
      'Team Play',
      'Teams choose factions',
      'AIs choose last',
    ])
  })

  it('only opponents of Aldaris need 20 points, and a Larger Galaxy needs 25', () => {
    const wire = view([])
    wire.state.players.push({
      key: 'p2',
      value: { ...wire.state.players[0]!.value, id: 'p2', faction: 'ALDARIS' },
    })
    expect(conquestGoal(wire, 'raynor')).toBe(20)
    expect(conquestGoal(wire, 'p2')).toBe(15)
    wire.state.ruleset.variants = ['LARGER_GALAXY']
    expect(conquestGoal(wire, 'raynor')).toBe(25)
  })

  it('takes the points to win from custom rules', () => {
    const catalog = customCatalog({
      edit: (raw) => {
        raw.ruleNumbers = {
          conquestPointsToWin: 18,
          conquestPointsToWinAgainstAldaris: 22,
          conquestPointsToWinInLargerGalaxy: 30,
        }
      },
    })
    const wire = view([])
    expect(conquestGoal(wire, 'raynor', catalog)).toBe(18)
    const larger = view(['LARGER_GALAXY'])
    expect(conquestGoal(larger, 'raynor', catalog)).toBe(30)
    expect(specialRules(larger, NAMES, catalog)[0]!.text).toContain('30 points to win')
    const teams = view(['TEAM_PLAY'])
    expect(specialRules(teams, NAMES, catalog)[0]!.text).toContain('36 points together')
    wire.state.players.find(({ key }) => key !== 'raynor')!.value.faction = 'ALDARIS'
    expect(conquestGoal(wire, 'raynor', catalog)).toBe(22)
  })

  it('says that AIs choose their factions last, in a scenario too', () => {
    const titles = (variants: string[]) => specialRules(view(variants), NAMES).map((r) => r.title)
    expect(titles(['AI_FACTIONS_LAST', 'UNDO'])).toEqual(['AIs choose last', 'Undo'])
    expect(titles(['TRUMP_CARD', 'AI_FACTIONS_LAST'])).toContain('AIs choose last')
  })

  it('nobody plays for points in Galactic Conquest and Survival', () => {
    expect(playsForPoints(view(['GALACTIC_CONQUEST']), 'raynor')).toBe(false)
    expect(playsForPoints(view(['SURVIVAL']), 'raynor')).toBe(false)
    expect(specialRules(view(['SURVIVAL', 'TEAM_PLAY']), NAMES)[1]!.text).toContain(
      'Teams win together.',
    )
  })

  it('Survival takes lost bases off the limit, and Faster Survival starts from three', () => {
    const limit = (variants: string[], lost: number) => {
      const wire = view(variants)
      wire.state.players[0]!.value.lostComponents = { specialOrders: [], bases: lost }
      return baseLimit(wire, wire.state.players[0]!.key, 6)
    }
    expect(limit([], 1)).toBeUndefined()
    expect(limit(['SURVIVAL'], 1)).toBe(5)
    expect(limit(['SURVIVAL', 'FASTER_SURVIVAL'], 0)).toBe(3)
    expect(limit(['SURVIVAL', 'FASTER_SURVIVAL'], 2)).toBe(1)
    const titles = specialRules(view(['SURVIVAL', 'FASTER_SURVIVAL']), NAMES).map((r) => r.title)
    expect(titles).toEqual(['Survival', 'Faster Survival'])
  })

  it('a scenario names its sides with their goals, and only one side of the Quest counts points', () => {
    const wire = view(['QUEST_FOR_URAJ_AND_KHALIS'])
    const player = wire.state.players[0]!.value
    const seats = { raynor: 'MENGSK', p2: 'OVERMIND', p3: 'KERRIGAN', p4: 'TASSADAR' } as const
    wire.state.players = Object.entries(seats).map(([id, faction]) => ({
      key: id,
      value: { ...player, id, faction },
    }))
    expect(teamOf(wire, 'raynor')).toEqual(['raynor', 'p2'])
    expect(playsForPoints(wire, 'raynor')).toBe(true)
    expect(conquestGoal(wire, 'raynor')).toBe(20)
    expect(playsForPoints(wire, 'p3')).toBe(false)
    expect(specialRules(wire, NAMES).map((r) => r.title)).toHaveLength(3)
    expect(scenarioSummary(wire)?.factions).toHaveLength(4)
  })
})
