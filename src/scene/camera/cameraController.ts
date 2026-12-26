/**
 * Imperative camera controller shared by CameraRig, usePanZoom, useDragToken, and the
 * planet-click focus. It owns the camera's look-at target, dolly distance, and azimuth
 * in refs (NOT React state) so pan/zoom/drag/rotate never trigger a per-frame re-render
 * (doc 02 §2).
 *
 * Fixed-angle contract [UPDATED, iteration5 doc 08 — right-drag rotation]: the camera's
 * TILT and dolly distance behavior are unchanged by this feature — panning/zooming never
 * alter the eye's angle above the ground, exactly as before. What changed: AZIMUTH (the
 * compass direction you look from) is now user-controlled via `rotateBy`/`resetView`. The
 * eye still orbits the same cone around the look-at target (radius = `distance`, half-angle
 * fixed by `CAMERA_TILT_DEG`) — `azimuth` just picks WHICH point on that cone the eye sits
 * at. `offsetDir` is no longer a construction-time constant: it is derived by rotating the
 * frozen base direction (from `CAMERA_OFFSET`, still encoding the tilt) about world Y by
 * `azimuth`, recomputed in `rotateBy`/`resetView` (cheap — per pointermove, not per frame)
 * rather than in `update()`, so it stays a plain readable vector for every existing
 * consumer (`update`, `focusOn`, `panGrab`, `zoomAt`) and no per-frame work is added.
 * Panning still translates the target across XZ; the eye still follows by the same delta,
 * at whatever azimuth is currently set.
 *
 * [Iteration 13, M6, doc 03 §7] Map FRAMING (not camera behavior) is aspect-aware: the initial
 * dolly distance and the dolly-OUT clamp both read `CAMERA_DEFAULT_FOCUS_DISTANCE`/
 * `CAMERA_MAX_DISTANCE` through `framing.ts`'s `framingDistance(base, aspect)` against the LIVE
 * canvas aspect (`ctrl.dom`'s `getBoundingClientRect()` — the same canvas element R3F's own
 * ResizeObserver already keeps sized, so no separate resize wiring is needed here), instead of
 * the bare constant. A 16:9-or-wider canvas is unaffected (`framingDistance` is the identity
 * there); a portrait canvas dollies out further so the same world extent stays visible. Tilt/FOV
 * (`CAMERA_TILT_DEG`/`CAMERA_FOV_DEG`) are untouched — this is strictly "same camera, pointed
 * further back". The initial distance can't be framed at construction time (`ctrl.dom` isn't
 * registered until `CameraRig`'s mount effect runs), so it is applied lazily, once, the first
 * time `update()` runs with a live `dom` — see `framedInitialDistance` below.
 */
import * as THREE from 'three'
import {
  CAMERA_OFFSET,
  CAMERA_MIN_DISTANCE,
  CAMERA_MAX_DISTANCE,
  CAMERA_DEFAULT_FOCUS_DISTANCE,
} from '../constants'
import { CAMERA_FOCUS_LERP, FOCUS_ARRIVED_EPS_SQ, ZOOM_WHEEL_SENSITIVITY } from '../sceneConstants'
import { screenToNdc, rayGroundIntersection, type Ground } from '../lib/ground'
import { panDelta, zoomedDistance, zoomTargetShift } from '../lib/panZoom'
import { wrapAzimuth, rotateOffsetDir } from '../lib/orbit'
import { framingDistance, FRAMING_REF_ASPECT } from '../lib/framing'
import { clampTarget, type MapBounds } from '../lib/mapBounds'

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

export interface CameraController {
  target: THREE.Vector3
  readonly offsetDir: THREE.Vector3
  /** Radians, wrapped into [-π, π). 0 = today's fixed view (looking from +Z). */
  azimuth: number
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
  /** Add `deltaRadians` to `azimuth` (wrapping) and re-derive `offsetDir`. Tilt/distance
   *  untouched — see the module header's fixed-angle contract. */
  rotateBy(deltaRadians: number): void
  /** Snap azimuth back to 0 (today's view) — the right-drag gesture's reset affordance. */
  resetView(): void
  /** Per-frame: ease toward focus (if any) and write the eye transform. Call in useFrame. */
  update(): void
}

function readInset(name: string): number {
  if (typeof window === 'undefined') return 0
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name)
  const n = Number.parseFloat(raw)
  return Number.isFinite(n) ? n : 0
}

/** The live map-canvas aspect (width/height), for `framingDistance` (doc 03 §7). Falls back to
 *  the 16:9 reference aspect — `framingDistance`'s identity input — when the canvas isn't
 *  registered yet or hasn't been laid out (zero height), so callers never see Infinity/NaN and
 *  never dolly out further than the tuned distance before real geometry is known. */
function liveAspect(dom: HTMLElement | null): number {
  if (!dom) return FRAMING_REF_ASPECT
  const rect = dom.getBoundingClientRect()
  if (!(rect.height > 0)) return FRAMING_REF_ASPECT
  return rect.width / rect.height
}

export function createCameraController(initialTarget: Ground, bounds: MapBounds): CameraController {
  // Frozen BASE eye direction from CAMERA_OFFSET (encodes the tilt) — never mutated.
  // Camera sits above (+Y) and, at azimuth 0, toward the front (+Z). `ctrl.offsetDir`
  // starts as a copy and is re-derived (rotated about Y by `azimuth`) in rotateBy/
  // resetView; its length (dolly distance) still varies separately via `distance`.
  const baseOffsetDir = new THREE.Vector3(0, CAMERA_OFFSET.y, CAMERA_OFFSET.z).normalize()

  // [M6, doc 03 §7] `ctrl.distance` starts at the 16:9-tuned base value; the first `update()`
  // call after `ctrl.dom` is registered (CameraRig's mount effect) re-frames it once against the
  // LIVE canvas aspect, then never again — a subsequent zoom/dolly is the user's to control.
  let framedInitialDistance = false

  const ctrl: CameraController = {
    target: new THREE.Vector3(initialTarget.x, 0, initialTarget.z),
    offsetDir: baseOffsetDir.clone(),
    azimuth: 0,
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
      // [M6, doc 03 §7] The dolly-OUT clamp is the framed (aspect-aware) max, not the bare
      // frozen constant, so a portrait canvas can zoom out as far as its own framing distance.
      const maxDistance = framingDistance(CAMERA_MAX_DISTANCE, liveAspect(ctrl.dom))
      const next = zoomedDistance(
        old,
        deltaY,
        ZOOM_WHEEL_SENSITIVITY,
        CAMERA_MIN_DISTANCE,
        maxDistance,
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

    rotateBy(deltaRadians) {
      ctrl.azimuth = wrapAzimuth(ctrl.azimuth + deltaRadians)
      const r = rotateOffsetDir(baseOffsetDir, ctrl.azimuth)
      ctrl.offsetDir.set(r.x, r.y, r.z)
    },

    resetView() {
      ctrl.azimuth = 0
      ctrl.offsetDir.copy(baseOffsetDir)
    },

    update() {
      // [M6, doc 03 §7] One-time lazy re-framing: `ctrl.dom` isn't registered until CameraRig's
      // mount effect runs (after `createCameraController` returns), so this is the earliest point
      // the live canvas aspect is knowable. Runs once; a user zoom afterward is never overridden.
      if (!framedInitialDistance && ctrl.dom) {
        ctrl.distance = framingDistance(CAMERA_DEFAULT_FOCUS_DISTANCE, liveAspect(ctrl.dom))
        framedInitialDistance = true
      }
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
  ray.direction.set(ndcX, ndcY, 0.5).unproject(camera).sub(ray.origin).normalize()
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
