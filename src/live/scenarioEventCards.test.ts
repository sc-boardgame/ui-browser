import { describe, expect, it } from 'vitest'
import type { Command } from 'sc-console/core'
import { sampleWireView } from './projection/__fixtures__/sampleWireView'
import { scenarioEventCardChoice, scenarioEventCardCommand } from './scenarioEventCards'

const offer = (...cards: number[]): Command => ({
  '@type': 'ChooseScenarioEventCards',
  player: 'raynor',
  cards,
})

describe('scenario Event cards', () => {
  it('offers every card of any legal set once, and finds the set that was picked', () => {
    const legal = [offer(1, 2), offer(3, 1), offer(2, 3)]
    const choice = scenarioEventCardChoice(sampleWireView(), legal)
    expect(choice.offered).toHaveLength(3)
    expect(choice.picks).toBe(2)
    const [first, , third] = choice.offered
    expect(scenarioEventCardCommand(legal, [first!, third!])).toBe(legal[1])
    expect(scenarioEventCardCommand(legal, [first!])).toBeUndefined()
  })

  it('shows the cards already taken while the other player still chooses', () => {
    const wire = sampleWireView()
    wire.state.eventCards = [
      { key: 9, value: { id: 9, location: { '@kind': 'SetAside', player: 'raynor' } } },
    ]
    expect(scenarioEventCardChoice(wire, [])).toMatchObject({ offered: [], picks: 1 })
    expect(scenarioEventCardChoice(wire, []).taken).toHaveLength(1)
  })
})
