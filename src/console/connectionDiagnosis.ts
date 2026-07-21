/**
 * connectionDiagnosis — turns a raw connect/add-seat failure into a PRECISE, ACTIONABLE notice.
 *
 * The console's transport architecture is same-origin by design (doc 01 §1.3): the browser issues
 * RELATIVE `/api/...` requests (`baseUrl = ''`) and a proxy — Vite in dev, a reverse proxy in prod
 * — same-origins the API. The game server sends NO CORS headers, so pointing the browser at a
 * different origin (an absolute `baseUrl`) is refused by the browser itself: `fetch` rejects with a
 * `TypeError` ("Failed to fetch" / CORS), which core wraps as `ServerUnreachableError`.
 *
 * Core's `ServerUnreachableError` message is the near-useless "cannot reach <url> — is the server
 * running?". This module replaces it with a diagnosis that depends on what the user configured:
 *   - an absolute, cross-origin baseUrl → the browser blocked a cross-origin call (no CORS);
 *     leave the field BLANK to use the same-origin proxy.
 *   - a blank (or same-origin) baseUrl whose relative `/api` still fails → the origin serving the
 *     page has no `/api` proxy (a stale dev server started before the proxy was added, `vite
 *     preview` without `preview.proxy`, or a prod deploy missing its reverse proxy).
 *
 * Pure and unit-tested. Uses `URL`/`location` where available and stays robust when `location` is
 * absent (Node tests), so `ConnectBar`/`sessionActions` just render its output.
 */
import { ServerUnreachableError } from 'sc-console/core'

/**
 * Is `err` a network/unreachable failure (as opposed to an HTTP status error like 401/404, which
 * proves the server WAS reached)? Covers core's `ServerUnreachableError`, the browser's
 * `TypeError: Failed to fetch` (network/CORS), and Node/undici's `TypeError: fetch failed`.
 */
export function isConnectionError(err: unknown): boolean {
  if (err instanceof ServerUnreachableError) return true
  if (err instanceof TypeError && /fetch/i.test(err.message)) return true
  if (err instanceof Error && /failed to fetch|fetch failed|networkerror|load failed/i.test(err.message)) {
    return true
  }
  return false
}

/** The page's own origin, or `undefined` when there is no `location` (Node tests / SSR). */
function currentOrigin(): string | undefined {
  try {
    const loc = (globalThis as { location?: { origin?: string } }).location
    return typeof loc?.origin === 'string' && loc.origin !== 'null' ? loc.origin : undefined
  } catch {
    return undefined
  }
}

/** The origin of an absolute http(s) URL, or `null` if `value` isn't a clean absolute http(s) URL. */
function absoluteHttpOrigin(value: string): string | null {
  try {
    const u = new URL(value)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin
    return null
  } catch {
    return null
  }
}

function crossOriginMessage(origin: string): string {
  return (
    `Cross-origin request to ${origin} was blocked by the browser — the game server sends no CORS ` +
    `headers. Leave the base URL BLANK to use the built-in same-origin proxy (recommended), or ` +
    `enable server-side CORS (Access-Control-Allow-Origin).`
  )
}

function sameOriginMessage(): string {
  return (
    `Same-origin /api is not reachable. In dev, the server may be running WITHOUT the API proxy — ` +
    `restart it with 'npm run dev' and open the URL it prints (a stale dev server started before ` +
    `the proxy was added, or 'vite preview', won't have it). In production, a reverse proxy must ` +
    `front /api (see deploy/).`
  )
}

/**
 * Map a connect/add-seat failure to an actionable notice line.
 *
 * @param baseUrl the configured base URL (`''` = same-origin proxy). Non-network errors are passed
 *   through unchanged (so a 401/version-mismatch keeps its own precise message).
 */
export function diagnoseConnectionError(baseUrl: string, err: unknown): string {
  if (!isConnectionError(err)) {
    return err instanceof Error ? err.message : String(err)
  }
  const trimmed = baseUrl.trim()
  if (trimmed === '') return sameOriginMessage()

  const origin = absoluteHttpOrigin(trimmed)
  const here = currentOrigin()
  // An absolute URL that resolves to THIS page's origin is effectively same-origin: relative /api
  // would fail the same way, so the proxy — not CORS — is the problem.
  if (origin !== null && here !== undefined && origin === here) return sameOriginMessage()

  return crossOriginMessage(origin ?? trimmed)
}
