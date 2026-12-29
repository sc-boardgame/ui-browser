// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useUiStore } from '../../state/uiStore'
import { useLiveStore } from '../liveStore'
import { useActionSlotStore } from './actionSlotStore'
import { CommandsArea } from './CommandsArea'

const cmd = (type: string) =>
  ({
    '@type': type,
    player: 'p1',
    order: { type: 'MOBILIZE', index: 0, owner: 'p1' },
  }) as unknown as Command

let container: HTMLDivElement
let strip: HTMLDivElement
let root: Root

function show(frame: Record<string, unknown>, legal: string[]) {
  const view = { player: 'p1', state: { flow: { stack: [frame] }, players: [], routes: [] } }
  act(() => {
    useLiveStore.getState().setProjection(view as unknown as WirePlayerView, {} as never)
    useLiveStore.getState().setLegal(legal.map(cmd), 1, 'p1')
    root.render(<CommandsArea />)
  })
}

const mobilize = { '@kind': 'MobilizeFrame', planet: 'char', order: { owner: 'p1' } }
const floating = () => document.querySelector('.live-commands')

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  useUiStore.setState({ resourceModalOpen: false })
  container = document.body.appendChild(document.createElement('div'))
  strip = document.body.appendChild(document.createElement('div'))
  useActionSlotStore.setState({ slot: strip })
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  useActionSlotStore.setState({ slot: null })
  useUiStore.setState({ resourceModalOpen: false })
  container.remove()
  strip.remove()
})

describe('what the game waits for goes into the phase strip, not over the board', () => {
  it('puts a one-line request and its button there', () => {
    show(mobilize, ['PassMobilizeStep'])
    expect(strip.textContent).toContain('Drag units and transports.')
    expect(strip.querySelector('button')!.textContent).toBe('Done')
    expect(floating()).toBeNull()
  })

  it.each([
    [
      { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, pendingOrderRevealReactions: [] },
      'RevealOrder',
    ],
    [
      {
        '@kind': 'PlanningFrame',
        pending: ['p1'],
        pendingPreemptiveActionChoices: [],
        pendingUnexpectedActionChoices: [],
      },
      'PlaceOrder',
    ],
  ])('floats nothing when the answer is a press on the map', (frame, type) => {
    show(frame, [type])
    expect(floating()).toBeNull()
  })

  it('keeps further commands behind one small button in the strip', () => {
    show(mobilize, ['PassMobilizeStep', 'UseDoubleTime'])
    const more = strip.querySelector<HTMLButtonElement>('.live-commands__toggle')!
    expect(more.textContent).toBe('More')
    expect(floating()).toBeNull()
    act(() => more.click())
    expect(floating()!.textContent).toContain('Double Time')
  })

  it('takes two buttons as well', () => {
    show({ '@kind': 'ResearchFrame', step: 'TECHNOLOGY', order: { owner: 'p1' } }, [
      'PassResearchStep',
    ])
    expect([...strip.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      'Skip',
      'Inventory',
    ])
  })

  it('floats nothing over the open Inventory', () => {
    useUiStore.setState({ resourceModalOpen: true })
    useActionSlotStore.setState({ slot: null })
    show(mobilize, ['PassMobilizeStep'])
    expect(floating()).toBeNull()
  })

  it('floats nothing when there is no event card to play', () => {
    const frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS',
      owesDiscard: [],
      pendingStrategyChoices: [],
    }
    show(frame, ['DeclineEventCards'])
    expect(strip.textContent).toContain('You have none.')
    expect([...strip.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Skip'])
    expect(floating()).toBeNull()
  })

  it('falls back to a bar of its own where there is no strip', () => {
    useActionSlotStore.setState({ slot: null })
    show(mobilize, ['PassMobilizeStep'])
    expect(floating()!.querySelector('button')!.textContent).toBe('Done')
  })
})

describe('a battle whose window was left for the map', () => {
  const battle = {
    '@kind': 'BattleFrame',
    step: 'PLACE_COMBAT_CARDS',
    planet: 'char',
    areaIndex: 0,
  }
  afterEach(() => act(() => useCombatStore.setState(EMPTY_COMBAT_STATE)))

  it('names it and has a button back to it', () => {
    show(battle, [])
    expect(strip.textContent).toContain('Battlefor char, placing cards')
    act(() => strip.querySelector('button')!.click())
    expect(useCombatStore.getState().open).toBe(true)
    expect(strip.textContent).toBe('')
  })

  it('has none without a battle', () => {
    show({ '@kind': 'ExecutionFrame', current: 'p2', pendingOrderRevealReactions: [] }, [])
    expect(strip.querySelector('button')).toBeNull()
  })
})
