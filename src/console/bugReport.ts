/**
 * bugReport — the Bugreport tab's HTTP layer + pure form logic (console-tabs task, Contract 2).
 *
 * The server owns the GitHub call and holds the PAT (a Personal Access Token) needed to file the
 * issue — this file (and everything downstream of it: `BugReportPanel.tsx`) must NEVER read, send,
 * or store any such token. It only ever sends what a bug report legitimately needs: the reporter's
 * freetext, harmless client context the server can't infer on its own, and the (already
 * seat-redacted) event-feed lines the reporter actually saw. `security.test.ts` and this module's
 * own `bugReport.test.ts` both assert no secret-shaped field/header is ever constructed or sent.
 *
 * Deliberately NOT layered onto `sc-console`'s `ServerClient`: the bug-report endpoints are not
 * part of that package's wire contract (no `sc-console/core` type exists for them, and shouldn't —
 * they're a `ui-browser`<->server-only concern). Instead this is a small standalone fetch wrapper
 * using the same `fetchImpl` injection convention `ServerClient`
 * (`ui-console/src/core/transport/http.ts`) uses for its own tests: production code takes the
 * ambient global `fetch`, tests inject a recording fake — no real network, no `sc-console`
 * involved, matching this repo's pure-logic testing convention (no jsdom/testing-library
 * dependency — see package.json).
 */
import { formatEvent } from 'sc-console/core'
import type { FmtCtx, LoggedEvent } from 'sc-console/core'
import { padSeq } from './browserAnsi'

/** Something sane, client-side — the server also caps (per the task's contract); this is a UX
 *  guard (and a hint printed near the textarea), not the authoritative limit. */
export const BUG_REPORT_TEXT_MAX = 4000

const CONFIG_PATH = '/api/bug-report/config'
const SUBMIT_PATH = '/api/bug-report'

/** Mirrors `ServerClient`'s own trailing-slash trim (`http.ts`: `opts.baseUrl.replace(/\/+$/, '')`)
 *  so a base URL saved with or without a trailing slash never produces a doubled `//api/...`. */
function trimBase(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '')
}

// -----------------------------------------------------------------------------------------------
// GET /api/bug-report/config
// -----------------------------------------------------------------------------------------------

export type BugReportConfigResult =
  /** The server has a token configured — the feature is usable. */
  | { status: 'enabled' }
  /** `{"enabled": false}` — the server was reached, and it says the feature isn't set up. */
  | { status: 'disabled' }
  /** The config check itself failed (network error, non-2xx, unparseable body) — NOT the same as
   *  `'disabled'`: the server may well be configured, this browser just couldn't confirm it. Fails
   *  CLOSED (the panel treats this the same as disabled for the submit button) but keeps the
   *  distinct message so the user isn't told "not configured" when the truth is "couldn't check". */
  | { status: 'unknown'; error: string }

export async function fetchBugReportConfig(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BugReportConfigResult> {
  let res: Response
  try {
    res = await fetchImpl(`${trimBase(baseUrl)}${CONFIG_PATH}`)
  } catch (err) {
    return { status: 'unknown', error: err instanceof Error ? err.message : 'could not reach the server' }
  }
  if (!res.ok) return { status: 'unknown', error: `server returned ${res.status}` }
  let body: unknown
  try {
    body = await res.json()
  } catch {
    return { status: 'unknown', error: 'server returned an unreadable response' }
  }
  const enabled = (body as { enabled?: unknown } | null)?.enabled
  return enabled === true ? { status: 'enabled' } : { status: 'disabled' }
}

// -----------------------------------------------------------------------------------------------
// POST /api/bug-report
// -----------------------------------------------------------------------------------------------

/** Client context the server cannot know on its own (contracts.md's `client: {...}` bag) — every
 *  field here is harmless-to-share operational context, never a credential. `appVersion` is
 *  optional: `ui-browser` has no build-time version stamp wired up yet, so callers that have
 *  nothing to put there simply omit it rather than fabricate one. */
export interface BugReportClientContext {
  userAgent: string
  appVersion?: string
  seat: string | null
  screen: string
}

export interface BugReportRequestBody {
  text: string
  client: BugReportClientContext
  eventLog: string[]
}

/** Pure assembly of the POST body — split out from the fetch call so "does the client send the
 *  right shape" is testable without mocking a network response. */
export function buildBugReportBody(
  text: string,
  client: BugReportClientContext,
  eventLog: string[],
): BugReportRequestBody {
  return { text, client, eventLog }
}

/** Renders `consoleStore.eventTail` into the same lines `<EventFeed/>` shows the user (seq +
 *  `formatEvent`) — "the event log lines the user actually saw", per the task, because
 *  `formatEvent` is already seat-redaction-aware (same `fmtCtx = {viewer, catalog}` `EventFeed.tsx`
 *  builds). Exported so it's directly testable against a fixed `eventTail`/`fmtCtx` without
 *  rendering anything. */
export function buildEventLogLines(eventTail: readonly LoggedEvent[], fmtCtx: FmtCtx): string[] {
  return eventTail.map(({ seq, event }) => `${padSeq(seq)} ${formatEvent(event, fmtCtx)}`)
}

export type BugReportSubmitResult =
  | { ok: true; url: string; number: number }
  /** `unconfigured` is set only for a 503 — the panel needs to say "not configured" distinctly
   *  from a generic failure (per the task: "don't render it as a crash"). */
  | { ok: false; error: string; unconfigured?: boolean }

export async function submitBugReport(
  baseUrl: string,
  body: BugReportRequestBody,
  fetchImpl: typeof fetch = fetch,
): Promise<BugReportSubmitResult> {
  let res: Response
  try {
    res = await fetchImpl(`${trimBase(baseUrl)}${SUBMIT_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'could not reach the server' }
  }

  let parsed: unknown = null
  try {
    parsed = await res.json()
  } catch {
    parsed = null
  }

  if (res.status === 201) {
    const p = parsed as { url?: unknown; number?: unknown } | null
    if (typeof p?.url === 'string' && typeof p?.number === 'number') {
      return { ok: true, url: p.url, number: p.number }
    }
    return { ok: false, error: 'server accepted the report but returned an unexpected response' }
  }

  const p = parsed as { error?: unknown } | null
  const message = typeof p?.error === 'string' ? p.error : `server returned ${res.status}`
  return { ok: false, error: message, unconfigured: res.status === 503 }
}

// -----------------------------------------------------------------------------------------------
// Pure form-state transition — "success clears the field, failure preserves it" (mandatory per the
// task) as a testable pure function, not buried in a component effect.
// -----------------------------------------------------------------------------------------------

export interface BugReportFormResult {
  /** The textarea's next value — cleared on success, preserved verbatim on failure. */
  text: string
  phase: 'success' | 'error'
  successUrl?: string
  successNumber?: number
  errorMessage?: string
  /** Mirrors `BugReportSubmitResult.unconfigured` — lets the panel show the "not configured"
   *  message instead of a generic error even on a submit-time 503 (e.g. a config flip mid-session
   *  between the tab-open check and the actual submit). */
  unconfigured?: boolean
}

export function applySubmitResult(text: string, result: BugReportSubmitResult): BugReportFormResult {
  if (result.ok) {
    return { text: '', phase: 'success', successUrl: result.url, successNumber: result.number }
  }
  return { text, phase: 'error', errorMessage: result.error, unconfigured: result.unconfigured }
}
