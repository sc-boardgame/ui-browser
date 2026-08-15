/**
 * `useLongPressHover` — the shared long-press-as-hover gate for touch/pen pointers (Iteration 13,
 * **M5**; doc `.../iteration13/02-platform-foundations.md` §5.2, hazard H5).
 *
 * **This is where the implementation lives, not `hud/common/useLongPressHover.ts`.** Doc 02 §5.2
 * names that `hud/common/` path for the new hook, and every `hud/**` caller (`Card.tsx`,
 * `CardHand.tsx`, `StagingModal.tsx`, `CombatCardSlots.tsx`) does still import it from there — but
 * one of the five call sites, `scene/map/tokens/UnitModel.tsx`, lives in `scene/**`, and
 * **`hud/**` may import `scene/**`, never the reverse** (the forbidden `scene → hud` edge;
 * `docs/design/summarization.md`, `docs/design/ui-design/12-live-map.md`, and
 * `.../iteration6/08-destroy-targeting.md` §4.1). So the plan's placement is not implementable as
 * written, for exactly the reason `scene/dnd/pointerSession.ts`'s own header already documents for
 * `beginPointerSession` (Iteration 13, **M2**) — this file follows that precedent verbatim:
 * `hud/common/useLongPressHover.ts` re-exports from here, so there is one implementation and not
 * two that drift, and the plan's named path is still the one every `hud/**` caller imports from.
 *
 * A touchscreen has no hover. Every one of this repo's five hover affordances (card enlarge,
 * hand-fan spread, the unit name tooltip, the parked-item cost popup, the combat card preview) is
 * wired through `onPointerEnter`/`onPointerOver` and friends, which — for a `pointerType` other
 * than `'mouse'` — fire at the instant of contact, not on a deliberate press. This hook gives
 * touch/pen an explicit substitute: hold for `LONG_PRESS_MS`, and the SAME hover callback the
 * component already has fires; lift, cancel, or leave, and it retracts.
 *
 * **This hook never decides what "hover" means for a component.** It only decides WHEN to call the
 * two callbacks it is handed (`onHoverStart`/`onHoverEnd`) — literally the existing
 * `handlePointerEnter`/`handlePointerLeave` (or equivalent) each of the five call sites already had
 * before this milestone. No call site's own hover logic — its timers, its store writes, its
 * `stopPropagation` — is rewritten; this hook is pure wiring around it.
 *
 * ## Mouse is untouched
 *
 * `pointerType === 'mouse'` is a complete no-op path through every handler below — done-when #1. A
 * mouse pointer never starts a timer, so a caller's pre-existing `onPointerEnter`/`onPointerLeave`
 * (bound alongside this hook's handlers, unchanged) keeps doing exactly what it did before this
 * milestone. That is the desktop-identity guarantee (hazard H8): nothing here can move a single
 * pixel at `hover: hover`.
 *
 * ## H5 — long-press must not compete with drag
 *
 * Every one of the five call sites is either a drag source or sits on one. `onPointerMove` here
 * cancels the pending timer the moment travel exceeds `CLICK_TRAVEL_THRESHOLD_PX` — reusing THIS
 * file's own `sceneConstants.ts`'s existing click-vs-drag threshold rather than inventing a second
 * one (the plan's own explicit instruction — and another reason this belongs next to
 * `clickVsDrag.ts` rather than under `hud/common/`). A press that becomes a drag never starts the
 * timer back up and never calls `onHoverStart`: no card preview opens over the board mid-drag.
 *
 * ## One pointer owns the press
 *
 * A second pointer's `pointerdown` does not steal or restart a press already in flight (mirrors
 * `pointerSession.ts`'s own per-session `pointerId` filter, documented at length in that file's
 * header) — this hook is not built on `beginPointerSession` (it attaches directly to the React
 * pointer props on the SAME element the caller's existing hover handlers are already on, rather
 * than opening a second window-level session), but it follows the identical discipline: every
 * `pointermove`/`pointerup`/`pointercancel`/`pointerleave` is checked against the pointerId that
 * started the tracked press, and an event from any other pointer is ignored outright.
 *
 * ## Retraction is unconditional
 *
 * `onPointerUp`/`onPointerCancel`/`onPointerLeave` all retract (call `onHoverEnd`) for the tracked
 * pointer regardless of whether the long-press timer ever actually fired — done-when #3
 * ("pointercancel retracts the hover, at every call site"). This is safe: every existing
 * `onHoverEnd` callback this hook is handed (`Card.tsx`'s `handlePointerLeave`,
 * `CombatCardSlots.tsx`'s `setHovered(side, null)`, …) is already idempotent against "nothing was
 * ever entered" — calling it once more than strictly necessary costs nothing and closes the window
 * where an interrupted long-press could otherwise leave state stuck.
 */
import { useCallback, useRef } from 'react'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../sceneConstants'

/** Matches `sceneConstants.ts`'s `DOUBLE_RIGHT_CLICK_MS` — the repo's existing precedent for a
 *  human-timing constant (doc 02 §5.2's own instruction: follow that precedent, don't invent a new
 *  style). Local to this file: nothing else needs it, the way `TOOLTIP_Y_PADDING` in
 *  `UnitModel.tsx` is local rather than promoted to a shared constants file for one caller. */
export const LONG_PRESS_MS = 400

/**
 * [Iteration 14, item 4 — docs `.../iteration14/05-prominent-display-and-touch.md` §4.2] A
 * deliberate press that **opens** something, as opposed to a press that substitutes for hover.
 *
 * Longer than `LONG_PRESS_MS` so the two are distinguishable on the same element (a hand card
 * carries both: the cluster it sits in lifts on a tap, and the card itself opens on a hold), and
 * short enough not to feel stuck. The ask says *"pressing and holding on a specific card (1sec or
 * so)"*; see `08-open-questions.md` Q7 for why 700 rather than 1000.
 */
export const SELECT_PRESS_MS = 700

/** The minimal event shape this hook needs — satisfied structurally by a DOM `PointerEvent` /
 *  React `PointerEvent<T>` directly, and by an R3F `ThreeEvent<PointerEvent>` directly too (its
 *  `Properties<PointerEvent>` intersection already carries all four fields). Callers never need to
 *  adapt their event objects. */
export interface LongPressPointerLike {
  pointerId: number
  pointerType: string
  clientX: number
  clientY: number
}

export interface UseLongPressHoverOptions<E extends LongPressPointerLike> {
  /** The component's existing "hover start" callback (e.g. `handlePointerEnter`,
   *  `handlePointerOver`, `() => setHovered(side, id)`) — called, unmodified, after `LONG_PRESS_MS`
   *  of a non-mouse press that has not travelled past `CLICK_TRAVEL_THRESHOLD_PX`. */
  onHoverStart: (e: E) => void
  /** The component's existing "hover end" callback — called on `pointerup`/`pointercancel`/
   *  `pointerleave` for the pointer this hook is tracking (see the header — unconditionally,
   *  whether or not `onHoverStart` ever actually fired for that press). */
  onHoverEnd: (e: E) => void
  /**
   * [Iteration 14] How long the press must be held, in ms. **Optional, and it defaults to
   * `LONG_PRESS_MS`** — which is the whole point of it being optional: all five iteration-13 call
   * sites (`Card.tsx`, `CardHand.tsx`, `StagingModal.tsx`, `CombatCardSlots.tsx`,
   * `UnitModel.tsx`) stay byte-identical and `useLongPressHover.test.tsx` passes unmodified
   * (M9 done-when #1). Iteration 14's "hold a card to OPEN it" gesture passes `SELECT_PRESS_MS`
   * (05 §4.2); nothing else passes anything.
   */
  pressMs?: number
}

export interface LongPressHoverHandlers<E extends LongPressPointerLike> {
  onPointerDown: (e: E) => void
  onPointerMove: (e: E) => void
  onPointerUp: (e: E) => void
  onPointerCancel: (e: E) => void
  onPointerLeave: (e: E) => void
}

/** Returns pointer handlers to spread onto the SAME element the caller's own hover handlers are
 *  bound to (see the header — this hook adds a second, gated trigger; it never replaces the
 *  existing one). */
export function useLongPressHover<E extends LongPressPointerLike>({
  onHoverStart,
  onHoverEnd,
  pressMs = LONG_PRESS_MS,
}: UseLongPressHoverOptions<E>): LongPressHoverHandlers<E> {
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // `undefined` == no press currently tracked. Set on a (non-mouse) pointerdown, cleared on
  // up/cancel/leave — see the header's "one pointer owns the press".
  const pointerIdRef = useRef<number | undefined>(undefined)
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

  const clearTimer = () => {
    if (timerRef.current !== undefined) clearTimeout(timerRef.current)
    timerRef.current = undefined
  }

  const onPointerDown = useCallback(
    (e: E) => {
      if (e.pointerType === 'mouse') return
      if (pointerIdRef.current !== undefined) return // a press is already in flight — ignore
      pointerIdRef.current = e.pointerId
      originRef.current = { x: e.clientX, y: e.clientY }
      clearTimer()
      timerRef.current = setTimeout(() => {
        timerRef.current = undefined
        onHoverStart(e)
      }, pressMs)
    },
    [onHoverStart, pressMs],
  )

  const onPointerMove = useCallback((e: E) => {
    if (pointerIdRef.current !== e.pointerId) return
    const dx = e.clientX - originRef.current.x
    const dy = e.clientY - originRef.current.y
    // H5: the FIRST move past the click/drag threshold cancels the timer outright. A press that
    // becomes a drag must never fire a hover, and this never restarts once cancelled for this
    // press — only a fresh pointerdown starts a new timer.
    if (Math.hypot(dx, dy) > CLICK_TRAVEL_THRESHOLD_PX) clearTimer()
  }, [])

  const endPress = useCallback(
    (e: E) => {
      if (pointerIdRef.current !== e.pointerId) return
      clearTimer()
      pointerIdRef.current = undefined
      onHoverEnd(e)
    },
    [onHoverEnd],
  )

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: endPress,
    onPointerCancel: endPress,
    onPointerLeave: endPress,
  }
}
