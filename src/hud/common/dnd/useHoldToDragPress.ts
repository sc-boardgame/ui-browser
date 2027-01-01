/**
 * `useHoldToDragPress` — **a finger swipe scrolls; a finger holds, then MOVES, to drag.**
 * 1. The technology tile carried `touch-action: none` (as every drag source in
 *   `touchAction.test.ts`'s Table 1 does), so the browser was forbidden from ever scrolling a
 *   gesture that began on a card — and a phone's Inventory panel is ~86px wide, so essentially
 *   every gesture on that page begins on one.
 * 2. `TechnologyTile` called `startDrag` **straight out of `onPointerDown`** — no threshold, no
 *   timer.
 *
 * Fixing only (1) would not have helped: the drag still begins on contact, and the two would
 * then fight over the same finger.
 */
import { useCallback, useEffect, useRef } from 'react'
import { beginPointerSession, pointerIdOf } from './pointerSession'

/**
 * How long a finger must rest on a tile before the drag ARMS — which is not the same as when it
 * begins; see this file's header's three-phase table.
 *
 * **A bare number, and deliberately SHORTER than `longPressHover.ts`'s `LONG_PRESS_MS` (400).**
 */
export const HOLD_TO_DRAG_MS = 300

/**
 * The one number that answers *"has this finger moved?"*, used in BOTH phases with opposite
 * consequences — before the hold it means *this was a scroll, let go of it*; after it, *this is
 * the drag, take it*.
 */
export const HOLD_TRAVEL_PX = 10

/** How steeply a finger has to leave a sideways row to drag, about 30 degrees: a unit is often pulled
 *  out diagonally, while a swipe along the row stays flatter. */
const LEAVES_ROW_SLOPE = 0.6

/**
 * Whether this pointer has to hold. **The polarity here is deliberate and is the opposite of
 * `useLongPressHover`'s**, which no-ops on `'mouse'` and treats everything else as touch.
 * 1. **The failure directions are not symmetric.**
 * 2. **A synthetic `PointerEvent` reports `pointerType: ''`, not `undefined`.**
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
 */
export function useHoldToDragPress(
  begin: (at: PressPoint) => void,
  /** A touch lifted again without moving: a tap. */
  onTap?: () => void,
  /** For a row that only scrolls sideways (see `useSidewaysScroll`): a finger that leaves it up or
   *  down drags at once, without the hold. */
  sidewaysRow = false,
): (e: HoldPressEvent) => void {
  const sidewaysRowRef = useRef(sidewaysRow)
  sidewaysRowRef.current = sidewaysRow
  const onTapRef = useRef(onTap)
  onTapRef.current = onTap
  const beginRef = useRef(begin)
  beginRef.current = begin
  // The in-flight gesture's teardown (watch session + timer + scroll suppressor), so an unmount
  // mid-hold cannot leave a timer armed or a `touchmove` listener installed.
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
    /**
     * Retires the scroll suppressor. Bound to `touchend`/`touchcancel` rather than to a second
     * pointer session: this is the same event family it suppresses, it needs no `pointerId`
     * filter (a second finger's `touchend` ending it early is harmless — the drag is over or
     * nearly so), and, crucially, it takes no pointer capture.
     */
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

    /** Where the finger was when the hold elapsed, i.e. when the gesture became ours. `undefined`
     *  for as long as the hold is still running — so this doubles as the phase flag. */
    let armedAt: PressPoint | undefined

    /**
     * Has the finger left `from` by more than a resting finger's jitter? The SAME predicate
     * reads both phases, with opposite consequences, and that symmetry is the gesture in one
     * line: before the hold, "the finger moved" means *this was a scroll*; after it, "the finger
     * moved" means *this is the drag*.
     */
    const movedFrom = (ev: PointerEvent, from: PressPoint): boolean =>
      Math.abs(ev.clientX - from.clientX) + Math.abs(ev.clientY - from.clientY) > HOLD_TRAVEL_PX

    /** ARM — deliberately NOT `begin`. */
    const arm = (at: PressPoint) => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      armedAt = at
      // Installed at ARM time, not at `begin` time, and that ordering is load-bearing: the very
      // movement that starts the drag would otherwise be the browser's to claim as a scroll.
      window.addEventListener('touchmove', suppressScroll, { passive: false })
      window.addEventListener('touchend', endSuppression)
      window.addEventListener('touchcancel', endSuppression)
    }

    const leavesRow = (ev: PointerEvent): boolean =>
      sidewaysRowRef.current &&
      Math.abs(ev.clientY - origin.y) > Math.abs(ev.clientX - origin.x) * LEAVES_ROW_SLOPE

    const onMove = (ev: PointerEvent) => {
      latest = { clientX: ev.clientX, clientY: ev.clientY }
      if (armedAt === undefined) {
        const start = { clientX: origin.x, clientY: origin.y }
        if (!movedFrom(ev, start)) return
        if (!leavesRow(ev)) {
          abort()
          return
        }
        arm(start)
      } else if (!movedFrom(ev, armedAt)) return
      // Armed, and the finger has now left the card it was resting on: this is the drag.
      // The pointer belongs to the drag from here; its own session (`BuildDragContext.startDrag`)
      // takes over, exactly as `useStagingItemPress` hands over at its threshold. The scroll
      // suppressor stays installed and outlives this session — the drag still needs it.
      detach()
      abortRef.current = endSuppression
      beginRef.current(latest)
    }
    // A lift is a tap, and a tap is not a drag. A cancel is the browser taking the gesture for a
    // scroll — the one thing this whole hook exists to allow. Neither commits anything, so both
    // are the same abort; they are named separately because `pointerSessionSweep.test.ts`
    // requires an `onCancel` that is not the commit path, and here NEITHER release is one.
    const onUp = () => {
      abort()
      onTapRef.current?.()
    }
    const onCancel = () => abort()

    timer = setTimeout(() => arm(latest), HOLD_TO_DRAG_MS)

    // ⚠ `capture: false` is REQUIRED here, not a preference — see `pointerSession.ts`'s
    // `PointerSessionOptions.capture` for the measured trace.
    detach = beginPointerSession(
      document.body,
      pointerId,
      { onMove, onUp, onCancel },
      { capture: false },
    )
  }, [])
}
