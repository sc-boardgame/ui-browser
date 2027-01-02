import { UNPLAYED_OVERMIND, type Frame } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import type { Phase, PlayerSummary } from '../engine/types'
import { ordersLeft, turnLine } from './turnLine'

const player = (id: string, over: Partial<PlayerSummary> = {}) =>
  ({ id, name: id === 'p1' ? 'Mira' : 'Jonas', isActive: false, ...over }) as PlayerSummary

function line(
  frame: Record<string, unknown> | null,
  {
    phase = 'EXECUTION',
    active = null,
    touch = false,
    me = 'p1',
    severalSeats = false,
    special = false,
    gone,
  }: {
    phase?: Phase
    active?: string | null
    touch?: boolean
    me?: string
    severalSeats?: boolean
    special?: boolean
    gone?: string
  } = {},
) {
  const found = turnLine({
    phase,
    players: ['p1', 'p2', UNPLAYED_OVERMIND].map((id) =>
      player(id, {
        isActive: id === active,
        ordersRemaining: 3,
        out: id === gone ? 'forfeited' : undefined,
      }),
    ),
    localPlayerId: me,
    severalSeats,
    frame: frame as unknown as Frame | null,
    isSpecial: special,
    planetName: (id) => id[0]!.toUpperCase() + id.slice(1),
    touch,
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
    expect(line(build('p1'))).toBe('Your turn: build on Char, upgrades')
    expect(line(build('p2'))).toBe('Jonas: is building on Char')
  })

  it('names the seat instead of "Your turn" for a player with several', () => {
    expect(line(build('p1'), { severalSeats: true })).toBe('Mira: build on Char, upgrades')
    expect(line(build('p2'), { severalSeats: true })).toBe('Jonas: is building on Char')
  })

  it('says when the order is a special one', () => {
    const special = { special: true }
    const order = { owner: 'p1' }
    expect(line(build('p1'), special)).toBe('Your turn: special build on Char, upgrades')
    expect(line(build('p2'), special)).toBe('Jonas: is building on Char (special)')
    expect(line({ '@kind': 'MobilizeFrame', planet: 'char', order }, special)).toBe(
      'Your turn: special mobilize on Char',
    )
    expect(line({ '@kind': 'ResearchFrame', step: 'TECHNOLOGY', order }, special)).toBe(
      'Your turn: special research, buy technology',
    )
  })

  it('counts my orders while planning', () => {
    expect(line(null, { phase: 'PLANNING', active: 'p1' })).toBe(
      'Your turn: click a planet, 3 orders left',
    )
    expect(line(null, { phase: 'PLANNING', active: 'p2' })).toBe('Jonas: is placing an order')
    expect(ordersLeft(1)).toBe('1 order left')
  })

  it('names whoever may react to my revealed order, not me', () => {
    const revealed = {
      '@kind': 'ExecutionFrame',
      current: 'p1',
      revealed: { owner: 'p1', type: 'MOBILIZE' },
      pendingOrderRevealReactions: ['p2'],
    }
    expect(line(revealed, { active: 'p2' })).toBe('Jonas: may react to the revealed order')
    expect(line(revealed, { active: 'p2', me: 'p2' })).toBe(
      'Your turn: react to the revealed order',
    )
  })

  it('names whoever holds up planning with a card', () => {
    const planning = (over: Record<string, unknown>) => ({
      '@kind': 'PlanningFrame',
      pending: [],
      pendingPreemptiveActionChoices: [],
      pendingUnexpectedActionChoices: [],
      pendingOrderStackRotationChoices: [],
      ...over,
    })
    const p2 = { phase: 'PLANNING', active: 'p2' } as const
    expect(line(planning({ pending: ['p1'], pendingPreemptiveActionChoices: ['p2'] }), p2)).toBe(
      'Jonas: may use Preemptive Action',
    )
    expect(line(planning({ pendingUnexpectedActionChoices: ['p2'] }), p2)).toBe(
      'Jonas: may use Unexpected Action',
    )
    expect(line(planning({ pendingOrderStackRotationChoices: ['p2'] }), p2)).toBe(
      'Jonas: may rearrange an order stack',
    )
    expect(line(planning({ pending: ['p2'] }), p2)).toBe('Jonas: is placing an order')
  })

  it('says what to press on the map, in the words of the device', () => {
    const mine = { active: 'p1' }
    expect(line(null, { ...mine, phase: 'PLANNING', touch: true })).toBe(
      'Your turn: tap a planet, 3 orders left',
    )
    expect(line(null, { ...mine, touch: true })).toBe('Your turn: tap an order to reveal')
    expect(line(null, mine)).toBe('Your turn: click an order to reveal')
    const revealed = { revealed: { owner: 'p1' }, pendingOrderRevealReactions: [] }
    expect(line({ '@kind': 'ExecutionFrame', ...revealed }, mine)).toBe(
      'Your turn: click the revealed order',
    )
  })

  it('tells the seat that acts for the Overmind of Trump Card for whom it moves', () => {
    const over = { active: UNPLAYED_OVERMIND, me: UNPLAYED_OVERMIND }
    expect(line(null, over)).toBe('As the Overmind: click an order to reveal')
    expect(line(build(UNPLAYED_OVERMIND), over)).toBe('As the Overmind: build on Char, upgrades')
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
    const over = (resolution: object) =>
      line({ '@kind': 'GameOverFrame', winners: ['p1', 'p2'], resolution })
    expect(over({ '@kind': 'Elimination', survivor: 'p1' })).toBe('Winners: You, Jonas')
    expect(over({ '@kind': 'Scenario', goal: 'CRYSTALS_HOME' })).toMatch(/^Winners: You, Jonas: /)
  })

  it('says who gave up, and never that it is their turn', () => {
    expect(line(build('p1'), { gone: 'p1' })).toBe('You: gave up')
    expect(line(build('p2'), { gone: 'p2' })).toBe('Jonas: gave up')
    expect(line(null, { phase: 'PLANNING', active: 'p2', gone: 'p1' })).toBe(
      'Jonas: is placing an order',
    )
    const won = {
      '@kind': 'GameOverFrame',
      winners: ['p1'],
      resolution: { '@kind': 'Elimination', survivor: 'p1' },
    }
    expect(line(won, { gone: 'p2' })).toBe('Winner: You. Jonas gave up')
  })

  it('names the force a scenario has placed next', () => {
    const frame = (player: string, base: boolean) => ({
      '@kind': 'SetupFrame',
      step: 'PLACE_STARTING_FORCES',
      pendingBaseDecision: base ? { player, planet: 'torus' } : null,
      pendingStartingForces: [{ player, force: { planet: 'torus' } }],
    })
    expect(line(frame('p1', true))).toBe('Your turn: place your base on Torus')
    expect(line(frame('p2', false))).toBe('Jonas: is placing their forces on Torus')
  })

  it('says nothing when it isn’t clear whose move it is', () => {
    expect(line(null, { phase: 'PLANNING' })).toBeNull()
    expect(line({ '@kind': 'SetupFrame', step: 'DRAW_PLANETS' }, { active: 'p1' })).toBeNull()
  })
})
