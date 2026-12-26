/**
 * SessionEngineClient — an `EngineClient` implementation backed by the shared `GameSession`:
 * `getView`/`getCatalog` run Stream A's projection (`projectView`/`projectCatalog`) over the
 * session's wire view/catalog, so `EngineProvider` can seed `gameStore` from a real game exactly
 * the way it seeds from `MockEngineClient` fixtures — same interface, same call sites, zero
 * changes to the render tree.
 */
import type { GameSession } from 'sc-console/core'
import type { EngineClient } from '../engine/engineClient'
import type {
  Catalog as UiCatalog,
  Command,
  Event,
  PlayerView as UiPlayerView,
} from '../engine/types'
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
    // `broodWar` parameter), so the seat's view is read alongside the catalog.
    const [catalog, { view }] = await Promise.all([this.session.loadCatalog(), this.session.view()])
    return projectCatalog(catalog, view.state.ruleset.broodWar)
  }

  /** Projects the active seat's current view. */
  async getView(): Promise<UiPlayerView> {
    const [{ view: wire }, catalog] = await Promise.all([
      this.session.view(),
      this.session.loadCatalog(),
    ])
    const { view, index } = projectView(wire, catalog, usePlayerNamesStore.getState().names)
    useLiveStore.getState().setProjection(wire, index)
    return view
  }

  /**
   * Vestigial — see the header comment. No events flow through this seam; `liveWiring.ts` keeps
   * the map current instead.
   */
  subscribeEvents(_cb: (event: Event) => void): () => void {
    return () => {}
  }

  /**
   * Vestigial — see the header comment. The map's legality cache lives in `liveStore.legal`,
   * refreshed by `liveWiring.ts`.
   */
  async getLegalCommands(): Promise<Command[]> {
    return []
  }

  /** Vestigial — see the header comment. */
  async sendCommand(_cmd: Command): Promise<void> {}
}
