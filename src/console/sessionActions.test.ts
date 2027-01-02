import { BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  AuthError,
  GameSession,
  HttpStatusError,
  ServerUnreachableError,
  type GameStatus,
  type PlayerView,
  type StreamFactoryOptions,
} from 'sc-console/core'
import { useConsoleStore } from './consoleStore'
import { addSeat, restoreConnection, resync, setHotseat, switchSeat } from './sessionActions'
import { wireSession } from './sessionWiring'
import type { ConsoleConnection, KeyValueStore } from './connectionConfig'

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
      ...BASE_RULESET_STATE,
    },
    orderStacks: [],
    drawnEventCardCounts: [],
    handSizes: [],
    combatCardDrawPileSizes: [],
    technologyDeckSizes: [],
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

/**
 * @param failToken a token the server REFUSES — its `getView` rejects with `AuthError`.
 * @param unreachableToken a token whose server cannot be REACHED — `ServerUnreachableError`.
 *   Deliberately a separate knob from `failToken`: `restoreConnection` must prune the first and
 *   KEEP the second, and a fake that conflated them could not tell the two apart.
 */
function makeFakes(
  tokenToPlayer: Record<string, string>,
  failToken?: string,
  unreachableToken?: string,
): Fakes {
  let seq = 0
  const state: Fakes = {
    session: undefined as unknown as GameSession,
    status: { round: 1, phase: 'SETUP', currentPlayer: null },
  }
  const makeClient = (player: string | null, unreachable = false) => ({
    getStatus: () => Promise.resolve(state.status),
    getMeta: () =>
      Promise.resolve({
        gameId: 'g',
        players: Object.values(tokenToPlayer),
        ruleset: { broodWar: false, variants: [] },
      }),
    getCatalog: () => Promise.reject(new Error('not needed')),
    getView: () => {
      if (unreachable) return Promise.reject(new ServerUnreachableError('http://fake'))
      if (!player) return Promise.reject(new AuthError())
      return Promise.resolve({ seq: ++seq, view: makeView(player) })
    },
    getLegalCommands: () => Promise.resolve([]),
    postCommand: () => Promise.resolve([]),
    getChat: () => Promise.resolve([]),
    postChat: () => Promise.reject(new Error('not needed')),
    voteOnSeat: () => Promise.resolve(),
    answerForfeit: async () => {},
    imBack: () => Promise.resolve(),
    withSeatToken: (token: string) => {
      if (token === unreachableToken) return makeClient(null, true)
      if (token === failToken) return makeClient(null)
      return makeClient(tokenToPlayer[token] ?? null)
    },
  })
  state.session = new GameSession({
    baseUrl: 'http://fake',
    client: makeClient(null),
    streamFactory: () => ({
      start: () => {},
      stop: () => {},
      state: 'live' as const,
      lastSeq: undefined,
    }),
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
    useConsoleStore
      .getState()
      .appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    await addSeat(f.session, 't2', store)

    expect(useConsoleStore.getState().activeSeat).toBe('player1') // unchanged
    expect(useConsoleStore.getState().seats).toEqual(['player1', 'player2'])
    expect(useConsoleStore.getState().eventTail).toHaveLength(1) // NOT reset
  })

  it('maps an unresolvable token to a notice instead of throwing, and reports "rejected"', async () => {
    const f = makeFakes({})
    await expect(addSeat(f.session, 'bad-token')).resolves.toBe('rejected')
    // getView() rejects with a typed AuthError for an unknown token; noticeForError renders its
    // specific message rather than the generic "failed to add seat" fallback.
    expect(useConsoleStore.getState().notices.at(-1)?.line).toMatch(/auth error/)
  })

  it(
    'reports "unreachable" — NOT "rejected" — when the server could not be reached at all, and ' +
      'still surfaces a notice (never a silent failure)',
    async () => {
      // The distinction is what stops restoreConnection from erasing a freshly-handed-off seat on a
      // CORS failure or a pod restart. See sessionActions.restoreConnection below.
      const f = makeFakes({ t1: 'player1' }, undefined, 't1')
      await expect(addSeat(f.session, 't1')).resolves.toBe('unreachable')
      // Every SeatOutcome branch pushes a notice via the same noticeForError/pushNotice call, so a
      // rejected OR unreachable add-seat is always visible in the console's notices strip, never a
      // silent no-op — this pins that for 'unreachable' specifically (the 'rejected' case is pinned
      // by the "maps an unresolvable token..." test just above).
      expect(useConsoleStore.getState().notices).toHaveLength(1)
      expect(useConsoleStore.getState().notices.at(-1)?.line).toBeTruthy()
    },
  )
})

describe('sessionActions.switchSeat', () => {
  it('switches the active seat, resets the view, but leaves the accumulating feed untouched (bug #2)', async () => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    await addSeat(f.session, 't1')
    await addSeat(f.session, 't2')
    useConsoleStore
      .getState()
      .appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    await switchSeat(f.session, 'player2')

    expect(useConsoleStore.getState().activeSeat).toBe('player2')
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1]) // NOT reset
    expect(useConsoleStore.getState().viewSeq).toBeDefined() // fresh view forced (per-seat redaction)
  })

  it('maps a switch to an unregistered seat to a notice', async () => {
    const f = makeFakes({ t1: 'player1' })
    await addSeat(f.session, 't1')
    await switchSeat(f.session, 'nobody')
    expect(useConsoleStore.getState().notices.at(-1)?.line).toMatch(/failed to switch seat/)
  })
})

// Bug #2 (Log tab incomplete across seat switches): the OLD design reloaded the feed from the
// newly-active seat's own per-seat `session.eventLog` on every switch — correct for "don't go
// blank" but wrong for completeness, since a seat's per-seat log is gappy (its stream is stopped
// while another seat is active).
describe('sessionActions.switchSeat — accumulating feed across seat switches (bug #2)', () => {
  /** A session whose fake stream lets the test push events into whichever seat is active, so a
   *  per-seat `EventLog` actually accumulates (the static stub in makeFakes never delivers any). */
  function makeCapturing(tokenToPlayer: Record<string, string>): {
    session: GameSession
    streamOpts: () => StreamFactoryOptions
  } {
    let seq = 0
    const cap: { opts: StreamFactoryOptions } = {
      opts: undefined as unknown as StreamFactoryOptions,
    }
    const makeClient = (player: string | null) => ({
      getStatus: (): Promise<GameStatus> =>
        Promise.resolve({ round: 1, phase: 'PLANNING', currentPlayer: player }),
      getMeta: () =>
        Promise.resolve({
          gameId: 'g',
          players: Object.values(tokenToPlayer),
          ruleset: { broodWar: false, variants: [] },
        }),
      getCatalog: () => Promise.reject(new Error('not needed')),
      getView: () =>
        player
          ? Promise.resolve({ seq: ++seq, view: makeView(player) })
          : Promise.reject(new AuthError()),
      getLegalCommands: () => Promise.resolve([]),
      postCommand: () => Promise.resolve([]),
      getChat: () => Promise.resolve([]),
      postChat: () => Promise.reject(new Error('not needed')),
      voteOnSeat: () => Promise.resolve(),
      answerForfeit: async () => {},
      imBack: () => Promise.resolve(),
      withSeatToken: (token: string) => makeClient(tokenToPlayer[token] ?? null),
    })
    const session = new GameSession({
      baseUrl: 'http://fake',
      client: makeClient(null),
      streamFactory: (_client, opts) => {
        cap.opts = opts
        return { start: () => {}, stop: () => {}, state: 'live' as const, lastSeq: undefined }
      },
    })
    return { session, streamOpts: () => cap.opts }
  }

  it("keeps events from a previous seat in the feed after switching away, then appends the new seat's own events (no gaps)", async () => {
    const { session, streamOpts } = makeCapturing({ t1: 'player1', t2: 'player2' })
    wireSession(session) // eventTail is populated via the onEvent wiring, same as the real app
    await addSeat(session, 't1') // player1 active; its stream captured
    streamOpts().onEvent(10, { '@kind': 'OrderPlaced' })
    streamOpts().onEvent(11, { '@kind': 'OrderPlaced' })
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([10, 11])
    await addSeat(session, 't2')

    await switchSeat(session, 'player2') // feed must NOT be cleared/reloaded on switch
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([10, 11])

    // Events that happen during player2's turn append to the SAME feed.
    streamOpts().onEvent(12, { '@kind': 'OrderPlaced' })
    streamOpts().onEvent(13, { '@kind': 'OrderPlaced' })
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([10, 11, 12, 13])

    await switchSeat(session, 'player1') // switch BACK: still no gaps, nothing dropped
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([10, 11, 12, 13])

    // player1's stream resumes and delivers a new event -> appends past the full history.
    streamOpts().onEvent(14, { '@kind': 'OrderPlaced' })
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([10, 11, 12, 13, 14])
  })

  it('ignores a re-delivered seq across a resync/re-bootstrap (dedup safety net)', async () => {
    const { session, streamOpts } = makeCapturing({ t1: 'player1' })
    wireSession(session)
    await addSeat(session, 't1')
    streamOpts().onEvent(1, { '@kind': 'OrderPlaced' })
    streamOpts().onEvent(2, { '@kind': 'OrderPlaced' })

    // Simulate a re-bootstrap re-delivering an already-seen seq.
    streamOpts().onEvent(2, { '@kind': 'OrderPlaced' })

    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1, 2])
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
  it('re-bootstraps, forces a fresh view, but leaves the accumulating feed untouched (bug #2)', async () => {
    const f = makeFakes({ t1: 'player1' })
    await addSeat(f.session, 't1')
    useConsoleStore
      .getState()
      .appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    await resync(f.session)

    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1]) // NOT reset
    expect(useConsoleStore.getState().viewSeq).toBeDefined()
  })
})

// Reload-survival fix: connectionConfig.ts persists { baseUrl, seats, adminToken?, activeSeat?,
// hotseat?, open? } to localStorage, but a freshly-built GameSession starts with NO seats/active
// seat/hotseat — restoreConnection is what replays a saved ConsoleConnection back onto it (called
// once from ConsoleProvider on mount).
describe('sessionActions.restoreConnection', () => {
  it(
    're-adds every saved seat, restores the saved activeSeat (even if it differs from the ' +
      'auto-activated first seat), restores hotseat, and syncs open into the store',
    async () => {
      const f = makeFakes({ t1: 'player1', t2: 'player2' })
      const store = memoryStore()
      const conn: ConsoleConnection = {
        baseUrl: 'http://fake',
        seats: [
          { token: 't1', player: 'player1' },
          { token: 't2', player: 'player2' },
        ],
        activeSeat: 'player2', // NOT the first-added seat — must trigger an explicit switch
        hotseat: true,
        open: true,
      }

      await restoreConnection(f.session, conn, store)

      const s = useConsoleStore.getState()
      expect(s.seats).toEqual(['player1', 'player2']) // both seats added
      expect(f.session.activeSeat).toBe('player2') // saved active seat restored on the session
      expect(s.activeSeat).toBe('player2') // ...and mirrored to the store
      expect(f.session.hotseatEnabled).toBe(true)
      expect(s.hotseat).toBe(true)
      expect(s.open).toBe(true) // open synced into the store

      const raw = store.getItem('sc-console:connection')
      const parsed = JSON.parse(raw!)
      expect(parsed.seats).toEqual([
        { token: 't1', player: 'player1' },
        { token: 't2', player: 'player2' },
      ])
      expect(parsed.activeSeat).toBe('player2')
    },
  )

  it.each([
    ['follows the turn with several seats', ['t1', 't2'], undefined, true],
    ['has nothing to follow with one seat', ['t1'], undefined, false],
    ['stays off for a player who turned it off', ['t1', 't2'], false, false],
  ])('%s', async (_, tokens, saved, follows) => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    const store = memoryStore()
    const conn: ConsoleConnection = {
      baseUrl: 'http://fake',
      seats: tokens.map((token) => ({ token })),
      ...(saved === undefined ? {} : { hotseat: saved }),
    }
    store.setItem('sc-console:connection', JSON.stringify(conn))

    await restoreConnection(f.session, conn, store)

    expect(f.session.hotseatEnabled).toBe(follows)
    expect(useConsoleStore.getState().hotseat).toBe(follows)
    // Nothing the player didn't choose is saved as their choice.
    expect(JSON.parse(store.getItem('sc-console:connection')!).hotseat).toBe(saved)
  })

  it(
    'drops a seat token that no longer resolves, surfaces a notice, and still restores the ' +
      'other seat instead of throwing or aborting',
    async () => {
      // t2 fails to resolve (server restarted / token rotated) regardless of the tokenToPlayer map.
      const f = makeFakes({ t1: 'player1', t2: 'player2' }, 't2')
      const store = memoryStore()
      const conn: ConsoleConnection = {
        baseUrl: 'http://fake',
        seats: [
          { token: 't1', player: 'player1' },
          { token: 't2', player: 'player2' },
        ],
        activeSeat: 'player2',
      }

      await expect(restoreConnection(f.session, conn, store)).resolves.toBe('connected')

      const s = useConsoleStore.getState()
      expect(s.seats).toEqual(['player1']) // only the surviving seat
      expect(s.activeSeat).toBe('player1') // falls back — player2 never became a real seat
      expect(s.notices.some((n) => /auth error/.test(n.line))).toBe(true) // notice surfaced

      const raw = store.getItem('sc-console:connection')
      const parsed = JSON.parse(raw!)
      expect(parsed.seats).toEqual([{ token: 't1', player: 'player1' }]) // dropped from storage
    },
  )

  it('KEEPS a seat whose server was merely unreachable — the token is the only way back', async () => {
    // The manager's /join handoff writes a seat and the page reloads straight into it, so the
    // very first restore is the one most likely to meet a game pod that is still rolling or a
    // CORS allow-list that has not caught up. Dropping the token there would strand the player.
    const f = makeFakes({ t1: 'player1' }, undefined, 't1')
    const store = memoryStore()
    const conn: ConsoleConnection = {
      baseUrl: 'https://game-af6f0fee.apps.example.com',
      seats: [{ token: 't1', player: 'player1' }],
      activeSeat: 'player1',
    }
    // Seed storage as the /join handoff would have left it, so a prune would be observable.
    store.setItem('sc-console:connection', JSON.stringify(conn))

    await restoreConnection(f.session, conn, store)

    expect(JSON.parse(store.getItem('sc-console:connection')!).seats).toEqual([
      { token: 't1', player: 'player1' },
    ])
    expect(
      useConsoleStore.getState().notices.some((n) => /cross-origin|not reachable/i.test(n.line)),
    ).toBe(true)
  })

  it('KEEPS a seat when the server answers 5xx, and reports it as unreachable', async () => {
    const f = makeFakes({ t1: 'player1' })
    f.session.addSeat = () => Promise.reject(new HttpStatusError(503, 'starting'))
    const store = memoryStore()
    const conn: ConsoleConnection = {
      baseUrl: 'http://fake',
      seats: [{ token: 't1', player: 'player1' }],
    }
    store.setItem('sc-console:connection', JSON.stringify(conn))

    await expect(restoreConnection(f.session, conn, store)).resolves.toBe('unreachable')
    expect(JSON.parse(store.getItem('sc-console:connection')!).seats).toHaveLength(1)
  })

  it('is a no-op with no saved seats, but still restores the open flag into the store', async () => {
    const f = makeFakes({})
    const conn: ConsoleConnection = { baseUrl: 'http://fake', seats: [], open: true }

    await restoreConnection(f.session, conn)

    expect(f.session.activeSeat).toBeNull()
    expect(useConsoleStore.getState().open).toBe(true)
  })
})
