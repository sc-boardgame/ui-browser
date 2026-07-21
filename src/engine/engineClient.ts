/**
 * The client-side seam between "the game/server" and the UI (see
 * docs/agents/tasks/implementation-init/01-integration-context.md §2-3).
 *
 * `EngineClient` mirrors the five endpoints the prototype renders from, with the
 * REAL future-transport signatures (all async, event stream via callback + unsubscribe).
 * `MockEngineClient` (mockClient.ts) is the offline default; `SessionEngineClient`
 * (`src/live/SessionEngineClient.ts`, hookup Phase 3) is the real-server implementation, backed
 * by the console panel's shared `GameSession` + the wire→ui projection layer. `EngineProvider`
 * selects between them by live-mode policy (`src/live/liveMode.ts`) — see its header comment.
 *
 * `sendCommand`/`getLegalCommands` are DELIBERATE vestiges of this seam as of hookup Phase 3: real
 * commands are `sc-console/core`'s typed wire `Command`s with strict serialization, not this
 * placeholder `{type, payload}` envelope, so forcing them through here would add a lossy
 * translation for zero benefit. Map gestures submit through Stream C's command bridge
 * (`src/live/commandBridge.ts`), which talks to the shared `GameSession.submit()` directly with
 * `core` types; `MockEngineClient.sendCommand` stays a mock-mode no-op and
 * `SessionEngineClient.sendCommand`/`getLegalCommands` are no-ops too — neither implementation
 * does real work through this half of the interface anymore. `getView`/`getCatalog`/
 * `subscribeEvents` remain the live seam this file's header describes.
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
  /** Vestigial as of hookup Phase 3 — see the header comment. Kept on the interface for shape
   *  compatibility; no implementation does real work here anymore. */
  getLegalCommands(): Promise<Command[]>
  /** Vestigial as of hookup Phase 3 — see the header comment. */
  sendCommand(cmd: Command): Promise<void>
}
