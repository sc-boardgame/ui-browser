// @vitest-environment jsdom
/**
 * The Commands-bar half of the special Research card pick (sc-boardgame/ui-browser#90): the
 * candidate buttons are replaced by one Confirm and one Decline, Confirm submits the PICKED
 * card.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { useSpecialResearchPickStore } from './specialResearchPickStore'
import { useLiveToastStore } from './liveToasts'
import { CommandsArea } from './CommandsArea'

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

function researchWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'ResearchFrame',
            order,
            step: 'SPECIAL_CAPABILITY',
            special: true,
            purchasedCombatDeckCards: [295, 296],
          },
        ],
      },
      players: [{ key: 'p1', value: { hand: [], discardPile: [], combatCardDrawPile: [] } }],
      routes: [],
    },
  } as unknown as WirePlayerView
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({
    activeSeat: 'p1',
    mapLive: true,
    pendingConfirm: null,
    open: false,
    notices: [],
  })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useSpecialResearchPickStore.setState({ picked: null })
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setLiveSession(null)
})

function render(legal: Command[]) {
  useLiveStore.getState().setProjection(researchWireView(), {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  act(() => {
    root = createRoot(container)
    root.render(<CommandsArea />)
  })
}

const rows = () => [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')]
const click = async (b: HTMLButtonElement) => {
  await act(async () => {
    b.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('special Research card pick — Commands bar', () => {
  it('shows only Confirm (disabled until a pick) and Decline, never one button per card', () => {
    render([draw, take(295), take(296)])
    expect(rows().map((b) => b.textContent)).toEqual([
      'Draw an event card',
      'Pick a card to take to hand',
    ])
    expect(rows()[0]!.disabled).toBe(false)
    expect(rows()[1]!.disabled).toBe(true)
  })

  it('Confirm submits the picked card once and clears the pick', async () => {
    const submit = vi.fn(async (_cmd: Command) => ({ ok: true }) as SubmitResult)
    setLiveSession({ submit } as never)
    render([draw, take(295), take(296)])
    act(() => useSpecialResearchPickStore.getState().toggle(296))
    expect(rows()[1]!.disabled).toBe(false)
    await click(rows()[1]!)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toMatchObject({ choice: 'TECH_CARD_TO_HAND', card: 296 })
    expect(useSpecialResearchPickStore.getState().picked).toBeNull()
  })

  it('Decline submits the draw-an-event-card option', async () => {
    const submit = vi.fn(async (_cmd: Command) => ({ ok: true }) as SubmitResult)
    setLiveSession({ submit } as never)
    render([draw, take(295)])
    await click(rows()[0]!)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toMatchObject({ choice: 'DRAW_EVENT_CARD' })
  })

  it('leaves the draw as the plain bar button when nothing can be taken to hand', () => {
    render([draw])
    expect(rows().map((b) => b.textContent)).toEqual(['Draw an event card'])
  })
})
