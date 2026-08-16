/**
 * `useHoldToDragPress` — **a finger swipe scrolls; a finger holds, then MOVES, to drag.** The gate
 * the Inventory's technology cards press through, for the live device report:
 *
 * > In the inventory on the technology page, scrolling is very difficult — if the swipe starts on a
 * > card, drag and drop is automatically activated which prevents scrolling. (maybe hold for a bit
 * > longer to enable drag and drop?)
 *
 * Both halves of that were literally true, and they are one defect with two co-operating causes:
 *
 *  1. The technology tile carried `touch-action: none` (as every drag source in
 *     `touchAction.test.ts`'s Table 1 does), so the browser was forbidden from ever scrolling a
 *     gesture that began on a card — and a phone's Inventory panel is ~86px wide, so essentially
 *     every gesture on that page begins on one.
 *  2. `TechnologyTile` called `startDrag` **straight out of `onPointerDown`** — no threshold, no
 *     timer. Touching a card *was* dragging it.
 *
 * So there was no gesture left that could mean "scroll". Fixing only (1) would not have helped:
 * the drag still begins on contact, and the two would then fight over the same finger.
 *
 * ## Scope: the technology page, and deliberately nowhere else
 *
 * `ModelTile` and `ImageTile` render the same `.build-model-tile` class and have the same shape of
 * problem, and this hook was initially wired into all three. **The maintainer scoped it back** —
 * *"we only want this longer hold for better scroll functionality on the technology card page"* —
 * so `TechnologyTile` is the only caller, and `.build-model-tile--card` is the only selector that
 * relaxes `touch-action`. The cost is stated rather than hidden: on the Units / Buildings / Modules
 * / Base pages a swipe that starts on a tile still cannot scroll the panel. That is the shipped
 * behaviour, left alone on purpose. Before wiring a fourth caller in, read that sentence again —
 * this is a scoping decision, not an unfinished rollout.
 *
 * ## Mouse is byte-identical, and that is the load-bearing constraint
 *
 * Only a `'touch'`/`'pen'` pointer holds ({@link isHoldPointer}, whose doc comment explains why the
 * set is named positively). Everything else — a mouse, and any pointer that does not say what it
 * is — calls `begin` synchronously from the pointer-down handler, the exact call the tile made
 * before this hook existed: no timer is armed, nothing is deferred, and `touch-action` does not
 * apply to a mouse at all, so nothing about the desktop gesture moves. This is the capability gate
 * iteration 13 established — `pointerType`, never a breakpoint, never an `isMobile` flag — so a
 * hybrid touchscreen laptop gets the right behaviour per GESTURE rather than per device.
 *
 * ## The touch path — THREE phases, not two
 *
 * On contact, a watch session opens and a timer starts. The gesture passes through *holding* →
 * *armed* → *dragging*, and the middle phase is the whole point:
 *
 * | what the finger does                             | phase   | outcome                          |
 * |---|---|---|
 * | moves past {@link HOLD_TRAVEL_PX} before the hold | holding | abandoned — it was a scroll      |
 * | the browser claims it (`pointercancel`)           | either  | abandoned — it already IS a scroll |
 * | lifts before the hold elapses                     | holding | abandoned — a tap is not a drag  |
 * | rests for {@link HOLD_TO_DRAG_MS}                 | → armed | **nothing visible happens yet**  |
 * | lifts while armed, never having moved             | armed   | abandoned — it was only a preview |
 * | moves past {@link HOLD_TRAVEL_PX} while armed     | → drag  | `begin` fires                    |
 *
 * **Why arming is not beginning** — the second live report, and the reason this file has three
 * phases instead of two:
 *
 * > drag and drop should only begin after moving the finger away from the card it was holding on —
 * > otherwise it conflicts with the "hold for prominent preview"
 *
 * `TechnologyTile` renders a `<Card>`, and `<Card>` opens its prominent preview on its own
 * `LONG_PRESS_MS` hold (`scene/dnd/longPressHover.ts`, iteration 13 M5). When the hold *was* the
 * drag, that preview appeared and was destroyed ~100ms later by the caller's own
 * `setEnlargedCardId(null)` — a flash, not an affordance. Waiting for movement gives each gesture
 * its own unambiguous ending: **hold and keep still** is the preview, **hold and then move** is the
 * drag, and the preview collapses exactly when the drag it was competing with actually starts.
 *
 * Note what the "lifts while armed" row costs: a tap no longer starts a drag. Nothing is lost — a
 * drag that began and ended on the same pixel already released outside the staging rect and snapped
 * back (`BuildDragContext`'s `onUp`), i.e. a tap was already a no-op that ran a whole gesture first.
 *
 * ## Why the hold is LONGER than `LONG_PRESS_MS`, not equal to it
 *
 * Even with the phases separated, the two timers must not fire together: `<Card>`'s preview should
 * be on screen *before* the drag can arm, so the escalation reads in one direction only. Two timers
 * of the same duration started in the same event would race, and the loser would run after the
 * winner. Expressed as `LONG_PRESS_MS + …` rather than as a bare number so the relationship cannot
 * silently drift if either is retuned.
 *
 * ## Suppressing the scroll once the drag is armed
 *
 * `touch-action` is consulted when the gesture STARTS, so a tile that permits panning permits it
 * for the whole gesture — including after the hold has fired. The timer therefore also installs a
 * non-passive `touchmove` listener that calls `preventDefault()`, and removes it when the gesture
 * ends. **It is installed at ARM time, not at `begin` time**, and that ordering is load-bearing now
 * that the two are separate events: the very movement that starts the drag would otherwise be the
 * browser's to claim as a scroll. It can only work because of the shape of the gate above: the
 * browser has not begun scrolling at the moment it is installed (the finger has, by construction,
 * not travelled), and a `touchmove` is cancelable right up until it does.
 *
 * `touchmove` is not one of the four event types `pointerSessionSweep.test.ts` forbids a raw
 * listener for, and deliberately so — this is a scroll suppressor, not a second pointer session.
 * The pointer bookkeeping itself goes through `beginPointerSession` like every other drag system.
 */
import { useCallback, useEffect, useRef } from 'react'
import { beginPointerSession, pointerIdOf } from './pointerSession'
import { LONG_PRESS_MS } from '../../../scene/dnd/longPressHover'

/** How long a finger must rest on a card before the drag ARMS — which is not the same as when it
 *  begins; see this file's header's three-phase table. Strictly greater than `LONG_PRESS_MS` so
 *  `<Card>`'s prominent preview is always on screen first. */
export const HOLD_TO_DRAG_MS = LONG_PRESS_MS + 100

/**
 * The one number that answers *"has this finger moved?"*, used in BOTH phases with opposite
 * consequences — before the hold it means *this was a scroll, let go of it*; after it, *this is the
 * drag, take it*. Deliberately one constant and not two: the question is identical ("is the finger
 * still where it was?") and two tunables would invite them to drift into meaning different things.
 *
 * Larger than `clickVsDrag.ts`'s `DRAG_THRESHOLD_PX` (4) on purpose: that number discriminates a
 * mouse click from a mouse drag, and a resting finger's jitter is bigger than a resting mouse's —
 * at 4px the prominent preview would flicker away under a hand that is merely trying to hold still.
 * Small enough to stay well inside a browser's own touch slop, so a real swipe is abandoned here
 * before the browser has decided anything.
 */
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

    /** Where the finger was when the hold elapsed, i.e. when the gesture became ours. `undefined`
     *  for as long as the hold is still running — so this doubles as the phase flag. */
    let armedAt: PressPoint | undefined

    /** Has the finger left `from` by more than a resting finger's jitter? The SAME predicate reads
     *  both phases, with opposite consequences, and that symmetry is the gesture in one line:
     *  before the hold, "the finger moved" means *this was a scroll*; after it, "the finger moved"
     *  means *this is the drag*. Between the two, a stationary finger belongs to neither — which is
     *  the whole point of the armed phase. */
    const movedFrom = (ev: PointerEvent, from: PressPoint): boolean =>
      Math.abs(ev.clientX - from.clientX) + Math.abs(ev.clientY - from.clientY) > HOLD_TRAVEL_PX

    const onMove = (ev: PointerEvent) => {
      latest = { clientX: ev.clientX, clientY: ev.clientY }
      if (armedAt === undefined) {
        if (movedFrom(ev, { clientX: origin.x, clientY: origin.y })) abort()
        return
      }
      // Armed, and the finger has now left the card it was resting on: this is the drag.
      if (!movedFrom(ev, armedAt)) return
      // The pointer belongs to the drag from here; its own session (`BuildDragContext.startDrag`)
      // takes over, exactly as `useStagingItemPress` hands over at its threshold. The scroll
      // suppressor stays installed and outlives this session — the drag still needs it.
      detach()
      abortRef.current = endSuppression
      beginRef.current(latest)
    }
    // A lift is a tap, and a tap is not a drag (see the header's table). A cancel is the browser
    // taking the gesture for a scroll — the one thing this whole hook exists to allow. Neither
    // commits anything, so both are the same abort; they are named separately because
    // `pointerSessionSweep.test.ts` requires an `onCancel` that is not the commit path, and here
    // NEITHER release is one. Lifting while ARMED is the same: a hold that was only ever a
    // hold — the preview gesture — and it must not leave a drag behind.
    const onUp = () => abort()
    const onCancel = () => abort()

    timer = setTimeout(() => {
      timer = undefined
      // ARM — deliberately NOT `begin`. See this file's header: the drag now waits for the finger
      // to move, so a stationary hold stays a preview.
      armedAt = latest
      // Installed at ARM time, not at `begin` time, and that ordering is load-bearing: the very
      // movement that starts the drag would otherwise be the browser's to claim as a scroll.
      window.addEventListener('touchmove', suppressScroll, { passive: false })
      window.addEventListener('touchend', endSuppression)
      window.addEventListener('touchcancel', endSuppression)
    }, HOLD_TO_DRAG_MS)

    // ⚠ `capture: false` is REQUIRED here, not a preference — see `pointerSession.ts`'s
    // `PointerSessionOptions.capture` for the measured trace. This session only WATCHES the press;
    // the element under the finger is a technology card whose own `<Card>` long-press opens the
    // prominent preview, and capture would retarget every later pointer event away from it —
    // firing an immediate `pointerleave` that cancels the preview, and swallowing the `pointerup`
    // that would have closed the card's press cleanly. The gesture this hook hands over TO
    // (`BuildDragProvider`) owns the pointer properly; a watcher must not.
    detach = beginPointerSession(document.body, pointerId, { onMove, onUp, onCancel }, { capture: false })
  }, [])
}
