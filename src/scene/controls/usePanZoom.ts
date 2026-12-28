/**
 * Drag-pan + wheel-zoom + right-drag-rotate controller. Returns R3F pointer handlers to spread
 * onto the GroundPlane; installs wheel/contextmenu/right-button-drag listeners on the canvas
 * element.
 *
 * Precedence: a pointer-down on a TOKEN starts a token-drag and stops propagation, so this
 * GroundPlane handler never fires for it; a pointer-down on empty map starts a pan.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { rotationFactor, zoomFactor } from '../../state/settings'
import { azimuthDelta } from '../lib/orbit'
import { beginPointerSession } from '../dnd/pointerSession'
// `scene -> live` is an established edge (`SetupPlacementLayer.tsx` already imports from the
// same module), so this does not cross the `live -> scene` boundary the other way.
import { handleSetupPlacementWheel } from '../../live/liveGestures'
import {
  ROTATE_DRAG_SENSITIVITY,
  DOUBLE_RIGHT_CLICK_MS,
  CLICK_TRAVEL_THRESHOLD_PX,
} from '../sceneConstants'
import type { Ground } from '../lib/ground'
import { isTwoFingerTouchActive } from './useTouchGestures'

export function usePanZoom() {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)
  const grab = useRef<Ground | null>(null)
  const lastRightClick = useRef<{ time: number } | null>(null)

  // Wheel zoom on the canvas element (passive:false so we can preventDefault the scroll) —
  // UNLESS a Setup planet drag is in flight, in which case the wheel rotates the dragged planet
  // among its offered candidates instead.
  useEffect(() => {
    const el = gl.domElement
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (handleSetupPlacementWheel(e.deltaY)) return
      ctrl.zoomAt(e.clientX, e.clientY, e.deltaY * zoomFactor())
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [ctrl, gl])

  // Right-drag rotate (azimuth only — see cameraController.ts's fixed-angle contract for why
  // tilt/distance are untouched). Suppress the browser's context menu on the canvas, so a
  // right-drag rotate never also pops a menu mid-gesture.
  useEffect(() => {
    const el = gl.domElement

    const onContextMenu = (e: MouseEvent) => e.preventDefault()
    el.addEventListener('contextmenu', onContextMenu)

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 2) return
      if (useUiStore.getState().drag) return // a token drag owns the pointer
      if (usePlacementStore.getState().drag) return // a parking->map placement owns the pointer

      let lastX = e.clientX
      let lastY = e.clientY
      let traveled = 0 // total travel (both axes) — click/drag discrimination only;
      // the rotation itself uses ONLY dx.

      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - lastX
        const dy = ev.clientY - lastY
        traveled += Math.abs(dx) + Math.abs(dy)
        lastX = ev.clientX
        lastY = ev.clientY
        if (dx !== 0) ctrl.rotateBy(azimuthDelta(dx, ROTATE_DRAG_SENSITIVITY * rotationFactor()))
      }
      const up = () => {
        // Double-right-click on (near-)empty travel resets the view — a rotated map is easy to
        // get lost in, and this is discoverable-adjacent to the gesture itself.
        if (traveled < CLICK_TRAVEL_THRESHOLD_PX) {
          const now = performance.now()
          const last = lastRightClick.current
          if (last && now - last.time < DOUBLE_RIGHT_CLICK_MS) {
            ctrl.resetView()
            lastRightClick.current = null
          } else {
            lastRightClick.current = { time: now }
          }
        } else {
          lastRightClick.current = null
        }
      }
      // The abort path. A cancelled right-drag leaves the camera at whatever azimuth it reached
      // and, unlike `up`, records NO right-click: an interrupted press must not become half of a
      // double-right-click reset the player never asked for.
      const cancel = () => {
        lastRightClick.current = null
      }
      beginPointerSession(el, e.pointerId, { onMove: move, onUp: up, onCancel: cancel })
    }
    el.addEventListener('pointerdown', onPointerDown)

    return () => {
      el.removeEventListener('contextmenu', onContextMenu)
      el.removeEventListener('pointerdown', onPointerDown)
    }
  }, [ctrl, gl])

  const onPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0) return
      if (useUiStore.getState().drag) return // a token drag owns the pointer
      // Grab the GROUND point under the cursor (works even when the pointer-down landed
      // on a planet disc — we still pan the board, planet-click focus is a low-travel tap).
      const g = ctrl.groundHitFromClient(e.clientX, e.clientY)
      if (!g) return
      grab.current = g

      const move = (ev: PointerEvent) => {
        if (!grab.current) return
        // A second finger joining hands off to the pinch/twist/tap gesture instead of this pan
        // continuing to apply alongside it.
        if (isTwoFingerTouchActive()) return
        ctrl.panGrab(grab.current, ev.clientX, ev.clientY)
      }
      const up = () => {
        grab.current = null
      }
      // The abort path, and it is deliberately IDENTICAL to `up`: drop the grab, leave the
      // camera alone. Kept as its own named function rather than passing `up` twice, so the
      // distinction is visible at the call site and a later edit to one cannot silently change
      // the other.
      const cancel = () => {
        grab.current = null
      }
      beginPointerSession(gl.domElement, e.pointerId, { onMove: move, onUp: up, onCancel: cancel })
    },
    [ctrl, gl],
  )

  return { onPointerDown }
}
