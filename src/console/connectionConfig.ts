// Browser connection config for the Phase-2 console panel — the localStorage-backed dev stand-in
// for ui-console's Node flags/env/`sc-console.json`. Typed load/save of `{ baseUrl, seats,
// adminToken?, activeSeat?, hotseat?, open?, mapLive? }` under one key — this is the FULL
// persisted shape that survives a reload; `restoreConnection` (sessionActions.ts) is what
// replays it back onto a freshly-built `GameSession`/store on mount.

import type { LoggedEvent } from 'sc-console/core'

/** Minimal structural subset of the Web Storage API — `localStorage` satisfies it, and tests
 *  can pass an in-memory stand-in without a DOM. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** One seat the browser holds a bearer token for. `player` is filled in after the server's
 *  `addSeat`/view resolves which player the token belongs to (unknown until then). */
export interface ConsoleSeat {
  player?: string
  token: string
}

/** The engine's name for who watches without a seat. Its token opens no seat. */
export const SPECTATOR = 'spectator'

export interface ConsoleConnection {
  /**
   * The game server's API origin. **Cross-origin is now the PRIMARY architecture**, not an
   * escape hatch.
   * - **The topology changed.**
   * - **The upstream work landed.**
   */
  baseUrl: string
  seats: ConsoleSeat[]
  adminToken?: string
  /** Where the manager lists the names of this game's players. Not a secret. */
  namesUrl?: string
  /** The last active seat's player name — restored on mount via `restoreConnection`
   *  (sessionActions.ts) once its seat token has been re-added. Not a secret. */
  activeSeat?: string
  /** Whether the seat follows the turn. Absent means yes; only the player's own choice for this
   *  game is stored. Not a secret. */
  hotseat?: boolean
  /** Whether the floating panel was open, restored verbatim on mount. Not a secret. */
  open?: boolean
  /**
   * The "Map: live/mock" toggle, restored verbatim on mount. Not a secret. Tolerant/optional
   * here, same as `hotseat`/`open`: `consoleStore`'s own initial state supplies the actual
   * default (`true`) — this field being absent from storage means "never explicitly toggled",
   * not "false".
   */
  mapLive?: boolean
}

/** The single localStorage key everything is stored under. */
export const CONSOLE_CONNECTION_KEY = 'sc-console:connection'

/** Same-origin, no seats — the shape a fresh browser starts from. */
export function defaultConnection(): ConsoleConnection {
  return { baseUrl: '', seats: [] }
}

/** `globalThis.localStorage` if present (browser), else null (SSR/Node/tests without a store). */
function ambientStore(): KeyValueStore | null {
  return typeof globalThis !== 'undefined' &&
    (globalThis as { localStorage?: KeyValueStore }).localStorage
    ? (globalThis as { localStorage: KeyValueStore }).localStorage
    : null
}

/** Coerce arbitrary parsed JSON into a valid ConsoleConnection, tolerating missing/garbage keys
 *  (forward/back-compat + hand-edited storage): unknown fields dropped, wrong types defaulted. */
function coerce(raw: unknown): ConsoleConnection {
  const base = defaultConnection()
  if (typeof raw !== 'object' || raw === null) return base
  const obj = raw as Record<string, unknown>

  if (typeof obj.baseUrl === 'string') base.baseUrl = obj.baseUrl
  if (typeof obj.adminToken === 'string' && obj.adminToken.length > 0) {
    base.adminToken = obj.adminToken
  }
  if (typeof obj.namesUrl === 'string') base.namesUrl = obj.namesUrl
  if (typeof obj.activeSeat === 'string' && obj.activeSeat.length > 0) {
    base.activeSeat = obj.activeSeat
  }
  if (typeof obj.hotseat === 'boolean') base.hotseat = obj.hotseat
  if (typeof obj.open === 'boolean') base.open = obj.open
  if (typeof obj.mapLive === 'boolean') base.mapLive = obj.mapLive
  if (Array.isArray(obj.seats)) {
    base.seats = obj.seats
      .filter(
        (s): s is Record<string, unknown> =>
          typeof s === 'object' &&
          s !== null &&
          typeof (s as { token?: unknown }).token === 'string',
      )
      .map((s) => {
        const seat: ConsoleSeat = { token: s.token as string }
        if (typeof s.player === 'string') seat.player = s.player
        return seat
      })
  }
  return base
}

/** Load the connection config, always returning a valid object (defaults on any absence/error). */
export function loadConnection(store: KeyValueStore | null = ambientStore()): ConsoleConnection {
  if (!store) return defaultConnection()
  let text: string | null = null
  try {
    text = store.getItem(CONSOLE_CONNECTION_KEY)
  } catch {
    return defaultConnection() // storage access can throw (private mode, disabled) — tolerate.
  }
  if (text === null) return defaultConnection()
  try {
    return coerce(JSON.parse(text))
  } catch {
    return defaultConnection() // corrupt JSON — start clean rather than crash the panel.
  }
}

/** Persist the connection config. No-op (returns false) when no store is available. */
export function saveConnection(
  conn: ConsoleConnection,
  store: KeyValueStore | null = ambientStore(),
): boolean {
  if (!store) return false
  try {
    store.setItem(CONSOLE_CONNECTION_KEY, JSON.stringify(coerce(conn)))
    return true
  } catch {
    return false // quota/security errors are non-fatal for a dev convenience store.
  }
}

/** Remove all stored connection config. */
export function clearConnection(store: KeyValueStore | null = ambientStore()): void {
  if (!store) return
  try {
    store.removeItem(CONSOLE_CONNECTION_KEY)
  } catch {
    // nothing to do — best effort.
  }
}

/** A safe-to-log projection: seat tokens and the admin token are masked so a connection object
 *  can be dropped into a log/devtools without leaking secrets. Use this instead of logging the
 *  raw config anywhere. */
export function redactConnection(conn: ConsoleConnection): {
  baseUrl: string
  seats: { player?: string; token: string }[]
  adminToken?: string
  namesUrl?: string
  activeSeat?: string
  hotseat?: boolean
  open?: boolean
  mapLive?: boolean
} {
  const out: ReturnType<typeof redactConnection> = {
    baseUrl: conn.baseUrl,
    seats: conn.seats.map((s) =>
      s.player ? { player: s.player, token: mask(s.token) } : { token: mask(s.token) },
    ),
  }
  if (conn.adminToken !== undefined) out.adminToken = mask(conn.adminToken)
  // Not secrets — passed through verbatim so a redacted dump stays a complete, safe-to-log
  // projection of the connection.
  if (conn.namesUrl !== undefined) out.namesUrl = conn.namesUrl
  if (conn.activeSeat !== undefined) out.activeSeat = conn.activeSeat
  if (conn.hotseat !== undefined) out.hotseat = conn.hotseat
  if (conn.open !== undefined) out.open = conn.open
  if (conn.mapLive !== undefined) out.mapLive = conn.mapLive
  return out
}

function mask(secret: string): string {
  if (secret.length === 0) return ''
  const tail = secret.slice(-4)
  return `***${tail}`
}

// Event feed tail persistence (reload-survival fix for the console's Log tab).
//
// Deliberately ONE slot, not one-per-baseUrl: `consoleStore` holds exactly one live connection
// at a time (same as `ConsoleConnection.baseUrl` itself), so there is only ever one tail worth
// keeping warm.

/** The localStorage key the event feed tail is persisted under. */
export const CONSOLE_EVENT_TAIL_KEY = 'sc-console:eventTail'

/**
 * The persisted shape of the event feed tail: which connection it belongs to (the bleed guard),
 * which GAME it belongs to (the second half of that guard — see `gameId`), the newest seq seen
 * (mirrors `consoleStore`'s `lastSeq`, so the dedup/monotonic invariant in `appendEvent`
 * survives a reload even though the tail itself is capped and may have dropped the event that
 * seq belonged to), and the capped tail itself.
 */
export interface PersistedEventTail {
  baseUrl: string
  /**
   * The `GET /api/meta` `gameId` this tail was recorded under, or `undefined` for a blob written
   * before this field existed.
   *
   * `baseUrl` alone was never a sufficient guard: **one server serves many games over its life**
   * (every `POST /admin/bootstrap` or restart provisions a fresh one), and each game's event
   * journal starts again at seq 1.
   */
  gameId?: string
  lastSeq: number | undefined
  eventTail: LoggedEvent[]
}

/** Coerce arbitrary parsed JSON into a `PersistedEventTail`, or `null` if it isn't one — same
 *  tolerant-of-garbage discipline as `coerce()` above, but returning `null` (rather than a
 *  default value) since "nothing usable was stored" and "an empty tail was stored" both simply
 *  mean "load nothing", left to the caller. */
function coerceEventTail(raw: unknown): PersistedEventTail | null {
  if (typeof raw !== 'object' || raw === null) return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.baseUrl !== 'string') return null
  if (!Array.isArray(obj.eventTail)) return null
  const eventTail = obj.eventTail.filter(
    (e): e is LoggedEvent =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as { seq?: unknown }).seq === 'number' &&
      typeof (e as { receivedAt?: unknown }).receivedAt === 'number' &&
      typeof (e as { event?: unknown }).event === 'object',
  )
  const lastSeq = typeof obj.lastSeq === 'number' ? obj.lastSeq : undefined
  const out: PersistedEventTail = { baseUrl: obj.baseUrl, lastSeq, eventTail }
  // Absent (a pre-fix blob) or garbage → left `undefined`, which `reconcileFeedGame` treats as
  // "cannot be proven to be this game's" rather than as a match.
  if (typeof obj.gameId === 'string' && obj.gameId.length > 0) out.gameId = obj.gameId
  return out
}

/**
 * Load the persisted event tail for `baseUrl`, or `null` when there is nothing USABLE for it —
 * nothing stored, no ambient store, corrupt JSON, or (the bleed guard) a tail stored under a
 * DIFFERENT `baseUrl`. Callers rehydrating `eventTail`/`lastSeq` should treat `null` exactly like
 * a fresh connection: start empty, same as `resetSeatProjection` would leave it.
 */
export function loadEventTail(
  baseUrl: string,
  store: KeyValueStore | null = ambientStore(),
): PersistedEventTail | null {
  if (!store) return null
  let text: string | null = null
  try {
    text = store.getItem(CONSOLE_EVENT_TAIL_KEY)
  } catch {
    return null // storage access can throw (private mode, disabled) — tolerate.
  }
  if (text === null) return null
  let parsed: PersistedEventTail | null
  try {
    parsed = coerceEventTail(JSON.parse(text))
  } catch {
    return null // corrupt JSON — start clean rather than crash the panel.
  }
  if (!parsed || parsed.baseUrl !== baseUrl) return null // belongs to a different connection.
  return parsed
}

/** Persist the event tail for `baseUrl`, overwriting whatever was stored before (including a
 *  different `baseUrl`'s tail — the write-through half of the reload-survival fix, called from
 *  `appendEvent`). Best-effort: a no-op (returns `false`) with no ambient store or on a storage
 *  error (quota, private mode) — the event feed still works in-memory either way. */
export function saveEventTail(
  tail: PersistedEventTail,
  store: KeyValueStore | null = ambientStore(),
): boolean {
  if (!store) return false
  try {
    store.setItem(CONSOLE_EVENT_TAIL_KEY, JSON.stringify(tail))
    return true
  } catch {
    return false
  }
}

/** Remove the persisted event tail entirely. Called on a genuine `connect()` to a (possibly new)
 *  base URL, so a stale tail is never left around to be misread later — including by a future
 *  reconnect back to the SAME `baseUrl`, which must still start the feed fresh. */
export function clearEventTail(store: KeyValueStore | null = ambientStore()): void {
  if (!store) return
  try {
    store.removeItem(CONSOLE_EVENT_TAIL_KEY)
  } catch {
    // nothing to do — best effort.
  }
}
