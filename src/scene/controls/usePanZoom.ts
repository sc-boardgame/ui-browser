/**
 * Drag-pan + wheel-zoom + right-drag-rotate controller (doc 04 §4; rotation added
 * iteration5 doc 08). Returns R3F pointer handlers to spread onto the GroundPlane;
 * installs wheel/contextmenu/right-button-drag listeners on the canvas element.
 *
 * Precedence (doc 04 §4): a pointer-down on a TOKEN starts a token-drag and stops
 * propagation, so this GroundPlane handler never fires for it; a pointer-down on empty
 * map starts a pan. We also bail if a drag is already active.
 *
 * Right-drag rotation is installed directly on `gl.domElement` (the same place the wheel
 * listener lives) rather than as an R3F pointer prop: some meshes above GroundPlane
 * (`OrderSlots.tsx`) call `stopPropagation()` on `pointerdown` for ANY button, so an R3F
 * handler on GroundPlane would silently miss a right-press that started on one of them.
 * The canvas-element listener sees every pointerdown regardless of what's under it.
 *
 * All continuous values live in the controller's refs — no setState per move (doc 02 §2).
 */
import { useCallback, useEffect, useRef } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { azimuthDelta } from '../lib/orbit'
import {
  ROTATE_DRAG_SENSITIVITY,
  DOUBLE_RIGHT_CLICK_MS,
  CLICK_TRAVEL_THRESHOLD_PX,
} from '../sceneConstants'
import type { Ground } from '../lib/ground'

export function usePanZoom() {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)
  const grab = useRef<Ground | null>(null)
  const lastRightClick = useRef<{ time: number } | null>(null)

  // Wheel zoom on the canvas element (passive:false so we can preventDefault the scroll).
  useEffect(() => {
    const el = gl.domElement
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      ctrl.zoomAt(e.clientX, e.clientY, e.deltaY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [ctrl, gl])

  // Right-drag rotate (azimuth only — see cameraController.ts's fixed-angle contract for
  // why tilt/distance are untouched). Suppress the browser's context menu on the canvas
  // ONLY (the DOM HUD keeps its normal right-click) — there is no other contextmenu
  // handler anywhere in src/, so right-click currently just pops the browser menu.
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
      // the rotation itself uses ONLY dx (vertical travel is deliberately ignored, see
      // module header / doc 08 §3.2 — that would be tilt, which this feature excludes).

      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - lastX
        const dy = ev.clientY - lastY
        traveled += Math.abs(dx) + Math.abs(dy)
        lastX = ev.clientX
        lastY = ev.clientY
        if (dx !== 0) ctrl.rotateBy(azimuthDelta(dx, ROTATE_DRAG_SENSITIVITY))
      }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)

        // Double-right-click on (near-)empty travel resets the view (doc 08 §5.1) — a
        // rotated map is easy to get lost in, and this is discoverable-adjacent to the
        // gesture itself.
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
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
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
        ctrl.panGrab(grab.current, ev.clientX, ev.clientY)
      }
      const up = () => {
        grab.current = null
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    },
    [ctrl],
  )

  return { onPointerDown }
}
