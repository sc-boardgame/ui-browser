/**
 * connectSubmit — the pure decision behind ConnectBar's "add seat" button.
 *
 * The footgun this fixes: the base-URL field only committed on blur/Enter, so a URL the user typed
 * (or CLEARED to blank to opt back into the same-origin proxy) could fail to take effect for the
 * seat they then add — a stale, persisted `sc-console:connection` baseUrl would silently win, and
 * the seat request would go to the wrong origin. This planner makes the field's CURRENT value
 * authoritative: whenever it differs from the committed baseUrl, the seat submit first re-commits
 * it (via `connect`), so the typed/blank URL always governs the request that follows.
 *
 * Pure so it's unit-testable with no DOM (the ui-browser convention). ConnectBar just executes the
 * returned plan.
 *
 * `planSeatLinkSubmit` (below) is the analogous planner for the OTHER shape the seat-token box now
 * accepts — a manager join link/fragment (`seatInputParse.ts` classifies the raw paste into one or
 * the other). A link carries its OWN `baseUrl`, decoded and validated by
 * `../join/joinHandoff.ts#parseJoinFragment`, so it doesn't need the URL field's current value at
 * all — it needs only the currently-committed `baseUrl` to decide whether a `connect` must run
 * first, exactly as `planSeatSubmit` decides for a typed field value.
 */

import { withoutTrailingSlashes } from '../platform/url'

export interface SeatSubmitPlan {
  /** Whether there's a valid (non-empty) token to add. `false` ⇒ do nothing. */
  submit: boolean
  /** The trimmed token to add (empty when `submit` is false). */
  token: string
  /** Present when the base URL must be (re)committed via `connect` BEFORE the seat request —
   *  i.e. the field's value differs from the currently-committed baseUrl. A blank value here means
   *  "use the same-origin proxy" and must override any stale persisted absolute URL. */
  connectTo?: string
}

/**
 * Decide what "add seat" should do, given the URL field's current value, the currently-committed
 * baseUrl, and the token field.
 */
export function planSeatSubmit(
  urlDraft: string,
  committedBaseUrl: string,
  token: string,
): SeatSubmitPlan {
  const t = token.trim()
  if (!t) return { submit: false, token: '' }
  const plan: SeatSubmitPlan = { submit: true, token: t }
  if (urlDraft !== committedBaseUrl) plan.connectTo = urlDraft
  return plan
}

/** What a validated join-link/fragment handoff should do, given the currently-committed `baseUrl`. */
export interface SeatLinkPlan {
  /** The seat token to add. */
  token: string
  /** Present when the link's decoded `baseUrl` differs from the currently-committed one (after
   *  trailing-slash normalization — see `sameOrigin` below) — must be committed via `connect`
   *  BEFORE the seat request, exactly like `SeatSubmitPlan.connectTo`. Absent means "same game":
   *  the common case of adding a second seat of the game already open in this window, where
   *  reconnecting would needlessly rebuild the session and drop the seat(s) already held. */
  connectTo?: string
}

/**
 * A committed `baseUrl` set by typing into the URL field (`connect(urlDraft)`) is NOT normalized —
 * unlike a link's `baseUrl`, which `parseJoinFragment` already ran through `normalizeBaseUrl`
 * (trailing slash stripped). Comparing the two raw strings would treat "http://host:7070/" and
 * "http://host:7070" as DIFFERENT servers and trigger a needless reconnect — which, for the exact
 * scenario this planner exists for (pasting a second seat's link into a window that already holds
 * the first one), would silently wipe that first seat. Both sides are normalized here before the
 * comparison; the value actually passed to `connect` is still the link's own (already-normalized)
 * `baseUrl`, untouched.
 */
function sameOrigin(a: string, b: string): boolean {
  return withoutTrailingSlashes(a) === withoutTrailingSlashes(b)
}

/**
 * Decide what "add seat" should do for a validated join-link/fragment handoff (`seatInputParse.ts`'s
 * `{ kind: 'link' }`), given the currently-committed `baseUrl`.
 */
export function planSeatLinkSubmit(
  committedBaseUrl: string,
  handoff: { baseUrl: string; token: string },
): SeatLinkPlan {
  const plan: SeatLinkPlan = { token: handoff.token }
  if (!sameOrigin(committedBaseUrl, handoff.baseUrl)) plan.connectTo = handoff.baseUrl
  return plan
}
