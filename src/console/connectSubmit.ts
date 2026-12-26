/**
 * connectSubmit — the pure decision behind ConnectBar's "add seat" button.
 *
 * The footgun this fixes: the base-URL field only committed on blur/Enter, so a URL the user
 * typed (or CLEARED to blank to opt back into the same-origin proxy) could fail to take effect
 * for the seat they then add — a stale, persisted `sc-console:connection` baseUrl would silently
 * win, and the seat request would go to the wrong origin.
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
  /**
   * Present when the link's decoded `baseUrl` differs from the currently-committed one — must be
   * committed via `connect` BEFORE the seat request, exactly like `SeatSubmitPlan.connectTo`.
   */
  connectTo?: string
}

/**
 * A committed `baseUrl` set by typing into the URL field (`connect(urlDraft)`) is NOT normalized
 * — unlike a link's `baseUrl`, which `parseJoinFragment` already ran through `normalizeBaseUrl`
 * (trailing slash stripped).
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
