import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveConnection } from '../console/connectionConfig'
import { usePlayerNamesStore } from '../state/playerNames'
import { parsePlayerNames, startPlayerNamesFeed } from './playerNamesFeed'

const NAMES_URL = 'https://hub.example.com/api/sessions/g/players'
const names = () => usePlayerNamesStore.getState().names

let stop: () => void = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  const map = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  })
  saveConnection({ baseUrl: 'https://game.example.com', seats: [], namesUrl: NAMES_URL })
})

afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  usePlayerNamesStore.setState({ names: {} })
})

function answering(...answers: (() => Response)[]) {
  let i = 0
  return vi.fn(async () => answers[Math.min(i++, answers.length - 1)]!())
}
const table =
  (...rows: [string, string | null][]) =>
  () =>
    Response.json(rows.map(([playerId, name]) => ({ playerId, name })))

describe('startPlayerNamesFeed', () => {
  it('reads the names without credentials, and picks up a player who joins later', async () => {
    const fetchImpl = answering(
      table(['player1', 'Ada'], ['player2', null]),
      table(['player1', 'Ada'], ['player2', 'Bo']),
    )
    stop = startPlayerNamesFeed(fetchImpl as typeof fetch)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchImpl).toHaveBeenCalledWith(NAMES_URL, { credentials: 'omit' })
    expect(names()).toEqual({ player1: 'Ada' })

    await vi.advanceTimersByTimeAsync(30_000)
    expect(names()).toEqual({ player1: 'Ada', player2: 'Bo' })
  })

  it('keeps the names it has while the manager is away', async () => {
    const fetchImpl = answering(
      table(['player1', 'Ada']),
      () => new Response('', { status: 503 }),
      () => {
        throw new TypeError('Failed to fetch')
      },
    )
    stop = startPlayerNamesFeed(fetchImpl as typeof fetch)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(names()).toEqual({ player1: 'Ada' })
  })

  it('forgets the last game and asks nobody when the link named no address', async () => {
    usePlayerNamesStore.setState({ names: { player1: 'From the last game' } })
    saveConnection({ baseUrl: 'http://localhost:7070', seats: [] })
    const fetchImpl = answering(table())
    stop = startPlayerNamesFeed(fetchImpl as typeof fetch)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(names()).toEqual({})
  })

  it('stops', async () => {
    const fetchImpl = answering(table(['player1', 'Ada']))
    startPlayerNamesFeed(fetchImpl as typeof fetch)()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(names()).toEqual({})
  })
})

describe('parsePlayerNames', () => {
  it('takes only what looks like a named seat', () => {
    expect(parsePlayerNames({ player1: 'Ada' })).toEqual({})
    expect(
      parsePlayerNames([
        null,
        'x',
        { playerId: 1, name: 'a' },
        { playerId: 'player1', name: '  ' },
        { playerId: 'player2', name: ' Bo ' },
      ]),
    ).toEqual({ player2: 'Bo' })
  })
})
