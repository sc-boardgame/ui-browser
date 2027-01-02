/**
 * liveWiring — the re-seed loop that keeps the map current while live. `ui-console`'s FR-3.3
 * decision is inherited wholesale: no client-side event folding. The map updates by re-fetching
 * the (server-cached-per-seat) view and re-projecting it — never by folding events itself.
 *
 * `DoMenu` keeps its own separate legal- command fetch (it must keep working with the map in
 * mock mode); unifying the two caches is a cheap later cleanup, deliberately not done here.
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
import { noteBoard, resetBoardFx } from './fx/boardFx'
import { onDrawnArt } from './drawnArt'

/** A legal-commands request older than this no longer holds back a new one. */
const LEGAL_TIMEOUT_MS = 5000
const RETRY_MS = 3000

/** Wires one `GameSession` into the live re-seed loop. Returns an unsubscribe function. */
export function wireLive(session: GameSession): () => void {
  // Publish the session to the scene-facing gesture layer for the lifetime of this wiring —
  // `getLiveSession` is how map gestures reach `session.submit` without crossing the `live →
  // console` import boundary (see sessionRegistry.ts).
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
    if (!closed && (state.activeSeat !== seat || (state.lastSeq ?? 0) > seq))
      evaluateLegalCache(state)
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

  // `consoleStore.view`/`viewSeq` can REGRESS: `GameSession.view` (sc-console/core) has no
  // in-flight de-dup, so two overlapping refreshes — an ordinary occurrence, since Setup permits
  // concurrent seat actions over one shared broadcast SSE stream, `sessionWiring.ts`'s own
  // `scheduleViewRefresh` resets its in-flight guard before its network call resolves, and
  // `DoMenu.tsx` independently calls `session.view` against the very same cache — can each fire
  // a real network fetch, and whichever HTTP response lands last wins, regardless of which one
  // reflects newer server state.
  let projectionRun = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let failureReported = false

  /** Puts `wireView` on the board; on failure tells the player once and retries while it is current. */
  const project = async (wireView: PlayerView, boardSeq?: number): Promise<void> => {
    const run = ++projectionRun
    clearTimeout(retryTimer)
    try {
      const catalog = await session.loadCatalog()
      if (closed || run !== projectionRun) return
      const { view, index } = projectView(wireView, catalog, usePlayerNamesStore.getState().names)
      const seat = useConsoleStore.getState().activeSeat
      noteBoard({
        seat,
        seq: boardSeq,
        view,
        index,
        events: () => useConsoleStore.getState().eventTail.filter((e) => e.seat === seat),
      })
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
      retryTimer = setTimeout(() => void project(wireView, boardSeq), RETRY_MS)
    }
  }

  let appliedView: { seat: string | null; viewSeq: number } | null = null

  const evaluate = (state: ConsoleStore, prev?: ConsoleStore): void => {
    if (!isLiveMode({ activeSeat: state.activeSeat, mapLive: state.mapLive })) return

    // The legal cache goes FIRST and unconditionally — ahead of every view-side gate below (both
    // the `viewSeqAdvanced` trigger test and the monotonic high-water mark).
    evaluateLegalCache(state)

    // Only re-project on an actual trigger: the view just advanced (sessionWiring's own
    // coalesced refetch landed), OR live mode itself just turned on (first seat resolved /
    // toggle flipped on) with a view already present from a previous fetch.
    const wasLive =
      prev !== undefined && isLiveMode({ activeSeat: prev.activeSeat, mapLive: prev.mapLive })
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

    void project(state.view, state.viewSeq)
  }

  const stopNamesFeed = startPlayerNamesFeed()
  const projectAgain = () => {
    const { activeSeat, mapLive, view, viewSeq } = useConsoleStore.getState()
    if (
      appliedView !== null &&
      appliedView.seat === activeSeat &&
      view &&
      isLiveMode({ activeSeat, mapLive })
    )
      void project(view, viewSeq)
  }
  // A name or a drawn card that arrives between two moves goes on the board at once.
  const unsubscribeNames = usePlayerNamesStore.subscribe(projectAgain)
  const unsubscribeArt = onDrawnArt(projectAgain)

  const unsubscribe = useConsoleStore.subscribe(evaluate)
  evaluate(useConsoleStore.getState()) // catch a session that's already live at wiring time
  return () => {
    closed = true
    clearTimeout(retryTimer)
    clearTimeout(legalRetryTimer)
    unsubscribe()
    unsubscribeNames()
    unsubscribeArt()
    stopNamesFeed()
    resetBoardFx()
    // Only clear if we're still the current session (a new `connect()` may have re-wired first).
    if (getLiveSession() === session) setLiveSession(null)
  }
}
