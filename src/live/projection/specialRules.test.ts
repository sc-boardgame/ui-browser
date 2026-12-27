import { describe, expect, it } from 'vitest'
import type { PlayerView } from 'sc-console/core'
import { sampleWireView } from './__fixtures__/sampleWireView'
import { conquestGoal, playsForPoints, specialRules, teamOf } from './specialRules'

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

  it('nobody plays for points in Galactic Conquest and Survival', () => {
    expect(playsForPoints(view(['GALACTIC_CONQUEST']))).toBe(false)
    expect(playsForPoints(view(['SURVIVAL']))).toBe(false)
    expect(specialRules(view(['SURVIVAL', 'TEAM_PLAY']), NAMES)[1]!.text).toContain(
      'Teams win together.',
    )
  })
})
