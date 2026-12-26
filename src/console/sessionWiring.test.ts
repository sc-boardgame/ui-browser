// The "provider-wiring test" doc 02 §Deliverables asks for: a real GameSession constructed
// against a FAKE ServerClientLike + FAKE streamFactory (the exact
// ui-console/src/core/session/session.test.ts pattern), asserting that onEvent/onConnectionState/
// onTurnChange/onNotice — once wired by `wireSession` — land in `consoleStore`. No network (the
// fake client never touches fetch/http), and no reliance on real elapsed time: the one path that
// depends on the session's internal debounce (onTurnChange, via its private 25ms
// scheduleTurnCheck) is driven with vitest's FAKE timers, advanced virtually rather than waited on
// for real (ui-console's own session.test.ts uses a real `sleep(80)` for the equivalent case —
// deliberately not reused here, per doc 02's "no timers" instruction for this test).

import { BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GameSession, type GameStatus, type PlayerView, type StreamFactoryOptions } from 'sc-console/core'
import { useConsoleStore } from './consoleStore'
import { liveMapWantsView, wireSession } from './sessionWiring'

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
  streamOpts: StreamFactoryOptions
  status: GameStatus
}

/**
 * Every `GameSession` built by `makeFakes` in the current test, closed by the `afterEach` below.
 *
 * Root-cause note (flaky-test fix): `GameSession.scheduleTurnCheck` (ui-console's session.ts)
 * debounces via a REAL `Promise.resolve().then(async () => { await new Promise(r =>
 * setTimeout(r, 25)); ... this.callbacks.onTurnChange?.(...) })` — it is scheduled on every
 * `onEvent`, independent of whether the calling test uses `vi.useFakeTimers()`. Several `it()`s
 * here (the `onEvent` and "widened gate" describes) drive `onEvent` under REAL timers and only
 * wait out a single macrotask (`flushMicrotasks`, 0ms) before asserting — nowhere near the 25ms
 * the debounce needs. Vitest does NOT sandbox real timers per test within one file: that 25ms
 * timer keeps ticking in the background and fires 25ms of real wall-clock time later, DURING
 * whichever test happens to be running by then, invoking `wireSession`'s callbacks against the
 * one module-level `useConsoleStore` shared by every test in this file — stomping its
 * `currentPlayer`/`activeSeat`/`viewSeq` with a stale session's data. This only reproduces under
 * full-suite CPU contention (irregular scheduling makes the 25ms window land mid-test more often)
 * — never in isolation, where this file's own tests run back-to-back fast enough that the timer
 * fires in the gap between tests rather than during one.
 *
 * The fix is resource hygiene, not a timing workaround: close every session after its test.
 * `GameSession.close()` sets a `closed` flag that `scheduleTurnCheck`'s deferred continuation
 * checks BEFORE touching `getStatus()`/the callbacks — so even a timer that is already in flight
 * when `afterEach` runs becomes a no-op once it resumes, instead of reaching into the next test's
 * store.
 */
const sessionsToClose: GameSession[] = []

afterEach(async () => {
  for (const session of sessionsToClose) session.close()
  sessionsToClose.length = 0
  await flushMicrotasks() // lets a view still in flight land before the next test resets the store
})

/** Mirrors ui-console/src/core/session/session.test.ts's makeFakes: a fake ServerClientLike +
 *  fake streamFactory, capturing the streamFactory's callbacks so the test can invoke them
 *  directly (synchronously) instead of waiting on a real SSE connection. */
function makeFakes(tokenToPlayer: Record<string, string>): Fakes {
  let seq = 0
  const state: Fakes = {
    session: undefined as unknown as GameSession,
    streamOpts: undefined as unknown as StreamFactoryOptions,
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
      if (!player) return Promise.reject(new Error('no seat'))
      return Promise.resolve({ seq: ++seq, view: makeView(player) })
    },
    getLegalCommands: () => Promise.resolve([]),
    postCommand: () => Promise.resolve([]),
    withSeatToken: (token: string) => makeClient(tokenToPlayer[token] ?? null),
  })
  state.session = new GameSession({
    baseUrl: 'http://fake',
    client: makeClient(null),
    streamFactory: (_client, opts) => {
      state.streamOpts = opts
      return { start: () => {}, stop: () => {}, state: 'live' as const, lastSeq: undefined }
    },
  })
  sessionsToClose.push(state.session)
  return state
}

/** Flushes the microtask queue past a macrotask boundary — robust to however many `.then()`
 *  ticks a chain (queueMicrotask -> session.view() -> client.getView() -> setView) runs deep,
 *  unlike a fixed number of `await Promise.resolve()` calls. */
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function resetStore(): void {
  useConsoleStore.setState({
    open: true,
    baseUrl: '',
    connectionState: 'idle',
    seats: [],
    activeSeat: null,
    hotseat: false,
    lastSeq: undefined,
    // Default false here: these tests are about the PANEL-open gate unless a test explicitly
    // opts into the widened "live map wants it" half (see the describe block below).
    mapLive: false,
    currentPlayer: null,
    notices: [],
    view: undefined,
    viewSeq: undefined,
    eventTail: [],
    screen: 'board', // a view-backed screen, so scheduleViewRefresh actually fetches
    screenArg: undefined,
  })
}

beforeEach(resetStore)
afterEach(() => vi.useRealTimers())

describe('wireSession: onEvent', () => {
  it('appends the event to eventTail exactly once and refreshes the view (panel open, view-backed screen)', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    wireSession(f.session)

    f.streamOpts.onEvent(100, { '@kind': 'OrderPlaced' })
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([100])

    // scheduleViewRefresh's queueMicrotask + the fake client's chained promises all resolve on
    // the microtask queue; a macrotask boundary (setTimeout 0) guarantees they've all flushed
    // by the time this resumes, however many ticks deep the chain runs.
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeDefined()
  })

  it('does not refetch the view while the panel is closed', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    useConsoleStore.setState({ open: false })
    wireSession(f.session)

    f.streamOpts.onEvent(100, { '@kind': 'OrderPlaced' })
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
  })

  it('does not refetch the view for the status screen (no view needed)', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    useConsoleStore.setState({ open: true, screen: 'status' })
    wireSession(f.session)

    f.streamOpts.onEvent(100, { '@kind': 'OrderPlaced' })
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
  })

  // Bug #3: the Actions menu (DoMenu.tsx) rebuilds only when `consoleStore.lastSeq` advances past
  // the seq its tree was built at. Before this fix, `onEvent` appended to `eventTail` but never
  // touched `lastSeq` (only `syncSeatMeta` did, on seat ops) — so the menu never noticed the
  // player's own just-committed command's resulting events.
  it('advances store.lastSeq to the delivered event\'s seq (bug #3)', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    wireSession(f.session)

    expect(useConsoleStore.getState().lastSeq).toBeUndefined()
    f.streamOpts.onEvent(42, { '@kind': 'OrderPlaced' })
    expect(useConsoleStore.getState().lastSeq).toBe(42)
  })
})

describe('wireSession: a replaced session', () => {
  it('drops a view still in flight when another session takes over', async () => {
    const old = makeFakes({ t1: 'player1' })
    await old.session.addSeat('t1')
    let answer = (_: Awaited<ReturnType<GameSession['view']>>): void => {}
    vi.spyOn(old.session, 'view').mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    wireSession(old.session)
    old.streamOpts.onEvent(1, { '@kind': 'OrderPlaced' })
    await flushMicrotasks()

    wireSession(makeFakes({ t2: 'player2' }).session)
    answer({ seq: 99, view: makeView('player1') })
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
  })
})

describe('wireSession: onConnectionState', () => {
  it('lands connection-state changes in the store', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    wireSession(f.session)

    f.streamOpts.onStateChange?.('reconnecting')
    expect(useConsoleStore.getState().connectionState).toBe('reconnecting')
    f.streamOpts.onStateChange?.('live')
    expect(useConsoleStore.getState().connectionState).toBe('live')
  })
})

describe('wireSession: onNotice', () => {
  /**
   * Asserts that a notice REACHES the store, not what it says. The wording belongs to `sc-console`
   * (`GameSession.handleBootstrapRequired`) and is covered by that repo's own tests; this used to
   * match `/resync/` and broke the moment the console made the message more specific — a
   * cross-repo coupling this file has no reason to carry. What `wireSession` is actually
   * responsible for is the wiring: session notice in, `consoleStore.notices` out.
   */
  it('lands a bootstrap-required notice in the store', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    wireSession(f.session)

    const before = useConsoleStore.getState().notices.length
    f.streamOpts.onBootstrapRequired?.(5)
    const notices = useConsoleStore.getState().notices
    expect(notices.length).toBeGreaterThan(before)
    expect(notices.at(-1)).toBeTruthy()
  })
})

describe('wireSession: onTurnChange', () => {
  beforeEach(() => vi.useFakeTimers())

  it('lands a turn change (via the session\'s internal debounce, driven by fake timers) and syncs seat meta', async () => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    await f.session.addSeat('t1')
    await f.session.addSeat('t2') // player1 stays active
    wireSession(f.session)

    f.status = { round: 1, phase: 'SETUP', currentPlayer: 'player2' }
    f.streamOpts.onEvent(5, { '@kind': 'SetupStepAdvanced' })

    await vi.advanceTimersByTimeAsync(30) // virtual — no real elapsed time
    expect(useConsoleStore.getState().currentPlayer).toBe('player2')
  })
})

// Hookup Phase 3 doc 02 §2.4: the coalesced view-refetch must ALSO run when the live map wants a
// current view, even with the panel closed/on the status screen — else the map goes stale the
// moment the panel is closed. `liveMapWantsView` is the exported predicate the gate is built on
// (see sessionWiring.ts's header comment for why it's not just `isLiveMode` imported from
// `src/live/liveMode.ts`).
describe('wireSession: widened gate — live map wants a view (doc 02 §2.4)', () => {
  it('liveMapWantsView is mapLive && activeSeat !== null', () => {
    expect(liveMapWantsView({ mapLive: true, activeSeat: 'player1' })).toBe(true)
    expect(liveMapWantsView({ mapLive: true, activeSeat: null })).toBe(false)
    expect(liveMapWantsView({ mapLive: false, activeSeat: 'player1' })).toBe(false)
  })

  it('refetches the view on a panel-closed, status-screen store when the live map wants it', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    useConsoleStore.setState({ open: false, screen: 'status', mapLive: true, activeSeat: 'player1' })
    wireSession(f.session)

    f.streamOpts.onEvent(100, { '@kind': 'OrderPlaced' })
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeDefined()
  })

  it('still does not refetch on a panel-closed, status-screen store when mapLive is off', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    useConsoleStore.setState({ open: false, screen: 'status', mapLive: false, activeSeat: 'player1' })
    wireSession(f.session)

    f.streamOpts.onEvent(100, { '@kind': 'OrderPlaced' })
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
  })

  it('still does not refetch on a panel-closed, status-screen store when mapLive is on but no seat is active', async () => {
    const f = makeFakes({ t1: 'player1' })
    await f.session.addSeat('t1')
    useConsoleStore.setState({ open: false, screen: 'status', mapLive: true, activeSeat: null })
    wireSession(f.session)

    f.streamOpts.onEvent(100, { '@kind': 'OrderPlaced' })
    await flushMicrotasks()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
  })
})

describe('wireSession: hotseat auto-switch', () => {
  beforeEach(() => vi.useFakeTimers())

  // Bug 3 (hotseat did nothing): when a turn change makes it a held seat's turn and hotseat is on,
  // the session auto-switches the active seat under the hood; the store must mirror the new
  // active seat. Bug 2 (Log tab incomplete across seat switches) means the feed must NOT be reset
  // or reloaded on this auto-switch — it is a single accumulating log across every seat's stream,
  // so events delivered before the switch stay in it and the switched-to seat's own subsequent
  // events simply append.
  it('flips the store active seat and leaves the accumulating feed untouched on a hotseat turn change', async () => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    await f.session.addSeat('t1') // player1 active
    await f.session.addSeat('t2')
    await f.session.setActiveSeat('player2')
    f.streamOpts.onEvent(1, { '@kind': 'OrderPlaced' })
    f.streamOpts.onEvent(2, { '@kind': 'OrderPlaced' })
    await f.session.setActiveSeat('player1') // player1 active again
    f.session.hotseatEnabled = true
    wireSession(f.session)
    // Wiring happened after the above events, so the store doesn't have them yet; seed it to
    // mirror what a live session would have accumulated (events 1,2 already delivered).
    useConsoleStore.setState({
      activeSeat: 'player1',
      eventTail: [
        { seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 0 },
        { seq: 2, event: { '@kind': 'OrderPlaced' }, receivedAt: 0 },
      ],
    })

    // player2 becomes current; an event arrives on player1's active stream -> debounced turn check.
    f.status = { round: 1, phase: 'PLANNING', currentPlayer: 'player2' }
    f.streamOpts.onEvent(3, { '@kind': 'OrderPlaced' })
    await vi.advanceTimersByTimeAsync(50)

    const s = useConsoleStore.getState()
    expect(s.activeSeat).toBe('player2') // hotseat auto-switched, mirrored to the store
    expect(s.eventTail.map((e) => e.seq)).toEqual([1, 2, 3]) // accumulated, not reset/reloaded
    expect(s.viewSeq).toBeDefined() // the per-seat view WAS reset + refetched for the new seat
  })

  it('does not switch or reset the feed when hotseat is off', async () => {
    const f = makeFakes({ t1: 'player1', t2: 'player2' })
    await f.session.addSeat('t1')
    await f.session.addSeat('t2') // player1 stays active, hotseat off
    wireSession(f.session)
    useConsoleStore.setState({ activeSeat: 'player1', eventTail: [{ seq: 7, event: { '@kind': 'Y' }, receivedAt: 0 }] })

    f.status = { round: 1, phase: 'PLANNING', currentPlayer: 'player2' }
    f.streamOpts.onEvent(8, { '@kind': 'OrderPlaced' })
    await vi.advanceTimersByTimeAsync(50)

    const s = useConsoleStore.getState()
    expect(s.activeSeat).toBe('player1') // no auto-switch
    expect(s.currentPlayer).toBe('player2') // turn change still surfaced
    expect(s.eventTail.map((e) => e.seq)).toContain(7) // feed not reset
  })
})
