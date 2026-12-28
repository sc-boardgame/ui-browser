/** The API keys a player has saved in the manager and could lend to an AI for this game. */
import { loadConnection } from '../../console/connectionConfig'
import { managerUrl } from '../../platform/runtimeConfig'
import { withoutTrailingSlashes } from '../../platform/url'

const PROVIDER_NAMES: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  gemini: 'Google',
}

/** An AI provider for which the player has saved an API key in the manager. */
export interface SavedKey {
  provider: string
  name: string
}

/**
 * The keys the player of `seat` could offer. The answer names providers, never a key. The seat's
 * token proves who asks, so it only goes to the manager this page was set up with.
 */
export async function savedKeys(
  seat: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SavedKey[]> {
  const { namesUrl, seats } = loadConnection()
  const game = /\/api\/sessions\/([0-9a-f-]{36})\/players$/.exec(namesUrl ?? '')?.[1]
  const token = seats.find((s) => s.player === seat)?.token
  if (!game || !token) return []
  try {
    const res = await fetchImpl(
      `${withoutTrailingSlashes(managerUrl())}/api/sessions/${game}/api-keys`,
      { headers: { authorization: `Bearer ${token}` }, credentials: 'omit' },
    )
    const body: unknown = res.ok ? await res.json() : null
    const providers = (body as { providers?: unknown } | null)?.providers
    if (!Array.isArray(providers)) return []
    return providers
      .filter((p): p is string => typeof p === 'string' && p in PROVIDER_NAMES)
      .map((provider) => ({ provider, name: PROVIDER_NAMES[provider]! }))
  } catch {
    return []
  }
}
