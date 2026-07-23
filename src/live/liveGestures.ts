/**
 * liveGestures — the scene-facing action layer that bridges map gestures to real commands in live
 * mode (hookup Phase 3, Stream C, doc 03 §§3.2–3.6). This is the ONLY surface `src/scene/**`
 * touches: a set of stable, synchronous functions that read `useLiveStore.getState()` /
 * `useConsoleStore.getState()` at call time, consult the pure `commandBridge` matchers, and either
 * submit directly through the shared session (`sessionRegistry`) or open the shared chooser
 * popover. Rejection/error outcomes surface as a `LiveToasts` toast AND a `consoleStore.notice`.
 *
 * Everything here is a plain function (no React) so the scene's memoized `DropTarget`s and event
 * handlers can call it without pulling `sc-console/core` into `scene/**` (the import boundary
 * forbids that; `scene → live` is allowed). The hot-path `liveAcceptsUnitDrop` never fetches — it
 * only reads the already-cached legal set (doc 03 §3.2). Reactive affordance flags for the scene
 * live in `liveReact.ts`.
 *
 * Optimistic-vs-reseed choice (doc 03 §3.3): unit drags SKIP optimism in live mode — one drag =
 * one unit, submit and let the ~1-RTT re-seed move the token (the drag layer already snaps the
 * token back, an acceptable v1 feedback). On rejection the next re-seed restores truth and the
 * toast explains. The mock optimistic path (`gameStore.moveUnitGroup`) is untouched and only runs
 * when NOT live — the mode check lives here at the gesture entry point, never inside `gameStore`.
 */
import { topFrame } from 'sc-console/core'
import type { Command, FmtCtx, LabelCtx } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { isLiveMode } from './liveMode'
import { useLiveStore } from './liveStore'
import { getLiveSession } from './sessionRegistry'
import { engineToUiPlanetId } from './projection/planetIdMap'
import { openConfirmFor } from './confirmHandoff'
import {
  commandTypeNeedsConfirm,
  matchBuildUnitDrop,
  matchDeclineBase,
  matchPlaceBase,
  matchPlaceOrder,
  matchRevealOrder,
  matchRevealedFollowUp,
  matchUnitDrop,
  resolveRevealOrderPlanet,
  submitDirect,
  type SubmitOutcome,
} from './commandBridge'
import { useChooserStore, type ChooserExtraRow } from './hud/chooserStore'
import { toastLinesForOutcome, useLiveToastStore } from './hud/liveToasts'

/** Structural drag payload — typed here (not imported from `scene/dnd/types`) to keep the import
 *  boundary one-directional (`scene → live`). Matches the scene's `DragPayload` shape. */
export interface LiveDragPayload {
  kind: string
  id: string
  from?: string
}

/** Screen anchor for a chooser popover (clamped by the component). */
export interface ScreenAnchor {
  x: number
  y: number
}

// ── live-mode gate + pointer tracking ───────────────────────────────────────────────────────

/** True when the map is in live mode (an active seat + the `mapLive` toggle on). */
export function liveModeActive(): boolean {
  const { activeSeat, mapLive } = useConsoleStore.getState()
  return isLiveMode({ activeSeat, mapLive })
}

/** Last observed pointer position — used to anchor a chooser opened from a gesture (a drop) that
 *  carries no coordinates of its own. Updated by `LiveHud`'s window listener via `notePointer`. */
let lastPointer: ScreenAnchor = { x: 0, y: 0 }
export function notePointer(x: number, y: number): void {
  lastPointer = { x, y }
}
function anchorOr(anchor?: ScreenAnchor): ScreenAnchor {
  return anchor ?? lastPointer
}

// ── formatting contexts (built from the session + last projected wire view) ─────────────────

function buildFmtCtx(): FmtCtx {
  const session = getLiveSession()
  return { viewer: session?.activeSeat ?? null, catalog: session?.catalog }
}

/** The `LabelCtx` the chooser rows need (catalog + routes + orderStacks + orderLocations for RevealOrder naming). */
export function liveLabelCtx(): LabelCtx {
  const session = getLiveSession()
  const wire = useLiveStore.getState().wireView
  return {
    catalog: session?.catalog,
    routes: wire?.state.routes.map((r) => r.value),
    orderStacks: wire?.orderStacks,
    orderLocations: wire?.orderLocations,
  }
}

// ── submit + report ─────────────────────────────────────────────────────────────────────────

function reportOutcome(outcome: SubmitOutcome): void {
  const lines = toastLinesForOutcome(outcome, buildFmtCtx())
  if (!lines) return // success — the board moving is the feedback
  useLiveToastStore.getState().push(lines)
  // Mirror into consoleStore.notices (existing cap-20 path) so the panel's history agrees.
  useConsoleStore.getState().pushNotice(lines.join(' — '))
}

async function submitAndReport(cmd: Command): Promise<void> {
  if (commandTypeNeedsConfirm(cmd['@type'])) {
    // Editable/payment-bearing commands (e.g. BuildUnit) never go straight to the wire — hand
    // them to the console's existing confirm/editor flow instead (doc 04 §4.1), pre-loaded with
    // the server's canonical payment. `DoMenu` picks the mailbox up and does the actual submit
    // (through its OWN session, via `useConsole()` — this needs no `getLiveSession()` at all).
    openConfirmFor(cmd)
    return
  }
  const session = getLiveSession()
  if (!session) return
  reportOutcome(await submitDirect(session, cmd))
}

/** Submit a command chosen from the chooser popover (closes the chooser first). */
export function submitChosen(cmd: Command): void {
  useChooserStore.getState().close()
  void submitAndReport(cmd)
}

function openChooser(candidates: Command[], anchor?: ScreenAnchor, extraRows?: ChooserExtraRow[]): void {
  const a = anchorOr(anchor)
  useChooserStore.getState().open({ candidates, screenX: a.x, screenY: a.y, extraRows })
}

// ── unit-group drag → MoveUnit / TransportUnit (§3.2/§3.3) ───────────────────────────────────

/** Hot-path drop-target predicate. Mock mode: any `unitGroup` (byte-identical to the old
 *  `p.kind === 'unitGroup'`). Live mode: accept only where the bridge has ≥1 candidate — read
 *  synchronously from the cached legal set, never a fetch. */
export function liveAcceptsUnitDrop(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): boolean {
  if (payload.kind !== 'unitGroup') return false
  if (!liveModeActive()) return true
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  return (
    matchUnitDrop(legal, index, { groupId: payload.id, toUiPlanetId, toAreaIndex }).candidates
      .length > 0
  )
}

/** Live drop handler: 0 candidates → no-op; 1 → submit; >1 (multi-route transport) → chooser. */
export function submitUnitDrop(
  payload: LiveDragPayload,
  toUiPlanetId: string,
  toAreaIndex: number,
): void {
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  const { candidates } = matchUnitDrop(legal, index, {
    groupId: payload.id,
    toUiPlanetId,
    toAreaIndex,
  })
  if (candidates.length === 0) return
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

/** Whether a `routeMarker` drag may START — never in live mode (no move-transport command; §3.6). */
export function routeMarkerDraggable(): boolean {
  return !liveModeActive()
}

// ── order-stack click → RevealOrder → follow-up (§3.4) ───────────────────────────────────────

/** Which OrderId is currently revealed (top ExecutionFrame), or null. */
function revealedOrderPlanet(wireView: ReturnType<typeof useLiveStore.getState>['wireView']): string | undefined {
  if (!wireView) return undefined
  const top = topFrame(wireView)
  const revealed = top && top['@kind'] === 'ExecutionFrame' ? top.revealed : null
  if (!revealed) return undefined
  const engine = resolveRevealOrderPlanet(revealed, wireView.orderStacks, wireView.orderLocations)
  return engine !== undefined ? engineToUiPlanetId(engine) : undefined
}

/** What (if anything) clicking this planet's order stack would do right now (drives the scene
 *  affordance and the click handler). `reveal` = a legal RevealOrder targets it; `follow` = its
 *  revealed order has legal Execute/TakeEventCard follow-ups. */
export function orderStackActionable(uiPlanetId: string): 'reveal' | 'follow' | null {
  if (!liveModeActive()) return null
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return null
  if (matchRevealOrder(legal, wireView, { uiPlanetId }).candidates.length > 0) return 'reveal'
  if (revealedOrderPlanet(wireView) === uiPlanetId && matchRevealedFollowUp(legal).candidates.length > 0) {
    return 'follow'
  }
  return null
}

/** Handle a click on the top of a planet's order stack. Returns true if it acted (so the scene
 *  can stop the click from also focusing the camera). */
export function handleOrderStackClick(uiPlanetId: string, anchor?: ScreenAnchor): boolean {
  const kind = orderStackActionable(uiPlanetId)
  if (kind === null) return false
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  if (kind === 'reveal') {
    const { candidates } = matchRevealOrder(legal, wireView, { uiPlanetId })
    if (candidates.length === 1) void submitAndReport(candidates[0]!)
    else openChooser(candidates, anchor) // reveal is unambiguous, but be robust to >1
    return true
  }
  // follow-up: Execute / TakeEventCard for the revealed order
  openChooser(matchRevealedFollowUp(legal).candidates, anchor)
  return true
}

// ── planet click → PlaceOrder (§3.5) ─────────────────────────────────────────────────────────

/**
 * Handle a Planning planet click. Camera-focus-on-click was removed (it overlapped with
 * click-to-place-order — a planet click is now exclusively for order placement). Not live, or no
 * legal `PlaceOrder`s for this planet ⇒ no-op. Live + candidates ⇒ a chooser listing the order
 * types only (no extra "focus planet" row).
 */
export function handlePlanetClick(uiPlanetId: string, anchor?: ScreenAnchor): void {
  if (!liveModeActive()) return
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return
  const { candidates } = matchPlaceOrder(legal, index, { uiPlanetId })
  if (candidates.length === 0) return
  openChooser(candidates, anchor)
}

// ── BuildUnit DOM→scene drop (§3.5, M4) ──────────────────────────────────────────────────────

/** Hot-path predicate for a build-tile drop onto a specific area — read synchronously from the
 *  cached legal set + last projected wire view, never a fetch. Used both by the AreaMarkers'
 *  extended `accepts` (the actual hit-test target, via `buildDrop.ts`) and by the reactive
 *  highlight hook (`liveReact.useBuildDropHighlight`). */
export function liveAcceptsBuildDrop(unitDefId: string, toUiPlanetId: string, toAreaIndex: number): boolean {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return false
  return (
    matchBuildUnitDrop(legal, wireView, { unitDefId, toUiPlanetId, toAreaIndex }).candidates.length > 0
  )
}

/** Resolve + act on a build-tile drop onto a specific area: 0 candidates → no-op (belt and
 *  braces — the target wouldn't have accepted the drop otherwise); 1 → `submitAndReport` (which,
 *  since a `BuildUnit` always needsConfirm, routes to `openConfirmFor`); >1 → the chooser (whose
 *  row click also goes through `submitAndReport`, so it still lands on the confirm/editor flow). */
export function submitBuildDrop(unitDefId: string, toUiPlanetId: string, toAreaIndex: number): void {
  const { legal, wireView } = useLiveStore.getState()
  if (!legal || !wireView) return
  const { candidates } = matchBuildUnitDrop(legal, wireView, { unitDefId, toUiPlanetId, toAreaIndex })
  if (candidates.length === 0) return
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return
  }
  openChooser(candidates)
}

// ── Setup area click → PlaceBase / DeclineBasePlacement (§3.5) ────────────────────────────────

/** Handle a Setup area-anchor click. Submits the matching `PlaceBase`; offers
 *  `DeclineBasePlacement` in the chooser when both are legal. Returns true if it acted. */
export function handleSetupAreaClick(uiPlanetId: string, areaIndex: number, anchor?: ScreenAnchor): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  const base = matchPlaceBase(legal, index, { uiPlanetId, areaIndex }).candidates
  const decline = matchDeclineBase(legal).candidates
  const candidates = [...base, ...decline]
  if (candidates.length === 0) return false
  if (candidates.length === 1) {
    void submitAndReport(candidates[0]!)
    return true
  }
  openChooser(candidates, anchor)
  return true
}
