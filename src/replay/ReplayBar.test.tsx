// @vitest-environment jsdom
// The replay's controls against the real stores, with the manager's answers faked.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerView } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { getLiveSession, setLiveSession } from '../live/sessionRegistry'
import { sampleCatalog, sampleWireView } from '../live/projection/__fixtures__/sampleWireView'
import { RUNTIME_CONFIG_GLOBAL } from '../platform/runtimeConfig'
import { useGameStore } from '../state/gameStore'
import { useReplayMode } from '../state/replayMode'
import type { Recording } from './recording'
import { ReplayBar } from './ReplayBar'
import { openReplay, useReplayStore } from './replayStore'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TICKET = 'T'.repeat(43)

function recording(player: string): Recording {
  const start = sampleWireView() as PlayerView
  const round = start.state.flow.round
  return {
    format: 1,
    player,
    start,
    steps: [1, 2, 3].map((n) => ({
      seq: n,
      actor: player,
      events: [{ '@kind': 'OrderPlaced', player, planet: 'char' }],
      delta: [1, { state: [1, { flow: [1, { round: [0, round + n] }] }] }],
    })),
  }
}

let whole = true
let status = 200
const requests: { url: string; authorization: string | undefined }[] = []

function answer(url: string): unknown {
  if (url.endsWith('/api/replay')) {
    const players = [{ playerId: 'player1', name: 'Ann' }]
    return { displayName: 'Tuesday', players, seats: ['player1', 'player2'], whole }
  }
  if (url.endsWith('/catalog')) return sampleCatalog().raw
  return recording(url.split('/').at(-1)!)
}

let host: HTMLDivElement
let root: Root
const initial = useReplayStore.getState()

beforeEach(() => {
  vi.stubGlobal(RUNTIME_CONFIG_GLOBAL, { managerUrl: 'https://manager.example/' })
  vi.useFakeTimers()
  whole = true
  status = 200
  requests.length = 0
  vi.stubGlobal('fetch', (url: string, init: { headers: Record<string, string> }) => {
    requests.push({ url, authorization: init.headers.authorization })
    return Promise.resolve(new Response(JSON.stringify(answer(url)), { status }))
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useReplayStore.setState(initial, true)
  useReplayMode.setState({ on: false, lines: [] })
  setLiveSession(null)
})

async function open(): Promise<void> {
  await act(() => openReplay(TICKET))
  act(() => root.render(<ReplayBar archive="https://manager.example/archive" />))
}

const button = (label: string) =>
  host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const click = (label: string) => act(() => button(label).click())
const press = (key: string, shiftKey = false) =>
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey })))
const index = () => useReplayStore.getState().index
const firstRound = sampleWireView().state.flow.round

describe('ReplayBar', () => {
  it('plays by itself, moment by moment, and stops at the end', async () => {
    await open()
    expect(button('Pause')).not.toBeNull()
    expect(index()).toBe(0)
    act(() => vi.advanceTimersByTime(1300))
    expect(index()).toBe(1)
    expect(useGameStore.getState().round).toBe(firstRound + 1)
    for (let i = 0; i < 4; i++) act(() => vi.advanceTimersByTime(1300))
    expect(index()).toBe(3)
    expect(button('Play')).not.toBeNull()
  })

  it('starts over when played again from the end', async () => {
    await open()
    click('Pause')
    act(() => useReplayStore.setState({ index: 3 }))
    click('Play')
    expect(index()).toBe(0)
  })

  it('stands still while paused, and steps both ways with the board', async () => {
    await open()
    click('Pause')
    act(() => vi.advanceTimersByTime(60_000))
    expect(index()).toBe(0)
    click('Step forward')
    click('Step forward')
    expect(useGameStore.getState().round).toBe(firstRound + 2)
    expect(useConsoleStore.getState().eventTail).toHaveLength(2)
    click('Step back')
    expect(useGameStore.getState().round).toBe(firstRound + 1)
    expect(useConsoleStore.getState().eventTail).toHaveLength(1)
  })

  it('plays faster at a higher speed', async () => {
    await open()
    const speed = host.querySelector<HTMLSelectElement>('select[aria-label="Speed"]')!
    act(() => {
      speed.value = '4'
      speed.dispatchEvent(new Event('change', { bubbles: true }))
    })
    act(() => vi.advanceTimersByTime(1300 / 4))
    expect(index()).toBe(1)
  })

  it('waits while the timeline is dragged', async () => {
    await open()
    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!
    act(() => void slider.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    act(() => vi.advanceTimersByTime(10_000))
    expect(index()).toBe(0)
    act(() => void slider.dispatchEvent(new Event('pointerup', { bubbles: true })))
    act(() => vi.advanceTimersByTime(1300))
    expect(index()).toBe(1)
  })

  it('listens to the keys of a video player', async () => {
    await open()
    press(' ')
    expect(useReplayStore.getState().playing).toBe(false)
    press('ArrowRight')
    expect(index()).toBe(1)
    press('ArrowRight', true)
    expect(index()).toBe(2)
    press('ArrowLeft')
    expect(index()).toBe(1)
  })

  it('shows the same moment as another player', async () => {
    await open()
    click('Pause')
    click('Step forward')
    const seat = host.querySelector<HTMLSelectElement>('select[aria-label="Watch as"]')!
    expect([...seat.options].map((o) => o.text)).toEqual(['Ann', 'Player 2'])
    await act(async () => {
      seat.value = 'player2'
      seat.dispatchEvent(new Event('change', { bubbles: true }))
      await vi.runAllTimersAsync()
    })
    expect(useReplayStore.getState().timeline?.seat).toBe('player2')
    expect(useConsoleStore.getState().activeSeat).toBe('player2')
    expect(index()).toBe(1)
  })

  it('offers no move and sends none', async () => {
    await open()
    await expect(getLiveSession()!.submit({} as never)).rejects.toThrow()
    expect(await getLiveSession()!.legalCommands()).toEqual([])
  })

  it('says so when the rules have changed since', async () => {
    whole = false
    await open()
    for (let i = 0; i < 5; i++) act(() => vi.advanceTimersByTime(1300))
    expect(useReplayMode.getState().lines[0]?.text).toContain('rules have changed')
  })

  it('sends the ticket in a header, never in an address', async () => {
    await open()
    expect(requests.map((r) => r.url)).toEqual([
      'https://manager.example/api/replay',
      'https://manager.example/api/replay/seats/player1',
      'https://manager.example/api/replay/catalog',
    ])
    expect(requests.every((r) => r.authorization === `Bearer ${TICKET}`)).toBe(true)
  })

  it('tells an expired link from a manager that does not answer', async () => {
    status = 401
    await open()
    expect(useReplayStore.getState().problem).toBe('expired')
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')))
    await open()
    expect(useReplayStore.getState().problem).toBe('unreachable')
  })
})
