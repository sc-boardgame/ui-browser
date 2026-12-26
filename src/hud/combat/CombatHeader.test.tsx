// @vitest-environment jsdom
/** The battle's header: the way back, who fights whom on which side, where, and the current step. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planetId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cssAtRule, cssRule, readCss } from '../common/cssTestkit'
import { CombatHeader } from './CombatHeader'
import type { CombatState } from './combatTypes'

function player(id: string, name: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name,
    leader: id,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '',
  }
}

let container: HTMLDivElement
let root: Root

function show(
  state: Partial<CombatState> = {},
  players = [player('p-attacker', 'Tassadar'), player('p-defender', 'Arcturus')],
): void {
  useGameStore.setState((s) => ({
    players,
    catalog: {
      ...s.catalog,
      planetsMeta: { [planetId('tarsonis')]: { name: 'Tarsonis', faceArt: '' } },
    },
  }))
  useCombatStore.setState({
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 1,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-attacker',
    ...state,
  })
  act(() => root.render(<CombatHeader />))
}

const text = (selector: string) => container.querySelector(selector)?.textContent
const opponent = '.combat-header__player--opponent'
const viewer = '.combat-header__player--viewer'

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
})

describe('CombatHeader', () => {
  it('renders against an empty battle', () => {
    show({ ...EMPTY_COMBAT_STATE }, [])
    expect(text(`${opponent} .combat-header__name`)).toBe('Opponent')
  })

  it('goes back to the map with one click', () => {
    show()
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    act(() =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Back to the map"]')!.click(),
    )
    unsubscribe()
    expect(useCombatStore.getState().open).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['p-attacker', 'Arcturus', 'Defending', 'Tassadar', 'You, attacking'],
    ['p-defender', 'Tassadar', 'Attacking', 'Arcturus', 'You, defending'],
  ])('puts %s on the right and says who attacks', (me, theirName, theirRole, myName, myRole) => {
    show({ viewer: me })
    expect(text(`${opponent} .combat-header__name`)).toBe(theirName)
    expect(text(`${opponent} .combat-header__role`)).toBe(theirRole)
    expect(text(`${viewer} .combat-header__name`)).toBe(myName)
    expect(text(`${viewer} .combat-header__role`)).toBe(myRole)
  })

  it('says how many cards the other player holds, and only that', () => {
    show({ hands: { viewer: [], opponentCount: 7 } })
    const cards = [...container.querySelectorAll('.combat-header__cards')]
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['7 cards in hand'])
  })

  it('never says "You" to a spectator', () => {
    show({ viewer: 'p-spectator' })
    expect(container.textContent).not.toContain('You')
  })

  it.each([[[]], [[player('p-defender', '  ')]]])(
    'falls back to the player id without a name',
    (players) => {
      show({}, players)
      expect(text(`${opponent} .combat-header__name`)).toBe('p-defender')
    },
  )

  it('names the place', () => {
    show()
    expect(text('.combat-header__title')).toBe('Battle for Tarsonis, area 2')
  })

  it.each([
    ['ESTABLISH_SKIRMISHES', 'Pair', 1],
    ['ASSIGN_SUPPORT', 'Support', 2],
    ['PLACE_COMBAT_CARDS', 'Cards', 3],
    ['RESOLVE_SPLASH_DAMAGE', 'Resolve', 4],
  ] as const)('marks the step for %s', (step, label, n) => {
    show({ step })
    expect(text('[aria-current="step"]')).toBe(label)
    expect(text('.combat-header__steps-short')).toBe(`Step ${n} of 4: ${label.toLowerCase()}`)
  })

  it('shows no step before the fight', () => {
    show({ step: 'START_OF_BATTLE_ABILITIES' })
    expect(container.querySelector('.combat-header__steps')).toBeNull()
  })
})

describe('CombatHeader.css', () => {
  const css = readCss('./CombatHeader.css', import.meta.url)

  it('cuts long names instead of pushing the title or the menu button away', () => {
    expect(cssRule(css, '.combat-header')).toMatch(
      /grid-template-columns:\s*auto minmax\(0, 1fr\) auto minmax\(0, 1fr\)/,
    )
    expect(cssRule(css, '.combat-header')).toMatch(/var\(--menu-reserve-w\)/)
    expect(cssRule(css, '.combat-header__name')).toMatch(/text-overflow:\s*ellipsis/)
  })

  it('swaps the step list for one short line where the list has no room', () => {
    const narrow = cssAtRule(css, 'max-width: 1279.98px')
    expect(cssRule(narrow, '.combat-header__steps')).toMatch(/display:\s*none/)
    expect(cssRule(narrow, '.combat-header__steps-short')).toMatch(/display:\s*block/)
  })
})
