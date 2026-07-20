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
 */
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
