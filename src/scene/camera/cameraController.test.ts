/**
 * cameraController. Everything else about the controller (pan/zoom/azimuth math) is covered by
 * `lib/panZoom.test.ts` and `lib/orbit.test.ts`, which this file does not re-test.
 */
import * as THREE from 'three'
import { describe, it, expect } from 'vitest'
import { createCameraController } from './cameraController'
import { framingDistance, FRAMING_REF_ASPECT } from '../lib/framing'
import {
  CAMERA_DEFAULT_FOCUS_DISTANCE,
  CAMERA_MAX_DISTANCE,
  CAMERA_TILT_DEG,
  CAMERA_FOV_DEG,
} from '../constants'
import type { MapBounds } from '../lib/mapBounds'

const BOUNDS: MapBounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }

/** A minimal stand-in for the canvas DOM element: only `getBoundingClientRect` is read. */
function fakeDom(width: number, height: number): HTMLElement {
  return {
    getBoundingClientRect: () => ({
      width,
      height,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON() {
        return this
      },
    }),
  } as unknown as HTMLElement
}

describe('initial distance — lazily framed once ctrl.dom is registered', () => {
  it('stays at the frozen base distance before dom is registered (no camera/canvas yet)', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    expect(ctrl.distance).toBe(CAMERA_DEFAULT_FOCUS_DISTANCE)
    ctrl.update() // no dom yet — must not throw, must not change distance
    expect(ctrl.distance).toBe(CAMERA_DEFAULT_FOCUS_DISTANCE)
  })

  it('is unchanged (exactly) at a 16:9 canvas — desktop framing is byte-identical (hazard H8)', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.dom = fakeDom(1280, 720) // 16:9
    ctrl.update()
    expect(ctrl.distance).toBe(CAMERA_DEFAULT_FOCUS_DISTANCE)
  })

  it('dollies out at a portrait canvas aspect to frame the same world extent', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.dom = fakeDom(393, 852)
    ctrl.update()
    expect(ctrl.distance).toBeCloseTo(framingDistance(CAMERA_DEFAULT_FOCUS_DISTANCE, 393 / 852))
    expect(ctrl.distance).toBeGreaterThan(CAMERA_DEFAULT_FOCUS_DISTANCE)
  })

  it('re-frames only ONCE — a later user zoom is never overridden by another auto-frame', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.dom = fakeDom(393, 852)
    ctrl.update()
    const framed = ctrl.distance
    ctrl.distance = 6 // simulate the user having zoomed in since
    ctrl.update()
    ctrl.update()
    expect(ctrl.distance).toBe(6)
    expect(ctrl.distance).not.toBe(framed)
  })
})

describe('zoomAt — the dolly-out clamp is aspect-aware', () => {
  it('clamps to the bare CAMERA_MAX_DISTANCE at a 16:9 canvas (unchanged from before M6)', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.dom = fakeDom(1280, 720)
    ctrl.camera = null // groundHitFromClient short-circuits without a camera; only distance matters here
    ctrl.zoomAt(0, 0, 1_000_000) // an enormous wheel-down, forces the clamp
    expect(ctrl.distance).toBe(CAMERA_MAX_DISTANCE)
  })

  it('clamps further out at a portrait canvas, past the bare CAMERA_MAX_DISTANCE', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.dom = fakeDom(393, 852)
    ctrl.camera = null
    ctrl.zoomAt(0, 0, 1_000_000)
    const expected = framingDistance(CAMERA_MAX_DISTANCE, 393 / 852)
    expect(ctrl.distance).toBeCloseTo(expected)
    expect(ctrl.distance).toBeGreaterThan(CAMERA_MAX_DISTANCE)
  })

  it('falls back to the 16:9 reference (identity) when dom is not yet registered', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.camera = null
    ctrl.zoomAt(0, 0, 1_000_000)
    expect(ctrl.distance).toBe(framingDistance(CAMERA_MAX_DISTANCE, FRAMING_REF_ASPECT))
    expect(ctrl.distance).toBe(CAMERA_MAX_DISTANCE)
  })
})

describe('the fixed-angle contract is untouched by M6 (doc 03 §7, done-when #3)', () => {
  it('CAMERA_TILT_DEG and CAMERA_FOV_DEG keep their shipped values', () => {
    expect(CAMERA_TILT_DEG).toBe(60)
    expect(CAMERA_FOV_DEG).toBe(40)
  })
})

describe('panByScreen — moves the view in screen directions', () => {
  const at = (azimuth: number) => {
    const ctrl = createCameraController({ x: 0, z: 0 }, BOUNDS)
    ctrl.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 200)
    ctrl.camera.updateProjectionMatrix()
    ctrl.dom = fakeDom(1000, 1000)
    ctrl.rotateBy(azimuth)
    ctrl.panByScreen(0, 0.001) // settles the lazy first framing
    return ctrl
  }

  it.each([0, 0.7, Math.PI / 2, -2.4])(
    'a step right shows ground further right on screen, at azimuth %f',
    (azimuth) => {
      const ctrl = at(azimuth)
      const right = ctrl.groundHitFromClient(700, 500)!
      const centre = ctrl.groundHitFromClient(500, 500)!
      const step = Math.hypot(right.x - centre.x, right.z - centre.z)
      expect(ctrl.panByScreen(step, 0)).toBe(true)
      const now = ctrl.groundHitFromClient(500, 500)!
      expect(now.x).toBeCloseTo(right.x)
      expect(now.z).toBeCloseTo(right.z)
    },
  )

  it.each([0, 0.7, Math.PI / 2, -2.4])(
    'a step down shows ground further down on screen, at azimuth %f',
    (azimuth) => {
      const ctrl = at(azimuth)
      const below = ctrl.groundHitFromClient(500, 700)!
      const centre = ctrl.groundHitFromClient(500, 500)!
      ctrl.panByScreen(0, Math.hypot(below.x - centre.x, below.z - centre.z))
      const now = ctrl.groundHitFromClient(500, 500)!
      expect(now.x).toBeCloseTo(below.x)
      expect(now.z).toBeCloseTo(below.z)
    },
  )

  it('stops at the bounds of the map and says so', () => {
    const ctrl = createCameraController({ x: 0, z: 0 }, { minX: -5, maxX: 5, minZ: -5, maxZ: 5 })
    expect(ctrl.panByScreen(50, 0)).toBe(true)
    expect(ctrl.target.x).toBe(5)
    expect(ctrl.panByScreen(50, 0)).toBe(false)
  })
})
