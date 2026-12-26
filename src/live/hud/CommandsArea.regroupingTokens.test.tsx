// @vitest-environment jsdom
/**
 * Storage Facilities' per-Regrouping token grant in the Commands bar: one split picker over the
 * offered cap (never the two canonical candidate buttons), submitted directly.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { useLiveToastStore } from './liveToasts'
import { CommandsArea } from './CommandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const allMineral = cmd({
  '@type': 'ChooseRegroupingResourceTokens',
  player: 'p1',
  tokens: [{ key: 'MINERAL', value: 3 }],
})
const allGas = cmd({
  '@type': 'ChooseRegroupingResourceTokens',
  player: 'p1',
  tokens: [{ key: 'GAS', value: 3 }],
})

const VIEW = {
  player: 'p1',
  state: {
    flow: {
      stack: [
        {
          '@kind': 'RegroupingFrame',
          step: 'RETRIEVE_WORKERS',
          owesDiscard: [],
          pendingStrategyChoices: [],
          pendingResourceTokenChoices: ['p1'],
        },
      ],
    },
    players: [],
    routes: [],
  },
} as unknown as WirePlayerView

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
  useLiveStore.getState().setProjection(VIEW, {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  act(() => {
    root = createRoot(container)
    root.render(<CommandsArea />)
  })
}

const q = (sel: string) => container.querySelector<HTMLElement>(sel)

describe('Storage Facilities — the Regrouping token split', () => {
  it('renders one split picker over the cap, not one button per candidate', () => {
    render([allMineral, allGas])
    expect(q('.live-commands__token-split')?.textContent).toContain('Split 3 resource tokens')
    expect(container.querySelectorAll('.live-commands__row')).toHaveLength(1)
    expect(q('.live-commands__row')?.textContent).toBe('Take 3 mineral · 0 gas')
    expect(container.textContent).not.toMatch(/console/i)
  })

  it('submits the composed split directly', async () => {
    const submit = vi.fn(async (_cmd: Command) => ({ ok: true }) as SubmitResult)
    setLiveSession({ submit } as never)
    render([allMineral, allGas])
    act(() => q('[aria-label="One less mineral"]')!.click())
    expect(q('.live-commands__row')?.textContent).toBe('Take 2 mineral · 1 gas')
    await act(async () => q('.live-commands__row')!.click())
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({
      '@type': 'ChooseRegroupingResourceTokens',
      player: 'p1',
      tokens: [
        { key: 'MINERAL', value: 2 },
        { key: 'GAS', value: 1 },
      ],
    })
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('is absent while nothing is offered', () => {
    render([])
    expect(q('.live-commands')).toBeNull()
  })
})
