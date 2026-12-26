/**
 * SessionEngineClient — an `EngineClient` implementation backed by the shared `GameSession`
 * (hookup Phase 3, doc 02 §2.3): `getView()`/`getCatalog()` run Stream A's projection
 * (`projectView`/`projectCatalog`) over the session's wire view/catalog, so `EngineProvider` can
 * seed `gameStore` from a real game exactly the way it seeds from `MockEngineClient` fixtures —
 * same interface, same call sites, zero changes to the render tree.
 *
 * `sendCommand`/`getLegalCommands`/`subscribeEvents` are DELIBERATE no-op vestiges (see
 * `engineClient.ts`'s header comment): the ui `Command`/`Event` envelopes are a placeholder shape
 * with nowhere near the fidelity of `core`'s typed wire commands, so real commands submit through
 * Stream C's command bridge (`src/live/commandBridge.ts`, talking `core` types natively) rather
 * than through this seam, and the ongoing re-seed loop that would otherwise live behind
 * `subscribeEvents` lives in `src/live/liveWiring.ts` instead (subscribing to `consoleStore`,
 * per `ui-console`'s "no client-side event folding" decision — doc 02 §2.4).
 */
import type { GameSession } from 'sc-console/core'
import type { EngineClient } from '../engine/engineClient'
import type { Catalog as UiCatalog, Command, Event, PlayerView as UiPlayerView } from '../engine/types'
import { projectCatalog } from './projection/projectCatalog'
import { projectView } from './projection/projectView'
import { usePlayerNamesStore } from '../state/playerNames'
import { useLiveStore } from './liveStore'

export class SessionEngineClient implements EngineClient {
  private readonly session: GameSession

  constructor(session: GameSession) {
    this.session = session
  }

  async getCatalog(): Promise<UiCatalog> {
    // `projectCatalog` needs the ruleset (the catalog carries none of its own — see its
    // `broodWar` parameter), so the seat's view is read alongside the catalog. `session.view()`
    // is cached per `seq`, so this does not add a round trip in the common case: `getView()`
    // below races this method in `EngineProvider`'s `Promise.all` bootstrap and one of the two
    // populates the cache for the other.
    const [catalog, { view }] = await Promise.all([this.session.loadCatalog(), this.session.view()])
    return projectCatalog(catalog, view.state.ruleset.broodWar)
  }

  /**
   * Projects the active seat's current view. Also feeds `liveStore.setProjection` with the raw
   * wire view + the `ProjectionIndex` (doc 02 §2.5) — the lookup tables Stream C's command bridge
   * needs, which don't fit `gameStore`'s `PlayerView`-shaped snapshot.
   *
   * Fetches the catalog via `loadCatalog()` rather than reading `session.catalog` directly: this
   * method races against `getCatalog()` above in `EngineProvider`'s `Promise.all([...])` bootstrap
   * call, so the catalog may not be cached onto the session yet — `loadCatalog()` is the one call
   * that's safe to make regardless of ordering (idempotent by `GameSession`'s own cache check).
   */
  async getView(): Promise<UiPlayerView> {
    const [{ view: wire }, catalog] = await Promise.all([
      this.session.view(),
      this.session.loadCatalog(),
    ])
    const { view, index } = projectView(wire, catalog, usePlayerNamesStore.getState().names)
    useLiveStore.getState().setProjection(wire, index)
    return view
  }

  /** Vestigial — see the header comment. No events flow through this seam; `liveWiring.ts` keeps
   *  the map current instead. */
  subscribeEvents(_cb: (event: Event) => void): () => void {
    return () => {}
  }

  /** Vestigial — see the header comment. The map's legality cache lives in `liveStore.legal`,
   *  refreshed by `liveWiring.ts`. */
  async getLegalCommands(): Promise<Command[]> {
    return []
  }

  /** Vestigial — see the header comment. Map gestures submit through Stream C's command bridge,
   *  which talks to `session.submit()` with `core`'s typed `Command`s directly. */
  async sendCommand(_cmd: Command): Promise<void> {}
}
