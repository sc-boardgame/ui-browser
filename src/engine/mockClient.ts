/**
 * MockEngineClient — the only EngineClient implementation this iteration.
 * Reads from src/engine/fixtures/. Wired once, at the app root, by EngineProvider.tsx —
 * the rest of the UI must not import this file directly (see engineClient.ts).
 */
import type { EngineClient } from './engineClient'
import type { Catalog, Command, Event, PlayerView } from './types'
import { mockCatalog, mockPlayerView } from './fixtures'

export class MockEngineClient implements EngineClient {
  async getView(): Promise<PlayerView> {
    return mockPlayerView
  }

  async getCatalog(): Promise<Catalog> {
    return mockCatalog
  }

  subscribeEvents(_cb: (event: Event) => void): () => void {
    // Stubbed seam (see 01-integration-context.md §2): no events are produced this
    // iteration. A real transport would open an EventSource against GET /api/events
    // and call `cb` per message. Return a no-op unsubscribe.
    return () => {}
  }

  async getLegalCommands(): Promise<Command[]> {
    return []
  }

  async sendCommand(cmd: Command): Promise<void> {
    // TODO: real transport — POST /api/commands, then re-query legal commands for
    // whoever acts next (see 01-integration-context.md §1.3). No-op for the prototype;
    // local optimistic UI updates go through gameStore directly instead.
    console.log('[MockEngineClient] sendCommand (no-op):', cmd)
  }
}
