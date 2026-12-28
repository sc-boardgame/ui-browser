/**
 * The two-finger map gesture layer.
 *
 * `cameraController.ts` is NOT modified by this file or anything it calls — its fixed-angle
 * contract (tilt/FOV are not user-controlled) is exactly preserved; only its existing public
 * methods are called.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { rotationFactor, zoomFactor } from '../../state/settings'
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
import {
  ROTATE_DRAG_SENSITIVITY,
  CLICK_TRAVEL_THRESHOLD_PX,
  DOUBLE_RIGHT_CLICK_MS,
} from '../sceneConstants'

// Starts false; only ever set true while `useTouchGestures` is mounted AND an actual pair is
// active.
let twoFingerActive = false

/** Whether a two-finger touch gesture (pinch/twist/tap) is currently in progress on the map
 *  canvas. Read by `usePanZoom.ts`'s one-finger pan `move` handler so the two gestures hand off
 *  instead of both applying to the same finger movement at once. */
export function isTwoFingerTouchActive(): boolean {
  return twoFingerActive
}

// Real fingers never hold PERFECTLY still — applying every sub-pixel jitter as a camera move
// would read as visible micro-drift on what the user experiences as a static two-finger press.
const PINCH_SCALE_NOISE_FLOOR = 0.002 // ~0.2% separation change
const PINCH_ANGLE_NOISE_FLOOR = 0.001 // radians

export function useTouchGestures(): void {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)

  useEffect(() => {
    const el = gl.domElement

    // iOS Safari fires these independently of Pointer Events for a two-finger gesture and will
    // page-zoom the whole viewport on top of the map's own zoom — the viewport meta's
    // `user-scalable=no` does not stop it on iOS; only this does.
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
          (travel.get(ev.pointerId) ?? 0) +
            Math.abs(ev.clientX - prev.x) +
            Math.abs(ev.clientY - prev.y),
        )
      }
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })

      const pair = currentPair()
      if (!pair || !baseline) return

      const scale = pinchScale(baseline, pair)
      const angleDelta = pinchAngleDelta(baseline, pair)

      if (Math.abs(scale - 1) > PINCH_SCALE_NOISE_FLOOR) {
        const centroid = pinchCentroid(pair)
        ctrl.zoomAt(centroid.x, centroid.y, pinchScaleToWheelDelta(scale) * zoomFactor())
      }
      if (Math.abs(angleDelta) > PINCH_ANGLE_NOISE_FLOOR) {
        // Tangential arc length one finger travels for this angle change, at the pair's CURRENT
        // separation radius — converts the twist into the same "pixels of horizontal drag" shape
        // `azimuthDelta` (and the mouse right-drag that calls it) already expects, so twist reuses
        // that ONE conversion instead of a second, independently-tuned rotate-sensitivity knob.
        const radius = Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y) / 2
        const dxEquivalent = angleDelta * radius
        ctrl.rotateBy(azimuthDelta(dxEquivalent, ROTATE_DRAG_SENSITIVITY * rotationFactor()))
      }

      baseline = pair
    }

    const finishFinger = (cancelled: boolean): void => {
      const ids = pairIds
      if (ids) {
        // Two-finger-TAP detection: BOTH fingers stayed under the click-travel threshold for
        // their entire press, and this is a COMMITTING release — a cancel must not become half
        // of a double-tap reset, the same rule `usePanZoom.ts`'s right-drag cancel already
        // follows for the mouse double-right-click.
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
    // `travel` entries.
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
