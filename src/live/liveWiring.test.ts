// wireLive against a fake GameSession (the ui-console/src/core/session/session.test.ts
// fake-client/streamFactory pattern) and the REAL consoleStore/gameStore/liveStore — no network,
// no React. consoleStore's view/viewSeq/lastSeq are driven directly via setState to stand in for
// sessionWiring's own coalesced refetch having already landed (that refetch is exercised in
// sessionWiring.test.ts; this file only exercises what wireLive does once it has).

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GameSession, type Command, type PlayerView } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { wireLive } from './liveWiring'
import { projectView } from './projection/projectView'
import { sampleCatalog, sampleWireView } from './projection/__fixtures__/sampleWireView'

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
  useLiveStore.setState({ wireView: null, index: null, legal: null, legalSeq: 0 })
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
