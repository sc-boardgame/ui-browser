/**
 * The two-finger map gesture layer (Iteration 13, **M4**; doc
 * `.../iteration13/02-platform-foundations.md` §5.1). Translates a pinch/twist/two-finger-tap on
 * the map canvas onto the EXISTING camera calls the mouse gestures already make:
 *
 *   pinch (change in finger separation)  -> `ctrl.zoomAt`   — the SAME call the wheel makes
 *   twist (change in the fingers' angle) -> `ctrl.rotateBy` — the SAME call right-drag makes
 *   two-finger double-tap                -> `ctrl.resetView` — the SAME call double-right-click makes
 *
 * `cameraController.ts` is NOT modified by this file or anything it calls — its fixed-angle
 * contract (tilt/FOV are not user-controlled) is exactly preserved; only its existing public
 * methods are called.
 *
 * The one-finger case is out of scope HERE by design: a single touch is already the existing
 * `GroundPlane` pan path (`usePanZoom.ts`'s R3F `onPointerDown`), unchanged and not reimplemented.
 * This file only starts a gesture once a SECOND touch pointer joins.
 *
 * ## Composes with M2's `beginPointerSession`, does not bypass it
 *
 * Each of the two fingers in a pair gets its OWN session (`../dnd/pointerSession.ts`): capture,
 * `pointerId` filtering, and `pointercancel`/`lostpointercapture` handling for free. Either
 * finger's session ending disposes the pair as a unit — both disposers are idempotent per M2's
 * contract, so calling an already-disposed one from inside the other's handler is a documented
 * no-op, not a re-entrancy bug (`pointerSession.ts`'s own header).
 *
 * ## Hazard H4 — a drag owns the pointer
 *
 * Doc 04 §5 / doc 02 §5.1's "hard constraint 1": a second finger landing while `uiStore.drag` or
 * `placementStore.drag` is set must start NO camera gesture (a token drag or a parking->map
 * placement drag owns the pointer(s)). Read FRESH from the stores at the moment the second finger
 * would start a pair — not cached — the same discipline `usePanZoom.ts`'s own wheel handler
 * already uses for `handleSetupPlacementWheel`, so this can never get stuck suppressed or
 * un-suppressed relative to the live drag state.
 *
 * ## Composing with the EXISTING one-finger pan — found while implementing, not in the doc's table
 *
 * `02-platform-foundations.md` §5.1's table says a 1-finger drag is "the existing GroundPlane pan
 * path — unchanged, not reimplemented" and stops there. In practice a second finger landing does
 * NOT stop the first finger's pan session: `usePanZoom.ts`'s pan `onPointerDown` has no concept of
 * "another pointer is already panning" and starts an independent `beginPointerSession` for every
 * left-button-shaped press, touch or mouse alike. Without a guard, a genuine pinch would drive
 * BOTH this file's `zoomAt`/`rotateBy` AND the first finger's stale `panGrab` from the SAME finger
 * movement at once — visible camera jitter on every real two-finger gesture. `isTwoFingerTouchActive`
 * below is the fix: a module-scoped flag (this hook mounts exactly once — `MapViewport.tsx`'s own
 * header comment calls it "the ONE and only <Canvas>", so one flag for the whole app is correct,
 * not a shortcut), true for the pair's lifetime and read by `usePanZoom.ts`'s pan `move` handler,
 * which bails while it is true — see that file's own comment at the read site. The first finger's
 * `grab` ref may still get overwritten by the second finger's own `onPointerDown` (both call
 * `ctrl.groundHitFromClient` unconditionally); that is harmless BECAUSE the move-time gate is what
 * actually stops any camera application, not the grab value itself.
 *
 * One accepted trade-off from that same fix: ending a pair disposes BOTH fingers' sessions, even
 * if one finger is still physically down. A later third finger CAN pair with that still-down one
 * only if it generates a fresh `pointerdown` of its own; the still-down finger's continued motion
 * between "the pair ended" and "a new finger arrives" is untracked. This trades a small loss of
 * fluidity (the user must fully release to start a fresh gesture in that corner case) for
 * correctness (no stale-baseline camera jump) — see `finishFinger` below.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { azimuthDelta } from '../lib/orbit'
import {
  pinchScale,
  pinchAngleDelta,
  pinchCentroid,
  pinchScaleToWheelDelta,
  type Point,
  type TouchPair,
} from '../lib/pinch'
import { beginPointerSession } from '../dnd/pointerSession'
import { ROTATE_DRAG_SENSITIVITY, CLICK_TRAVEL_THRESHOLD_PX, DOUBLE_RIGHT_CLICK_MS } from '../sceneConstants'

// Module-scoped — see this file's header ("Composing with the EXISTING one-finger pan"). Starts
// false; only ever set true while `useTouchGestures()` is mounted AND an actual pair is active.
let twoFingerActive = false

/** Whether a two-finger touch gesture (pinch/twist/tap) is currently in progress on the map
 *  canvas. Read by `usePanZoom.ts`'s one-finger pan `move` handler so the two gestures hand off
 *  instead of both applying to the same finger movement at once. */
export function isTwoFingerTouchActive(): boolean {
  return twoFingerActive
}

// Real fingers never hold PERFECTLY still — applying every sub-pixel jitter as a camera move
// would read as visible micro-drift on what the user experiences as a static two-finger press.
// Scoped to this file (not `sceneConstants.ts`, which this milestone does not own) since nothing
// else needs to share these.
const PINCH_SCALE_NOISE_FLOOR = 0.002 // ~0.2% separation change
const PINCH_ANGLE_NOISE_FLOOR = 0.001 // radians

export function useTouchGestures(): void {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)

  useEffect(() => {
    const el = gl.domElement

    // iOS Safari fires these independently of Pointer Events for a two-finger gesture and will
    // page-zoom the whole viewport on top of the map's own zoom (doc 02 §5.1) — the viewport
    // meta's `user-scalable=no` (M1) does not stop it on iOS; only this does.
    const onGestureEvent = (e: Event) => e.preventDefault()
    el.addEventListener('gesturestart', onGestureEvent)
    el.addEventListener('gesturechange', onGestureEvent)
    el.addEventListener('gestureend', onGestureEvent)

    // Live positions of every currently-down TOUCH pointer, keyed by pointerId.
    const touches = new Map<number, Point>()
    // Per-finger cumulative travel (screen px, sum of |dx|+|dy| across moves) since ITS OWN
    // pointerdown — the same shape `usePanZoom.ts`'s right-drag uses for its click/drag
    // discrimination, so a two-finger TAP (both fingers under CLICK_TRAVEL_THRESHOLD_PX) reads
    // the same way a right-click does.
    const travel = new Map<number, number>()
    // The pair currently driving a gesture, and its own live disposers. Null when 0 or 1 finger,
    // or 3+ fingers beyond an already-active pair, are down.
    let pairIds: [number, number] | null = null
    let baseline: TouchPair | null = null
    let disposers: Array<() => void> = []
    let lastTwoFingerTap: { time: number } | null = null

    const currentPair = (): TouchPair | null => {
      if (!pairIds) return null
      const a = touches.get(pairIds[0])
      const b = touches.get(pairIds[1])
      return a && b ? [a, b] : null
    }

    const endPair = (): void => {
      const toDispose = disposers
      disposers = []
      pairIds = null
      baseline = null
      twoFingerActive = false
      toDispose.forEach((d) => d())
    }

    const onMove = (ev: PointerEvent): void => {
      const prev = touches.get(ev.pointerId)
      if (prev) {
        travel.set(
          ev.pointerId,
          (travel.get(ev.pointerId) ?? 0) + Math.abs(ev.clientX - prev.x) + Math.abs(ev.clientY - prev.y),
        )
      }
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })

      const pair = currentPair()
      if (!pair || !baseline) return

      const scale = pinchScale(baseline, pair)
      const angleDelta = pinchAngleDelta(baseline, pair)

      if (Math.abs(scale - 1) > PINCH_SCALE_NOISE_FLOOR) {
        const centroid = pinchCentroid(pair)
        ctrl.zoomAt(centroid.x, centroid.y, pinchScaleToWheelDelta(scale))
      }
      if (Math.abs(angleDelta) > PINCH_ANGLE_NOISE_FLOOR) {
        // Tangential arc length one finger travels for this angle change, at the pair's CURRENT
        // separation radius — converts the twist into the same "pixels of horizontal drag" shape
        // `azimuthDelta` (and the mouse right-drag that calls it) already expects, so twist reuses
        // that ONE conversion instead of a second, independently-tuned rotate-sensitivity knob.
        const radius = Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y) / 2
        const dxEquivalent = angleDelta * radius
        ctrl.rotateBy(azimuthDelta(dxEquivalent, ROTATE_DRAG_SENSITIVITY))
      }

      baseline = pair
    }

    const finishFinger = (cancelled: boolean): void => {
      const ids = pairIds
      if (ids) {
        // Two-finger-TAP detection: BOTH fingers stayed under the click-travel threshold for
        // their entire press, and this is a COMMITTING release — a cancel must not become half of
        // a double-tap reset, the same rule `usePanZoom.ts`'s right-drag cancel already follows
        // for the mouse double-right-click (its own header comment).
        const bothUnderThreshold =
          !cancelled &&
          (travel.get(ids[0]) ?? 0) < CLICK_TRAVEL_THRESHOLD_PX &&
          (travel.get(ids[1]) ?? 0) < CLICK_TRAVEL_THRESHOLD_PX
        touches.delete(ids[0])
        touches.delete(ids[1])
        travel.delete(ids[0])
        travel.delete(ids[1])
        if (bothUnderThreshold) {
          const now = performance.now()
          const last = lastTwoFingerTap
          if (last && now - last.time < DOUBLE_RIGHT_CLICK_MS) {
            ctrl.resetView()
            lastTwoFingerTap = null
          } else {
            lastTwoFingerTap = { time: now }
          }
        } else {
          lastTwoFingerTap = null
        }
      }
      endPair()
    }

    const onPointerDown = (e: PointerEvent): void => {
      if (e.pointerType !== 'touch') return
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })

      if (pairIds || touches.size < 2) return // already mid-gesture, or this is only the 1st finger

      // Hazard H4 — read fresh, not cached (see this file's header).
      if (useUiStore.getState().drag || usePlacementStore.getState().drag) return

      const ids = [...touches.keys()]
      if (ids.length !== 2) return // a stray 3rd+ finger's stale entry — defensive, see header
      pairIds = [ids[0], ids[1]]
      baseline = currentPair()
      if (!baseline) {
        pairIds = null
        return
      }
      twoFingerActive = true

      disposers = [
        beginPointerSession(el, pairIds[0], {
          onMove,
          onUp: () => finishFinger(false),
          onCancel: () => finishFinger(true),
        }),
        beginPointerSession(el, pairIds[1], {
          onMove,
          onUp: () => finishFinger(false),
          onCancel: () => finishFinger(true),
        }),
      ]
    }

    // Cleans up bookkeeping for a touch pointer that lifts WITHOUT ever joining a pair (e.g. a
    // 3rd+ finger, or the lone 1st finger before a 2nd ever arrives) — those never get a
    // `beginPointerSession` from this file, so nothing else would ever clear their `touches`/
    // `travel` entries. A pair's own two fingers are already cleared by `finishFinger`; skip them
    // here so cancelled-vs-committed bookkeeping and the double-tap timer stay `finishFinger`'s
    // job alone.
    const onAnyTouchEnd = (ev: PointerEvent): void => {
      if (ev.pointerType !== 'touch') return
      if (pairIds && (ev.pointerId === pairIds[0] || ev.pointerId === pairIds[1])) return
      touches.delete(ev.pointerId)
      travel.delete(ev.pointerId)
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointerup', onAnyTouchEnd)
    el.addEventListener('pointercancel', onAnyTouchEnd)

    return () => {
      el.removeEventListener('gesturestart', onGestureEvent)
      el.removeEventListener('gesturechange', onGestureEvent)
      el.removeEventListener('gestureend', onGestureEvent)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointerup', onAnyTouchEnd)
      el.removeEventListener('pointercancel', onAnyTouchEnd)
      endPair()
    }
  }, [ctrl, gl])
}
