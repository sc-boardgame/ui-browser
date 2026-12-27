/**
 * The link the manager opens a replay with: `/replay#t=<ticket>`.
 *
 * The ticket opens one recording for a day. Like a seat token it is never logged, shown or put in
 * a query string, and it leaves the address bar at once. It stays in this tab's session storage so
 * that a reload works. The recording is only ever asked of the manager this app is set up with
 * (`runtimeConfig.ts`), so a link cannot point it anywhere else.
 */
import type { KeyValueStore } from '../console/connectionConfig'

export type ReplayEntry =
  /** Not a replay address. */
  { kind: 'none' } | { kind: 'replay'; ticket: string } | { kind: 'failed' }

export const REPLAY_STORAGE_KEY = 'sc-ui.replay'
const TICKET_RE = /^[A-Za-z0-9_-]{16,512}$/

function readable(ticket: string | null | undefined): ReplayEntry {
  return ticket && TICKET_RE.test(ticket) ? { kind: 'replay', ticket } : { kind: 'failed' }
}

export function takeReplayLink(env: {
  path: string
  fragment: string
  store: KeyValueStore | null
  replaceUrl: (url: string) => void
}): ReplayEntry {
  if (!/(^|\/)replay\/?$/.test(env.path)) return { kind: 'none' }
  if (env.fragment.length <= 1) return readable(env.store?.getItem(REPLAY_STORAGE_KEY))
  env.replaceUrl(env.path)
  const entry = readable(new URLSearchParams(env.fragment.slice(1)).get('t'))
  if (entry.kind === 'replay') {
    try {
      env.store?.setItem(REPLAY_STORAGE_KEY, entry.ticket)
    } catch {
      // Without storage the replay still plays; only a reload needs a new link.
    }
  }
  return entry
}
