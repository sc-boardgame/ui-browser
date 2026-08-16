/**
 * `beginPointerSession` — the one piece of pointer listener bookkeeping every drag system in the
 * app routes through (Iteration 13, **M2**; docs `.../iteration13/02-platform-foundations.md` §4).
 *
 * ## Why this module lives in `scene/dnd/` and not where the plan named it
 *
 * [`02-platform-foundations.md`](../../../docs/agents/tasks/iteration13/02-platform-foundations.md)
 * §4.2 names the new file `src/hud/common/dnd/pointerSession.ts`. Two of the eight systems it must
 * serve — `scene/controls/useDragToken.ts` and `scene/controls/usePanZoom.ts` — are in `scene/**`,
 * and **`hud/**` may import `scene/**`, never the reverse** (the forbidden `scene → hud` edge;
 * `docs/design/summarization.md`, `docs/design/ui-design/12-live-map.md` §, and
 * `.../iteration6/08-destroy-targeting.md` §4.1). So the plan's placement is not implementable as
 * written.
 *
 * The repo has already solved this exact problem once, for this exact pair of files:
 * `scene/dnd/clickVsDrag.ts` is `hud/build/placementDrag.ts`'s own `isClickNotDrag` moved down so
 * `useDragToken.ts` could share it, with `placementDrag.ts` re-exporting from here. This module
 * follows that precedent verbatim — the implementation lives here, and
 * `hud/common/dnd/pointerSession.ts` (the path the plan names, and the path every `hud/**` caller
 * imports) re-exports it, so there is one session implementation and not two that drift.
 *
 * Pure listener plumbing: no React, no store reads, no geometry. It exists because seven of the
 * eight drag systems (doc `.../iteration13/01-interaction-inventory.md` §3) shared the identical
 * three defects, and they are one fix repeated, not seven fixes:
 *
 *  - **D2 — no `pointercancel`.** Every system removed its listeners only in `pointerup`. When the
 *    browser claims the gesture (a scroll/zoom guess, a phone call, a notification) `pointerup`
 *    never fires: the listeners stay, the drag state stays set, and on the map `uiStore.drag`
 *    staying set makes `usePanZoom` bail on every subsequent press — the app is wedged until
 *    reload. Safari cancels aggressively, so this is a *reliable* bug on iOS and a *sometimes* bug
 *    on Android (doc 02 §6).
 *  - **D3a — no pointer capture.** On iOS a touch crossing into a scrollable ancestor can be stolen
 *    mid-gesture. `setPointerCapture` pins delivery to one element for the pointer's lifetime.
 *  - **D3b — no `pointerId` filter.** Every system listened on `window` and accepted *any* pointer's
 *    events, so a second finger touching anything ended the drag. That is hazard H13, and it is
 *    what blocks M14's *"one finger drags, one finger presses the rotate button"*.
 *
 * ## The contract
 *
 * `beginPointerSession(target, pointerId, handlers)` binds `pointermove`, `pointerup` and
 * `pointercancel` — plus `lostpointercapture` **only when this session actually captured** (see
 * "Only a capturing session listens for `lostpointercapture`" below) — and returns a disposer.
 *
 * | Event | Routed to | Session after |
 * |---|---|---|
 * | `pointermove` | `onMove` | still live |
 * | `pointerup` | `onUp` — the **committing** release | disposed |
 * | `pointercancel` | `onCancel` — the **aborting** release | disposed |
 * | `lostpointercapture` *(capturing sessions only, and only on the captured element)* | `onCancel` | disposed |
 *
 * **`onCancel` is not `onUp` with a null target.** It must abort, never commit — no submit, no
 * toast, no "miss" (a cancel is not a miss, doc 02 §4.3; hazard H3). Enforcing that is each call
 * site's job; this file only guarantees the routing.
 *
 * ### Every event is filtered by the session's own `pointerId`
 *
 * An event whose `pointerId` is not this session's is ignored outright — not passed to any handler,
 * and specifically not treated as a release. This is the M14 enabler (H13). Two systems
 * (`useDragToken`, `BuildDragContext`) begin their gesture from a store write / an API call rather
 * than from a pointer event, so no id is available to them at all; they pass
 * {@link ADOPT_FIRST_POINTER_ID}, and the session **latches onto the first event it sees** and
 * filters every event after that. Latching on the first event of *any* type (not just
 * `pointermove`) is deliberate: a press-and-release with no movement in between is a legitimate
 * gesture in both of those systems (`useDragToken`'s click-to-open-the-destroy-chooser fork), and
 * refusing to latch on a `pointerup` would silently delete it.
 *
 * ### Capture is best-effort
 *
 * `target.setPointerCapture(pointerId)` runs inside a `try`. Capture can legitimately fail — the
 * element unmounts in the same tick, the pointer is already gone, or (jsdom, every test in this
 * repo) the method does not exist at all. A failure is **non-fatal**: the session falls back to
 * `window` listeners, which is exactly what all eight systems did before M2, so a capture-less
 * environment behaves as it always has. When capture *does* succeed the listeners bind to the
 * captured element instead, which is what makes `pointercancel` delivery reliable and stops a
 * gesture being stolen by a scrollable ancestor on iOS.
 *
 * Capture is skipped entirely for {@link ADOPT_FIRST_POINTER_ID}: there is no id to capture.
 *
 * ### Only a capturing session listens for `lostpointercapture`
 *
 * **`lostpointercapture` bubbles** (Pointer Events §"gotpointercapture"/"lostpointercapture" — both
 * are `bubbles: true`, unlike `pointerenter`/`pointerleave`). A session that fell back to `window`
 * listeners therefore hears *every element in the document* losing capture, for any reason — and
 * `dispose()` below **calls `releasePointerCapture` itself**, so one session ending is broadcast to
 * every other live session as a cancel.
 *
 * That is not hypothetical, it is the bug this guard exists for. The Build overlay's staging area
 * hands one gesture between two sessions mid-drag: `hud/build/placementDrag.ts`'s
 * `useStagingItemPress` opens a *press* session that captures `document.body`, and the moment the
 * press crosses the drag threshold it disposes that session and calls `BuildDragProvider.startDrag`,
 * which opens the *drag* session on `window` (`ADOPT_FIRST_POINTER_ID`, so it never captures). The
 * press session's `dispose()` releases body's capture; the browser queues the resulting
 * `lostpointercapture` and dispatches it at `document.body` immediately **before the next pointer
 * event** — i.e. after the drag session is already bound. It bubbles body → `window`, the drag
 * session takes it for its own cancel, and the staged piece snaps back on the first move: **drag and
 * drop in the staging area does nothing at all.** jsdom implements no pointer capture, so every unit
 * test still passed.
 *
 * The rule that fixes it is the one the event actually means: *losing* capture is only news to
 * whoever *had* it. So the listener is bound only when `setPointerCapture` succeeded, and only on
 * the element this session captured — and it additionally requires `e.target` to be that element,
 * so a descendant's release bubbling up through it is not mistaken for its own.
 *
 * The cost is stated plainly: a session that never captured no longer aborts on the browser's
 * *implicit* touch capture being lost (e.g. its drag source unmounting mid-gesture). That is the
 * pre-M2 behaviour for those sessions, `pointercancel` covers the interruptions that matter, and it
 * is strictly better than cancelling every drag in the app whenever any other one ends.
 *
 * ### The disposer
 *
 * Idempotent, and safe to call from inside any handler — including from `onCancel`, which is the
 * re-entrancy this file's own test pins. It is called *before* the handler runs on `pointerup` /
 * `pointercancel` / `lostpointercapture`, so by the time a call site's `onCancel` body executes the
 * listeners are already gone and its own defensive `dispose()` is a no-op.
 */

/** Pass as `pointerId` when the gesture has no pointer event to take an id from. The session
 *  latches onto the first event it receives and filters every subsequent event by that id. Negative
 *  by construction: a real `PointerEvent.pointerId` is never negative, so this can never collide
 *  with one. */
export const ADOPT_FIRST_POINTER_ID = -1

export interface PointerSessionHandlers {
  onMove: (e: PointerEvent) => void
  /** Committing release. */
  onUp: (e: PointerEvent) => void
  /** Aborting release — browser cancel, interruption, lost capture. MUST leave no state behind. */
  onCancel: (e: PointerEvent) => void
}

/** The `pointerId` to open a session with, for a press event that may or may not carry one. A real
 *  `PointerEvent` (DOM, React synthetic, or R3F `ThreeEvent`) always does; the structural
 *  press-event shapes this repo passes around (`placementDrag.ts`'s `PressEventLike`) may not, and
 *  neither do the hand-rolled fakes its tests build. Falls back to {@link ADOPT_FIRST_POINTER_ID}
 *  rather than guessing `0`, so a session never filters against an id the pointer does not have. */
export function pointerIdOf(e: { pointerId?: number }): number {
  return typeof e.pointerId === 'number' && Number.isFinite(e.pointerId) ? e.pointerId : ADOPT_FIRST_POINTER_ID
}

export interface PointerSessionOptions {
  /**
   * Whether to take pointer capture. Defaults to `true` — every drag system in this repo wants it,
   * for the reasons the header gives (D3a).
   *
   * **Pass `false` when the element under the pointer must keep receiving its OWN pointer events**,
   * and know what you are giving up. Capture RETARGETS every subsequent event for that pointer to
   * the captured element, and the spec fires boundary events to make that consistent: the moment
   * capture is taken, the element the pointer was actually over gets a `pointerleave`, and it never
   * sees the eventual `pointerup` either. For a session that only WATCHES a press — rather than
   * owning the gesture outright — that is destructive rather than protective.
   *
   * [live device defect] That is not hypothetical: `useHoldToDragPress` captured `document.body`
   * while watching a hold on an Inventory technology card, and `<Card>`'s own long-press preview
   * lives on that same card. Measured in headless Chromium, the card's event trace was
   * `pointerenter → pointerdown → pointerleave` — the leave arriving immediately, cancelling the
   * enlarge timer, so the preview could never open while the finger was down; and with no
   * `pointerup` reaching the card either, its press bookkeeping was left half-open across gestures.
   * The reported symptom was *"the prominent preview only updates after letting go, and then stays
   * until I click somewhere else"*, plus *"it only happens after pressing and holding some cards
   * after one another"* — the stale state.
   *
   * A non-capturing session binds on `window` and filters by `pointerId` exactly as a capturing one
   * does; it is the pre-M2 behaviour, still covered by `pointercancel`. What it loses is the
   * header's *"only a capturing session listens for `lostpointercapture`"* abort path — which is
   * the correct trade for a watcher, and the wrong one for a drag.
   */
  capture?: boolean
}

/** Captures `pointerId` on `target` (unless `options.capture` is `false`), binds
 *  move/up/cancel/lostpointercapture, and returns a disposer that is idempotent and safe to call
 *  from any of them. */
export function beginPointerSession(
  target: Element,
  pointerId: number,
  handlers: PointerSessionHandlers,
  options: PointerSessionOptions = {},
): () => void {
  let disposed = false
  // Mutable because of ADOPT_FIRST_POINTER_ID (see the header): a session that opened without an id
  // adopts the first one it sees and is filtered on it from then on.
  let sessionId = pointerId
  let captured = false

  // Best-effort capture. A throw here is expected and non-fatal — see the header.
  if (options.capture !== false && sessionId !== ADOPT_FIRST_POINTER_ID) {
    try {
      const el = target as Element & { setPointerCapture?: (id: number) => void }
      if (typeof el.setPointerCapture === 'function') {
        el.setPointerCapture(sessionId)
        captured = true
      }
    } catch {
      captured = false
    }
  }

  // With capture, events for this pointer are retargeted to the captured element, so binding there
  // is both sufficient and stronger. Without it, `window` — the pre-M2 behaviour, unchanged.
  const host: EventTarget = captured ? target : typeof window !== 'undefined' ? window : target

  /** Whether this event belongs to this session — and, for an as-yet-unlatched session, the moment
   *  it stops being unlatched. */
  const owns = (e: PointerEvent): boolean => {
    if (sessionId === ADOPT_FIRST_POINTER_ID) {
      sessionId = typeof e.pointerId === 'number' && Number.isFinite(e.pointerId) ? e.pointerId : 0
      return true
    }
    return e.pointerId === sessionId
  }

  const onMove = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || !owns(ev)) return
    handlers.onMove(ev)
  }

  const onUp = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || !owns(ev)) return
    dispose() // before the handler: a commit path may not run twice, and may re-enter dispose freely
    handlers.onUp(ev)
  }

  const onCancel = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || !owns(ev)) return
    dispose()
    handlers.onCancel(ev)
  }

  // `lostpointercapture` routes to the same `onCancel` handler (doc 02 §4.2) through its own
  // listener, because it needs one filter the other three do not: the event BUBBLES, so it must be
  // `target`'s own loss of capture and not some descendant's, or some unrelated element's arriving
  // via `window`. See "Only a capturing session listens for `lostpointercapture`" in the header —
  // the `e.target` test is checked BEFORE `owns`, which latches an unlatched session onto whatever
  // it sees first and must not be fed a foreign event.
  const onLostCapture = (e: Event): void => {
    const ev = e as PointerEvent
    if (disposed || ev.target !== target || !owns(ev)) return
    dispose()
    handlers.onCancel(ev)
  }

  function dispose(): void {
    if (disposed) return
    disposed = true
    host.removeEventListener('pointermove', onMove)
    host.removeEventListener('pointerup', onUp)
    host.removeEventListener('pointercancel', onCancel)
    // Bound only in the capturing branch below — kept symmetric with it rather than removed
    // unconditionally, so a listener count on `window` reads the same before and after a session.
    if (captured) host.removeEventListener('lostpointercapture', onLostCapture)
    if (captured) {
      // Releasing fires `lostpointercapture` — harmless, because `disposed` is already true and the
      // listener is already off. Wrapped for the same reason the capture itself is.
      try {
        ;(target as Element & { releasePointerCapture?: (id: number) => void }).releasePointerCapture?.(
          sessionId,
        )
      } catch {
        // already released, or the element is gone — nothing to undo
      }
    }
  }

  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerup', onUp)
  host.addEventListener('pointercancel', onCancel)
  // Capturing sessions only — the header's own section says why, and the `host === target` identity
  // in that branch is what makes `onLostCapture`'s `e.target` test meaningful.
  if (captured) host.addEventListener('lostpointercapture', onLostCapture)

  return dispose
}
