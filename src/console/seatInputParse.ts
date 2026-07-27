/**
 * seatInputParse — classifies whatever the user pastes into `ConnectBar`'s "seat token" box.
 *
 * The box used to accept ONLY a bare seat token, handed straight to `GameSession.addSeat` as a
 * bearer credential. That is not what the manager's owner-only "reveal join link" hands out: it
 * mints the SAME handoff shape a normal `/join` navigation gets —
 *
 *     https://<ui-browser origin>/join#b=<base64url(baseUrl)>&t=<seatToken>&p=<playerId>
 *
 * (`manager/server/lib/handoff.ts`'s `buildPlayUrl`, reused verbatim by `revealSeat` for a seat the
 * owner reveals without claiming it) — so pasting that link's text into the existing box sent the
 * WHOLE URL as if it were the bearer token itself, which the server predictably 401s. That failure
 * WAS already surfaced as a notice (`sessionActions.addSeat` never fails silently — see its
 * `noticeForError`/`pushNotice` path), but a generic "auth error: token rejected" tells the user
 * nothing about what actually went wrong, and does not do what pasting a link is supposed to do:
 * commit the base URL AND add the seat in one action, for the "already-open window, second seat"
 * flow the manager's reveal feature exists for (a fresh page load to `/join` is a DIFFERENT flow,
 * handled by `../join/bootstrap.ts` — that one never runs again once the app is already mounted).
 *
 * This module reuses `../join/joinHandoff.ts`'s `parseJoinFragment` for the link/fragment case —
 * same token regex, same absolute-http(s)-only `baseUrl` guard against `javascript:`/`data:` — so
 * there is exactly one place that decides what a valid handoff looks like, not two.
 *
 * Pure and DOM-free (the ui-browser convention): `ConnectBar` only executes the classification.
 */
import { parseJoinFragment, type JoinHandoff } from '../join/joinHandoff'

export type SeatInputPlan =
  | { kind: 'empty' }
  /** A bare token — the box's original contract. Handed to `addSeat` unchanged. */
  | { kind: 'token'; token: string }
  /** A full join link or a bare fragment that parsed as a valid handoff. */
  | { kind: 'link'; handoff: JoinHandoff }
  /** Fragment-SHAPED input (a URL with a `#`, or text that looks like `b=...&t=...&p=...`) that
   *  failed validation — a mangled/truncated link, or one carrying a rejected `baseUrl` scheme.
   *  Reported distinctly from a plain rejected token so the user learns THIS, not "wrong token". */
  | { kind: 'invalidLink'; detail: string }

/**
 * A fragment-shaped payload has at least one `key=` pair joined by `&`. A bare seat token (the
 * base64url alphabet plus optional trailing `=` padding — see `joinHandoff.ts`'s `TOKEN_RE`) can
 * never contain `&`, so this can't misclassify a real token.
 */
function looksLikeFragment(s: string): boolean {
  return s.includes('&') && /(^|&)[btp]=/.test(s)
}

/**
 * Pull the fragment-shaped portion out of whatever was pasted, or `null` if none of it looks like
 * a handoff at all (→ treat the whole trimmed string as a bare token, same as before this module
 * existed):
 *  - a full URL with a `#` — everything after the FIRST `#` is the candidate fragment. A token
 *    never legitimately contains `#` (outside `TOKEN_RE`'s alphabet), so ANY `#` in the input is
 *    treated as an attempted link, not silently sent as a literal bearer token.
 *  - a bare fragment, with or without its leading `#` (e.g. copied without the URL prefix).
 */
function extractFragmentCandidate(trimmed: string): string | null {
  const hashIndex = trimmed.indexOf('#')
  if (hashIndex >= 0) return trimmed.slice(hashIndex + 1)
  const bare = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed
  return looksLikeFragment(bare) ? bare : null
}

/** Classify a raw paste into the seat-token box. Never throws. */
export function parseSeatInput(raw: string): SeatInputPlan {
  const trimmed = raw.trim()
  if (trimmed === '') return { kind: 'empty' }

  const fragment = extractFragmentCandidate(trimmed)
  if (fragment === null) return { kind: 'token', token: trimmed }

  const parsed = parseJoinFragment(fragment)
  if (!parsed.ok) return { kind: 'invalidLink', detail: parsed.detail }
  return { kind: 'link', handoff: parsed.handoff }
}
