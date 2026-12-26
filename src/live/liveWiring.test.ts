// wireLive against a fake GameSession (the ui-console/src/core/session/session.test.ts
// fake-client/streamFactory pattern) and the REAL consoleStore/gameStore/liveStore — no network,
// no React. consoleStore's view/viewSeq/lastSeq are driven directly via setState to stand in for
// sessionWiring's own coalesced refetch having already landed (that refetch is exercised in
// sessionWiring.test.ts; this file only exercises what wireLive does once it has).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GameSession, type Command, type PlayerView } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { usePlayerNamesStore } from '../state/playerNames'
import { useLiveStore } from './liveStore'
import { wireLive } from './liveWiring'
import { projectView } from './projection/projectView'
import { sampleCatalog, sampleWireView } from './projection/__fixtures__/sampleWireView'
import { useLiveToastStore } from './hud/liveToasts'
import { useChooserStore } from './hud/chooserStore'
import { handlePlanetClick } from './liveGestures'

function samplePassCommand(): Command {
  return {
    '@type': 'PassMobilizeStep',
    player: 'raynor',
    order: { owner: 'raynor', type: 'MOBILIZE', special: false, index: 0 },
  }
}

function makeSession(legalCmds: Command[] = []): {
  session: GameSession
  legalCommandsCallCount: () => number
} {
  let legalCalls = 0
  const rawCatalog = sampleCatalog().raw
  const client = {
    getStatus: () => Promise.resolve({ round: 1, phase: 'EXECUTION' as const, currentPlayer: 'raynor' }),
    getMeta: () =>
      Promise.resolve({ gameId: 'g', players: ['raynor'], ruleset: { broodWar: false, variants: [] } }),
    getCatalog: () => Promise.resolve(rawCatalog),
    getView: () => Promise.resolve({ seq: 1, view: sampleWireView() }),
    getLegalCommands: () => {
      legalCalls++
      return Promise.resolve(legalCmds)
    },
    postCommand: () => Promise.resolve([]),
    withSeatToken: () => client,
  }
  const session = new GameSession({
    baseUrl: 'http://fake',
    client,
    streamFactory: () => ({ start: () => {}, stop: () => {}, state: 'live' as const, lastSeq: undefined }),
  })
  return { session, legalCommandsCallCount: () => legalCalls }
}

/**
 * A fake two-seat session whose per-seat `legal-commands` answers DIFFER — the shape the real
 * server always has in a turn-based phase (exactly one seat is offered anything; the other gets
 * `[]`). `withSeatToken` hands back a distinct client per token, so `session.legalCommands()`
 * genuinely follows `session.activeSeat`, which is the whole point of the regression below.
 */
function makeTwoSeatSession(legalBySeat: Record<string, Command[]>): {
  session: GameSession
  callsBySeat: Readonly<Record<string, number>>
} {
  const rawCatalog = sampleCatalog().raw
  const callsBySeat: Record<string, number> = { raynor: 0, kerrigan: 0 }
  const seatOf: Record<string, string> = { 'token-raynor': 'raynor', 'token-kerrigan': 'kerrigan' }

  const clientFor = (token: string) => {
    const player = seatOf[token] ?? 'raynor'
    const client = {
      getStatus: () =>
        Promise.resolve({ round: 1, phase: 'PLANNING' as const, currentPlayer: player }),
      getMeta: () =>
        Promise.resolve({
          gameId: 'g',
          players: ['raynor', 'kerrigan'],
          ruleset: { broodWar: false, variants: [] },
        }),
      getCatalog: () => Promise.resolve(rawCatalog),
      getView: () => Promise.resolve({ seq: 1, view: { ...sampleWireView(), player } }),
      getLegalCommands: () => {
        callsBySeat[player] = (callsBySeat[player] ?? 0) + 1
        return Promise.resolve(legalBySeat[player] ?? [])
      },
      postCommand: () => Promise.resolve([]),
      withSeatToken: (t: string) => clientFor(t),
    }
    return client
  }

  const session = new GameSession({
    baseUrl: 'http://fake',
    client: clientFor('token-raynor'),
    streamFactory: () => ({
      start: () => {},
      stop: () => {},
      state: 'live' as const,
      lastSeq: undefined,
    }),
  })
  return { session, callsBySeat }
}

/** A `PlaceOrder` for `planet`, in exactly the wire shape the server hands back (verified against
 *  a running server: `{"@type":"PlaceOrder","player":"…","type":"BUILD","planet":"…","special":false}`). */
function samplePlaceOrder(player: string, planet: string): Command {
  return { '@type': 'PlaceOrder', player, type: 'BUILD', planet, special: false } as Command
}

function resetConsoleStore(): void {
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
  })
}

/** Flushes the microtask queue past a macrotask boundary, robust to however many `.then()` ticks
 *  a chain runs deep (mirrors sessionWiring.test.ts's helper). */
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

const originalSeed = useGameStore.getState().seed
let seedSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  resetConsoleStore()
  useLiveStore.setState({ wireView: null, index: null, legal: null, legalSeq: 0, legalSeat: null })
  seedSpy = vi.fn(originalSeed)
  useGameStore.setState({ seed: seedSpy as unknown as typeof originalSeed })
})

function wireView(round: number): PlayerView {
  const v = sampleWireView()
  v.state.flow.round = round
  return v
}

describe('wireLive: initial pickup', () => {
  it('seeds immediately when already live with a view present at wiring time', async () => {
    const { session } = makeSession()
    const wire = wireView(2)
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wire, viewSeq: 1 })

    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    expect(seedSpy).toHaveBeenCalledTimes(1)
    const { view: expected } = projectView(wire, sampleCatalog())
    expect(useGameStore.getState().localPlayerId).toBe(expected.localPlayerId)
    expect(useGameStore.getState().round).toBe(2)
    unsubscribe()
  })

  it('does nothing at wiring time when not live (no active seat)', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: null, mapLive: true, view: wireView(2), viewSeq: 1 })

    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    expect(seedSpy).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('does nothing at wiring time when mapLive is off', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: false, view: wireView(2), viewSeq: 1 })

    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    expect(seedSpy).not.toHaveBeenCalled()
    unsubscribe()
  })
})

describe('wireLive: player names', () => {
  it('puts a name on the board as soon as it is known, without waiting for a move', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    usePlayerNamesStore.setState({ names: { kerrigan: 'Ada' } })
    await flushMicrotasks()
    const { players } = useGameStore.getState()
    expect(players.map((p) => [p.name, p.leader])).toEqual([
      ['raynor', 'Jim Raynor'],
      ['Ada', 'Queen of Blades'],
    ])
    unsubscribe()
    usePlayerNamesStore.setState({ names: {} })
  })
})

describe('wireLive: ongoing re-seed loop', () => {
  it('reseeds when viewSeq advances while already live', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(seedSpy).toHaveBeenCalledTimes(1)

    useConsoleStore.setState({ view: wireView(3), viewSeq: 2 })
    await flushMicrotasks()

    expect(seedSpy).toHaveBeenCalledTimes(2)
    expect(useGameStore.getState().round).toBe(3)
    unsubscribe()
  })

  it('rejects a REGRESSED viewSeq instead of clobbering gameStore with stale data (regression test: '
    + '"a newly placed planet doesn\'t show up until another placement" — GameSession.view() has no '
    + 'in-flight de-dup, so a slower, older-viewSeq response can land in consoleStore AFTER a newer '
    + 'one and silently overwrite it; gameStore must stay monotonic in viewSeq regardless)', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(seedSpy).toHaveBeenCalledTimes(1)

    // A genuine advance: the fresh, correct view lands (e.g. right after placing a planet).
    useConsoleStore.setState({ view: wireView(10), viewSeq: 5 })
    await flushMicrotasks()
    expect(seedSpy).toHaveBeenCalledTimes(2)
    expect(useGameStore.getState().round).toBe(10)

    // The race: a slower, STALE response (an older viewSeq, from a refresh that was already
    // in flight before the one above even started) finally resolves and lands in consoleStore
    // afterward — a reachable ordering, not a contrived one (see liveWiring.ts's header comment).
    useConsoleStore.setState({ view: wireView(2), viewSeq: 3 })
    await flushMicrotasks()

    // Must NOT reseed gameStore with the stale data — it should still reflect the fresher view.
    expect(seedSpy).toHaveBeenCalledTimes(2)
    expect(useGameStore.getState().round).toBe(10)
    unsubscribe()
  })

  it('seeds when live mode itself turns on, even though viewSeq does not change (no double-seed per burst)', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: null, mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(seedSpy).not.toHaveBeenCalled()

    useConsoleStore.setState({ activeSeat: 'raynor' }) // live flips on; viewSeq(1) unchanged
    await flushMicrotasks()

    expect(seedSpy).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('does not reseed on an unrelated store update while live and viewSeq unchanged (no double-seed per burst)', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(seedSpy).toHaveBeenCalledTimes(1)

    useConsoleStore.getState().pushNotice('something happened') // unrelated field, viewSeq unchanged
    await flushMicrotasks()

    expect(seedSpy).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('stops reseeding after unsubscribe', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(seedSpy).toHaveBeenCalledTimes(1)

    unsubscribe()
    useConsoleStore.setState({ view: wireView(3), viewSeq: 2 })
    await flushMicrotasks()

    expect(seedSpy).toHaveBeenCalledTimes(1)
  })

  it('stops reseeding once mapLive is toggled off', async () => {
    const { session } = makeSession()
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1 })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(seedSpy).toHaveBeenCalledTimes(1)

    useConsoleStore.setState({ mapLive: false })
    useConsoleStore.setState({ view: wireView(3), viewSeq: 2 })
    await flushMicrotasks()

    expect(seedSpy).toHaveBeenCalledTimes(1) // no further reseed once live mode is off
    unsubscribe()
  })
})

describe('wireLive: legal-command cache (coalesced with the view refresh)', () => {
  it('refreshes legal commands when lastSeq advances past legalSeq while live', async () => {
    const { session, legalCommandsCallCount } = makeSession([samplePassCommand()])
    await session.addSeat('t1') // GameSession.legalCommands() requires a real active seat
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 5,
    })

    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    expect(legalCommandsCallCount()).toBe(1)
    expect(useLiveStore.getState().legalSeq).toBe(5)
    expect(useLiveStore.getState().legal).toHaveLength(1)
    unsubscribe()
  })

  it('does not refetch legal commands again once legalSeq has caught up to lastSeq', async () => {
    const { session, legalCommandsCallCount } = makeSession()
    await session.addSeat('t1')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 5,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(legalCommandsCallCount()).toBe(1)

    // Another view refresh with the SAME lastSeq must not refetch legal commands again.
    useConsoleStore.setState({ view: wireView(3), viewSeq: 2 })
    await flushMicrotasks()

    expect(legalCommandsCallCount()).toBe(1)
    unsubscribe()
  })

  it('records WHICH SEAT the cached set was fetched for', async () => {
    const { session } = makeSession([samplePassCommand()])
    await session.addSeat('t1')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 5,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    expect(useLiveStore.getState().legalSeat).toBe('raynor')
    unsubscribe()
  })

  it('refetches again once lastSeq advances past the previously-fetched legalSeq', async () => {
    const { session, legalCommandsCallCount } = makeSession()
    await session.addSeat('t1')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 5,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(legalCommandsCallCount()).toBe(1)

    useConsoleStore.setState({ view: wireView(3), viewSeq: 2, lastSeq: 9 })
    await flushMicrotasks()

    expect(legalCommandsCallCount()).toBe(2)
    expect(useLiveStore.getState().legalSeq).toBe(9)
    unsubscribe()
  })
})

/**
 * REGRESSION (live defect, reported after Iteration 5 — "now completely unable to click planets to
 * place orders … via the console it works"). The legal-command cache used to be keyed on the event
 * sequence ALONE. In a hotseat game the failing frame is:
 *
 *   seq N   the acting seat submits          → lastSeq N → refetch AS THAT SEAT → [] (turn passed)
 *                                            → legalSeq = N
 *   ~25ms   GameSession's debounced turn check hotseat-switches the ACTIVE SEAT — no new event
 *           sessionWiring.onTurnChange → syncSeatMeta + resetView + a fresh view fetch
 *           evaluate() → `lastSeq (N) > legalSeq (N)` is FALSE ⇒ nothing refetches, EVER
 *
 * …leaving `liveStore.legal` holding the OTHER seat's empty set, so every map affordance that
 * reads it (planet click → PlaceOrder, order-stack click → RevealOrder, unit/worker drops,
 * PassBuildStep, the Buildings/Modules pages) went inert while `DoMenu` — which keeps its own
 * fetch and re-opens on a seat change — kept showing the truth.
 *
 * Each test below fails on the pre-fix wiring and passes on the fixed one.
 */
describe('wireLive: the legal cache follows the ACTIVE SEAT (reported live defect)', () => {
  /** Mirrors exactly what `sessionWiring.ts`'s `onTurnChange` does on a hotseat auto-switch:
   *  move the session's seat, project it into the store, drop the (per-seat-redacted) view and
   *  let a fresh one land. Deliberately advances NO seq — that is the defect's whole shape. */
  async function hotseatSwitchTo(session: GameSession, player: string): Promise<void> {
    await session.setActiveSeat(player)
    useConsoleStore.getState().syncSeatMeta(session)
    useConsoleStore.getState().resetView()
    const { seq, view } = await session.view({ fresh: true })
    useConsoleStore.getState().setView(view, seq)
    await flushMicrotasks()
  }

  it('refetches for the new seat after a switch that advances no seq at all', async () => {
    const kerriganOrder = samplePlaceOrder('kerrigan', 'tarsonis')
    const { session, callsBySeat } = makeTwoSeatSession({ raynor: [], kerrigan: [kerriganOrder] })
    await session.addSeat('token-raynor')
    await session.addSeat('token-kerrigan')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 94,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    expect(useLiveStore.getState().legal).toEqual([]) // raynor is offered nothing right now
    expect(useLiveStore.getState().legalSeat).toBe('raynor')
    expect(useLiveStore.getState().legalSeq).toBe(94)

    await hotseatSwitchTo(session, 'kerrigan') // …and lastSeq is STILL 94

    expect(callsBySeat.kerrigan).toBeGreaterThan(0)
    expect(useLiveStore.getState().legalSeat).toBe('kerrigan')
    expect(useLiveStore.getState().legal).toEqual([kerriganOrder])
    unsubscribe()
  })

  it('a command the server offers the new seat is matched by the MAP gesture path, not just the console', async () => {
    // The "console works but the map doesn't" divergence, pinned end-to-end: the server offers a
    // PlaceOrder for tarsonis, and clicking tarsonis on the map must offer that exact command
    // object back — verbatim, never rebuilt.
    const kerriganOrder = samplePlaceOrder('kerrigan', 'tarsonis')
    const { session } = makeTwoSeatSession({ raynor: [], kerrigan: [kerriganOrder] })
    await session.addSeat('token-raynor')
    await session.addSeat('token-kerrigan')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 94,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()

    useChooserStore.getState().close()
    handlePlanetClick('tarsonis', { x: 10, y: 10 })
    expect(useChooserStore.getState().request).toBeNull() // raynor: correctly inert

    await hotseatSwitchTo(session, 'kerrigan')

    handlePlanetClick('tarsonis', { x: 10, y: 10 })
    const request = useChooserStore.getState().request
    expect(request?.candidates).toEqual([kerriganOrder])
    expect(request?.candidates[0]).toBe(kerriganOrder) // the server's own object, not a rebuild
    useChooserStore.getState().close()
    unsubscribe()
  })

  it('drops the previous seat’s set the instant the seat changes (never offers a foreign command)', async () => {
    // A seat may not issue another seat's commands — the server answers those with 403. Between
    // the switch and the new set landing the honest state is "no affordances yet", never "the
    // last seat's affordances". `getLegalCommands` here never resolves, so the gap is observable.
    const raynorOrder = samplePlaceOrder('raynor', 'tarsonis')
    const { session } = makeTwoSeatSession({ raynor: [raynorOrder], kerrigan: [] })
    await session.addSeat('token-raynor')
    await session.addSeat('token-kerrigan')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 94,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    expect(useLiveStore.getState().legal).toEqual([raynorOrder])

    // The store-side half of a hotseat switch, observed BEFORE any refetch can land.
    await session.setActiveSeat('kerrigan')
    useConsoleStore.getState().syncSeatMeta(session)

    expect(useLiveStore.getState().legal).toBeNull()
    expect(useLiveStore.getState().legalSeat).toBeNull()
    unsubscribe()
  })

  it('discards a legal-command response that lands after the seat has moved on', async () => {
    // A hotseat switch is debounced ~25ms — comfortably inside one round trip. Recording an
    // in-flight answer against whoever happens to be active when it lands would re-create the
    // defect from the other direction.
    const raynorOrder = samplePlaceOrder('raynor', 'tarsonis')
    let releaseRaynor: (cmds: Command[]) => void = () => {}
    const rawCatalog = sampleCatalog().raw
    const clientFor = (token: string) => {
      const player = token === 'token-kerrigan' ? 'kerrigan' : 'raynor'
      return {
        getStatus: () =>
          Promise.resolve({ round: 1, phase: 'PLANNING' as const, currentPlayer: player }),
        getMeta: () =>
          Promise.resolve({
            gameId: 'g',
            players: ['raynor', 'kerrigan'],
            ruleset: { broodWar: false, variants: [] },
          }),
        getCatalog: () => Promise.resolve(rawCatalog),
        getView: () => Promise.resolve({ seq: 1, view: { ...sampleWireView(), player } }),
        getLegalCommands: () =>
          player === 'raynor'
            ? new Promise<Command[]>((resolve) => {
                releaseRaynor = resolve
              })
            : Promise.resolve([]),
        postCommand: () => Promise.resolve([]),
        withSeatToken: (t: string) => clientFor(t),
      }
    }
    const session = new GameSession({
      baseUrl: 'http://fake',
      client: clientFor('token-raynor'),
      streamFactory: () => ({
        start: () => {},
        stop: () => {},
        state: 'live' as const,
        lastSeq: undefined,
      }),
    })
    await session.addSeat('token-raynor')
    await session.addSeat('token-kerrigan')
    useConsoleStore.setState({
      activeSeat: 'raynor',
      mapLive: true,
      view: wireView(2),
      viewSeq: 1,
      lastSeq: 94,
    })
    const unsubscribe = wireLive(session)
    await flushMicrotasks() // raynor's fetch is now in flight, unresolved

    await session.setActiveSeat('kerrigan')
    useConsoleStore.getState().syncSeatMeta(session)
    await flushMicrotasks()

    releaseRaynor([raynorOrder]) // raynor's answer lands late
    await flushMicrotasks()

    expect(useLiveStore.getState().legal).not.toEqual([raynorOrder])
    expect(useLiveStore.getState().legalSeat).not.toBe('raynor')
    unsubscribe()
  })
})

describe('wireLive: bursts and failures', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const goLive = (lastSeq: number) =>
    useConsoleStore.setState({ activeSeat: 'raynor', mapLive: true, view: wireView(2), viewSeq: 1, lastSeq })

  it('a burst of 200 events costs at most two legal-command requests and ends up current', async () => {
    const { session, legalCommandsCallCount } = makeSession([samplePassCommand()])
    await session.addSeat('t1')
    goLive(1)
    const unsubscribe = wireLive(session)
    for (let seq = 2; seq <= 200; seq++) useConsoleStore.setState({ lastSeq: seq })
    await flushMicrotasks()

    expect(legalCommandsCallCount()).toBeLessThanOrEqual(2)
    expect(useLiveStore.getState().legalSeq).toBe(200)
    unsubscribe()
  })

  it('fetches once more for events that arrive while a request is out', async () => {
    const { session } = makeSession()
    await session.addSeat('t1')
    const answers: ((cmds: Command[]) => void)[] = []
    const fetchLegal = vi
      .spyOn(session, 'legalCommands')
      .mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    goLive(1)
    const unsubscribe = wireLive(session)
    await flushMicrotasks()
    for (let seq = 2; seq <= 50; seq++) {
      useConsoleStore.setState({ lastSeq: seq })
      await Promise.resolve()
    }
    expect(fetchLegal).toHaveBeenCalledTimes(1)

    answers[0]!([])
    await flushMicrotasks()
    expect(fetchLegal).toHaveBeenCalledTimes(2)
    answers[1]!([samplePassCommand()])
    await flushMicrotasks()
    expect(useLiveStore.getState()).toMatchObject({ legalSeq: 50, legal: [samplePassCommand()] })
    unsubscribe()
  })

  it('retries failed legal commands without waiting for another event', async () => {
    const { session } = makeSession()
    await session.addSeat('t1')
    vi.useFakeTimers()
    vi.spyOn(session, 'legalCommands')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([samplePassCommand()])
    goLive(1)
    const unsubscribe = wireLive(session)
    await vi.advanceTimersByTimeAsync(3000)
    expect(useLiveStore.getState().legal).toHaveLength(1)
    unsubscribe()
  })

  it('tells the player once when the board cannot be updated, and recovers by itself', async () => {
    const { session } = makeSession()
    const catalog = await session.loadCatalog()
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(session, 'loadCatalog')
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(catalog)
    useLiveToastStore.setState({ toasts: [] })
    goLive(1)
    const unsubscribe = wireLive(session)

    await vi.advanceTimersByTimeAsync(3000)
    expect(seedSpy).not.toHaveBeenCalled()
    expect(useConsoleStore.getState().notices).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(3000)
    expect(seedSpy).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})
