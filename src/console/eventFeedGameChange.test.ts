// Regression coverage for the two defects reported from real play against a locally-run server:
//
//   B1 — "the console log does not longer get any events."
//   B2 — "it is also not cleared when a new game is started."
//
// Both come from ONE mechanism. `consoleStore` write-through persists the event feed to
// `localStorage` and rehydrates it at store-creation time, guarded by `baseUrl` alone. But one
// server serves MANY games over its life at that one base URL — every `POST /admin/bootstrap` (or
// restart) provisions a fresh `gameId` whose event journal starts again at **seq 1** (verified
// against a real server: two bootstraps, two ids, both journals starting at seq 1). So the second
// game's first page load rehydrated the FIRST game's tail (B2), and `appendEvent`'s monotonic seq
// guard — correct in itself, and load-bearing for the cross-seat accumulation of bug #2 — then
// compared every incoming `seq 1, 2, 3…` against the previous game's `lastSeq` and dropped the lot
// (B1). The feed was wedged shut for the entire life of the new game.
//
// These tests drive the REAL flow: a fake `localStorage` pre-loaded exactly as a previous game
// would have left it, a fresh (re-imported, i.e. "reloaded") store, a real `GameSession` over a
// fake client/streamFactory (the ui-console/src/core/session/session.test.ts pattern), and the
// real `sessionActions.addSeat` / `wireSession` wiring in between. Nothing here reaches the
// network, and nothing here reaches into the store to fake the outcome.
//
// The seat-switch cases are the other half of the contract, and they are why the identity key is
// the GAME and never the seat: the feed is documented to accumulate across every seat's stream for
// the life of a connection (bug #2), so a hotseat switch or an explicit `switchSeat` must leave it
// completely alone.

import { BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GameSession,
  type GameStatus,
  type PlayerView,
  type StreamFactoryOptions,
} from 'sc-console/core'
import {
  CONSOLE_CONNECTION_KEY,
  CONSOLE_EVENT_TAIL_KEY,
  type KeyValueStore,
} from './connectionConfig'

const BASE_URL = 'http://localhost:7112'
/** The game the persisted feed came from. */
const OLD_GAME = 'game-aaaaaaaa'
/** The game the server is serving now — a second `POST /admin/bootstrap`. */
const NEW_GAME = 'game-bbbbbbbb'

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

interface Fakes {
  session: GameSession
  /** The options the LAST `streamFactory` call captured — i.e. the currently-active seat's
   *  stream, so `emit()` below always feeds the stream the session is really listening to. */
  streamOpts: StreamFactoryOptions
  status: GameStatus
  /** Emit one event down the active seat's stream, exactly as the SSE transport would. */
  emit: (seq: number, kind: string) => void
}

/**
 * A real `GameSession` over a fake client/streamFactory, serving `gameId` from `GET /api/meta` and
 * a view seq that restarts from `viewSeqBase` — the shape a freshly-bootstrapped game presents.
 */
function makeFakes(gameId: string, tokenToPlayer: Record<string, string>, viewSeqBase = 0): Fakes {
  let seq = viewSeqBase
  const state: Fakes = {
    session: undefined as unknown as GameSession,
    streamOpts: undefined as unknown as StreamFactoryOptions,
    status: { round: 1, phase: 'SETUP', currentPlayer: null },
    emit: (s, kind) => state.streamOpts.onEvent(s, { '@kind': kind } as never),
  }
  const makeClient = (player: string | null) => ({
    getStatus: () => Promise.resolve(state.status),
    getMeta: () =>
      Promise.resolve({
        gameId,
        players: Object.values(tokenToPlayer),
        ruleset: { broodWar: false, variants: [] },
      }),
    getCatalog: () => Promise.reject(new Error('not needed')),
    getView: () => {
      if (!player) return Promise.reject(new Error('no seat'))
      return Promise.resolve({ seq: ++seq, view: makeView(player) })
    },
    getLegalCommands: () => Promise.resolve([]),
    postCommand: () => Promise.resolve([]),
    withSeatToken: (token: string) => makeClient(tokenToPlayer[token] ?? null),
  })
  state.session = new GameSession({
    baseUrl: BASE_URL,
    client: makeClient(null),
    streamFactory: (_client, opts) => {
      state.streamOpts = opts
      return { start: () => {}, stop: () => {}, state: 'live' as const, lastSeq: undefined }
    },
  })
  return state
}

/** Past a macrotask boundary, so however deep the addSeat → meta → view → setView promise chain
 *  runs, it has settled. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** The modules under test, re-imported fresh so `consoleStore` rehydrates from the fake storage
 *  below exactly as it does on a real page load. All three must come from the SAME
 *  `resetModules` generation or they would bind to different store instances. */
async function reload(): Promise<{
  consoleStore: typeof import('./consoleStore')
  sessionActions: typeof import('./sessionActions')
  sessionWiring: typeof import('./sessionWiring')
}> {
  vi.resetModules()
  const [consoleStore, sessionActions, sessionWiring] = await Promise.all([
    import('./consoleStore'),
    import('./sessionActions'),
    import('./sessionWiring'),
  ])
  return { consoleStore, sessionActions, sessionWiring }
}

let memory: Map<string, string>
const originalLocalStorage = (globalThis as { localStorage?: KeyValueStore }).localStorage

beforeEach(() => {
  memory = new Map()
  const fake: KeyValueStore = {
    getItem: (k) => (memory.has(k) ? memory.get(k)! : null),
    setItem: (k, v) => void memory.set(k, v),
    removeItem: (k) => void memory.delete(k),
  }
  ;(globalThis as { localStorage?: KeyValueStore }).localStorage = fake
  memory.set(
    CONSOLE_CONNECTION_KEY,
    JSON.stringify({ baseUrl: BASE_URL, seats: [{ token: 't1', player: 'player1' }] }),
  )
})

afterEach(() => {
  ;(globalThis as { localStorage?: KeyValueStore }).localStorage = originalLocalStorage
  vi.resetModules()
})

/** Persist a feed as the previous game left it: a long tail, so the new game's low seqs all fall
 *  under `appendEvent`'s monotonic guard. */
function persistPreviousGameFeed(gameId: string | undefined): void {
  memory.set(
    CONSOLE_EVENT_TAIL_KEY,
    JSON.stringify({
      baseUrl: BASE_URL,
      ...(gameId === undefined ? {} : { gameId }),
      lastSeq: 417,
      eventTail: [
        { seq: 416, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 },
        { seq: 417, event: { '@kind': 'SetupStepAdvanced' }, receivedAt: 2 },
      ],
    }),
  )
}

describe('B1/B2: a second game on the same server', () => {
  it("clears the previous game's feed AND receives the new game's events", async () => {
    persistPreviousGameFeed(OLD_GAME)
    const { consoleStore, sessionActions } = await reload()
    // Sanity: the reload really did rehydrate the previous game's feed — this is the state the
    // fix has to recover from, not a vacuously-empty starting point.
    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([416, 417])
    expect(consoleStore.useConsoleStore.getState().lastSeq).toBe(417)

    const f = makeFakes(NEW_GAME, { t1: 'player1' })
    consoleStore.useConsoleStore.setState({ baseUrl: BASE_URL })
    // `wireSession` normally runs at construction inside ConsoleProvider's `buildSession`; the
    // freshly-imported module has to be re-attached to this session by hand.
    ;(await import('./sessionWiring')).wireSession(f.session)

    await sessionActions.addSeat(f.session, 't1')
    await settle()

    // B2: the previous game's narration is gone.
    const afterJoin = consoleStore.useConsoleStore.getState()
    expect(afterJoin.eventTail).toEqual([])
    expect(afterJoin.gameId).toBe(NEW_GAME)
    // `lastSeq` is re-derived from the NEW session (`syncSeatMeta` reads `session.lastSeq`), never
    // left at the previous game's 417 — that stale high-water mark is exactly what used to swallow
    // every incoming event.
    expect(afterJoin.lastSeq ?? 0).toBeLessThan(416)

    // B1: the new game's events — whose seqs restart at 1, far below the old game's 417 — land.
    f.emit(1, 'FirstPlayerDetermined')
    f.emit(2, 'SetupStepAdvanced')
    f.emit(3, 'FactionChosen')
    await settle()

    const feed = consoleStore.useConsoleStore.getState().eventTail
    expect(feed.map((e) => e.seq)).toEqual([1, 2, 3])
    expect(feed.map((e) => e.event['@kind'])).toEqual([
      'FirstPlayerDetermined',
      'SetupStepAdvanced',
      'FactionChosen',
    ])
    expect(consoleStore.useConsoleStore.getState().lastSeq).toBe(3)
  })

  it("drops a tail persisted before `gameId` was recorded — it cannot be proven to be this game's", async () => {
    persistPreviousGameFeed(undefined) // a blob written by a build that predates the fix
    const { consoleStore, sessionActions, sessionWiring } = await reload()
    const f = makeFakes(NEW_GAME, { t1: 'player1' })
    consoleStore.useConsoleStore.setState({ baseUrl: BASE_URL })
    sessionWiring.wireSession(f.session)

    await sessionActions.addSeat(f.session, 't1')
    f.emit(1, 'FirstPlayerDetermined')
    await settle()

    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1])
  })

  it("re-persists the new game's feed under the NEW gameId, so the next reload keeps it", async () => {
    persistPreviousGameFeed(OLD_GAME)
    const { consoleStore, sessionActions, sessionWiring } = await reload()
    const f = makeFakes(NEW_GAME, { t1: 'player1' })
    consoleStore.useConsoleStore.setState({ baseUrl: BASE_URL })
    sessionWiring.wireSession(f.session)
    await sessionActions.addSeat(f.session, 't1')
    f.emit(1, 'FirstPlayerDetermined')
    await settle()
    consoleStore.flushEventTail()

    const stored = JSON.parse(memory.get(CONSOLE_EVENT_TAIL_KEY)!) as {
      gameId?: string
      lastSeq: number
      eventTail: { seq: number }[]
    }
    expect(stored.gameId).toBe(NEW_GAME)
    expect(stored.eventTail.map((e) => e.seq)).toEqual([1])

    // A plain page reload against the SAME game keeps the feed (the reload-survival feature this
    // fix must not regress).
    const again = await reload()
    expect(again.consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1])
    expect(again.consoleStore.useConsoleStore.getState().gameId).toBe(NEW_GAME)
  })

  it('an unreachable /api/meta leaves the feed alone rather than wiping it', async () => {
    persistPreviousGameFeed(OLD_GAME)
    const { consoleStore, sessionWiring } = await reload()
    const session = new GameSession({
      baseUrl: BASE_URL,
      client: {
        getStatus: () => Promise.reject(new Error('offline')),
        getMeta: () => Promise.reject(new Error('offline')),
        getCatalog: () => Promise.reject(new Error('offline')),
        getView: () => Promise.reject(new Error('offline')),
        getLegalCommands: () => Promise.reject(new Error('offline')),
        postCommand: () => Promise.reject(new Error('offline')),
        withSeatToken: () => ({}) as never,
      } as never,
    })

    await expect(sessionWiring.syncGameIdentity(session)).resolves.toBeUndefined()
    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([416, 417])
  })
})

describe('B2 counter-case: a seat change inside ONE game never clears the feed', () => {
  it('switchSeat keeps the accumulated tail (bug #2 — the log spans every seat)', async () => {
    const { consoleStore, sessionActions, sessionWiring } = await reload()
    const f = makeFakes(NEW_GAME, { t1: 'player1', t2: 'player2' })
    consoleStore.useConsoleStore.setState({ baseUrl: BASE_URL })
    sessionWiring.wireSession(f.session)

    await sessionActions.addSeat(f.session, 't1')
    await sessionActions.addSeat(f.session, 't2')
    f.emit(1, 'FirstPlayerDetermined')
    f.emit(2, 'FactionChosen')
    await settle()
    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1, 2])

    await sessionActions.switchSeat(f.session, 'player2')
    await settle()

    const s = consoleStore.useConsoleStore.getState()
    expect(s.activeSeat).toBe('player2')
    expect(s.eventTail.map((e) => e.seq)).toEqual([1, 2]) // NOT cleared
    expect(s.gameId).toBe(NEW_GAME)

    // …and the switched-to seat's stream keeps feeding the same tail.
    f.emit(3, 'OrderPlaced')
    await settle()
    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1, 2, 3])
  })

  it('re-adding a second seat mid-game does not re-run the identity check destructively', async () => {
    const { consoleStore, sessionActions, sessionWiring } = await reload()
    const f = makeFakes(NEW_GAME, { t1: 'player1', t2: 'player2' })
    consoleStore.useConsoleStore.setState({ baseUrl: BASE_URL })
    sessionWiring.wireSession(f.session)

    await sessionActions.addSeat(f.session, 't1')
    f.emit(1, 'FirstPlayerDetermined')
    await settle()

    await sessionActions.addSeat(f.session, 't2')
    await sessionWiring.syncGameIdentity(f.session) // idempotent by construction
    await settle()

    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1])
  })

  it('resync (a full re-bootstrap of the same game) keeps the feed', async () => {
    const { consoleStore, sessionActions, sessionWiring } = await reload()
    const f = makeFakes(NEW_GAME, { t1: 'player1' })
    consoleStore.useConsoleStore.setState({ baseUrl: BASE_URL })
    sessionWiring.wireSession(f.session)

    await sessionActions.addSeat(f.session, 't1')
    f.emit(1, 'FirstPlayerDetermined')
    await settle()

    await sessionActions.resync(f.session)
    await sessionWiring.syncGameIdentity(f.session)
    await settle()

    expect(consoleStore.useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1])
  })
})
