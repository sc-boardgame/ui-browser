// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { Command, GameSession } from 'sc-console/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import type { PlayerSummary } from '../../engine/types'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useConfirmStore } from '../../state/confirmStore'
import { useGameStore } from '../../state/gameStore'
import { ForfeitEntry, winnerWithout } from './ForfeitEntry'

const player = (id: string, over: Partial<PlayerSummary> = {}) =>
  ({ id, name: id.toUpperCase(), ...over }) as PlayerSummary
const team = (mate: string, withViewer: boolean) => ({ mate, withViewer, points: 0, goal: 20 })

let container: HTMLDivElement
let root: Root
let sent: Command[]
const before = { console: useConsoleStore.getState(), game: useGameStore.getState() }
const serverSends = (state: object) =>
  useLiveStore.getState().setProjection({ state } as never, {} as never)

function show(players: PlayerSummary[], phase: 'PLANNING' | 'GAME_OVER' = 'PLANNING') {
  act(() => {
    useConsoleStore.setState({ activeSeat: 'a', seats: ['a'], mapLive: true })
    useGameStore.setState({ players, phase })
    root.render(<ForfeitEntry onPick={() => {}} />)
  })
  return container.querySelector('button')
}

const press = async (button: HTMLButtonElement) => {
  await act(async () => button.click())
  return useConfirmStore.getState().pending!.request
}

beforeEach(() => {
  sent = []
  serverSends({ forfeited: [] })
  setLiveSession({
    submit: (cmd: Command) => {
      sent.push(cmd)
      return Promise.resolve({ ok: true, events: [] })
    },
  } as unknown as GameSession)
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  useConfirmStore.getState().clear()
  setLiveSession(null)
  useLiveStore.getState().clear()
  useConsoleStore.setState(before.console, true)
  useGameStore.setState(before.game, true)
})

describe('ForfeitEntry', () => {
  it('gives up only after the question is answered with yes', async () => {
    const button = show([player('a'), player('b')])!
    expect((await press(button)).detail).toBe('B will win. You can’t undo this.')
    await act(async () => useConfirmStore.getState().deny())
    expect(sent).toEqual([])

    await press(button)
    await act(async () => useConfirmStore.getState().confirm())
    expect(sent).toEqual([{ '@type': 'Forfeit', player: 'a' }])
  })

  it('says what happens when others play on', async () => {
    const request = await press(show([player('a'), player('b'), player('c')])!)
    expect(request.detail).toBe('All your pieces will be destroyed. You can’t undo this.')
  })

  it('is not offered by a server that does not know it', () => {
    serverSends({})
    expect(show([player('a'), player('b')])).toBeNull()
  })

  it('is gone once the player or the game is out', () => {
    expect(show([player('a', { out: 'forfeited' }), player('b')])).toBeNull()
    expect(show([player('a', { out: 'eliminated' }), player('b'), player('c')])).toBeNull()
    expect(show([player('a'), player('b')], 'GAME_OVER')).toBeNull()
  })
})

describe('winnerWithout', () => {
  it('knows teams and who is out already', () => {
    const pair = [player('b', { team: team('C', false) }), player('c', { team: team('B', false) })]
    const mate = player('d', { team: team('you', true) })
    expect(winnerWithout('a', [player('a'), ...pair, mate])).toBeNull()
    expect(winnerWithout('a', [player('a'), ...pair, { ...mate, out: 'forfeited' }])).toBe(
      'B and C',
    )
    expect(winnerWithout('a', [player('a'), player('b'), player('c', { out: 'eliminated' })])).toBe(
      'B',
    )
  })
})
