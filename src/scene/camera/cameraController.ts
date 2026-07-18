/**
 * Imperative camera controller shared by CameraRig, usePanZoom, useDragToken, and the
 * planet-click focus. It owns the camera's look-at target and dolly distance in refs
 * (NOT React state) so pan/zoom/drag never trigger a per-frame re-render (doc 02 §2).
 *
 * Fixed-angle contract: the camera orientation NEVER changes. The offset from the
 * look-at target to the eye is a constant direction (from the frozen CAMERA_OFFSET,
 * which encodes CAMERA_TILT_DEG); only its length (the dolly distance) varies with zoom.
 * Panning translates the target across XZ; the eye follows by the same delta.
 */
import * as THREE from 'three'
import {
  CAMERA_OFFSET,
  CAMERA_MIN_DISTANCE,
  CAMERA_MAX_DISTANCE,
  CAMERA_DEFAULT_FOCUS_DISTANCE,
} from '../constants'
import {
  CAMERA_FOCUS_LERP,
  FOCUS_ARRIVED_EPS_SQ,
  ZOOM_WHEEL_SENSITIVITY,
} from '../sceneConstants'
import { screenToNdc, rayGroundIntersection, type Ground } from '../lib/ground'
import { panDelta, zoomedDistance, zoomTargetShift } from '../lib/panZoom'
import { clampTarget, type MapBounds } from '../lib/mapBounds'

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

export interface CameraController {
  target: THREE.Vector3
  readonly offsetDir: THREE.Vector3
  distance: number
  bounds: MapBounds
  camera: THREE.PerspectiveCamera | null
  dom: HTMLElement | null
  focus: Ground | null

  setBounds(b: MapBounds): void
  /** Ground hit for a client-space pointer position, using the LIVE camera. */
  groundHitFromClient(clientX: number, clientY: number): Ground | null
  /** Grab-the-board pan so `grab` stays under the current pointer. */
  panGrab(grab: Ground, clientX: number, clientY: number): void
  /** Wheel dolly toward the cursor, clamped. */
  zoomAt(clientX: number, clientY: number, deltaY: number): void
  /** Request an eased focus onto a world point, inset-adjusted to the visible region. */
  focusOn(point: Ground): void
  /** Per-frame: ease toward focus (if any) and write the eye transform. Call in useFrame. */
  update(): void
}

function readInset(name: string): number {
  if (typeof window === 'undefined') return 0
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name)
  const n = parseFloat(raw)
  return Number.isFinite(n) ? n : 0
}

export function createCameraController(initialTarget: Ground, bounds: MapBounds): CameraController {
  // Fixed eye direction from the frozen CAMERA_OFFSET (encodes the tilt); only its
  // length (dolly distance) varies. Camera sits above (+Y) and toward the front (+Z).
  const offsetDir = new THREE.Vector3(0, CAMERA_OFFSET.y, CAMERA_OFFSET.z).normalize()

  const ctrl: CameraController = {
    target: new THREE.Vector3(initialTarget.x, 0, initialTarget.z),
    offsetDir,
    distance: CAMERA_DEFAULT_FOCUS_DISTANCE,
    bounds,
    camera: null,
    dom: null,
    focus: null,

    setBounds(b) {
      ctrl.bounds = b
    },

    groundHitFromClient(clientX, clientY) {
      const { camera, dom } = ctrl
      if (!camera || !dom) return null
      const rect = dom.getBoundingClientRect()
      const ndc = screenToNdc(clientX, clientY, rect)
      return groundHit(camera, ndc.x, ndc.y)
    },

    panGrab(grab, clientX, clientY) {
      const cur = ctrl.groundHitFromClient(clientX, clientY)
      if (!cur) return
      const d = panDelta(grab, cur)
      ctrl.focus = null // manual pan cancels a pending focus
      const next = clampTarget({ x: ctrl.target.x + d.x, z: ctrl.target.z + d.z }, ctrl.bounds)
      ctrl.target.set(next.x, 0, next.z)
    },

    zoomAt(clientX, clientY, deltaY) {
      const cursor = ctrl.groundHitFromClient(clientX, clientY)
      const old = ctrl.distance
      const next = zoomedDistance(
        old,
        deltaY,
        ZOOM_WHEEL_SENSITIVITY,
        CAMERA_MIN_DISTANCE,
        CAMERA_MAX_DISTANCE,
      )
      ctrl.distance = next
      if (cursor) {
        const shifted = zoomTargetShift({ x: ctrl.target.x, z: ctrl.target.z }, cursor, old, next)
        const clamped = clampTarget(shifted, ctrl.bounds)
        ctrl.target.set(clamped.x, 0, clamped.z)
      }
    },

    focusOn(point) {
      ctrl.focus = insetAdjustedTarget(ctrl, point)
    },

    update() {
      if (ctrl.focus) {
        const clamped = clampTarget(ctrl.focus, ctrl.bounds)
        ctrl.target.x += (clamped.x - ctrl.target.x) * CAMERA_FOCUS_LERP
        ctrl.target.z += (clamped.z - ctrl.target.z) * CAMERA_FOCUS_LERP
        const dx = clamped.x - ctrl.target.x
        const dz = clamped.z - ctrl.target.z
        if (dx * dx + dz * dz < FOCUS_ARRIVED_EPS_SQ) {
          ctrl.target.set(clamped.x, 0, clamped.z)
          ctrl.focus = null
        }
      }
      const cam = ctrl.camera
      if (!cam) return
      cam.position.copy(ctrl.target).addScaledVector(ctrl.offsetDir, ctrl.distance)
      cam.lookAt(ctrl.target)
    },
  }
  return ctrl
}

/** Raycast a given camera + NDC against y=0. */
function groundHit(camera: THREE.PerspectiveCamera, ndcX: number, ndcY: number): Ground | null {
  const ray = new THREE.Ray()
  ray.origin.setFromMatrixPosition(camera.matrixWorld)
  ray.direction
    .set(ndcX, ndcY, 0.5)
    .unproject(camera)
    .sub(ray.origin)
    .normalize()
  const hit = new THREE.Vector3()
  if (!ray.intersectPlane(GROUND_PLANE, hit)) {
    // Fallback to the pure helper (also handles parallel/away rays with null).
    return rayGroundIntersection(ray.origin, ray.direction)
  }
  return { x: hit.x, z: hit.z }
}

/**
 * Adjust a focus point so the planet lands in the VISIBLE map area (not under a panel).
 * Reuses grab-pan math: pretend the target IS the planet (planet at screen center),
 * then compute the pan that moves it to the visible-region center.
 */
function insetAdjustedTarget(ctrl: CameraController, point: Ground): Ground {
  const { camera, dom } = ctrl
  if (!camera || !dom) return point
  const rect = dom.getBoundingClientRect()

  const leftInset = readInset('--rail-w')
  const topInset = readInset('--topbar-h')
  const bottomInset = readInset('--bottom-h')
  const rightInset = 0

  // Visible-region center in client pixels.
  const cx = rect.left + (leftInset + (rect.width - rightInset)) / 2
  const cy = rect.top + (topInset + (rect.height - bottomInset)) / 2
  const ndcVis = screenToNdc(cx, cy, rect)

  // Hypothetical camera looking at `point` (so `point` is at screen center).
  const tmp = camera.clone()
  tmp.position.set(point.x, 0, point.z).addScaledVector(ctrl.offsetDir, ctrl.distance)
  tmp.lookAt(point.x, 0, point.z)
  tmp.updateMatrixWorld(true)

  const q = groundHit(tmp, ndcVis.x, ndcVis.y)
  if (!q) return point
  // Grab `point`, move it to ndcVis: newTarget = point + (point - q).
  const d = panDelta(point, q)
  return { x: point.x + d.x, z: point.z + d.z }
}
