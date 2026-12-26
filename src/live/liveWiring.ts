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
 * Piggy-backed on the SAME subscription: the legal-command cache (`liveStore.legal`/`legalSeq`/
 * `legalSeat`) refetches `session.legalCommands()` whenever the pure rule in `./legalCache.ts`
 * says the cached set no longer answers the question the map is asking — either `consoleStore.
 * lastSeq` has advanced past `legalSeq` (the original coalescing: one refetch per burst of events,
 * never one per event) OR the ACTIVE SEAT has changed. `DoMenu` keeps its own separate legal-
 * command fetch (it must keep working with the map in mock mode); unifying the two caches is a
 * cheap later cleanup, deliberately not done here (doc 02 §2.5).
 *
 * **The seat half is load-bearing, not defensive** (live defect, reported after Iteration 5 —
 * the full derivation is in `legalCache.ts`'s header). Two consequences shape the code below:
 *
 *  1. The legal-cache decision runs on EVERY `consoleStore` change, BEFORE the `viewSeq`-advanced
 *     gate that guards the re-projection. That gate exists to stop redundant `projectView` work,
 *     and a hotseat seat switch does not necessarily move `viewSeq` in a way it can see — so
 *     leaving the legal refresh behind it is what let the map keep serving the previous seat's
 *     (usually empty) command set indefinitely.
 *  2. A refetch triggered by a SEAT CHANGE discards the old set first (`invalidateLegal`). The
 *     ~1 RTT of "no affordances" that costs is the correct answer: the previous seat's commands
 *     name the previous seat in their `player` field, and the server rejects those with `403`.
 *
 * The re-seed half carries its own separate fix — `gameStore` is kept MONOTONIC in `viewSeq`, so a
 * slow `session.view()` response carrying an OLDER seq can't land last and clobber the map back to
 * a stale snapshot (the "a newly placed planet doesn't show up until another placement" defect; the
 * derivation is in the block comment on `appliedView` below). The two interlock in one place: that
 * high-water mark is keyed on the SEAT as well as the seq, because `view` is per-seat redacted just
 * as `legal-commands` is, and a hotseat switch re-fetches the new seat's view at the SAME seq.
 *
 * `EngineProvider` calls `wireLive(session)` once per session instance (mirrors `wireSession`'s
 * one-call-per-session contract) and disposes it on cleanup. Re-seeding is idempotent-by-overwrite
 * (doc 02 §2.3), so an extra call from React's dev StrictMode double-invoke is harmless — unlike
 * `ConsoleProvider`'s session-close/restore one-shots, there is no destructive or duplicated-
 * network-effect here that needs a one-shot ref guard.
 */
import type { GameSession, PlayerView } from 'sc-console/core'
import type { ConsoleStore } from '../console/consoleStore'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { usePlayerNamesStore } from '../state/playerNames'
import { useLiveStore } from './liveStore'
import { startPlayerNamesFeed } from './playerNamesFeed'
import { getLiveSession, setLiveSession } from './sessionRegistry'
import { isLiveMode } from './liveMode'
import { legalCacheBelongsToAnotherSeat, shouldRefetchLegal } from './legalCache'
import { projectCatalog } from './projection/projectCatalog'
import { projectView } from './projection/projectView'
import { useLiveToastStore } from './hud/liveToasts'

/** A legal-commands request older than this no longer holds back a new one. */
const LEGAL_TIMEOUT_MS = 5000
const RETRY_MS = 3000

/** Wires one `GameSession` into the live re-seed loop. Returns an unsubscribe function. */
export function wireLive(session: GameSession): () => void {
  // Publish the session to the scene-facing gesture layer (Stream C) for the lifetime of this
  // wiring — `getLiveSession()` is how map gestures reach `session.submit()` without crossing the
  // `live → console` import boundary (see sessionRegistry.ts).
  setLiveSession(session)

  // Legal commands are fetched once per burst of events and one request at a time. A burst that
  // continues while a request is out gets one more fetch after it, so answers cannot land out of
  // order either.
  let closed = false
  let legalQueued = false
  let legalRetryTimer: ReturnType<typeof setTimeout> | undefined
  let legalInFlight: { seat: string; since: number } | null = null

  const refreshLegal = async (seat: string, seq: number): Promise<void> => {
    const request = { seat, since: Date.now() }
    legalInFlight = request
    try {
      const legal = await session.legalCommands()
      // Dropped if the seat moved meanwhile, or if this request was given up on.
      if (closed || session.activeSeat !== seat || legalInFlight !== request) return
      useLiveStore.getState().setLegal(legal, seq, seat)
    } catch {
      // The connection state already reports the failure.
      clearTimeout(legalRetryTimer)
      legalRetryTimer = setTimeout(() => evaluateLegalCache(useConsoleStore.getState()), RETRY_MS)
    }
    if (legalInFlight !== request) return
    legalInFlight = null
    const state = useConsoleStore.getState()
    if (!closed && (state.activeSeat !== seat || (state.lastSeq ?? 0) > seq)) evaluateLegalCache(state)
  }

  /** Runs ahead of the re-projection's `viewSeq` gate: a rejected view must not hold this back. */
  const evaluateLegalCache = (state: ConsoleStore): void => {
    const seat = state.activeSeat
    // The store can name a seat the session does not hold (torn-down session), and
    // `legalCommands()` throws for that.
    if (seat === null || session.activeSeat !== seat) return
    const cache = useLiveStore.getState()
    if (!shouldRefetchLegal(cache, state)) return
    if (legalCacheBelongsToAnotherSeat(cache, state)) useLiveStore.getState().invalidateLegal()
    if (legalInFlight?.seat === seat && Date.now() - legalInFlight.since < LEGAL_TIMEOUT_MS) return
    if (legalQueued) return
    legalQueued = true
    queueMicrotask(() => {
      legalQueued = false
      const { activeSeat, lastSeq } = useConsoleStore.getState()
      if (closed || activeSeat === null || session.activeSeat !== activeSeat) return
      void refreshLegal(activeSeat, lastSeq ?? 0)
    })
  }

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
  //
  // …and the high-water mark is keyed on (SEAT, viewSeq), not on `viewSeq` alone. That extra
  // dimension is the same one the legal cache above needs, for the same reason: `view` is
  // per-seat REDACTED, so "seq 94 as raynor" and "seq 94 as kerrigan" are two different answers,
  // not a repeat of one. `viewSeq` only orders fetches WITHIN one seat — comparing across a seat
  // change is comparing incomparables. A hotseat switch is exactly that case and it emits no new
  // event (see the header): `onTurnChange` does `resetView()` and re-fetches, and the fresh view
  // for the NEW seat arrives at the very same seq the old seat's did. A seq-only high-water mark
  // would read that as "not an advance" and refuse to re-project — re-creating, on the view half,
  // the identical staleness the seat-aware legal cache exists to kill. So a seat change makes the
  // mark inapplicable and the new seat's view is applied on its merits.
  let projectionRun = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let failureReported = false

  /** Puts `wireView` on the board; on failure tells the player once and retries while it is current. */
  const project = async (wireView: PlayerView): Promise<void> => {
    const run = ++projectionRun
    clearTimeout(retryTimer)
    try {
      const catalog = await session.loadCatalog()
      if (closed || run !== projectionRun) return
      const { view, index } = projectView(wireView, catalog, usePlayerNamesStore.getState().names)
      useLiveStore.getState().setProjection(wireView, index)
      // The catalog names no ruleset; the view does.
      useGameStore.getState().seed(view, projectCatalog(catalog, wireView.state.ruleset.broodWar))
      failureReported = false
    } catch (err) {
      if (closed || run !== projectionRun) return
      console.error('Updating the board failed', err)
      if (!failureReported) {
        failureReported = true
        const line = 'The board could not be updated. Trying again…'
        useLiveToastStore.getState().push([line])
        useConsoleStore.getState().pushNotice(line)
      }
      retryTimer = setTimeout(() => void project(wireView), RETRY_MS)
    }
  }

  let appliedView: { seat: string | null; viewSeq: number } | null = null

  const evaluate = (state: ConsoleStore, prev?: ConsoleStore): void => {
    if (!isLiveMode({ activeSeat: state.activeSeat, mapLive: state.mapLive })) return

    // The legal cache goes FIRST and unconditionally — ahead of every view-side gate below (both
    // the `viewSeqAdvanced` trigger test and the monotonic high-water mark). The two mechanisms
    // are about different data with different freshness rules, and only this order keeps both
    // true: the view half may legitimately decide "nothing to do here" for a store change that is
    // nonetheless the ONLY notification the legal half will ever get that the seat moved. Running
    // the legal decision behind a view gate means a rejected view silently takes the seat's
    // legal-set refresh (and, worse, its `invalidateLegal()` discard of the now-foreign previous
    // seat's commands) down with it — leaving the map offering commands the server answers with
    // `403`. Nothing flows the other way: `evaluateLegalCache` never touches `appliedView` or the
    // projection, so a view rejected as stale cannot leave the legal cache in a wrong state, and a
    // foreign seat's set is dropped whether or not the accompanying view is applied.
    evaluateLegalCache(state)

    // Only re-project on an actual trigger: the view just advanced (sessionWiring's own coalesced
    // refetch landed), OR live mode itself just turned on (first seat resolved / toggle flipped
    // on) with a view already present from a previous fetch. `prev === undefined` is the initial
    // call at wiring time — treat it as "just turned on" so an already-live session with an
    // already-fetched view gets picked up immediately.
    const wasLive = prev !== undefined && isLiveMode({ activeSeat: prev.activeSeat, mapLive: prev.mapLive })
    const viewSeqAdvanced = prev === undefined || state.viewSeq !== prev.viewSeq
    if (wasLive && !viewSeqAdvanced) return

    if (state.view === undefined) return

    // Monotonic guard (see the comment above) — reject a `viewSeq` at or below the highest one
    // already applied FOR THIS SEAT. `undefined` (no seq info at all) is never gated, and neither
    // is a mark left by a different seat: only a genuinely comparable, regressed seq is rejected.
    if (state.viewSeq !== undefined) {
      const mark = appliedView
      if (mark !== null && mark.seat === state.activeSeat && state.viewSeq <= mark.viewSeq) return
      appliedView = { seat: state.activeSeat, viewSeq: state.viewSeq }
    }

    void project(state.view)
  }

  const stopNamesFeed = startPlayerNamesFeed()
  // A name that arrives between two moves goes on the board at once.
  const unsubscribeNames = usePlayerNamesStore.subscribe(() => {
    const { activeSeat, mapLive, view } = useConsoleStore.getState()
    if (appliedView !== null && appliedView.seat === activeSeat && view && isLiveMode({ activeSeat, mapLive }))
      void project(view)
  })

  const unsubscribe = useConsoleStore.subscribe(evaluate)
  evaluate(useConsoleStore.getState()) // catch a session that's already live at wiring time
  return () => {
    closed = true
    clearTimeout(retryTimer)
    clearTimeout(legalRetryTimer)
    unsubscribe()
    unsubscribeNames()
    stopNamesFeed()
    // Only clear if we're still the current session (a new `connect()` may have re-wired first).
    if (getLiveSession() === session) setLiveSession(null)
  }
}
