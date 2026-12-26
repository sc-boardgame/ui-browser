/** `useClusterLift` — **tap a card cluster to lift it**. */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { subscribeDismissPointerDown } from './useCardSelection'
import type { LongPressPointerLike } from './useLongPressHover'

export interface UseClusterLiftOptions {
  /** The cluster's own container element — the tap target, and the "inside" region for dismissal.
   *  Read in an effect rather than at call time, exactly as `useCardSelection` reads it. */
  containerRef: RefObject<HTMLElement | null>
  /**
   * A completed tap on the cluster. The caller supplies the toggle, because the three clusters
   * store their lift differently (`CardHand`'s is one tri-state `CardId | 'cluster' | null`; the
   * two strips' is a plain boolean) — 05 §4.1 spells the hand's as `setHovered(prev => prev ===
   * null ? 'cluster': null)`.
   */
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
 * Returns pointer handlers to spread onto the cluster's CONTAINER element, alongside the
 * caller's own (mouse-gated) `onPointerEnter`/`onPointerLeave`.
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
        // Deliberately NOT `pointerType`-gated, unlike every other touch behaviour in this file
        // — 05 §4.1 says "dismiss on a `pointerdown` outside the cluster", full stop, and for a
        // MOUSE this is provably a no-op: a mouse only ever lifts a cluster while it is inside
        // it (`onPointerEnter`), and it has necessarily left it (`onPointerLeave` → rest) before
        // it can press anywhere outside, so `onDismiss` finds the lift already dropped.
        const el = containerRef.current
        const target = e.target as Node | null
        if (el && target && el.contains(target)) return
        onDismissRef.current()
      }),
    [containerRef],
  )

  return handlers
}
