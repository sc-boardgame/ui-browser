// @vitest-environment jsdom
/** The console says who a player is; what is sent to the game or a bug report keeps the seat ids. */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, RedactedEvent } from 'sc-console/core'

const session = {
  activeSeat: 'player1',
  catalog: undefined,
  lastSeq: 1,
  status: () => Promise.resolve({ round: 2, phase: 'PLANNING', currentPlayer: 'player2' }),
  legalCommands: () => Promise.resolve([]),
}
vi.mock('./useConsole', () => ({ useConsole: () => ({ session, actions: {} }) }))

import { usePlayerNamesStore } from '../state/playerNames'
import { ConfirmSend } from './ConfirmSend'
import { ConnectBar } from './ConnectBar'
import { useConsoleStore } from './consoleStore'
import { DoMenu } from './DoMenu'
import { EventFeed } from './EventFeed'
import { useStatusLine } from './useStatusLine'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const mount = (node: ReactNode) => act(async () => root.render(node))
const text = () => container.textContent

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  usePlayerNamesStore.setState({ names: { player1: 'Ada', player2: 'Bo' } })
  useConsoleStore.setState({
    activeSeat: 'player1',
    seats: ['player1', 'player2'],
    eventTail: [],
    notices: [],
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  usePlayerNamesStore.setState({ names: {} })
  useConsoleStore.setState({ activeSeat: null, seats: [], eventTail: [], notices: [] })
})

describe('player names in the console', () => {
  it('names players in the log, and redraws it when a name arrives', async () => {
    usePlayerNamesStore.setState({ names: {} })
    const event = { '@kind': 'PreemptiveActionDeclined', player: 'player2' } as RedactedEvent
    useConsoleStore.setState({ eventTail: [{ seq: 1, receivedAt: 0, seat: 'player1', event }] })
    await mount(<EventFeed />)
    expect(text()).toContain('Player 2')
    act(() => usePlayerNamesStore.setState({ names: { player2: 'Bo' } }))
    expect(text()).toContain('Bo')
    expect(text()).not.toMatch(/player ?2/i)
  })

  it('names players in the status line', async () => {
    const Line = () => useStatusLine()
    await mount(<Line />)
    expect(text()).toContain('turn: Bo · seat: Ada')
  })

  it('names the seats and notices of the connection bar, and still switches by seat id', async () => {
    useConsoleStore.setState({ notices: [{ line: 'switched to player2', count: 1 }] })
    await mount(<ConnectBar />)
    const options = [...container.querySelectorAll('option')]
    expect(options.map((o) => [o.value, o.textContent])).toEqual([
      ['player1', '● Ada'],
      ['player2', 'Bo'],
    ])
    expect(container.querySelector('.console-connect__notice')?.textContent).toBe('switched to Bo')
  })

  it('names who the command menu waits for', async () => {
    await mount(<DoMenu />)
    await act(async () => container.querySelector('button')!.click())
    expect(text()).toContain('waiting for Bo')
  })

  it('shows the command itself as it is sent, with seat ids', async () => {
    const command = { '@type': 'DeclineEventCards', player: 'player1' } as Command
    await mount(
      <ConfirmSend
        command={command}
        autoEdit={false}
        view={undefined}
        onSent={() => {}}
        onBack={() => {}}
      />,
    )
    expect(container.querySelector('.dm-wire')?.textContent).toContain('"player1"')
  })
})
