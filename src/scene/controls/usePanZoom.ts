/**
 * Drag-pan + wheel-zoom controller (doc 04 §4). Returns R3F pointer handlers to spread
 * onto the GroundPlane; installs a wheel listener on the canvas for zoom-toward-cursor.
 *
 * Precedence (doc 04 §4): a pointer-down on a TOKEN starts a token-drag and stops
 * propagation, so this GroundPlane handler never fires for it; a pointer-down on empty
 * map starts a pan. We also bail if a drag is already active.
 *
 * All continuous values live in the controller's refs — no setState per move (doc 02 §2).
 */
import { useCallback, useEffect, useRef } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import type { Ground } from '../lib/ground'

export function usePanZoom() {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)
  const grab = useRef<Ground | null>(null)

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
