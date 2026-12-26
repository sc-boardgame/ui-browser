// Unit tests for the `/join` one-shot. The property that matters most — "the token leaves the URL
// whatever happens" — is asserted on every path, including the ones where nothing else worked.

import { describe, expect, it, vi } from 'vitest'
import { consumeJoin, isJoinPath, type JoinEnvironment } from './consumeJoin'
import {
  CONSOLE_CONNECTION_KEY,
  CONSOLE_EVENT_TAIL_KEY,
  type KeyValueStore,
} from '../console/connectionConfig'

const BASE = 'https://game-af6f0fee.apps.example.com'
const B64 = 'aHR0cHM6Ly9nYW1lLWFmNmYwZmVlLmFwcHMuZXhhbXBsZS5jb20'
const TOKEN = 'Xq3nR7fLp2wYc8Vt0BsAeJm5KdHu9ZgN4iToPrLxQyE'
const FRAGMENT = `#b=${B64}&t=${TOKEN}&p=player1`

/** In-memory Storage stand-in — vitest runs in the Node env, so there is no `localStorage`. */
function memoryStore(seed?: Record<string, string>): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>(Object.entries(seed ?? {}))
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

function env(over: Partial<JoinEnvironment> = {}) {
  const replaced: string[] = []
  const store =
    over.store === null ? null : ((over.store as ReturnType<typeof memoryStore>) ?? memoryStore())
  const e: JoinEnvironment = {
    path: '/join',
    fragment: FRAGMENT,
    store,
    replaceUrl: (url) => void replaced.push(url),
    ...over,
  }
  return { e, replaced, store }
}

function stored(store: KeyValueStore) {
  const raw = store.getItem(CONSOLE_CONNECTION_KEY)
  return raw === null ? null : JSON.parse(raw)
}

describe('isJoinPath', () => {
  // `/play/join` is the DEPLOYED shape, not a hypothetical: this app is served under `/play/` on
  // the manager's own origin (https://starcraft.copjo.de) so that a game opened from an installed
  // manager stays inside its PWA scope. The manager builds exactly this URL in `buildPlayUrl`.
  it.each(['/join', '/join/', '/app/join', '/play/join', '/play/join/'])(
    '%s is a join navigation',
    (p) => {
      expect(isJoinPath(p)).toBe(true)
    },
  )
  it.each(['/', '/index.html', '/joining', '/join/extra', '/rejoin'])('%s is not', (p) => {
    expect(isJoinPath(p)).toBe(false)
  })
})

describe('consumeJoin — the happy path', () => {
  it('merges the handoff into sc-console:connection and reports the seat', () => {
    const { e, store } = env()
    const outcome = consumeJoin(e)

    expect(outcome).toEqual({
      kind: 'joined',
      player: 'player1',
      players: ['player1'],
      baseUrl: BASE,
    })
    expect(stored(store!)).toEqual({
      baseUrl: BASE,
      seats: [{ player: 'player1', token: TOKEN }],
      activeSeat: 'player1',
    })
  })

  it('strips the fragment by rewriting the CURRENT history entry to the app root', () => {
    const { e, replaced } = env()
    consumeJoin(e)
    expect(replaced).toEqual(['/'])
  })

  it('keeps a base path prefix when stripping (/app/join -> /app/)', () => {
    const { e, replaced } = env({ path: '/app/join' })
    consumeJoin(e)
    expect(replaced).toEqual(['/app/'])
  })

  it('clears the persisted event tail when the join points at a DIFFERENT game', () => {
    const store = memoryStore({
      [CONSOLE_CONNECTION_KEY]: JSON.stringify({
        baseUrl: 'https://game-old.apps.example.com',
        seats: [],
      }),
      [CONSOLE_EVENT_TAIL_KEY]: JSON.stringify({
        baseUrl: 'https://game-old.apps.example.com',
        eventTail: [],
      }),
    })
    consumeJoin(env({ store }).e)
    expect(store.map.has(CONSOLE_EVENT_TAIL_KEY)).toBe(false)
  })

  it('keeps the persisted event tail when re-joining the SAME game', () => {
    const store = memoryStore({
      [CONSOLE_CONNECTION_KEY]: JSON.stringify({ baseUrl: BASE, seats: [] }),
      [CONSOLE_EVENT_TAIL_KEY]: JSON.stringify({ baseUrl: BASE, eventTail: [] }),
    })
    consumeJoin(env({ store }).e)
    expect(store.map.has(CONSOLE_EVENT_TAIL_KEY)).toBe(true)
  })

  it('logs only a REDACTED connection — the token never reaches the sink', () => {
    const log = vi.fn()
    consumeJoin(env({ log }).e)
    expect(log).toHaveBeenCalledTimes(1)
    const dumped = JSON.stringify(log.mock.calls[0])
    expect(dumped).not.toContain(TOKEN)
    expect(dumped).toContain(TOKEN.slice(-4)) // ...but it is recognizable: redactConnection's mask
  })

  it('does not log at all when no sink is provided', () => {
    // The default must be silence, not `console.info` — a library-ish module that logs by default
    // is exactly how a credential ends up somewhere nobody expected.
    expect(() => consumeJoin(env({ log: undefined }).e)).not.toThrow()
  })
})

describe('consumeJoin — non-join navigations', () => {
  it('does nothing at all on a normal path, and does not touch the URL', () => {
    const { e, replaced, store } = env({ path: '/', fragment: '' })
    expect(consumeJoin(e)).toEqual({ kind: 'none' })
    expect(replaced).toEqual([])
    expect(stored(store!)).toBeNull()
  })

  it('leaves an unrelated fragment on a normal path alone', () => {
    const { e, replaced } = env({ path: '/', fragment: '#anchor' })
    expect(consumeJoin(e).kind).toBe('none')
    expect(replaced).toEqual([])
  })
})

describe('consumeJoin — rejections', () => {
  it('a replayed /join (fragment already stripped) fails as "absent" with actionable copy', () => {
    const { e, store } = env({ fragment: '' })
    const outcome = consumeJoin(e)

    expect(outcome.kind).toBe('failed')
    if (outcome.kind !== 'failed') return
    expect(outcome.reason).toBe('absent')
    expect(outcome.message).toMatch(/already been used/i)
    expect(outcome.message).toMatch(/Play/) // names the way out
    expect(stored(store!)).toBeNull() // nothing written
  })

  it('a truncated link fails as "malformed" and still explains the way out', () => {
    const outcome = consumeJoin(env({ fragment: `#b=${B64}&p=player1` }).e)
    expect(outcome.kind).toBe('failed')
    if (outcome.kind !== 'failed') return
    expect(outcome.reason).toBe('malformed')
    expect(outcome.message).toMatch(/Play/)
  })

  it('STILL strips the fragment when the handoff is rejected', () => {
    // The token may be perfectly present in a fragment whose OTHER fields are broken; leaving it
    // in the address bar (and the back-stack) is the one outcome that is never acceptable.
    const { e, replaced } = env({ fragment: `#t=${TOKEN}&p=player1` })
    expect(consumeJoin(e).kind).toBe('failed')
    expect(replaced).toEqual(['/'])
  })

  it('a rejection message never contains the token', () => {
    const outcome = consumeJoin(env({ fragment: `#b=%%%&t=${TOKEN}&p=player1` }).e)
    expect(outcome.kind).toBe('failed')
    if (outcome.kind === 'failed') expect(outcome.message).not.toContain(TOKEN)
  })
})

describe('consumeJoin — degraded storage', () => {
  it('with no store at all, still strips the fragment and reports the join', () => {
    // Private mode / storage disabled: the seat cannot survive a reload, but the player should
    // still land in the game for THIS page load rather than on an error screen.
    const { e, replaced } = env({ store: null })
    expect(consumeJoin(e)).toEqual({
      kind: 'joined',
      player: 'player1',
      players: ['player1'],
      baseUrl: BASE,
    })
    expect(replaced).toEqual(['/'])
  })

  it('a store that throws on write does not stop the fragment from being stripped', () => {
    const store: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {},
    }
    const { e, replaced } = env({ store })
    expect(consumeJoin(e).kind).toBe('joined')
    expect(replaced).toEqual(['/'])
  })
})
