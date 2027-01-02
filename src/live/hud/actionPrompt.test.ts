import type { Command, Frame } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import { commandButtonText, inventoryPromptFor, promptFor } from './actionPrompt'

const cmd = (type: string) => ({ '@type': type, player: 'p1' }) as unknown as Command
const frame = (f: Record<string, unknown>) => f as unknown as Frame

describe('the action bar’s texts', () => {
  it('names the step, and calls the way out by what it does', () => {
    expect(promptFor([cmd('PassMobilizeStep')])?.title).toBe('Move your units')
    expect(commandButtonText(cmd('PassMobilizeStep'), 'pass')).toEqual({
      label: 'Done',
      primary: true,
    })
    expect(promptFor([cmd('PassDefendMoveUnits')])?.title).toBe('Move units in')
    expect(commandButtonText(cmd('PassDefendMoveUnits'), 'pass')).toEqual({
      label: 'Done',
      primary: true,
    })
    expect(commandButtonText(cmd('DeclineEventCards'), 'decline').label).toBe('Skip')
  })

  it('warns that a Mobilize order without a move draws an Event card', () => {
    expect(promptFor([cmd('PassMobilizeStep')], true)?.sub).toContain('draw an Event card')
    expect(promptFor([cmd('PassMobilizeStep')], false)?.sub).not.toContain('Event card')
    expect(promptFor([cmd('PassDefendMoveUnits')], true)?.sub).not.toContain('Event card')
  })

  it('falls back to the command’s own label', () => {
    expect(promptFor([cmd('SomethingNew')])).toBeNull()
    expect(commandButtonText(cmd('SomethingNew'), 'draw 2 card(s)').label).toBe('Draw 2 cards')
  })

  it('says how many cards a research order draws', () => {
    expect(commandButtonText(cmd('DrawResearchCombatCards'), 'draw 3 combat cards')).toEqual({
      label: 'Draw 3 cards',
      primary: true,
    })
  })

  it('points to the Inventory only for the player who builds', () => {
    const building = frame({ '@kind': 'BuildFrame', order: { owner: 'p1' } })
    expect(inventoryPromptFor(building, 'p1')?.title).toBe('Build')
    expect(inventoryPromptFor(building, 'p2')).toBeNull()
  })
})
