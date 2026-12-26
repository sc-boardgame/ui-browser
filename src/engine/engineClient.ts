/** The client-side seam between "the game/server" and the UI. */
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
  /**
   * Vestigial as of hookup Phase 3 — see the header comment. Kept on the interface for shape
   * compatibility; no implementation does real work here anymore.
   */
  getLegalCommands(): Promise<Command[]>
  /** Vestigial as of hookup Phase 3 — see the header comment. */
  sendCommand(cmd: Command): Promise<void>
}
