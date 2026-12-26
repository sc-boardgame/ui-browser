import type { Command, Frame } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import { commandButtonText, inventoryPromptFor, mapPrompt, promptFor } from './actionPrompt'

const cmd = (type: string) => ({ '@type': type, player: 'p1' }) as unknown as Command
const frame = (f: Record<string, unknown>) => f as unknown as Frame

describe('the action bar’s texts', () => {
  it('names the step, and calls the way out by what it does', () => {
    expect(promptFor([cmd('PassMobilizeStep')])?.title).toBe('Move your units')
    expect(commandButtonText(cmd('PassMobilizeStep'), 'pass')).toEqual({
      label: 'Done',
      primary: true,
    })
    expect(commandButtonText(cmd('DeclineEventCards'), 'decline').label).toBe('Skip')
  })

  it('falls back to the command’s own label', () => {
    expect(promptFor([cmd('SomethingNew')])).toBeNull()
    expect(commandButtonText(cmd('SomethingNew'), 'draw 2 card(s)').label).toBe('Draw 2 cards')
  })

  it('says how many cards a research order draws', () => {
    expect(commandButtonText(cmd('DrawResearchCombatCards'), 'draw 3 combat cards')).toEqual({
      label: 'Draw 3 combat cards',
      primary: true,
    })
  })

  it('points to the map only on my turn, in the words of the device', () => {
    const planning = frame({ '@kind': 'PlanningFrame', pending: ['p1', 'p2'] })
    expect(mapPrompt(planning, 'p1', false)).toBe('Click a planet to place an order')
    expect(mapPrompt(planning, 'p1', true)).toBe('Tap a planet to place an order')
    expect(mapPrompt(planning, 'p2', false)).toBeNull()
    expect(
      mapPrompt(frame({ '@kind': 'ExecutionFrame', current: 'p1', revealed: null }), 'p1', false),
    ).toBe('Click an order to reveal')
  })

  it('points to the Inventory only for the player who builds', () => {
    const building = frame({ '@kind': 'BuildFrame', order: { owner: 'p1' } })
    expect(inventoryPromptFor(building, 'p1')?.title).toBe('Build')
    expect(inventoryPromptFor(building, 'p2')).toBeNull()
  })
})
