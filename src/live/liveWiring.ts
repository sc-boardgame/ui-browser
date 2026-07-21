/**
 * liveWiring — the re-seed loop that keeps the map current while live (hookup Phase 3, doc 02
 * §2.4). `ui-console`'s FR-3.3 decision is inherited wholesale: no client-side event folding. The
 * map updates by re-fetching the (server-cached-per-seat) view and re-projecting it — never by
 * folding events itself.
 *
 * `sessionWiring.ts` stays the single owner of "when do we refetch" (its own coalesced,
 * now-widened `session.view()` refetch — see its header comment): it already writes
 * `consoleStore.view`/`viewSeq`. `wireLive` subscribes to THAT store and, while live
 * (`isLiveMode`), re-projects the console-store view and calls `gameStore.seed(...)` — the same
 * "keep console/** free of any live/** import" boundary the phase's docs call for (the arrow is
 * `live → console`, never the reverse; see `src/live/importBoundary.test.ts`).
 *
 * Piggy-backed on the SAME subscription: the legal-command cache (`liveStore.legal`/`legalSeq`)
 * refetches `session.legalCommands()` whenever `consoleStore.lastSeq` advances past `legalSeq`
 * while live — coalesced with the view refresh (both run from the same trigger, so a burst of
 * events that produces one `viewSeq` bump produces exactly one legal-command refetch too, never
 * one per event). `DoMenu` keeps its own separate legal-command fetch (it must keep working with
 * the map in mock mode); unifying the two caches is a cheap later cleanup, deliberately not done
 * here (doc 02 §2.5).
 *
 * `EngineProvider` calls `wireLive(session)` once per session instance (mirrors `wireSession`'s
 * one-call-per-session contract) and disposes it on cleanup. Re-seeding is idempotent-by-overwrite
 * (doc 02 §2.3), so an extra call from React's dev StrictMode double-invoke is harmless — unlike
 * `ConsoleProvider`'s session-close/restore one-shots, there is no destructive or duplicated-
 * network-effect here that needs a one-shot ref guard.
 */
import type { GameSession } from 'sc-console/core'
import type { ConsoleStore } from '../console/consoleStore'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { getLiveSession, setLiveSession } from './sessionRegistry'
import { isLiveMode } from './liveMode'
import { projectCatalog } from './projection/projectCatalog'
import { projectView } from './projection/projectView'

/** Wires one `GameSession` into the live re-seed loop. Returns an unsubscribe function. */
export function wireLive(session: GameSession): () => void {
  // Publish the session to the scene-facing gesture layer (Stream C) for the lifetime of this
  // wiring — `getLiveSession()` is how map gestures reach `session.submit()` without crossing the
  // `live → console` import boundary (see sessionRegistry.ts).
  setLiveSession(session)

  const evaluate = (state: ConsoleStore, prev?: ConsoleStore): void => {
    if (!isLiveMode({ activeSeat: state.activeSeat, mapLive: state.mapLive })) return

    // Only act on an actual trigger: the view just advanced (sessionWiring's own coalesced
    // refetch landed), OR live mode itself just turned on (first seat resolved / toggle flipped
    // on) with a view already present from a previous fetch. `prev === undefined` is the initial
    // call at wiring time — treat it as "just turned on" so an already-live session with an
    // already-fetched view gets picked up immediately.
    const wasLive = prev !== undefined && isLiveMode({ activeSeat: prev.activeSeat, mapLive: prev.mapLive })
    const viewSeqAdvanced = prev === undefined || state.viewSeq !== prev.viewSeq
    if (wasLive && !viewSeqAdvanced) return

    if (state.view === undefined) return
    void projectAndSeed(session, state.view)

    const { legalSeq } = useLiveStore.getState()
    if (state.lastSeq !== undefined && state.lastSeq > legalSeq) {
      void refreshLegal(session, state.lastSeq)
    }
  }

  const unsubscribe = useConsoleStore.subscribe(evaluate)
  evaluate(useConsoleStore.getState()) // catch a session that's already live at wiring time
  return () => {
    unsubscribe()
    // Only clear if we're still the current session (a new `connect()` may have re-wired first).
    if (getLiveSession() === session) setLiveSession(null)
  }
}

async function projectAndSeed(session: GameSession, wireView: ConsoleStore['view']): Promise<void> {
  if (!wireView) return
  try {
    const catalog = await session.loadCatalog()
    const { view, index } = projectView(wireView, catalog)
    useLiveStore.getState().setProjection(wireView, index)
    useGameStore.getState().seed(view, projectCatalog(catalog))
  } catch {
    // Best-effort: a transient failure surfaces via consoleStore's own connection-state/notice
    // plumbing already (sessionWiring/sessionActions) — not re-reported here.
  }
}

async function refreshLegal(session: GameSession, seq: number): Promise<void> {
  try {
    const legal = await session.legalCommands()
    useLiveStore.getState().setLegal(legal, seq)
  } catch {
    // Best-effort — see above.
  }
}
