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
 *
 * ## [Iteration 13, M2] Pointer sessions — `beginPointerSession`
 *
 * Both of this file's gestures — the left-drag pan and the right-drag rotate — now bind through
 * {@link beginPointerSession} (doc `.../iteration13/02-platform-foundations.md` §4), which adds
 * `pointercancel` + `lostpointercapture` and filters every event by the gesture's own `pointerId`.
 * Only the BOOKKEEPING changed: `panGrab`, `rotateBy`, `zoomAt`, `resetView`, the double-right-click
 * timing and the wheel/contextmenu listeners are untouched, and the mouse paths are byte-identical.
 *
 * **What a cancel means here (doc 02 §4.3).** It clears `grab.current` and **does not rewind the
 * camera.** A cancelled pan is not undone — the camera keeps wherever it got to. Rewinding would be
 * a visible jump, and the pan was never provisional in the first place: every `panGrab` along the
 * way was a real, committed camera move.
 *
 * ## [Iteration 13, M4] Handing off to the two-finger gesture layer
 *
 * The left-drag pan's `move` handler additionally bails while `isTwoFingerTouchActive()`
 * (`useTouchGestures.ts`) is true — see that file's header ("Composing with the EXISTING
 * one-finger pan") for why: without this, a second finger joining a pan would drive BOTH this
 * pan AND the pinch/twist transform from the same finger movement at once. This is the ONE line
 * this milestone adds here; the wheel listener, the right-drag listener, and the contextmenu
 * suppression below are byte-identical to before M4.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { azimuthDelta } from '../lib/orbit'
// [Iteration 13, M2] The shared pointer-session helper — see this file's header and
// `scene/dnd/pointerSession.ts`'s.
import { beginPointerSession } from '../dnd/pointerSession'
// [Iteration 7 follow-up, mousewheel-rotate] Own import line. `handleSetupPlacementWheel` is the
// live-mode-gated decision of whether THIS wheel notch belongs to an in-flight Setup planet drag
// (and, if so, cycles its selected candidate) — see that function's doc comment in
// `liveGestures.ts`. `scene -> live` is an established edge (`SetupPlacementLayer.tsx` already
// imports from the same module), so this does not cross the `live -> scene` boundary the other way.
import { handleSetupPlacementWheel } from '../../live/liveGestures'
import {
  ROTATE_DRAG_SENSITIVITY,
  DOUBLE_RIGHT_CLICK_MS,
  CLICK_TRAVEL_THRESHOLD_PX,
} from '../sceneConstants'
import type { Ground } from '../lib/ground'
// [Iteration 13, M4] Own import line — see this file's header, "Handing off to the two-finger
// gesture layer".
import { isTwoFingerTouchActive } from './useTouchGestures'

export function usePanZoom() {
  const ctrl = useCameraControl()
  const gl = useThree((s) => s.gl)
  const grab = useRef<Ground | null>(null)
  const lastRightClick = useRef<{ time: number } | null>(null)

  // Wheel zoom on the canvas element (passive:false so we can preventDefault the scroll) — UNLESS a
  // Setup planet drag is in flight, in which case the wheel rotates the dragged planet among its
  // offered candidates instead (`handleSetupPlacementWheel`, iteration 7 follow-up). That check is
  // read FRESH on every wheel event straight from `setupPlacementStore`/live-mode state rather than
  // cached in a ref/flag here, so zoom suppression can never get stuck: the moment the drag ends
  // (drop, cancel, or any other exit — `liveGestures.clearSetupPlacementDrag` is the one place that
  // happens, on every exit path), the very next wheel notch sees `dragging` cleared and zooms again,
  // with nothing here to reset. `preventDefault` still always runs — a Setup drag or not, the page
  // itself must never scroll under the canvas.
  useEffect(() => {
    const el = gl.domElement
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (handleSetupPlacementWheel(e.deltaY)) return
      ctrl.zoomAt(e.clientX, e.clientY, e.deltaY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [ctrl, gl])

  // Right-drag rotate (azimuth only — see cameraController.ts's fixed-angle contract for
  // why tilt/distance are untouched). Suppress the browser's context menu on the canvas, so a
  // right-drag rotate never also pops a menu mid-gesture.
  //
  // ⚠️ This is NO LONGER the only contextmenu handler in src/, and the "the DOM HUD keeps its
  // normal right-click" half of what this comment used to say is retired. `hud/ContextMenuSuppressor.tsx`
  // now cancels the event app-wide (everything inside `#app-root` except the console panel and
  // editable fields) — the Android long-press menu has no CSS switch, so the event is the only
  // place to disable it. See `platform/contextMenuPolicy.ts`. This canvas-scoped listener stays:
  // it runs first, it keeps the rotate gesture correct on its own terms if the app-wide policy is
  // ever scoped down, and it is what a reader of this gesture expects to find here.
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
      // [Iteration 13, M2] The abort path. A cancelled right-drag leaves the camera at whatever
      // azimuth it reached (this file's header) and, unlike `up`, records NO right-click: an
      // interrupted press must not become half of a double-right-click reset the player never
      // asked for. Clearing the timestamp is the conservative direction — the next genuine
      // right-click simply starts a fresh pair.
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
        // [Iteration 13, M4] See this file's header. A second finger joining hands off to the
        // pinch/twist/tap gesture instead of this pan continuing to apply alongside it.
        if (isTwoFingerTouchActive()) return
        ctrl.panGrab(grab.current, ev.clientX, ev.clientY)
      }
      const up = () => {
        grab.current = null
      }
      // [Iteration 13, M2 — doc 02 §4.3] The abort path, and it is deliberately IDENTICAL to `up`:
      // drop the grab, leave the camera alone. See this file's header for why a cancelled pan is
      // not rewound. Kept as its own named function rather than passing `up` twice, so the
      // distinction is visible at the call site and a later edit to one cannot silently change the
      // other.
      const cancel = () => {
        grab.current = null
      }
      beginPointerSession(gl.domElement, e.pointerId, { onMove: move, onUp: up, onCancel: cancel })
    },
    [ctrl, gl],
  )

  return { onPointerDown }
}
