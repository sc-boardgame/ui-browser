/** The manager's side of the game this page has open. */
import { managerUrl } from '../platform/runtimeConfig'
import { withoutTrailingSlashes } from '../platform/url'
import { loadConnection } from './connectionConfig'

/**
 * A request about the open game to the manager, or `null` without a game of its own. The token of
 * one of the seats proves who asks, so it only goes to the manager this page was set up with.
 */
export async function askManager(
  path: 'api-keys' | 'wake',
  token: string | undefined,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const { namesUrl } = loadConnection()
  const game = /\/api\/sessions\/([0-9a-f-]{36})\/players$/.exec(namesUrl ?? '')?.[1]
  if (!game || !token) return null
  try {
    const res = await fetchImpl(
      `${withoutTrailingSlashes(managerUrl())}/api/sessions/${game}/${path}`,
      { ...init, headers: { authorization: `Bearer ${token}` }, credentials: 'omit' },
    )
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}
