/**
 * `useHoldToDragPress` — **a finger swipe scrolls; a finger HOLD drags.** The gate the Inventory's
 * tiles press through, for the live device report:
 *
 * > In the inventory on the technology page, scrolling is very difficult — if the swipe starts on a
 * > card, drag and drop is automatically activated which prevents scrolling. (maybe hold for a bit
 * > longer to enable drag and drop?)
 *
 * Both halves of that were literally true, and they are one defect with two co-operating causes:
 *
 *  1. `.build-model-tile` carried `touch-action: none` (as every drag source in
 *     `touchAction.test.ts`'s Table 1 does), so the browser was forbidden from ever scrolling a
 *     gesture that began on a tile — and a phone's Inventory panel is ~86px wide, so essentially
 *     every gesture begins on a tile.
 *  2. The three tiles that render that class (`ModelTile`, `ImageTile`, `TechnologyTile`) each
 *     called `startDrag` **straight out of `onPointerDown`** — no threshold, no timer. Touching a
 *     tile *was* dragging it.
 *
 * So there was no gesture left that could mean "scroll". Fixing only (1) would not have helped:
 * the drag still begins on contact, and the two would then fight over the same finger.
 *
 * ## Mouse is byte-identical, and that is the load-bearing constraint
 *
 * Only a `'touch'`/`'pen'` pointer holds ({@link isHoldPointer}, whose doc comment explains why the
 * set is named positively). Everything else — a mouse, and any pointer that does not say what it
 * is — calls `begin` synchronously from the pointer-down handler, the exact call the three tiles
 * made before this hook existed: no timer is armed, nothing is deferred, and `touch-action` does
 * not apply to a mouse at all, so nothing about the desktop gesture moves. This is the capability
 * gate iteration 13 established — `pointerType`, never a breakpoint, never an `isMobile` flag — so
 * a hybrid touchscreen laptop gets the right behaviour per GESTURE rather than per device.
 *
 * ## The touch path
 *
 * On contact, a watch session opens and a timer starts. Exactly one of four things happens:
 *
 * | what the finger does                          | outcome                                     |
 * |---|---|
 * | moves past {@link HOLD_TRAVEL_PX} first        | abandoned — the gesture was a scroll        |
 * | the browser claims it (`pointercancel`) first  | abandoned — it already IS a scroll          |
 * | lifts first                                    | abandoned — a tap is not a drag             |
 * | stays put for {@link HOLD_TO_DRAG_MS}          | `begin` fires; the drag owns the finger     |
 *
 * The first three are all "not a drag", and none of them commits anything — which is why `begin` is
 * called from the timer alone and never from a release. Note what the third case costs: a tap on a
 * tile no longer starts a drag. Nothing is lost, because a drag that began and ended on the same
 * pixel already released outside the staging rect and snapped back (`BuildDragContext`'s `onUp`),
 * i.e. a tap was already a no-op — it just used to be a no-op that ran a whole gesture first.
 *
 * ## Why the hold is LONGER than `LONG_PRESS_MS`, not equal to it
 *
 * `TechnologyTile` renders a `<Card>`, and `<Card>` already holds for `LONG_PRESS_MS` to open its
 * enlarge preview on touch (`scene/dnd/longPressHover.ts`, iteration 13 M5). Two timers of the same
 * duration started in the same event would race, and the loser would run *after* the drag began.
 * Making this one strictly longer makes the sequence deterministic AND makes it read as a natural
 * escalation: hold → the card enlarges so you can see what you are about to buy; keep holding →
 * the drag arms and the caller collapses that preview itself (`TechnologyTile`'s pre-existing
 * `setEnlargedCardId(null)`, unchanged and now correctly ordered). It is expressed as
 * `LONG_PRESS_MS + …` rather than as a bare number so the relationship cannot silently drift.
 *
 * ## Suppressing the scroll once the drag is armed
 *
 * `touch-action` is consulted when the gesture STARTS, so a tile that permits panning permits it
 * for the whole gesture — including after the hold has fired. The timer therefore also installs a
 * non-passive `touchmove` listener that calls `preventDefault()`, and removes it when the gesture
 * ends. It can only work because of the shape of the gate above: the browser has not begun
 * scrolling at the moment it is installed (the finger has, by construction, not travelled), and a
 * `touchmove` is cancelable right up until it does.
 *
 * `touchmove` is not one of the four event types `pointerSessionSweep.test.ts` forbids a raw
 * listener for, and deliberately so — this is a scroll suppressor, not a second pointer session.
 * The pointer bookkeeping itself goes through `beginPointerSession` like every other drag system.
 */
import { useCallback, useEffect, useRef } from 'react'
import { beginPointerSession, pointerIdOf } from './pointerSession'
import { LONG_PRESS_MS } from '../../../scene/dnd/longPressHover'

/** How long a finger must rest on a tile before the drag arms. Strictly greater than
 *  `LONG_PRESS_MS` — see this file's header for why the ORDER of the two matters. */
export const HOLD_TO_DRAG_MS = LONG_PRESS_MS + 100

/** How far the finger may drift during the hold before the gesture is read as a scroll. Larger
 *  than `clickVsDrag.ts`'s `DRAG_THRESHOLD_PX` (4) on purpose: that number discriminates a mouse
 *  click from a mouse drag, and a resting finger's jitter is bigger than a resting mouse's. Small
 *  enough to stay well inside a browser's own touch slop, so a real swipe is abandoned here before
 *  the browser has decided anything. */
export const HOLD_TRAVEL_PX = 10

/**
 * Whether this pointer has to hold. **The polarity here is deliberate and is the opposite of
 * `useLongPressHover`'s**, which no-ops on `'mouse'` and treats everything else as touch. Two
 * reasons to name the touch types positively instead:
 *
 *  1. **The failure directions are not symmetric.** Mis-classifying a pointer costs
 *     `useLongPressHover` a preview that does not open; it would cost this hook the drag itself.
 *     An unrecognised pointer type therefore falls back to the pre-existing immediate behaviour
 *     rather than to the new gated one — the same "never guess worse than the value you already
 *     had" direction the projection layer takes with unknown fields.
 *  2. **A synthetic `PointerEvent` reports `pointerType: ''`, not `undefined`.** That is what jsdom
 *     constructs, so it is what every one of this repo's component tests dispatches, and under the
 *     other polarity all of them would silently start taking the touch path — testing a gesture no
 *     user performs while leaving the mouse path they mean to cover unexercised.
 */
function isHoldPointer(pointerType: string | undefined): boolean {
  return pointerType === 'touch' || pointerType === 'pen'
}

/** The minimum a press event needs to satisfy. Structural, so a React synthetic pointer event, a
 *  DOM one and an R3F `ThreeEvent` all fit without this module importing any of them — the same
 *  shape (and the same reason) as `placementDrag.ts`'s `PressEventLike`. */
export interface HoldPressEvent {
  clientX: number
  clientY: number
  /** Absent on the structural fakes this repo's tests build ⇒ treated as a mouse, see the header. */
  pointerType?: string
  pointerId?: number
}

/** Where the gesture began — all `begin` ever needed from the event (every call site's use of it is
 *  `startDrag(payload, e.clientX, e.clientY)`), and the only part of it still meaningful once the
 *  timer fires, since the event object itself is long gone by then. */
export interface PressPoint {
  clientX: number
  clientY: number
}

/**
 * Wraps a "start the drag now" callback in the gate described above and returns the
 * `onPointerDown` handler to bind in its place.
 *
 * `begin` is read through a ref at fire time, so the returned handler is referentially stable for
 * the tile's whole lifetime and still closes over the CURRENT props — the same trick
 * `useStagingItemPress` and `BuildDragContext` both already use.
 */
export function useHoldToDragPress(begin: (at: PressPoint) => void): (e: HoldPressEvent) => void {
  const beginRef = useRef(begin)
  beginRef.current = begin
  // The in-flight gesture's teardown (watch session + timer + scroll suppressor), so an unmount
  // mid-hold cannot leave a timer armed or a `touchmove` listener installed.
  //
  // One ref, so a SECOND press on the same tile before the first resolves replaces the first's
  // teardown here. Stated rather than defended against: the orphaned gesture still tears itself
  // down from its own events (its session and its timer are per-call locals), so the only reachable
  // cost is an unmount landing inside two overlapping holds ON ONE TILE — which needs two fingers
  // on the same ~40px box — leaving one timer to fire once into a `startDrag` that is still valid.
  // A map of live gestures would be more machinery than that is worth.
  const abortRef = useRef<() => void>(() => {})
  useEffect(() => () => abortRef.current(), [])

  return useCallback((e: HoldPressEvent) => {
    // ── Anything that is not a finger: unchanged, immediate, no timer. ──
    if (!isHoldPointer(e.pointerType)) {
      beginRef.current({ clientX: e.clientX, clientY: e.clientY })
      return
    }

    // ── Touch / pen: hold to arm. ──
    const pointerId = pointerIdOf(e)
    const origin = { x: e.clientX, y: e.clientY }
    let latest = { clientX: e.clientX, clientY: e.clientY }
    let timer: ReturnType<typeof setTimeout> | undefined
    // Assigned once `beginPointerSession` returns, below; every handler that reads it runs from an
    // event, i.e. long after that.
    let detach: () => void = () => {}

    const suppressScroll = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault()
    }
    /** Retires the scroll suppressor. Bound to `touchend`/`touchcancel` rather than to a second
     *  pointer session: this is the same event family it suppresses, it needs no `pointerId`
     *  filter (a second finger's `touchend` ending it early is harmless — the drag is over or
     *  nearly so), and, crucially, it takes no pointer capture. A capturing session opened here
     *  would release `document.body` when it ended, and `lostpointercapture` BUBBLES — the exact
     *  shape of the regression `pointerSession.ts`'s header documents at length. */
    const endSuppression = () => {
      window.removeEventListener('touchmove', suppressScroll)
      window.removeEventListener('touchend', endSuppression)
      window.removeEventListener('touchcancel', endSuppression)
      abortRef.current = () => {}
    }

    const abort = () => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      endSuppression()
      detach()
    }
    abortRef.current = abort

    const onMove = (ev: PointerEvent) => {
      latest = { clientX: ev.clientX, clientY: ev.clientY }
      // Still within the hold window and the finger has wandered ⇒ this was a scroll, not a drag.
      if (timer === undefined) return
      if (Math.abs(ev.clientX - origin.x) + Math.abs(ev.clientY - origin.y) > HOLD_TRAVEL_PX) abort()
    }
    // A lift is a tap, and a tap is not a drag (see the header's table). A cancel is the browser
    // taking the gesture for a scroll — the one thing this whole hook exists to allow. Neither
    // commits anything, so both are the same abort; they are named separately because
    // `pointerSessionSweep.test.ts` requires an `onCancel` that is not the commit path, and here
    // NEITHER release is one.
    const onUp = () => abort()
    const onCancel = () => abort()

    timer = setTimeout(() => {
      timer = undefined
      // The pointer belongs to the drag from here; its own session (`BuildDragContext.startDrag`)
      // takes over, exactly as `useStagingItemPress` hands over at its threshold.
      detach()
      // Installed BEFORE `begin`, so the very first move of the drag is already suppressed.
      window.addEventListener('touchmove', suppressScroll, { passive: false })
      window.addEventListener('touchend', endSuppression)
      window.addEventListener('touchcancel', endSuppression)
      abortRef.current = endSuppression
      beginRef.current(latest)
    }, HOLD_TO_DRAG_MS)

    detach = beginPointerSession(document.body, pointerId, { onMove, onUp, onCancel })
  }, [])
}
