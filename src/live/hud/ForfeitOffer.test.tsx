// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Command, GameSession, PlayerView as WirePlayerView } from 'sc-console/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import type { PlayerSummary } from '../../engine/types'
import { useClockStore, type Clocks } from '../../state/clockStore'
import { useConfirmStore } from '../../state/confirmStore'
import { useGameStore } from '../../state/gameStore'
import { usePlayerNamesStore } from '../../state/playerNames'
import { useLiveStore } from '../liveStore'
import { useLiveToastStore } from './liveToasts'
import { setLiveSession } from '../sessionRegistry'
import { useActionSlotStore } from './actionSlotStore'
import { CommandsArea } from './CommandsArea'

const answerForfeit = vi.fn(() => Promise.resolve())
const player = (id: string, over: Partial<PlayerSummary> = {}) =>
  ({ id, name: id, ...over }) as PlayerSummary
const before = useGameStore.getState()

let container: HTMLDivElement
let strip: HTMLDivElement
let root: Root

function offer(voters: string[], voted: string[] = []) {
  const clocks: Clocks = {
    gameLeftMs: null,
    timeUp: false,
    turn: null,
    seats: [],
    vote: null,
    forfeitOffers: [{ player: 'p2', voters, voted }],
  }
  act(() => useClockStore.getState().setClocks(clocks))
}

function show(frame: Record<string, unknown>, legal: string[] = []) {
  const view = { player: 'p1', state: { flow: { stack: [frame] }, players: [], routes: [] } }
  act(() => {
    useLiveStore.getState().setProjection(view as unknown as WirePlayerView, {} as never)
    const order = { type: 'MOBILIZE', index: 0, owner: 'p1' }
    const commands = legal.map((type) => ({ '@type': type, player: 'p1', order }))
    useLiveStore.getState().setLegal(commands as unknown as Command[], 1, 'p1')
    root.render(<CommandsArea />)
  })
}

const press = (name: string) =>
  act(async () =>
    [...strip.querySelectorAll('button')].find((b) => b.textContent === name)!.click(),
  )

beforeEach(() => {
  answerForfeit.mockClear().mockResolvedValue()
  setLiveSession({ answerForfeit } as unknown as GameSession)
  useConsoleStore.setState({ activeSeat: 'p1', seats: ['p1'], mapLive: true })
  useGameStore.setState({ players: [player('p1'), player('p2')] })
  usePlayerNamesStore.setState({ names: { p2: 'AI' } })
  container = document.body.appendChild(document.createElement('div'))
  strip = document.body.appendChild(document.createElement('div'))
  useActionSlotStore.setState({ slot: strip })
  root = createRoot(container)
  show({
    '@kind': 'ExecutionFrame',
    current: 'p2',
    revealed: null,
    pendingOrderRevealReactions: [],
  })
})

afterEach(() => {
  act(() => root.unmount())
  useActionSlotStore.setState({ slot: null })
  useConfirmStore.getState().clear()
  useClockStore.getState().setClocks(null)
  useLiveStore.getState().clear()
  useLiveToastStore.setState(useLiveToastStore.getInitialState(), true)
  usePlayerNamesStore.setState({ names: {} })
  useConsoleStore.setState({ activeSeat: null, seats: [], mapLive: false })
  useGameStore.setState(before, true)
  setLiveSession(null)
  container.remove()
  strip.remove()
})

describe('an AI that wants to give up', () => {
  it('is let go only after a second look', async () => {
    expect(strip.textContent).toBe('')
    offer(['p1'])
    expect(strip.textContent).toBe('AI wants to give upPlay onAgree')
    await press('Agree')
    expect(answerForfeit).not.toHaveBeenCalled()
    expect(useConfirmStore.getState().pending!.request.detail).toContain('You win.')
    await act(async () => useConfirmStore.getState().confirm())
    expect(answerForfeit).toHaveBeenCalledExactlyOnceWith('p2', true)
  })

  it('plays on with one press', async () => {
    offer(['p1'])
    await press('Play on')
    expect(answerForfeit).toHaveBeenCalledExactlyOnceWith('p2', false)
  })

  it('needs a vote among several opponents, and asks nobody twice', async () => {
    act(() => useGameStore.setState({ players: [player('p1'), player('p2'), player('p3')] }))
    offer(['p1', 'p3'], ['p3'])
    expect(strip.textContent).toContain('1 of 2 voted.')
    await press('Agree')
    expect(useConfirmStore.getState().pending!.request.detail).toContain('if most of you agree')
    offer(['p1', 'p3'], ['p1'])
    expect(strip.textContent).toBe('')
  })

  it('never takes the place of a button the game waits for', () => {
    show({ '@kind': 'MobilizeFrame', planet: 'char', order: { owner: 'p1' } }, ['PassMobilizeStep'])
    offer(['p1'])
    expect(strip.textContent).toContain('Done')
    expect(document.body.textContent).not.toContain('give up')
  })

  it('says when the answer did not arrive', async () => {
    answerForfeit.mockRejectedValue(new Error('offline'))
    offer(['p1'])
    await press('Play on')
    expect(JSON.stringify(useLiveToastStore.getState())).toContain('Your answer didn’t arrive')
  })
})
