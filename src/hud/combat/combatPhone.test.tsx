// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import { cardId } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { PopLayerProvider } from '../common/PopLayer'
import { CombatBoard } from './CombatBoard'
import { CombatDragProvider } from './CombatDragContext'
import { useCombatDrag } from './combatDragApi'
import type { CombatDragApi } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { useCombatFocusStore } from './combatFocusStore'
import { CombatHands } from './CombatHands'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import { CombatSkirmishList } from './CombatSkirmishList'
import type { CombatSkirmish, CombatState, CombatUnitDragPayload } from './combatTypes'
import { useFollowBattle } from './useCombatFocus'

const NO_CARDS = { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
const unit = (id: string, owner: string) =>
  ({
    id,
    owner,
    unitDefId: 'MARINE',
    race: 'terran',
    assist: false,
  }) as CombatState['units'][string]
const pair = (n: number, over: Partial<CombatSkirmish> = {}): CombatSkirmish => ({
  attackerUnit: `a${n}`,
  defenderUnit: `d${n}`,
  supportingUnits: [],
  attackerCards: NO_CARDS,
  defenderCards: NO_CARDS,
  ...over,
})
const HAND = Array.from({ length: 20 }, (_, i) => cardId(i + 1))

function battle(over: Partial<CombatState> = {}): void {
  const ids = ['a0', 'a1', 'a2', 'a3', 'd0', 'd1', 'd2', 's0', 's1']
  useCombatStore.setState({
    ...EMPTY_COMBAT_STATE,
    open: true,
    step: 'ASSIGN_SUPPORT',
    awaiting: 'ATTACKER',
    attacker: 'p1',
    defender: 'p2',
    viewer: 'p1',
    units: Object.fromEntries(ids.map((id) => [id, unit(id, id.startsWith('d') ? 'p2' : 'p1')])),
    skirmishes: [pair(0), pair(1), pair(2)],
    staging: { viewer: ['s0', 's1'], opponent: [] },
    hands: { viewer: HAND, opponentCount: 7 },
    ...over,
  })
}

let container: HTMLDivElement
let root: Root
let api: CombatDragApi

function Battle() {
  api = useCombatDrag()
  useFollowBattle()
  return (
    <>
      <CombatSkirmishList />
      <CombatBoard />
      <CombatHands />
    </>
  )
}
function mount(): void {
  act(() =>
    root.render(
      <PopLayerProvider>
        <CombatDragProvider>
          <Battle />
        </CombatDragProvider>
      </PopLayerProvider>,
    ),
  )
}

const entries = () => [...container.querySelectorAll<HTMLButtonElement>('[data-skirmish]')]
const shown = () =>
  [...container.querySelectorAll('.combat-board__title')].map((t) => t.textContent)
const cards = () => [...container.querySelectorAll<HTMLElement>('.hud-combat-hands__card')]
const more = () => [...container.querySelectorAll<HTMLButtonElement>('.hud-combat-hands__more')]
const firstCardX = () => Number(/\+ (-?[\d.]+)px\)/.exec(cards()[0]!.style.transform)![1])
const staged = (unitId: string): CombatUnitDragPayload => ({
  kind: 'combatUnit',
  unitId,
  from: { kind: 'staging' },
  unitDefId: 'MARINE',
  color: '#fff',
})
function press(el: Element, name: string, x: number, y = 350): void {
  act(() => {
    el.dispatchEvent(
      new PointerEvent(name, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
      }),
    )
  })
}

beforeEach(() => {
  Object.assign(window, { innerWidth: 844, innerHeight: 390 })
  useConsoleStore.setState({ mapLive: false })
  useCombatPairDraftStore.setState({ rows: [] })
  useCombatFocusStore.setState({ row: 0, stage: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  Object.assign(window, { innerWidth: 1024, innerHeight: 768 })
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ picked: null })
  Reflect.deleteProperty(document, 'elementFromPoint')
})

describe('the skirmishes on a phone', () => {
  it('shows one, lists all of them, and switches with a tap', () => {
    battle()
    mount()
    expect(shown()).toEqual(['Skirmish 1'])
    expect(entries()).toHaveLength(3)
    act(() => entries()[2]!.click())
    expect(shown()).toEqual(['Skirmish 3'])
    expect(entries()[2]!.getAttribute('aria-current')).toBe('true')
  })

  it('has no list for a single skirmish', () => {
    battle({ skirmishes: [pair(0)] })
    mount()
    expect(shown()).toEqual(['Skirmish 1'])
    expect(entries()).toHaveLength(0)
  })

  it('sends a picked unit to the entry that is tapped, and shows it there', () => {
    battle()
    mount()
    act(() => useCombatDragStore.getState().pick(staged('s0')))
    act(() => entries()[1]!.click())
    expect(useCombatStore.getState().skirmishes[1]!.supportingUnits).toEqual(['s0'])
    expect(shown()).toEqual(['Skirmish 2'])
    expect(entries()[1]!.textContent).toContain('+1')
  })

  it('takes a unit that is dropped on an entry', () => {
    battle()
    mount()
    document.elementFromPoint = vi.fn(() => entries()[2]!)
    act(() => api.startDrag(staged('s1'), 600, 90))
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 60, clientY: 170 }))
    })
    expect(shown()).toEqual(['Skirmish 3'])
    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 60, clientY: 170 }))
    })
    expect(useCombatStore.getState().skirmishes[2]!.supportingUnits).toEqual(['s1'])
  })

  it('goes on to the next pair that is missing, and stays where a card was placed', () => {
    const open = pair(1, { attackerUnit: null })
    battle({ step: 'ESTABLISH_SKIRMISHES', skirmishes: [pair(0), open, pair(2)] })
    mount()
    expect(shown()).toEqual(['Skirmish 2'])

    act(() => battle({ step: 'PLACE_COMBAT_CARDS' }))
    act(() => entries()[2]!.click())
    act(() => useCombatStore.getState().placeCombatCard(HAND[0]!, 2, 'standard'))
    expect(shown()).toEqual(['Skirmish 3'])
    expect(
      entries().map(
        (e) => /needs you|done/.exec(e.ariaLabel ?? e.getAttribute('aria-label')!)?.[0],
      ),
    ).toEqual(['needs you', 'needs you', 'done'])
  })
})

describe('a long hand on a phone', () => {
  beforeEach(() => {
    battle({ step: 'PLACE_COMBAT_CARDS' })
    mount()
  })

  it('leaves the other hand to the header', () => {
    expect(container.querySelector('.hud-combat-hands__cluster--opponent')).toBeNull()
    expect(cards()).toHaveLength(20)
  })

  it('moves with a sideways swipe, without picking or dragging a card', () => {
    const before = firstCardX()
    press(cards()[4]!, 'pointerdown', 600)
    press(cards()[4]!, 'pointermove', 500)
    press(cards()[4]!, 'pointermove', 400, 250)
    press(cards()[4]!, 'pointerup', 400, 250)
    expect(firstCardX()).toBe(before - 200)
    expect(useCombatDragStore.getState()).toMatchObject({ picked: null, dragging: false })
  })

  it('moves a page at a time with the buttons, and stops at the ends', () => {
    expect(more()[0]!.disabled).toBe(true)
    const hidden = Number(more()[1]!.textContent!.slice(1))
    expect(hidden).toBeGreaterThan(5)
    for (let i = 0; i < 4 && !more()[1]!.disabled; i++) act(() => more()[1]!.click())
    expect(more()[1]!.disabled).toBe(true)
    expect(more()[0]!.textContent).toBe(`‹${hidden}`)
  })

  it('picks a card with the first tap', () => {
    press(cards()[3]!, 'pointerdown', 500)
    press(cards()[3]!, 'pointerup', 500)
    expect(useCombatDragStore.getState().picked).toMatchObject({ cardId: HAND[3] })
  })

  it('still lifts a card out of the hand with an upward drag', () => {
    press(cards()[3]!, 'pointerdown', 500)
    press(cards()[3]!, 'pointermove', 498, 250)
    expect(useCombatDragStore.getState()).toMatchObject({
      dragging: true,
      payload: { cardId: HAND[3] },
    })
  })
})
