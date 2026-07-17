/**
 * The client-side seam between "the game/server" and the UI (see
 * docs/agents/tasks/implementation-init/01-integration-context.md §2-3).
 *
 * `EngineClient` mirrors the five endpoints the prototype renders from, with the
 * REAL future-transport signatures (all async, event stream via callback + unsubscribe).
 * `MockEngineClient` (mockClient.ts) is the only implementation this iteration; a future
 * HTTP/SSE client implements the same interface so swapping transports touches one file.
 */
import type { Catalog, Command, Event, PlayerView } from './types'

export interface EngineClient {
  /** GET /api/view — bootstrap/reconnect redacted PlayerView snapshot. */
  getView(): Promise<PlayerView>
  /** GET /api/catalog — static catalog JSON, fetched/bundled once. */
  getCatalog(): Promise<Catalog>
  /**
   * GET /api/events (SSE) — subscribe to the redacted event stream. Returns an
   * unsubscribe function. `cb` fires once per event as it arrives.
   */
  subscribeEvents(cb: (event: Event) => void): () => void
  /** GET /api/legal-commands — commands the local seat may issue right now. */
  getLegalCommands(): Promise<Command[]>
  /** POST /api/commands — submit one command. */
  sendCommand(cmd: Command): Promise<void>
}
