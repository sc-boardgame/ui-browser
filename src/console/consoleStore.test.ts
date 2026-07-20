import { beforeEach, describe, expect, it } from 'vitest'
import { GameSession, type PlayerView } from 'sc-console/core'
import { EVENT_TAIL_CAP, NOTICE_CAP, useConsoleStore } from './consoleStore'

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

  it('resetSeatProjection clears view/viewSeq/eventTail (per-seat redaction reset)', () => {
    useConsoleStore.getState().setView(makeView('player1'), 42)
    useConsoleStore.getState().appendEvent({ seq: 1, event: { '@kind': 'OrderPlaced' }, receivedAt: 1 })
    expect(useConsoleStore.getState().eventTail).toHaveLength(1)

    useConsoleStore.getState().resetSeatProjection()

    expect(useConsoleStore.getState().view).toBeUndefined()
    expect(useConsoleStore.getState().viewSeq).toBeUndefined()
    expect(useConsoleStore.getState().eventTail).toEqual([])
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
