// Browser connection config for the Phase-2 console panel — the localStorage-backed dev
// stand-in for ui-console's Node flags/env/`sc-console.json` (doc 01 §1.5). Typed load/save of
// `{ baseUrl, seats, adminToken?, activeSeat?, hotseat?, open?, mapLive? }` under one key — this
// is the FULL persisted shape that survives a reload; `restoreConnection` (sessionActions.ts) is what
// replays it back onto a freshly-built `GameSession`/store on mount. The connect/seat UI over this
// lives in Stream C; this module is only the pure load/save/redact helpers (unit-tested).
//
// Tokens are secrets: nothing here logs them, and `redactConnection` produces a safe-to-log
// shape. localStorage is the pragmatic DEV store — production token issuance is an open upstream
// dependency (the server has no login endpoint today; doc 01 §1.3, "Production identity").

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

export interface ConsoleConnection {
  // TODO(phase-prod): baseUrl defaults to '' = SAME-ORIGIN via a proxy (Vite in dev, a reverse
  // proxy/gateway in prod — see vite.config.ts and deploy/). This is the PERMANENT transport
  // architecture. Pointing the browser at a genuinely different API origin is the documented
  // escape hatch and requires adding CORS to the server (OPTIONS preflight; Access-Control-Allow
  // -Origin/-Headers incl. Authorization + Last-Event-ID) — upstream server work, not preferred.
  // See docs/agents/tasks/hookup1-plan/hookup1-phase2/01-core-consumption-and-transport.md §1.3.
  baseUrl: string
  seats: ConsoleSeat[]
  adminToken?: string
  /** The last active seat's player name — restored on mount via `restoreConnection`
   *  (sessionActions.ts) once its seat token has been re-added. Not a secret. */
  activeSeat?: string
  /** Hotseat auto-switch, restored verbatim on mount. Not a secret. */
  hotseat?: boolean
  /** Whether the floating panel was open, restored verbatim on mount. Not a secret. */
  open?: boolean
  /**
   * The "Map: live/mock" toggle (hookup Phase 3, doc 02 §2.2), restored verbatim on mount. Not a
   * secret. Tolerant/optional here, same as `hotseat`/`open`: `consoleStore`'s own initial state
   * supplies the actual default (`true`) — this field being absent from storage means "never
   * explicitly toggled", not "false".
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
          typeof s === 'object' && s !== null && typeof (s as { token?: unknown }).token === 'string',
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
  activeSeat?: string
  hotseat?: boolean
  open?: boolean
  mapLive?: boolean
} {
  const out: ReturnType<typeof redactConnection> = {
    baseUrl: conn.baseUrl,
    seats: conn.seats.map((s) => (s.player ? { player: s.player, token: mask(s.token) } : { token: mask(s.token) })),
  }
  if (conn.adminToken !== undefined) out.adminToken = mask(conn.adminToken)
  // Not secrets — passed through verbatim so a redacted dump stays a complete, safe-to-log
  // projection of the connection.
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
