/**
 * The link the manager opens a replay with: `/replay#b=<manager origin, base64url>&t=<ticket>`.
 *
 * The ticket opens one recording for a day. Like a seat token it is never logged, shown or put in
 * a query string, and it leaves the address bar at once. It stays in this tab's session storage so
 * that a reload works.
 */
import type { KeyValueStore } from '../console/connectionConfig'
import { withoutTrailingSlashes } from '../platform/url'

export interface ReplayLink {
  managerUrl: string
  ticket: string
}

export type ReplayEntry =
  /** Not a replay address. */
  { kind: 'none' } | { kind: 'replay'; link: ReplayLink } | { kind: 'failed' }

export const REPLAY_STORAGE_KEY = 'sc-ui.replay'
const TICKET_RE = /^[A-Za-z0-9_-]{16,512}$/

function originFrom(encoded: string | null): string | null {
  if (!encoded) return null
  try {
    const url = new URL(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')))
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return withoutTrailingSlashes(url.href)
  } catch {
    return null
  }
}

function fromFragment(fragment: string): ReplayLink | null {
  const params = new URLSearchParams(fragment.replace(/^#/, ''))
  const managerUrl = originFrom(params.get('b'))
  const ticket = params.get('t') ?? ''
  return managerUrl && TICKET_RE.test(ticket) ? { managerUrl, ticket } : null
}

function fromStore(store: KeyValueStore | null): ReplayLink | null {
  try {
    const saved: unknown = JSON.parse(store?.getItem(REPLAY_STORAGE_KEY) ?? 'null')
    const { managerUrl, ticket } = (saved ?? {}) as Partial<ReplayLink>
    return managerUrl && ticket ? { managerUrl, ticket } : null
  } catch {
    return null
  }
}

export function takeReplayLink(env: {
  path: string
  fragment: string
  store: KeyValueStore | null
  replaceUrl: (url: string) => void
}): ReplayEntry {
  if (!/(^|\/)replay\/?$/.test(env.path)) return { kind: 'none' }
  if (env.fragment.length > 1) {
    env.replaceUrl(env.path)
    const link = fromFragment(env.fragment)
    if (!link) return { kind: 'failed' }
    try {
      env.store?.setItem(REPLAY_STORAGE_KEY, JSON.stringify(link))
    } catch {
      // Without storage the replay still plays; only a reload needs a new link.
    }
    return { kind: 'replay', link }
  }
  const link = fromStore(env.store)
  return link ? { kind: 'replay', link } : { kind: 'failed' }
}
