import { BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GameSession, type Command, type PlayerView } from 'sc-console/core'
import { EVENT_TAIL_CAP, NOTICE_CAP, flushEventTail, useConsoleStore } from './consoleStore'
import { CONSOLE_CONNECTION_KEY, CONSOLE_EVENT_TAIL_KEY, type KeyValueStore } from './connectionConfig'

function resetStore(): void {
  useConsoleStore.setState({
    open: false,
    baseUrl: '',
    connectionState: 'idle',
    seats: [],
    activeSeat: null,
    hotseat: false,
    lastSeq: undefined,
    mapLive: true,
    currentPlayer: null,
    notices: [],
    view: undefined,
    viewSeq: undefined,
    eventTail: [],
    screen: 'status',
    screenArg: undefined,
    pendingConfirm: null,
    gameId: undefined,
  })
}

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

/** A minimal real GameSession (fake client + fake stream, no network) — enough to exercise
 *  `syncSeatMeta`'s session-getter projection without any real transport. Mirrors the
 *  ui-console/src/core/session/session.test.ts fake pattern. */
function makeFakeSession(): GameSession {
  let seq = 0
  const client = {
    getStatus: () => Promise.resolve({ round: 1, phase: 'SETUP' as const, currentPlayer: null }),
    getMeta: () =>
      Promise.resolve({ gameId: 'g', players: ['player1'], ruleset: { broodWar: false, variants: [] } }),
    getCatalog: () => Promise.reject(new Error('not needed')),
    getView: () => Promise.resolve({ seq: ++seq, view: makeView('player1') }),
    getLegalCommands: () => Promise.resolve([]),
    postCommand: () => Promise.resolve([]),
    withSeatToken: () => client,
  }
  return new GameSession({
    baseUrl: 'http://fake',
    client,
    streamFactory: () => ({
      start: () => {},
      stop: () => {},
      state: 'live' as const,
      lastSeq: 7,
    }),
  })
}

beforeEach(resetStore)

describe('consoleStore: panel chrome', () => {
  it('toggleOpen flips open', () => {
    expect(useConsoleStore.getState().open).toBe(false)
    useConsoleStore.getState().toggleOpen()
    expect(useConsoleStore.getState().open).toBe(true)
    useConsoleStore.getState().toggleOpen()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  // Reload-survival fix: toggleOpen persists `open` to connectionConfig (via its default
  // `ambientStore()`, i.e. real `localStorage`) so a reload restores the panel to how it was left.
  // Vitest's default 'node' environment has no DOM localStorage, so this test installs a minimal
  // in-memory stand-in on `globalThis.localStorage` for its duration — `ambientStore()` picks up
  // whatever satisfies the structural `KeyValueStore` interface there.
  describe('toggleOpen persistence (via ambient localStorage)', () => {
    let memory: Map<string, string>
    let fakeLocalStorage: KeyValueStore
    const original = (globalThis as { localStorage?: KeyValueStore }).localStorage

    beforeEach(() => {
      memory = new Map()
      fakeLocalStorage = {
        getItem: (k) => (memory.has(k) ? memory.get(k)! : null),
        setItem: (k, v) => void memory.set(k, v),
        removeItem: (k) => void memory.delete(k),
      }
      ;(globalThis as { localStorage?: KeyValueStore }).localStorage = fakeLocalStorage
    })

    afterEach(() => {
      ;(globalThis as { localStorage?: KeyValueStore }).localStorage = original
    })

    it('persists open:true/false across toggles under the documented storage key', () => {
      useConsoleStore.getState().toggleOpen() // false -> true
      let stored = JSON.parse(memory.get(CONSOLE_CONNECTION_KEY)!)
      expect(stored.open).toBe(true)

      useConsoleStore.getState().toggleOpen() // true -> false
      stored = JSON.parse(memory.get(CONSOLE_CONNECTION_KEY)!)
      expect(stored.open).toBe(false)
    })

    it('preserves previously-persisted seats/baseUrl alongside the new open value', () => {
      memory.set(
        CONSOLE_CONNECTION_KEY,
        JSON.stringify({ baseUrl: 'http://localhost:7070', seats: [{ token: 't1', player: 'p1' }] }),
      )
      useConsoleStore.getState().toggleOpen()
      const stored = JSON.parse(memory.get(CONSOLE_CONNECTION_KEY)!)
      expect(stored.open).toBe(true)
      expect(stored.baseUrl).toBe('http://localhost:7070')
      expect(stored.seats).toEqual([{ token: 't1', player: 'p1' }])
    })
  })
})

describe('consoleStore: mapLive (hookup Phase 3 "Map: live/mock" toggle)', () => {
  it('defaults to true', () => {
    expect(useConsoleStore.getState().mapLive).toBe(true)
  })

  it('setMapLive sets the flag', () => {
    useConsoleStore.getState().setMapLive(false)
    expect(useConsoleStore.getState().mapLive).toBe(false)
    useConsoleStore.getState().setMapLive(true)
    expect(useConsoleStore.getState().mapLive).toBe(true)
  })

  // Same reload-survival pattern as toggleOpen: setMapLive persists via the ambient localStorage
  // stand-in installed for this block.
  describe('setMapLive persistence (via ambient localStorage)', () => {
    let memory: Map<string, string>
    let fakeLocalStorage: KeyValueStore
    const original = (globalThis as { localStorage?: KeyValueStore }).localStorage

    beforeEach(() => {
      memory = new Map()
      fakeLocalStorage = {
        getItem: (k) => (memory.has(k) ? memory.get(k)! : null),
        setItem: (k, v) => void memory.set(k, v),
        removeItem: (k) => void memory.delete(k),
      }
      ;(globalThis as { localStorage?: KeyValueStore }).localStorage = fakeLocalStorage
    })

    afterEach(() => {
      ;(globalThis as { localStorage?: KeyValueStore }).localStorage = original
    })

    it('persists mapLive:true/false under the documented storage key', () => {
      useConsoleStore.getState().setMapLive(false)
      let stored = JSON.parse(memory.get(CONSOLE_CONNECTION_KEY)!)
      expect(stored.mapLive).toBe(false)

      useConsoleStore.getState().setMapLive(true)
      stored = JSON.parse(memory.get(CONSOLE_CONNECTION_KEY)!)
      expect(stored.mapLive).toBe(true)
    })

    it('preserves previously-persisted seats/baseUrl alongside the new mapLive value', () => {
      memory.set(
        CONSOLE_CONNECTION_KEY,
        JSON.stringify({ baseUrl: 'http://localhost:7070', seats: [{ token: 't1', player: 'p1' }] }),
      )
      useConsoleStore.getState().setMapLive(false)
      const stored = JSON.parse(memory.get(CONSOLE_CONNECTION_KEY)!)
      expect(stored.mapLive).toBe(false)
      expect(stored.baseUrl).toBe('http://localhost:7070')
      expect(stored.seats).toEqual([{ token: 't1', player: 'p1' }])
    })
  })
})

describe('consoleStore: eventTail cap', () => {
  it('appends events in order', () => {
    const { appendEvent } = useConsoleStore.getState()
    appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    appendEvent({ seq: 2, event: { '@kind': 'SetupStepAdvanced' }, receivedAt: 2 })
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1, 2])
  })

  it(`caps the tail at EVENT_TAIL_CAP (${EVENT_TAIL_CAP}), keeping the most recent`, () => {
    const { appendEvent } = useConsoleStore.getState()
    for (let i = 0; i < EVENT_TAIL_CAP + 25; i++) {
      appendEvent({ seq: i, event: { '@kind': 'OrderPlaced' }, receivedAt: i })
    }
    const tail = useConsoleStore.getState().eventTail
    expect(tail).toHaveLength(EVENT_TAIL_CAP)
    expect(tail[0]!.seq).toBe(25) // oldest 25 dropped
    expect(tail.at(-1)!.seq).toBe(EVENT_TAIL_CAP + 24)
  })
})

// Reload-survival fix: `eventTail`/`lastSeq` are write-through persisted to `connectionConfig`
// (keyed on the current `baseUrl`) so a page reload restores the feed instead of the panel
// coming back empty. Same best-effort-with-ambient-`localStorage` pattern as `toggleOpen`/
// `setMapLive` above, PLUS a genuine "simulate a reload" angle those two don't need: because
// rehydration happens once at store-CREATION time (not from a setter), these tests re-evaluate
// `./consoleStore` as a fresh module via `vi.resetModules()` + a dynamic `import()` to get a
// brand-new store instance reading from the same fake `localStorage` — the closest a unit test
// gets to an actual page reload without a browser.
describe('consoleStore: eventTail persistence (reload-survival fix)', () => {
  let memory: Map<string, string>
  let fakeLocalStorage: KeyValueStore
  const original = (globalThis as { localStorage?: KeyValueStore }).localStorage

  beforeEach(() => {
    memory = new Map()
    fakeLocalStorage = {
      getItem: (k) => (memory.has(k) ? memory.get(k)! : null),
      setItem: (k, v) => void memory.set(k, v),
      removeItem: (k) => void memory.delete(k),
    }
    ;(globalThis as { localStorage?: KeyValueStore }).localStorage = fakeLocalStorage
  })

  afterEach(() => {
    ;(globalThis as { localStorage?: KeyValueStore }).localStorage = original
    vi.resetModules()
  })

  it('restores the persisted tail on a fresh store instance for the SAME base URL (simulated reload)', async () => {
    // A real connect()/reload leaves connectionConfig naming this base URL...
    memory.set(CONSOLE_CONNECTION_KEY, JSON.stringify({ baseUrl: 'http://same', seats: [] }))
    // ...and a previously write-through-persisted tail for that same base URL.
    memory.set(
      CONSOLE_EVENT_TAIL_KEY,
      JSON.stringify({
        baseUrl: 'http://same',
        lastSeq: 2,
        eventTail: [
          { seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 },
          { seq: 2, event: { '@kind': 'SetupStepAdvanced' }, receivedAt: 2 },
        ],
      }),
    )

    // Simulate a reload: re-evaluate the store module fresh, as a new page load would.
    vi.resetModules()
    const fresh = await import('./consoleStore')
    const state = fresh.useConsoleStore.getState()

    expect(state.eventTail.map((e) => e.seq)).toEqual([1, 2])
    expect(state.lastSeq).toBe(2)
  })

  it('starts empty for a DIFFERENT base URL than the persisted tail (no bleed across connections)', async () => {
    memory.set(CONSOLE_CONNECTION_KEY, JSON.stringify({ baseUrl: 'http://other', seats: [] }))
    memory.set(
      CONSOLE_EVENT_TAIL_KEY,
      JSON.stringify({
        baseUrl: 'http://same',
        lastSeq: 2,
        eventTail: [{ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 }],
      }),
    )

    vi.resetModules()
    const fresh = await import('./consoleStore')
    const state = fresh.useConsoleStore.getState()

    expect(state.eventTail).toEqual([])
    expect(state.lastSeq).toBeUndefined()
  })

  it('a fresh browser with no persisted connection/tail starts empty', async () => {
    vi.resetModules()
    const fresh = await import('./consoleStore')
    const state = fresh.useConsoleStore.getState()

    expect(state.eventTail).toEqual([])
    expect(state.lastSeq).toBeUndefined()
  })

  it('appendEvent write-through persists the tail under the current baseUrl, capped the same way', () => {
    useConsoleStore.setState({ baseUrl: 'http://same' })
    const { appendEvent } = useConsoleStore.getState()
    for (let i = 0; i < EVENT_TAIL_CAP + 5; i++) {
      appendEvent({ seq: i, event: { '@kind': 'OrderPlaced' }, receivedAt: i })
    }

    expect(memory.has(CONSOLE_EVENT_TAIL_KEY)).toBe(false) // once per burst, not once per event
    flushEventTail()
    const stored = JSON.parse(memory.get(CONSOLE_EVENT_TAIL_KEY)!) as {
      baseUrl: string
      lastSeq: number
      eventTail: { seq: number }[]
    }
    expect(stored.baseUrl).toBe('http://same')
    expect(stored.lastSeq).toBe(EVENT_TAIL_CAP + 4)
    expect(stored.eventTail).toHaveLength(EVENT_TAIL_CAP) // same cap as the in-memory tail
    expect(stored.eventTail[0]!.seq).toBe(5) // oldest 5 dropped, same as the in-memory assertion above
  })

  it('resetSeatProjection (connect()) clears the persisted tail so a reload does not resurrect it', async () => {
    useConsoleStore.setState({ baseUrl: 'http://same' })
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    flushEventTail()
    expect(memory.has(CONSOLE_EVENT_TAIL_KEY)).toBe(true)

    useConsoleStore.getState().appendEvent({ seq: 2, event: { '@kind': 'OrderPlaced' }, receivedAt: 2 })
    useConsoleStore.getState().resetSeatProjection()
    flushEventTail() // a save still pending from before the reset must not bring it back
    expect(memory.has(CONSOLE_EVENT_TAIL_KEY)).toBe(false)

    // Even a later reconnect back to the SAME base URL must not resurrect the cleared tail.
    memory.set(CONSOLE_CONNECTION_KEY, JSON.stringify({ baseUrl: 'http://same', seats: [] }))
    vi.resetModules()
    const fresh = await import('./consoleStore')
    expect(fresh.useConsoleStore.getState().eventTail).toEqual([])
  })

  it('storage-absent is a safe no-op: appendEvent and resetSeatProjection do not throw', () => {
    ;(globalThis as { localStorage?: KeyValueStore }).localStorage = undefined
    expect(() =>
      useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 }),
    ).not.toThrow()
    expect(useConsoleStore.getState().eventTail).toHaveLength(1) // in-memory still works
    expect(() => useConsoleStore.getState().resetSeatProjection()).not.toThrow()
  })
})

describe('consoleStore: appendEvent — lastSeq advances + dedup (bug #3 / bug #2)', () => {
  it('advances lastSeq to the newly-appended event\'s seq', () => {
    const { appendEvent } = useConsoleStore.getState()
    expect(useConsoleStore.getState().lastSeq).toBeUndefined()
    appendEvent({ seq: 5, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    expect(useConsoleStore.getState().lastSeq).toBe(5)
    appendEvent({ seq: 6, event: { '@kind': 'OrderPlaced' }, receivedAt: 2 })
    expect(useConsoleStore.getState().lastSeq).toBe(6)
  })

  it('ignores a re-delivered seq (<= the newest already in the tail) and leaves lastSeq unchanged', () => {
    const { appendEvent } = useConsoleStore.getState()
    appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    appendEvent({ seq: 2, event: { '@kind': 'OrderPlaced' }, receivedAt: 2 })
    appendEvent({ seq: 2, event: { '@kind': 'DUPLICATE' }, receivedAt: 3 }) // re-delivered
    appendEvent({ seq: 1, event: { '@kind': 'OUT_OF_ORDER' }, receivedAt: 4 }) // stale

    const s = useConsoleStore.getState()
    expect(s.eventTail.map((e) => e.seq)).toEqual([1, 2])
    expect(s.eventTail.map((e) => e.event['@kind'])).toEqual(['OrderPlaced', 'OrderPlaced'])
    expect(s.lastSeq).toBe(2)
  })
})

/**
 * ⚠ DEDUP IS PER SEAT, and this is what makes the seat-filtered feed complete rather than gappy.
 *
 * Maintainer: *"Only the event log entries that belong to the currently selected seat should be
 * shown."* `EventFeed` filters the tail by seat — so the tail has to CONTAIN each seat's copy of
 * every event. Both seats stream the same events, each redacted for its own viewer; the old
 * tail-wide `seq <= newest` guard kept whichever copy arrived first and dropped the other, so the
 * losing seat's view of that event did not exist at all. Filtering that tail would show each seat a
 * log with holes decided by network timing — worse than the mixing it replaced, and invisible in a
 * single-seat session.
 *
 * The guard's original purpose is unchanged, just scoped: per seat, each stream is still strictly
 * monotonic and still deduped against a resync re-delivering a seq it already sent.
 */
describe('consoleStore: appendEvent — dedup is per SEAT (the seat-filtered feed)', () => {
  it('keeps BOTH seats\' copies of the same seq', () => {
    const { appendEvent } = useConsoleStore.getState()
    appendEvent({ seq: 1, event: { '@kind': 'AsP1' }, receivedAt: 1, seat: 'p1' })
    appendEvent({ seq: 1, event: { '@kind': 'AsP2' }, receivedAt: 2, seat: 'p2' })

    const tail = useConsoleStore.getState().eventTail
    expect(tail.map((e) => e.seat)).toEqual(['p1', 'p2'])
    // …and each carries its OWN redaction, which is the entire reason to keep both.
    expect(tail.map((e) => e.event['@kind'])).toEqual(['AsP1', 'AsP2'])
  })

  it('still drops a re-delivery within the SAME seat', () => {
    const { appendEvent } = useConsoleStore.getState()
    appendEvent({ seq: 1, event: { '@kind': 'First' }, receivedAt: 1, seat: 'p1' })
    appendEvent({ seq: 1, event: { '@kind': 'Redelivered' }, receivedAt: 2, seat: 'p1' })
    appendEvent({ seq: 2, event: { '@kind': 'Next' }, receivedAt: 3, seat: 'p1' })
    appendEvent({ seq: 1, event: { '@kind': 'Stale' }, receivedAt: 4, seat: 'p1' })

    expect(useConsoleStore.getState().eventTail.map((e) => e.event['@kind'])).toEqual([
      'First',
      'Next',
    ])
  })

  it('every seat sees a COMPLETE run — the property the filter depends on', () => {
    // The end-to-end claim: interleave two seats' streams arbitrarily, then filter as the feed
    // does, and neither seat is missing a seq. With tail-wide dedup this fails for whichever seat
    // lost each race.
    const { appendEvent } = useConsoleStore.getState()
    for (const seq of [1, 2, 3]) {
      // p2 wins the race on seq 2, p1 on the others — the arbitrary ordering the old guard was
      // sensitive to.
      const order = seq === 2 ? ['p2', 'p1'] : ['p1', 'p2']
      for (const seat of order) {
        appendEvent({ seq, event: { '@kind': `e${seq}` }, receivedAt: seq, seat })
      }
    }
    const tail = useConsoleStore.getState().eventTail
    for (const seat of ['p1', 'p2']) {
      expect(
        tail.filter((e) => e.seat === seat).map((e) => e.seq),
        `${seat} has a gap`,
      ).toEqual([1, 2, 3])
    }
  })

  it('lastSeq never goes backwards when a second seat\'s older copy lands last', () => {
    // It is a staleness signal for `DoMenu`, not a dedup cursor any more.
    const { appendEvent } = useConsoleStore.getState()
    appendEvent({ seq: 7, event: { '@kind': 'Newer' }, receivedAt: 1, seat: 'p1' })
    appendEvent({ seq: 6, event: { '@kind': 'OlderOtherSeat' }, receivedAt: 2, seat: 'p2' })
    expect(useConsoleStore.getState().lastSeq).toBe(7)
  })
})

// The store-level half of the B1/B2 fix (the end-to-end half lives in eventFeedGameChange.test.ts,
// the rule itself in feedGameIdentity.test.ts). `syncGameId` is what stops a PREVIOUS game's
// persisted tail — and, crucially, its `lastSeq` high-water mark — from surviving into a new game
// on the same server and silently swallowing every event the new game delivers.
describe('consoleStore: syncGameId (new-game feed reset)', () => {
  it('clears the tail, lastSeq and the derived view when a DIFFERENT game is being served', () => {
    useConsoleStore.setState({ gameId: 'game-A' })
    useConsoleStore.getState().appendEvent({ seq: 416, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    useConsoleStore.getState().setView(makeView('player1'), 417)
    useConsoleStore.getState().setPendingConfirm({ '@type': 'PlaceOrder' } as unknown as Command)

    useConsoleStore.getState().syncGameId('game-B')

    const s = useConsoleStore.getState()
    expect(s.eventTail).toEqual([])
    expect(s.lastSeq).toBeUndefined()
    expect(s.view).toBeUndefined()
    expect(s.viewSeq).toBeUndefined()
    expect(s.pendingConfirm).toBeNull()
    expect(s.gameId).toBe('game-B')
  })

  it('the cleared lastSeq lets the new game\'s seq 1 through the monotonic guard (defect B1)', () => {
    useConsoleStore.setState({ gameId: 'game-A' })
    useConsoleStore.getState().appendEvent({ seq: 417, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })

    useConsoleStore.getState().syncGameId('game-B')
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'FirstPlayerDetermined' }, receivedAt: 2 })

    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1])
    expect(useConsoleStore.getState().lastSeq).toBe(1)
  })

  it('is a no-op for the SAME game — a seat switch/resync must never cost the feed (bug #2)', () => {
    useConsoleStore.setState({ gameId: 'game-A' })
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    const view = makeView('player1')
    useConsoleStore.getState().setView(view, 1)

    useConsoleStore.getState().syncGameId('game-A')

    const s = useConsoleStore.getState()
    expect(s.eventTail.map((e) => e.seq)).toEqual([1])
    expect(s.lastSeq).toBe(1)
    expect(s.view).toBe(view)
  })

  it('adopts a fresh empty feed without clearing anything', () => {
    useConsoleStore.getState().syncGameId('game-A')
    expect(useConsoleStore.getState().gameId).toBe('game-A')
    expect(useConsoleStore.getState().eventTail).toEqual([])
  })

  it('is idempotent: a second call for the same game changes nothing', () => {
    useConsoleStore.getState().syncGameId('game-A')
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    useConsoleStore.getState().syncGameId('game-A')
    expect(useConsoleStore.getState().eventTail.map((e) => e.seq)).toEqual([1])
  })
})

describe('consoleStore: notices cap', () => {
  it('pushes notices in order', () => {
    const { pushNotice } = useConsoleStore.getState()
    pushNotice('first')
    pushNotice('second')
    expect(useConsoleStore.getState().notices).toEqual(['first', 'second'])
  })

  it(`caps notices at NOTICE_CAP (${NOTICE_CAP}), keeping the most recent`, () => {
    const { pushNotice } = useConsoleStore.getState()
    for (let i = 0; i < NOTICE_CAP + 5; i++) pushNotice(`n${i}`)
    const notices = useConsoleStore.getState().notices
    expect(notices).toHaveLength(NOTICE_CAP)
    expect(notices[0]).toBe('n5')
    expect(notices.at(-1)).toBe(`n${NOTICE_CAP + 4}`)
  })
})

describe('consoleStore: view + seat-switch reset', () => {
  it('setView sets both view and viewSeq', () => {
    const view = makeView('player1')
    useConsoleStore.getState().setView(view, 42)
    expect(useConsoleStore.getState().view).toBe(view)
    expect(useConsoleStore.getState().viewSeq).toBe(42)
  })

  it('resetSeatProjection clears view/viewSeq/eventTail (used ONLY by connect() — a fresh session)', () => {
    useConsoleStore.getState().setView(makeView('player1'), 42)
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    expect(useConsoleStore.getState().eventTail).toHaveLength(1)

    useConsoleStore.getState().resetSeatProjection()

    expect(useConsoleStore.getState().view).toBeUndefined()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
    expect(useConsoleStore.getState().eventTail).toEqual([])
  })

  it('resetView clears ONLY view/viewSeq, leaving eventTail intact (bug #2 — seat-switch path)', () => {
    useConsoleStore.getState().setView(makeView('player1'), 42)
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    useConsoleStore.getState().appendEvent({ seq: 2, event: { '@kind': 'OrderPlaced' }, receivedAt: 2 })

    useConsoleStore.getState().resetView()

    const s = useConsoleStore.getState()
    expect(s.view).toBeUndefined()
    expect(s.viewSeq).toBeUndefined()
    expect(s.eventTail.map((e) => e.seq)).toEqual([1, 2]) // NOT cleared
  })
})

describe('consoleStore: syncSeatMeta', () => {
  it('projects activeSeat/seats/hotseat/lastSeq off a real session (no seat added: all defaults)', () => {
    const session = makeFakeSession()
    useConsoleStore.getState().syncSeatMeta(session)
    expect(useConsoleStore.getState()).toMatchObject({
      activeSeat: null,
      seats: [],
      hotseat: false,
      lastSeq: undefined,
    })
  })

  it('reflects a seat once added and hotseatEnabled once toggled', async () => {
    const session = makeFakeSession()
    await session.addSeat('t1')
    session.hotseatEnabled = true
    useConsoleStore.getState().syncSeatMeta(session)
    const s = useConsoleStore.getState()
    expect(s.activeSeat).toBe('player1')
    expect(s.seats).toEqual(['player1'])
    expect(s.hotseat).toBe(true)
    expect(s.lastSeq).toBe(7) // from the fake stream's lastSeq
  })
})

describe('consoleStore: pendingConfirm (hookup Phase 3 M4, the confirm/editor handoff mailbox)', () => {
  it('defaults to null', () => {
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('setPendingConfirm sets and clears the mailbox', () => {
    const cmd = { '@type': 'MoveUnit', player: 'p1' } as unknown as Command
    useConsoleStore.getState().setPendingConfirm(cmd)
    expect(useConsoleStore.getState().pendingConfirm).toBe(cmd)

    useConsoleStore.getState().setPendingConfirm(null)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })
})

describe('consoleStore: screen navigation', () => {
  it('setScreen updates screen and screenArg', () => {
    useConsoleStore.getState().setScreen('planet', 'kepler-2')
    expect(useConsoleStore.getState().screen).toBe('planet')
    expect(useConsoleStore.getState().screenArg).toBe('kepler-2')
  })

  it('setScreen without an arg clears screenArg', () => {
    useConsoleStore.getState().setScreen('planet', 'kepler-2')
    useConsoleStore.getState().setScreen('board')
    expect(useConsoleStore.getState().screen).toBe('board')
    expect(useConsoleStore.getState().screenArg).toBeUndefined()
  })
})
