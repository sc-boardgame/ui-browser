import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONSOLE_CONNECTION_KEY,
  clearConnection,
  defaultConnection,
  loadConnection,
  redactConnection,
  saveConnection,
  type ConsoleConnection,
  type KeyValueStore,
} from './connectionConfig'

/** In-memory Storage stand-in (vitest runs in the Node env — no DOM localStorage). */
function memoryStore(seed?: Record<string, string>): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>(Object.entries(seed ?? {}))
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

const SECRET = 'seat-token-ABCD1234-super-secret'
const ADMIN = 'admin-token-WXYZ9876-super-secret'

afterEach(() => vi.restoreAllMocks())

describe('connectionConfig defaults', () => {
  it('baseUrl defaults to "" (same-origin) with no seats', () => {
    expect(defaultConnection()).toEqual({ baseUrl: '', seats: [] })
  })

  it('loads defaults when nothing is stored', () => {
    expect(loadConnection(memoryStore())).toEqual({ baseUrl: '', seats: [] })
  })

  it('loads defaults when no store is available', () => {
    expect(loadConnection(null)).toEqual({ baseUrl: '', seats: [] })
    expect(saveConnection(defaultConnection(), null)).toBe(false)
  })
})

describe('connectionConfig round-trip', () => {
  it('saves and loads an identical config', () => {
    const store = memoryStore()
    const conn: ConsoleConnection = {
      baseUrl: 'http://localhost:7070',
      seats: [{ player: 'player1', token: SECRET }, { token: 'no-player-yet' }],
      adminToken: ADMIN,
    }
    expect(saveConnection(conn, store)).toBe(true)
    expect(loadConnection(store)).toEqual(conn)
    // Persisted under the one documented key.
    expect(store.map.has(CONSOLE_CONNECTION_KEY)).toBe(true)
  })

  it('clearConnection removes the stored value', () => {
    const store = memoryStore()
    saveConnection({ baseUrl: '', seats: [{ token: SECRET }] }, store)
    clearConnection(store)
    expect(loadConnection(store)).toEqual(defaultConnection())
  })
})

describe('connectionConfig missing-key / garbage tolerance', () => {
  it('tolerates corrupt JSON', () => {
    const store = memoryStore({ [CONSOLE_CONNECTION_KEY]: '{not valid json' })
    expect(loadConnection(store)).toEqual(defaultConnection())
  })

  it('fills baseUrl/seats when keys are missing', () => {
    const store = memoryStore({ [CONSOLE_CONNECTION_KEY]: JSON.stringify({ adminToken: ADMIN }) })
    expect(loadConnection(store)).toEqual({ baseUrl: '', seats: [], adminToken: ADMIN })
  })

  it('drops seats without a string token and unknown fields', () => {
    const store = memoryStore({
      [CONSOLE_CONNECTION_KEY]: JSON.stringify({
        baseUrl: 5, // wrong type -> defaulted
        seats: [{ token: SECRET }, { player: 'x' }, 'garbage', { token: 42 }],
        junk: 'ignored',
      }),
    })
    expect(loadConnection(store)).toEqual({ baseUrl: '', seats: [{ token: SECRET }] })
  })

  it('ignores an empty adminToken', () => {
    const store = memoryStore({ [CONSOLE_CONNECTION_KEY]: JSON.stringify({ adminToken: '' }) })
    expect(loadConnection(store).adminToken).toBeUndefined()
  })
})

describe('connectionConfig no token leakage', () => {
  const conn: ConsoleConnection = {
    baseUrl: '',
    seats: [{ player: 'player1', token: SECRET }],
    adminToken: ADMIN,
  }

  it('load/save/clear never write a raw token to console', () => {
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(() => {}),
      vi.spyOn(console, 'info').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'error').mockImplementation(() => {}),
      vi.spyOn(console, 'debug').mockImplementation(() => {}),
    ]
    const store = memoryStore()
    saveConnection(conn, store)
    loadConnection(store)
    clearConnection(store)
    const logged = spies.flatMap((s) => s.mock.calls.flat()).map(String).join('\n')
    expect(logged).not.toContain(SECRET)
    expect(logged).not.toContain(ADMIN)
  })

  it('redactConnection masks every token but keeps baseUrl/player', () => {
    const red = redactConnection(conn)
    const serialized = JSON.stringify(red)
    expect(serialized).not.toContain(SECRET)
    expect(serialized).not.toContain(ADMIN)
    expect(red.baseUrl).toBe('')
    expect(red.seats[0]!.player).toBe('player1')
    // Masked form keeps only a short tail for correlation.
    expect(red.seats[0]!.token).toBe('***cret')
    expect(red.adminToken).toBe('***cret')
  })
})
