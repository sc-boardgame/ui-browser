// SessionEngineClient against a fake GameSession (the ui-console/src/core/session/session.test.ts
// fake-client/streamFactory pattern, same as sessionWiring.test.ts / sessionActions.test.ts reuse
// it) — no network, a real `GameSession` wired against fakes.

import { beforeEach, describe, expect, it } from 'vitest'
import { GameSession } from 'sc-console/core'
import { SessionEngineClient } from './SessionEngineClient'
import { useLiveStore } from './liveStore'
import { projectCatalog } from './projection/projectCatalog'
import { projectView } from './projection/projectView'
import { sampleCatalog, sampleWireView } from './projection/__fixtures__/sampleWireView'

function makeSession(): GameSession {
  let seq = 0
  const rawCatalog = sampleCatalog().raw
  const client = {
    getStatus: () =>
      Promise.resolve({ round: 2, phase: 'EXECUTION' as const, currentPlayer: 'raynor' }),
    getMeta: () =>
      Promise.resolve({
        gameId: 'g',
        players: ['raynor', 'kerrigan'],
        ruleset: { broodWar: false, variants: [] },
      }),
    getCatalog: () => Promise.resolve(rawCatalog),
    getView: () => Promise.resolve({ seq: ++seq, view: sampleWireView() }),
    getLegalCommands: () => Promise.resolve([]),
    postCommand: () => Promise.resolve([]),
    getChat: () => Promise.resolve([]),
    postChat: () => Promise.reject(new Error('not needed')),
    voteOnSeat: () => Promise.resolve(),
    answerForfeit: async () => {},
    imBack: () => Promise.resolve(),
    withSeatToken: () => client,
  }
  return new GameSession({
    baseUrl: 'http://fake',
    client,
    streamFactory: () => ({
      start: () => {},
      stop: () => {},
      state: 'live' as const,
      lastSeq: undefined,
    }),
  })
}

beforeEach(() => {
  useLiveStore.setState({ wireView: null, index: null, legal: null, legalSeq: 0, legalSeat: null })
})

describe('SessionEngineClient.getCatalog', () => {
  it('projects the session catalog through projectCatalog', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    const catalog = await client.getCatalog()

    expect(catalog).toEqual(projectCatalog(sampleCatalog(), false))
  })
})

describe('SessionEngineClient.getView', () => {
  it('projects the active seat view through projectView', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    const view = await client.getView()

    const { view: expected } = projectView(sampleWireView(), sampleCatalog())
    expect(view).toEqual(expected)
  })

  it('feeds liveStore.setProjection with the raw wire view and the projection index', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    await client.getView()

    const s = useLiveStore.getState()
    expect(s.wireView).not.toBeNull()
    expect(s.wireView?.player).toBe('raynor')
    expect(s.index).not.toBeNull()
    expect(s.index?.planetIdMap).toBeDefined()
  })

  it('works even when getCatalog() has not been called first (races the catalog load)', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    // getView() alone (no prior getCatalog() call) must still resolve — it loads the catalog
    // itself via session.loadCatalog() rather than assuming session.catalog is already cached.
    const view = await client.getView()
    expect(view.localPlayerId).toBe('raynor')
  })
})

describe('SessionEngineClient — vestigial members', () => {
  it('subscribeEvents returns a no-op unsubscribe and never invokes the callback', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    let called = false
    const unsubscribe = client.subscribeEvents(() => {
      called = true
    })
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
    expect(called).toBe(false)
  })

  it('getLegalCommands resolves to an empty array', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    await expect(client.getLegalCommands()).resolves.toEqual([])
  })

  it('sendCommand resolves without doing anything', async () => {
    const session = makeSession()
    await session.addSeat('t1')
    const client = new SessionEngineClient(session)

    await expect(client.sendCommand({ type: 'whatever' })).resolves.toBeUndefined()
  })
})
