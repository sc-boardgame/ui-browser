// baseUrl → request-URL contract (integration, no browser).
//
// This pins the exact invariant the whole same-origin transport design rests on (doc 01 §1.3): a
// BLANK baseUrl must produce RELATIVE `/api/...` request URLs (so the dev/prod proxy same-origins
// them), and an absolute baseUrl must prefix every request with that origin. It constructs the REAL
// `GameSession` from `sc-console/core` with a CAPTURING `fetchImpl` (a fake that records the URL it
// was called with and returns a canned `Response`) — no network, no browser — and asserts the URL
// the transport actually hits. A regression where blank stopped being relative (e.g. defaulting to
// an absolute origin) would fail here, exactly the class of bug the user hit.

import { BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import {
  API_VERSION,
  GameSession,
  type PlayerView,
  type StreamFactoryOptions,
  type ServerClientLike,
} from 'sc-console/core'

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

/** A `fetch` stand-in that records every request URL and answers `/api/view` with a canned view. */
function capturingFetch(calls: string[]): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input)
    calls.push(url)
    const body = JSON.stringify({ apiVersion: API_VERSION, seq: 1, view: makeView('p1') })
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}

/** A no-op stream so `bootstrap()` doesn't open a real SSE connection through the capturing fetch. */
const noStream = (_client: ServerClientLike, _opts: StreamFactoryOptions) => ({
  start: () => {},
  stop: () => {},
  state: 'live' as const,
  lastSeq: undefined,
})

describe('baseUrl → request-URL contract', () => {
  it("baseUrl='' issues RELATIVE /api/... requests (same-origin)", async () => {
    const calls: string[] = []
    const session = new GameSession({
      baseUrl: '',
      fetchImpl: capturingFetch(calls),
      streamFactory: noStream,
    })

    await session.addSeat('tok')

    expect(calls.length).toBeGreaterThan(0)
    expect(calls).toContain('/api/view')
    for (const url of calls) {
      expect(url.startsWith('/api/'), `expected relative, got ${url}`).toBe(true)
      expect(/^https?:\/\//.test(url), `expected NOT absolute, got ${url}`).toBe(false)
    }
  })

  it("baseUrl='http://host:7070' prefixes every request with that origin", async () => {
    const calls: string[] = []
    const session = new GameSession({
      baseUrl: 'http://host:7070',
      fetchImpl: capturingFetch(calls),
      streamFactory: noStream,
    })

    await session.addSeat('tok')

    expect(calls.length).toBeGreaterThan(0)
    expect(calls).toContain('http://host:7070/api/view')
    for (const url of calls) {
      expect(url.startsWith('http://host:7070/api/'), `expected absolute, got ${url}`).toBe(true)
    }
  })
})
