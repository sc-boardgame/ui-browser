/** Keeps `playerNames` up to date from the manager while a game is open. */
import { loadConnection } from '../console/connectionConfig'
import { usePlayerNamesStore, type PlayerNames } from '../state/playerNames'

/** Seats can still be taken while the game runs. */
const POLL_MS = 30_000
const MAX_NAME_LENGTH = 48

/** `[{ playerId, name }]` as names by seat, ignoring free seats and anything unexpected. */
export function parsePlayerNames(body: unknown): PlayerNames {
  const names: Record<string, string> = {}
  if (!Array.isArray(body)) return names
  for (const entry of body as ({ playerId?: unknown; name?: unknown } | null)[]) {
    if (typeof entry?.playerId !== 'string' || typeof entry.name !== 'string') continue
    const name = entry.name.trim().slice(0, MAX_NAME_LENGTH)
    if (name) names[entry.playerId] = name
  }
  return names
}

/** Starts reading the names of the connected game. Returns a function that stops it. */
export function startPlayerNamesFeed(fetchImpl: typeof fetch = fetch): () => void {
  usePlayerNamesStore.setState({ names: {} })
  const { namesUrl } = loadConnection()
  if (!namesUrl) return () => {}

  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const read = async (): Promise<void> => {
    try {
      const res = await fetchImpl(namesUrl, { credentials: 'omit' })
      const body: unknown = res.ok ? await res.json() : null
      if (stopped) return
      if (body !== null) {
        const names = parsePlayerNames(body)
        const current = usePlayerNamesStore.getState().names
        if (JSON.stringify(names) !== JSON.stringify(current))
          usePlayerNamesStore.setState({ names })
      }
    } catch {
      // The game plays on without names; the next read may do better.
    }
    if (!stopped) timer = setTimeout(() => void read(), POLL_MS)
  }
  void read()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
