/** The API keys a player has saved in the manager and could lend to an AI for this game. */
import { loadConnection } from '../../console/connectionConfig'
import { askManager } from '../../console/managerGame'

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
 * The keys the player of `seat` could offer. The answer names providers, never a key.
 */
export async function savedKeys(
  seat: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SavedKey[]> {
  const token = loadConnection().seats.find((s) => s.player === seat)?.token
  const body = await askManager('api-keys', token, {}, fetchImpl)
  const providers = (body as { providers?: unknown } | null)?.providers
  if (!Array.isArray(providers)) return []
  return providers
    .filter((p): p is string => typeof p === 'string' && p in PROVIDER_NAMES)
    .map((provider) => ({ provider, name: PROVIDER_NAMES[provider]! }))
}
