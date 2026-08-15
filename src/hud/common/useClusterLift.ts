/**
 * `useClusterLift` — **tap a card cluster to lift it** (Iteration 14, **M9**; docs
 * `.../iteration14/05-prominent-display-and-touch.md` §4.1, `06-milestones.md` M9, hazards H4–H6).
 *
 * > On mobile: tapping the general card hand area once: same effect as hovering over the general
 * > card area with the mouse.
 *
 * A touchscreen has no hover, so the three bottom-HUD card clusters (the hand, the event-cards
 * strip, the technologies strip) need a touch gesture that drives the SAME `'clusterHover'` tier a
 * mouse drives by simply being over them. This hook is that gesture, in one implementation shared
 * by all three — README commitment 3 (*"one mechanism, three surfaces"*), the same rule
 * `bottomOverflow.ts` and `useCardSelection.ts` already answer to.
 *
 * ## What it replaces
 *
 * Iteration 13 wired `useLongPressHover` onto the hand's CONTAINER, so on touch the cluster lifted
 * after a 400 ms hold. The ask is a **tap**, and 05 §4.1 is explicit that this is a change rather
 * than an addition: the container's long-press is removed, and the hold gesture is re-pointed at
 * the individual CARD (`SELECT_PRESS_MS`, 05 §4.2), where it opens the prominent display.
 *
 * ⚠ CORRECTION [live feedback, *"make the hold duration the same as on the event cards (inventory
 * view)"*]. This paragraph used to end "one element, two press durations, two different meanings —
 * which is exactly why `SELECT_PRESS_MS` (700) is longer than `LONG_PRESS_MS` (400) and not equal
 * to it." **That was wrong on its own terms, and the code now says so**: a cluster tap has NO
 * duration — this hook runs no timer, it only classifies a press that has already ended — so there
 * was never a second duration on a hand card for the card's own hold to be distinguishable from.
 * `SELECT_PRESS_MS` is now an alias of `LONG_PRESS_MS` (see that constant's own doc comment). One
 * element, ONE press duration, and the tap is the gesture that *doesn't* reach it.
 *
 * ## Mouse is untouched — H6, and iteration 13's desktop-identity discipline
 *
 * Every handler here returns immediately for `pointerType === 'mouse'`, so a mouse pointer can
 * never toggle a lift, and the callers' own `onPointerEnter`/`onPointerLeave` keep driving the
 * cluster tier exactly as they did before this milestone. The gate is the POINTER TYPE of the
 * actual gesture — never a viewport width, never a device sniff (H6). A hybrid laptop's mouse gets
 * the hover; the same laptop's touchscreen gets the tap; both work, in the same session, without
 * this file knowing what kind of machine it is on.
 *
 * ## The three ways a press is NOT a tap
 *
 *  1. **It travelled.** Past `CLICK_TRAVEL_THRESHOLD_PX` the gesture is a drag/scroll — the strip
 *     is a horizontal scroll container, so this is a real gesture and not a hypothetical one — and
 *     the release must toggle nothing. This is `scene/sceneConstants.ts`'s existing threshold, the
 *     very one `useLongPressHover` cancels its own timer on: a single travel boundary, so a drag
 *     "neither lifts nor selects" (M9 done-when #2) rather than doing one but not the other. 05
 *     §4.1 points at `scene/dnd/clickVsDrag.ts` for it; that module's `DRAG_THRESHOLD_PX` (4) is
 *     the *parked-item* placement threshold, a different tuning for a different gesture, and using
 *     it here would put the lift and the long-press one pixel apart. "Do not invent a second
 *     threshold" is the instruction, and reusing the long-press's own is the way to honour it.
 *  2. **It opened a card.** A hold past `SELECT_PRESS_MS` fires the card's select while the finger
 *     is still down; the release that follows must not then also toggle the cluster. The caller
 *     signals that with `cancelTap()` (05 §4.1: *"and no long-press select fired on this
 *     pointer"*).
 *  3. **It was cancelled.** `pointercancel` (the browser taking the gesture over for a scroll) and
 *     `pointerleave` end the press without toggling anything.
 *
 * ## Dismissal shares the ONE document listener (H4)
 *
 * A lifted cluster drops when a `pointerdown` lands outside it, and that comes off
 * `useCardSelection`'s single document-level `pointerdown` listener via
 * `subscribeDismissPointerDown` — not a second listener of this hook's own. See that module's
 * header for why the two jobs read the container registry differently and what they must agree on.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { subscribeDismissPointerDown } from './useCardSelection'
import type { LongPressPointerLike } from './useLongPressHover'

export interface UseClusterLiftOptions {
  /** The cluster's own container element — the tap target, and the "inside" region for dismissal.
   *  Read in an effect rather than at call time, exactly as `useCardSelection` reads it. */
  containerRef: RefObject<HTMLElement | null>
  /** A completed tap on the cluster. The caller supplies the toggle, because the three clusters
   *  store their lift differently (`CardHand`'s is one tri-state `CardId | 'cluster' | null`; the
   *  two strips' is a plain boolean) — 05 §4.1 spells the hand's as
   *  `setHovered(prev => prev === null ? 'cluster' : null)`. Passing a toggle rather than a
   *  `lifted` boolean also means this hook holds no copy of the caller's state to go stale. */
  onTap(): void
  /** A `pointerdown` outside this cluster (and outside the enlarged overlay). The caller drops its
   *  lift — `setHovered(null)`. */
  onDismiss(): void
}

export interface ClusterLiftHandlers<E extends LongPressPointerLike> {
  onPointerDown(e: E): void
  onPointerMove(e: E): void
  onPointerUp(e: E): void
  onPointerCancel(e: E): void
  onPointerLeave(e: E): void
  /** Marks the press currently in flight as "not a tap", so its release toggles nothing. Called by
   *  the caller's per-card long-press when it opens the prominent display (reason 2 in the
   *  header). Safe to call when no press is in flight. */
  cancelTap(): void
}

/**
 * Returns pointer handlers to spread onto the cluster's CONTAINER element, alongside the caller's
 * own (mouse-gated) `onPointerEnter`/`onPointerLeave`. Card-level events bubble to the container,
 * which is deliberate: the ask's gesture is *"tapping the general card hand area"*, and a tap that
 * happens to land on a card is still a tap on the area.
 */
export function useClusterLift<E extends LongPressPointerLike>({
  containerRef,
  onTap,
  onDismiss,
}: UseClusterLiftOptions): ClusterLiftHandlers<E> {
  // `undefined` == no press currently tracked. One pointer owns the press, checked on every
  // subsequent event — the identical discipline `longPressHover.ts` and `pointerSession.ts`
  // document at length, for the identical reason (a second finger must not steal or restart it).
  const pointerIdRef = useRef<number | undefined>(undefined)
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  // Set the moment this press stops being a tap (travel, or a long-press select). Never unset
  // within a press: a finger that wandered past the threshold and came back is still not a tap,
  // which mirrors `useLongPressHover`'s "never re-arms" rule.
  const notATapRef = useRef(false)

  // The callbacks live in refs so the returned handlers are referentially stable and the dismissal
  // subscription below is installed exactly once per mount, rather than resubscribing on every
  // render of a component whose `onTap` is a fresh closure (all three callers' are).
  const onTapRef = useRef(onTap)
  onTapRef.current = onTap
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss

  const endPress = useCallback((e: E, tapped: boolean) => {
    if (pointerIdRef.current !== e.pointerId) return
    const wasTap = tapped && !notATapRef.current
    pointerIdRef.current = undefined
    notATapRef.current = false
    if (wasTap) onTapRef.current()
  }, [])

  const handlers = useMemo<ClusterLiftHandlers<E>>(
    () => ({
      onPointerDown(e: E) {
        if (e.pointerType === 'mouse') return
        if (pointerIdRef.current !== undefined) return // a press is already in flight — ignore
        pointerIdRef.current = e.pointerId
        originRef.current = { x: e.clientX, y: e.clientY }
        notATapRef.current = false
      },
      onPointerMove(e: E) {
        if (pointerIdRef.current !== e.pointerId) return
        const dx = e.clientX - originRef.current.x
        const dy = e.clientY - originRef.current.y
        if (Math.hypot(dx, dy) > CLICK_TRAVEL_THRESHOLD_PX) notATapRef.current = true
      },
      onPointerUp(e: E) {
        endPress(e, true)
      },
      onPointerCancel(e: E) {
        endPress(e, false)
      },
      onPointerLeave(e: E) {
        // A touch pointer holds implicit capture, so this arrives only after the `pointerup` that
        // already cleared the press (the id check then discards it). It is bound anyway so a
        // pointer that vanishes some other way cannot leave the press stuck in flight forever,
        // blocking every later tap.
        endPress(e, false)
      },
      cancelTap() {
        notATapRef.current = true
      },
    }),
    [endPress],
  )

  useEffect(
    () =>
      subscribeDismissPointerDown((e) => {
        // Deliberately NOT `pointerType`-gated, unlike every other touch behaviour in this file —
        // 05 §4.1 says "dismiss on a `pointerdown` outside the cluster", full stop, and for a
        // MOUSE this is provably a no-op: a mouse only ever lifts a cluster while it is inside it
        // (`onPointerEnter`), and it has necessarily left it (`onPointerLeave` → rest) before it
        // can press anywhere outside, so `onDismiss` finds the lift already dropped. Gating it
        // would buy nothing and would strand a hybrid laptop's finger-tap lift the moment its user
        // reached for the mouse — the one case where a mouse press outside meets a lifted cluster.
        const el = containerRef.current
        const target = e.target as Node | null
        if (el && target && el.contains(target)) return
        onDismissRef.current()
      }),
    [containerRef],
  )

  return handlers
}
