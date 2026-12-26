import type { Frame } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import type { Phase, PlayerSummary } from '../engine/types'
import { ordersLeft, turnLine } from './turnLine'

const player = (id: string, over: Partial<PlayerSummary> = {}) =>
  ({ id, name: id === 'p1' ? 'Mira' : 'Jonas', isActive: false, ...over }) as PlayerSummary

function line(
  frame: Record<string, unknown> | null,
  { phase = 'EXECUTION', active = null }: { phase?: Phase; active?: string | null } = {},
) {
  const found = turnLine({
    phase,
    players: ['p1', 'p2'].map((id) => player(id, { isActive: id === active, ordersRemaining: 3 })),
    localPlayerId: 'p1',
    frame: frame as unknown as Frame | null,
    planetName: (id) => (id === 'char' ? 'Char' : id),
  })
  return found && `${found.who}: ${found.text}`
}

const build = (owner: string) => ({
  '@kind': 'BuildFrame',
  planet: 'char',
  step: 'UPGRADES',
  order: { owner },
})

describe('turnLine', () => {
  it('tells me what to do on my turn, and what the others are doing on theirs', () => {
    expect(line(build('p1'))).toBe('Your turn: build on Char, buildings and modules')
    expect(line(build('p2'))).toBe('Jonas: is building on Char')
  })

  it('counts my orders while planning', () => {
    expect(line(null, { phase: 'PLANNING', active: 'p1' })).toBe(
      'Your turn: place an order, 3 orders left',
    )
    expect(line(null, { phase: 'PLANNING', active: 'p2' })).toBe('Jonas: is placing an order')
    expect(ordersLeft(1)).toBe('1 order left')
  })

  it('names the battle and its step', () => {
    expect(line({ '@kind': 'BattleFrame', planet: 'char', step: 'ASSIGN_SUPPORT' })).toBe(
      'Battle: for Char, assigning support',
    )
  })

  it('is about everyone when everyone chooses at once', () => {
    expect(line({ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS' })).toBe(
      'Everyone: is playing event cards',
    )
    expect(line({ '@kind': 'SetupFrame', step: 'CHOOSE_STAGE_I_LEADERSHIP_CARDS' })).toBe(
      'Everyone: is choosing a Leadership card',
    )
  })

  it('names the winners', () => {
    expect(line({ '@kind': 'GameOverFrame', winners: ['p1', 'p2'] })).toBe('Winner: You, Jonas')
  })

  it('says nothing when it isn’t clear whose move it is', () => {
    expect(line(null, { phase: 'PLANNING' })).toBeNull()
    expect(line({ '@kind': 'SetupFrame', step: 'DRAW_PLANETS' }, { active: 'p1' })).toBeNull()
  })
})
