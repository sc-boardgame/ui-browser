import { beforeEach, describe, expect, it } from 'vitest'
import { AuthError, GameSession, type GameStatus, type PlayerView } from 'sc-console/core'
import { useConsoleStore } from './consoleStore'
import { addSeat, resync, setHotseat, switchSeat } from './sessionActions'
import type { KeyValueStore } from './connectionConfig'

function makeView(player: string): PlayerView {
  return {
    player,
    state: {
      flow: { round: 1, firstPlayer: player, turnOrder: [player], stack: [] },
      rng: {},
      ruleset: { broodWar: false, variants: [] },
      players: [],
      planets: [],
      routes: [],
      units: [],
      orders: [],
      orderStacks: [],
      bases: [],
      transports: [],
      resourceCards: [],
      eventCards: [],
      eventDeck: [],
    },
    orderStacks: [],
    drawnEventCardCounts: [],
    handSizes: [],
    eventDeckSize: 0,
  }
}

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>()
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

interface Fakes {
  session: GameSession
  status: GameStatus
}

function makeFakes(tokenToPlayer: Record<string, string>, failToken?: string): Fakes {
  let seq = 0
  const state: Fakes = {
    session: undefined as unknown as GameSession,
    status: { round: 1, phase: 'SETUP', currentPlayer: null },
  }
  const makeClient = (player: string | null) => ({
    getStatus: () => Promise.resolve(state.status),
    getMeta: () =>
      Promise.resolve({
        gameId: 'g',
        players: Object.values(tokenToPlayer),
        ruleset: { broodWar: false, variants: [] },
      }),
    getCatalog: () => Promise.reject(new Error('not needed')),
    getView: () => {
      if (!player) return Promise.reject(new AuthError())
      return Promise.resolve({ seq: ++seq, view: makeView(player) })
    },
    getLegalCommands: () => Promise.resolve([]),
    postCommand: () => Promise.resolve([]),
    withSeatToken: (token: string) => {
      if (token === failToken) return makeClient(null)
      return makeClient(tokenToPlayer[token] ?? null)
    },
  })
  state.session = new GameSession({
    baseUrl: 'http://fake',
    client: makeClient(null),
    streamFactory: () => ({ start: () => {}, stop: () => {}, state: 'live' as const, lastSeq: undefined }),
  })
  return state
}

function resetStore(): void {
  useConsoleStore.setState({
    open: false,
    baseUrl: '',
    connectionState: 'idle',
    seats: [],
    activeSeat: null,
    hotseat: false,
    lastSeq: undefined,
    currentPlayer: null,
    notices: [],
    view: undefined,
    viewSeq: undefined,
    eventTail: [],
    screen: 'status',
    screenArg: undefined,
  })
}

beforeEach(resetStore)

describe('sessionActions.addSeat', () => {
  it('resolves the player, syncs seat meta, persists to connectionConfig, and resets/forces a fresh view for the first seat', async () => {
    const f = makeFakes({ t1: 'player1' })
    const store = memoryStore()

    await addSeat(f.session, 't1', store)

    const s = useConsoleStore.getState()
    expect(s.activeSeat).toBe('player1')
    expect(s.seats).toEqual(['player1'])
    expect(s.lastSeq).toBeDefined() // fake stream reports no lastSeq; falls back to the view seq
    expect(s.viewSeq).toBeDefined() // forced fresh view on first seat

    const raw = store.getItem('sc-console:connection')
    expect(raw).toBeTruthy()
    const parsed = JSON.parse(raw!)
    expect(parsed.seats).toEqual([{ token: 't1', player: 'player1' }])
  })

  it('adding a second seat does not reset the current view/feed', async () => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    const store = memoryStore()
    await addSeat(f.session, 't1', store)
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    await addSeat(f.session, 't2', store)

    expect(useConsoleStore.getState().activeSeat).toBe('player1') // unchanged
    expect(useConsoleStore.getState().seats).toEqual(['player1', 'player2'])
    expect(useConsoleStore.getState().eventTail).toHaveLength(1) // NOT reset
  })

  it('maps an unresolvable token to a notice instead of throwing', async () => {
    const f = makeFakes({})
    await expect(addSeat(f.session, 'bad-token')).resolves.toBeUndefined()
    // getView() rejects with a typed AuthError for an unknown token; noticeForError renders its
    // specific message rather than the generic "failed to add seat" fallback.
    expect(useConsoleStore.getState().notices.at(-1)).toMatch(/auth error/)
  })
})

describe('sessionActions.switchSeat', () => {
  it('switches the active seat and resets the projection', async () => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    await addSeat(f.session, 't1')
    await addSeat(f.session, 't2')
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    await switchSeat(f.session, 'player2')

    expect(useConsoleStore.getState().activeSeat).toBe('player2')
    expect(useConsoleStore.getState().eventTail).toEqual([]) // reset
    expect(useConsoleStore.getState().viewSeq).toBeDefined() // fresh view forced
  })

  it('maps a switch to an unregistered seat to a notice', async () => {
    const f = makeFakes({ t1: 'player1' })
    await addSeat(f.session, 't1')
    await switchSeat(f.session, 'nobody')
    expect(useConsoleStore.getState().notices.at(-1)).toMatch(/failed to switch seat/)
  })
})

describe('sessionActions.setHotseat', () => {
  it('sets hotseatEnabled on the session and syncs the store', async () => {
    const f = makeFakes({ t1: 'player1' })
    await addSeat(f.session, 't1')
    setHotseat(f.session, true)
    expect(f.session.hotseatEnabled).toBe(true)
    expect(useConsoleStore.getState().hotseat).toBe(true)
  })
})

describe('sessionActions.resync', () => {
  it('re-bootstraps and resets the projection', async () => {
    const f = makeFakes({ t1: 'player1' })
    await addSeat(f.session, 't1')
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    await resync(f.session)

    expect(useConsoleStore.getState().eventTail).toEqual([])
    expect(useConsoleStore.getState().viewSeq).toBeDefined()
  })
})
