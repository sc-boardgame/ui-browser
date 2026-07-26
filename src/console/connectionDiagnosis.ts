/**
 * connectionDiagnosis — turns a raw connect/add-seat failure into a PRECISE, ACTIONABLE notice.
 *
 * Core's `ServerUnreachableError` message is the near-useless "cannot reach <url> — is the server
 * running?". This module replaces it with a diagnosis that depends on what the user configured:
 *   - an absolute, cross-origin baseUrl → the request never reached the server, or reached it and
 *     was blocked by CORS (the browser gives JavaScript no way to tell those apart);
 *   - a blank (or same-origin) baseUrl whose relative `/api` still fails → the origin serving the
 *     page has no `/api` proxy (a stale dev server started before the proxy was added, `vite
 *     preview` without `preview.proxy`, or a local dev setup missing its reverse proxy).
 *
 * **The cross-origin message used to say "leave the base URL blank to use the same-origin proxy".
 * It no longer does, and must not go back to saying it.** Cross-origin is the primary
 * architecture now (connectionConfig.ts's `baseUrl`, deploy/README.md): one shared `ui-browser`
 * talks to a per-game Route, and the game server implements CORS (contracts.md §2.3). Blanking
 * the base URL on the deployed SPA points the console at an origin that serves no `/api` at all —
 * so the old advice would turn "this game's allow-list is wrong" into "the console is completely
 * broken", which is a strictly worse place to debug from. The most common real cause on a
 * cluster-hosted game is now an `SCBG_CORS_ALLOWED_ORIGINS` that does not list THIS page's origin,
 * so the message names the page origin the game has to allow.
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

function crossOriginMessage(origin: string, here: string | undefined): string {
  const allow = here === undefined ? 'this page’s origin' : here
  return (
    `Cross-origin request to ${origin} failed: either the game server is not reachable, or it ` +
    `refused this origin. The browser deliberately hides which. Most likely its CORS allow-list ` +
    `(SCBG_CORS_ALLOWED_ORIGINS / the chart's cors.allowedOrigins) does not include ${allow} — ` +
    `check the browser console for the CORS error, and check the game is up.`
  )
}

function sameOriginMessage(): string {
  return (
    `Same-origin /api is not reachable. This origin serves the SPA only — set the base URL to the ` +
    `game server's own origin (or join through the game browser, which fills it in for you). ` +
    `Running locally, 'npm run dev' proxies /api to the server it was configured with; a stale ` +
    `dev server started before that proxy existed, or 'vite preview', will not have it.`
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

  return crossOriginMessage(origin ?? trimmed, here)
}
