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

  // [Live-testing bug fix — "a newly placed planet doesn't show up until another placement"]
  // `consoleStore.view`/`viewSeq` can REGRESS: `GameSession.view()` (sc-console/core) has no
  // in-flight de-dup, so two overlapping refreshes — an ordinary occurrence, since Setup permits
  // concurrent seat actions over one shared broadcast SSE stream, `sessionWiring.ts`'s own
  // `scheduleViewRefresh` resets its in-flight guard before its network call resolves, and
  // `DoMenu.tsx` independently calls `session.view()` against the very same cache — can each fire
  // a real network fetch, and whichever HTTP response lands last wins, regardless of which one
  // reflects newer server state. A slower response for an OLDER `viewSeq` can land after a faster
  // one for a NEWER `viewSeq` and silently clobber `consoleStore.view` back to the stale snapshot
  // (missing the planet just placed). `evaluate` used to key only on "did `viewSeq` change since
  // the last call", which treats a regression exactly like a genuine advance and re-seeds
  // `gameStore` with the stale data — until the NEXT placement's own (now uncontested) refresh
  // finally lands the true current state, which reads as "shows up only after another placement".
  // Fixing the race itself is out of this stream's territory (`sessionWiring.ts`/`GameSession` are
  // not `src/scene/**`/`src/live/projection/**`), so instead `gameStore` is made monotonic here:
  // only ever re-project/seed a `viewSeq` STRICTLY GREATER than the highest one already applied,
  // tracked synchronously in this closure. Because the check runs synchronously inside `evaluate`
  // (before `projectAndSeed`'s own async catalog/seed work even starts), a late-arriving stale
  // call is rejected the moment it fires — independent of how the two `projectAndSeed` promises
  // themselves happen to interleave or resolve.
  let appliedViewSeq: number | undefined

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

    // Monotonic guard (see header comment above) — reject a `viewSeq` at or below one already
    // applied. `undefined` (no seq info at all) is never gated; only a genuinely comparable,
    // regressed seq is rejected.
    if (state.viewSeq !== undefined) {
      if (appliedViewSeq !== undefined && state.viewSeq <= appliedViewSeq) return
      appliedViewSeq = state.viewSeq
    }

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
