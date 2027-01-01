// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameSession } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useClockStore, type Clocks, type SeatClock } from '../../state/clockStore'
import { usePlayerNamesStore } from '../../state/playerNames'
import { PopLayerContext } from '../common/popLayerContext'
import { ClockMenuEntry } from './ClockMenuEntry'
import { ClockScreens } from './ClockScreens'
import { TurnTimeline } from './TurnTimeline'
import { useClockLine } from './useClockLine'

const GAME = '11111111-2222-4333-8444-555555555555'
const voteOnSeat = vi.fn(() => Promise.resolve())
const imBack = vi.fn(() => Promise.resolve())
const fetchKeys = vi.fn<typeof fetch>()

const seat = (player: string, more: Partial<SeatClock> = {}): SeatClock => ({
  player,
  by: 'HUMAN',
  leftMs: null,
  limitMs: 180_000,
  extensions: 2,
  random: false,
  strikes: 0,
  ...more,
})
const clocks = (more: Partial<Clocks> = {}): Clocks => ({
  gameLeftMs: 42_120_000,
  timeUp: false,
  turn: { seconds: 180, maxExtensions: 5, everyTurns: 3, started: true },
  seats: [seat('player1'), seat('player2'), seat('player3')],
  vote: null,
  ...more,
})

function Line() {
  return <output>{useClockLine()}</output>
}

let container: HTMLDivElement
let layer: HTMLDivElement
let root: Root
const arrive = (next: Clocks | null) => act(async () => useClockStore.getState().setClocks(next))
const timeline = () => container.querySelector('.turn-timeline')
const run = () => container.querySelector<HTMLElement>('.turn-timeline__track > div')!
/** The limit the line runs over, and where on it it started. */
const runs = () =>
  ['--clock-limit', '--clock-start'].map((name) => run().style.getPropertyValue(name))
const screen = () => document.querySelector('.clock-screen')
const line = () => container.querySelector('output')!.textContent
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.clock-screen button')].find((b) =>
    b.textContent!.includes(name),
  )!
const press = (name: string) => act(async () => button(name).click())

beforeEach(() => {
  vi.useFakeTimers()
  voteOnSeat.mockClear().mockResolvedValue()
  imBack.mockClear().mockResolvedValue()
  fetchKeys.mockReset().mockResolvedValue(Response.json({ providers: [] }))
  vi.stubGlobal('fetch', fetchKeys)
  const connection = JSON.stringify({
    baseUrl: 'https://game.example.com',
    seats: [{ player: 'player1', token: 'seat-token' }],
    namesUrl: `https://hub.example.com/api/sessions/${GAME}/players`,
  })
  vi.stubGlobal('localStorage', { getItem: () => connection, setItem: () => {} })
  setLiveSession({ voteOnSeat, imBack } as unknown as GameSession)
  useConsoleStore.setState({ activeSeat: 'player1', seats: ['player1'], mapLive: true })
  usePlayerNamesStore.setState({ names: { player2: 'Ben', player3: 'Cem' } })
  useClockStore.getState().setClocks(null)
  container = document.body.appendChild(document.createElement('div'))
  layer = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  act(() =>
    root.render(
      <PopLayerContext value={layer}>
        <TurnTimeline />
        <ClockMenuEntry />
        <ClockScreens />
        <Line />
      </PopLayerContext>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  layer.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setLiveSession(null)
  usePlayerNamesStore.setState({ names: {} })
  useConsoleStore.setState({ activeSeat: null, seats: [], mapLive: false })
  useClockStore.getState().setClocks(null)
})

describe('the timers', () => {
  it('show nothing in a game without any', () => {
    expect(container.textContent).toBe('')
    expect(timeline()).toBeNull()
  })

  it('run the line down between two messages, with a block for every extension', async () => {
    await arrive(clocks({ seats: [seat('player1', { leftMs: 90_000 }), seat('player2')] }))
    expect(runs()).toEqual(['180000ms', '-90000ms'])
    const running = run()
    expect(container.querySelectorAll('.turn-timeline__extension')).toHaveLength(2)
    await act(async () => vi.advanceTimersByTime(45_000))
    expect(timeline()!.className).not.toContain('--low')
    await act(async () => vi.advanceTimersByTime(20_000))
    expect(timeline()!.className).toContain('--low')
    expect(timeline()!.getAttribute('aria-label')).toBe('Your turn: 0:25 left, 2 extensions')
    // Nothing moved the line meanwhile: steps from here would end up behind the clock.
    expect(run()).toBe(running)
    expect(runs()).toEqual(['180000ms', '-90000ms'])
  })

  it('start the line again where every message says the clock stands', async () => {
    await arrive(clocks({ seats: [seat('player1', { leftMs: 90_000 })] }))
    const before = run()
    await act(async () => vi.advanceTimersByTime(60_000))
    await arrive(clocks({ seats: [seat('player1', { leftMs: 30_000 })] }))
    expect(run()).not.toBe(before)
    expect(runs()).toEqual(['180000ms', '-150000ms'])
    await arrive(clocks({ seats: [seat('player1', { leftMs: 180_000, extensions: 1 })] }))
    expect(runs()).toEqual(['180000ms', '0ms'])
  })

  it('show the line where the clock stands when it appears later than the message', async () => {
    act(() => useConsoleStore.setState({ mapLive: false }))
    await arrive(clocks({ seats: [seat('player1', { leftMs: 90_000 })] }))
    expect(timeline()).toBeNull()
    await act(async () => vi.advanceTimersByTime(30_500))
    act(() => useConsoleStore.setState({ mapLive: true }))
    expect(runs()).toEqual(['180000ms', '-120500ms'])
  })

  it('show your own time first when the game waits for several players', async () => {
    await arrive(
      clocks({ seats: [seat('player2', { leftMs: 9000 }), seat('player1', { leftMs: 60_000 })] }),
    )
    expect(timeline()!.getAttribute('aria-label')).toContain('Your turn: 1:00 left')
  })

  it('put the rest of the game and the rules for extensions in the menu', async () => {
    await arrive(clocks())
    expect(container.querySelector('dl')!.textContent).toBe(
      'Game ends in11 h 42 minTime per turn3:00Extensions+1 every 3 turns2 of 5',
    )
    await arrive(clocks({ turn: null }))
    expect(container.querySelector('dl')!.textContent).toBe('Game ends in11 h 42 min')
    await arrive(clocks({ turn: null, gameLeftMs: 2_588_400_000 }))
    expect(container.querySelector('dl')!.textContent).toBe('Game ends in29 d 23 h')
  })

  it('say who is out of time', async () => {
    await arrive(clocks({ seats: [seat('player1'), seat('player3', { random: true })] }))
    expect(line()).toBe('Cem is out of time: random moves')
    expect(screen()).toBeNull()
  })

  it('announce the AI only while nobody here has a move to make', async () => {
    const coming = seat('player3', { by: 'AI_COMING', leftMs: 200_000 })
    await arrive(clocks({ seats: [seat('player1'), coming] }))
    expect(line()).toBe('An AI takes over from Cem')
    await arrive(clocks({ seats: [seat('player1', { leftMs: 1000 }), coming] }))
    expect(line()).toBe('')
  })

  it('end the game without a winner', async () => {
    await arrive(clocks({ timeUp: true, gameLeftMs: 0 }))
    expect(line()).toBe('Time’s up. Nobody wins.')
    await press('Look at the board')
    expect(screen()).toBeNull()
  })
})

describe('the vote about a player who is gone', () => {
  const vote = { player: 'player3', leftMs: 120_000, voters: ['player1', 'player2'], voted: [] }

  it('sends the vote, and again when the API key is offered after it', async () => {
    fetchKeys.mockResolvedValue(Response.json({ providers: ['gemini', 'unknown'] }))
    await arrive(clocks({ vote }))
    expect(line()).toBe('2:00 to vote about Cem')
    const [url, init] = fetchKeys.mock.calls[0]!
    expect(new URL(url as string).pathname).toBe(`/api/sessions/${GAME}/api-keys`)
    // Only to the configured manager, not to the host that the link named.
    expect(new URL(url as string).host).not.toBe('hub.example.com')
    expect(init!.headers).toEqual({ authorization: 'Bearer seat-token' })

    await press('An AI')
    expect(voteOnSeat).toHaveBeenLastCalledWith('AI', null)
    expect(screen()!.textContent).toContain('Let the AI use my Google API key')
    await act(async () => document.querySelector<HTMLInputElement>('.clock-screen input')!.click())
    expect(voteOnSeat).toHaveBeenLastCalledWith('AI', 'gemini')
    await press('Nobody')
    expect(voteOnSeat).toHaveBeenLastCalledWith('REMOVE', null)
  })

  it('offers no key to somebody who has none saved', async () => {
    await arrive(clocks({ vote }))
    expect(document.querySelector('.clock-screen input')).toBeNull()
  })

  it('says when the vote did not arrive', async () => {
    voteOnSeat.mockRejectedValue(new Error('offline'))
    await arrive(clocks({ vote }))
    await press('Nobody')
    expect(screen()!.textContent).toContain('Your vote didn’t arrive')
  })
})

describe('the player who was away', () => {
  it('comes back with one press', async () => {
    await arrive(clocks({ seats: [seat('player1', { random: true, leftMs: 0 }), seat('player2')] }))
    expect(line()).toBe('Out of time: random moves')
    await press('I’m back')
    expect(imBack).toHaveBeenCalledOnce()
    expect(screen()).toBeNull()
  })

  it('is asked during the vote on their seat', async () => {
    await arrive(
      clocks({
        seats: [seat('player1', { strikes: 3 }), seat('player2')],
        vote: { player: 'player1', leftMs: 100_000, voters: ['player2'], voted: [] },
      }),
    )
    expect(screen()!.textContent).toContain('The others are voting on your seat, 1:40 left')
  })

  it('learns what the others decided', async () => {
    await arrive(clocks({ seats: [seat('player1', { by: 'REMOVED' }), seat('player2')] }))
    expect(screen()!.textContent).toContain('voted you out')
    await arrive(clocks({ seats: [seat('player1', { by: 'AI_COMING' }), seat('player2')] }))
    expect(screen()!.textContent).toContain('An AI plays your seat now')
  })

  it('is told nothing after giving up', async () => {
    await arrive(clocks({ seats: [seat('player1', { by: 'FORFEITED' }), seat('player2')] }))
    expect(screen()).toBeNull()
  })
})
