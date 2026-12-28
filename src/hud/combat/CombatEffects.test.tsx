// @vitest-environment jsdom
/** The chips beside a player's name, and the list behind them. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { CombatEffects } from './CombatEffects'
import { effectChips } from './combatEffectChips'
import type { CombatEffect } from './combatTypes'

const attack = (n: number, over: Partial<CombatEffect> = {}): CombatEffect => ({
  id: `a${n}${over.source ?? ''}`,
  kind: 'buff',
  attack: n,
  health: 0,
  label: `+${n} attack`,
  source: 'Special order',
  ...over,
})
const word = (label: string, over: Partial<CombatEffect> = {}): CombatEffect => ({
  id: label,
  kind: 'buff',
  label,
  source: 'Observers',
  ...over,
})

describe('effectChips', () => {
  const texts = (effects: CombatEffect[]) =>
    effectChips(effects).map((c) => `${c.icon ?? ''}${c.text}${c.depends ? '?' : ''}`)

  it('adds up what always counts, and keeps apart what depends on something', () => {
    expect(
      texts([
        attack(2),
        attack(1, { source: 'Jim Raynor' }),
        attack(1, { when: 'against flying units' }),
        { ...attack(0), health: 2 },
      ]),
    ).toEqual(['attack+3', 'health+2', 'attack+1?'])
  })

  it('puts penalties first and names the same keyword once', () => {
    expect(
      texts([
        word('Detector', { id: '1', when: 'with a Queen in the skirmish' }),
        word('Detector', { id: '2' }),
        word('Cards face up', { kind: 'debuff' }),
      ]),
    ).toEqual(['Cards face up', 'Detector'])
  })
})

describe('CombatEffects', () => {
  let container: HTMLDivElement
  let root: Root

  function show(effects: CombatEffect[]): void {
    useCombatStore.setState({
      ...EMPTY_COMBAT_STATE,
      open: true,
      effects: { viewer: effects, opponent: [] },
    })
    act(() => root.render(<CombatEffects side="viewer" player="Mira" />))
  }
  const chips = () => container.querySelector<HTMLButtonElement>('.combat-effects__chips')
  const list = () => container.querySelector('.combat-effects__list')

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

  it('takes no room without effects', () => {
    show([])
    expect(container.innerHTML).toBe('')
  })

  it('opens the list of sources, and closes it with a press beside it', () => {
    show([word('Detector', { when: 'with a Queen in the skirmish' }), attack(1)])
    expect(chips()!.getAttribute('aria-label')).toBe('Effects on Mira: +1 attack, Detector')
    act(() => chips()!.click())
    expect([...list()!.children].map((li) => li.textContent)).toEqual([
      '+1 attackSpecial order',
      'Detectorwith a Queen in the skirmishObservers',
    ])
    act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(list()).toBeNull()
  })

  it('closes the list with Escape, not the battle', () => {
    show([attack(1)])
    act(() => chips()!.click())
    const battleEscape = vi.fn()
    document.addEventListener('keydown', battleEscape)
    act(
      () =>
        void document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        ),
    )
    document.removeEventListener('keydown', battleEscape)
    expect(list()).toBeNull()
    expect(battleEscape).not.toHaveBeenCalled()
  })

  it('says how many chips have no room', () => {
    show(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((label) => word(label)))
    expect(container.querySelectorAll('.combat-effects__chip')).toHaveLength(4)
    expect(container.querySelector('.combat-effects__more')?.textContent).toBe('3 more')
  })
})
