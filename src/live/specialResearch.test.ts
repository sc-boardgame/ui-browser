import { describe, expect, it } from 'vitest'
import type { Command } from 'sc-console/core'
import { specialResearchChoice, specialResearchConfirmCommand } from './specialResearch'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const order = { owner: 'p1', type: 'RESEARCH', index: 0 }
const draw = cmd({
  '@type': 'ChooseSpecialResearchCapability',
  player: 'p1',
  order,
  choice: 'DRAW_EVENT_CARD',
  card: null,
})
const take = (card: number) =>
  cmd({
    '@type': 'ChooseSpecialResearchCapability',
    player: 'p1',
    order,
    choice: 'TECH_CARD_TO_HAND',
    card,
  })

// sc-boardgame/ui-browser#90
describe('specialResearchChoice', () => {
  it('collects the purchased cards and the draw-an-event-card decline', () => {
    const choice = specialResearchChoice([
      draw,
      take(295),
      take(296),
      cmd({ '@type': 'PassResearchStep' }),
    ])
    expect(choice?.cards.map((c) => c.card)).toEqual([295, 296])
    expect(choice?.drawEventCard).toBe(draw)
  })

  it('is null when no card can be taken to hand (the draw alone stays a plain bar button)', () => {
    expect(specialResearchChoice([draw])).toBeNull()
    expect(specialResearchChoice([])).toBeNull()
  })
})

describe('specialResearchConfirmCommand', () => {
  const choice = specialResearchChoice([draw, take(295), take(296)])

  it('returns the offered command for the picked card, by reference', () => {
    expect(specialResearchConfirmCommand(choice, 296)).toBe(choice!.cards[1]!.command)
  })

  it('returns null with no pick, or a pick no longer offered', () => {
    expect(specialResearchConfirmCommand(choice, null)).toBeNull()
    expect(specialResearchConfirmCommand(choice, 7)).toBeNull()
    expect(specialResearchConfirmCommand(null, 295)).toBeNull()
  })
})
