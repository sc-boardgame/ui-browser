/**
 * `useLongPressHover` — the shared long-press-as-hover gate for touch/pen pointers.
 *
 * Doc 02 §5.2 names that `hud/common/` path for the new hook, and every `hud/**` caller
 * (`Card.tsx`, `CardHand.tsx`, `StagingModal.tsx`, `CombatCardSlots.tsx`) does still import it
 * from there — but one of the five call sites, `scene/map/tokens/UnitModel.tsx`, lives in
 * `scene/**`, and **`hud/**` may import `scene/**`, never the reverse**.
 *
 * **This hook never decides what "hover" means for a component.**
 */
import { useCallback, useRef } from 'react'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../sceneConstants'

/**
 * Matches `sceneConstants.ts`'s `DOUBLE_RIGHT_CLICK_MS` — the repo's existing precedent for a
 * human-timing constant. Local to this file: nothing else needs it, the way `TOOLTIP_Y_PADDING`
 * in `UnitModel.tsx` is local rather than promoted to a shared constants file for one caller.
 */
export const LONG_PRESS_MS = 400

/** A deliberate press that **opens** something, as opposed to a press that substitutes for hover. */
export const SELECT_PRESS_MS = LONG_PRESS_MS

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
  /** How long the press must be held, in ms. */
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
    // A press that becomes a drag must never fire a hover, and this never restarts once
    // cancelled for this press — only a fresh pointerdown starts a new timer.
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
