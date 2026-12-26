import { describe, it, expect } from 'vitest'
import {
  pinchScale,
  pinchAngleDelta,
  pinchCentroid,
  pinchScaleToWheelDelta,
  type TouchPair,
} from './pinch'
import { ZOOM_WHEEL_SENSITIVITY } from '../sceneConstants'
import { zoomedDistance } from './panZoom'

/** Two points `dist` apart, centered on the origin, with the line between them at `angle`
 *  radians — so `pinchAngleDelta(pair(a0, ...), pair(a1, ...))` is EXACTLY `a1 - a0` (mod wrap),
 *  not just approximately, which is what makes the wrap-boundary tests below exact rather than
 *  "close to". */
function pair(angle: number, dist = 100): TouchPair {
  const dx = (Math.cos(angle) * dist) / 2
  const dy = (Math.sin(angle) * dist) / 2
  return [
    { x: -dx, y: -dy },
    { x: dx, y: dy },
  ]
}

describe('pinchScale', () => {
  it('is 1 when the finger separation is unchanged (a pure translate/rotate)', () => {
    const prev: TouchPair = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]
    const next: TouchPair = [
      { x: 10, y: 10 },
      { x: 110, y: 10 },
    ]
    expect(pinchScale(prev, next)).toBeCloseTo(1)
  })

  it('is >1 when the fingers spread apart', () => {
    const prev = pair(0, 100)
    const next = pair(0, 200)
    expect(pinchScale(prev, next)).toBeGreaterThan(1)
  })

  it('is <1 when the fingers pinch together', () => {
    const prev = pair(0, 100)
    const next = pair(0, 50)
    expect(pinchScale(prev, next)).toBeLessThan(1)
  })

  it('is exactly the ratio of the two separations', () => {
    expect(pinchScale(pair(0, 80), pair(0, 240))).toBeCloseTo(3)
    expect(pinchScale(pair(1.2, 80), pair(1.2, 20))).toBeCloseTo(0.25)
  })

  it('does not divide by zero when the PREV pair is degenerate (coincident points)', () => {
    const prev: TouchPair = [
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ]
    const next: TouchPair = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]
    expect(pinchScale(prev, next)).toBe(1)
  })
})

describe('pinchAngleDelta', () => {
  it('is 0 when the line between the fingers does not rotate', () => {
    const prev: TouchPair = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]
    const next: TouchPair = [
      { x: 20, y: 20 },
      { x: 120, y: 20 },
    ]
    expect(pinchAngleDelta(prev, next)).toBeCloseTo(0)
  })

  it('is unaffected by a change in separation alone (pinch and twist are independent axes)', () => {
    expect(pinchAngleDelta(pair(0, 100), pair(0, 300))).toBeCloseTo(0)
  })

  it('reports a quarter turn exactly', () => {
    expect(pinchAngleDelta(pair(0), pair(Math.PI / 2))).toBeCloseTo(Math.PI / 2)
    expect(pinchAngleDelta(pair(0), pair(-Math.PI / 2))).toBeCloseTo(-Math.PI / 2)
  })

  it('wraps a twist through the +π/-π seam the SHORT way around, not as a near-2π jump', () => {
    // 3.0 rad (~171.9°) -> -3.0 rad (~-171.9°): the raw difference is -6.0, but the two angles
    // are actually close together across the seam — the short way is +0.2831853... (2π - 6.0).
    const delta = pinchAngleDelta(pair(3.0), pair(-3.0))
    expect(delta).toBeCloseTo(Math.PI * 2 - 6.0)
    expect(Math.abs(delta)).toBeLessThan(1) // NOT the unwrapped ~6.0 rad
  })

  it('wraps the other direction across the seam too', () => {
    const delta = pinchAngleDelta(pair(-3.0), pair(3.0))
    expect(delta).toBeCloseTo(-(Math.PI * 2 - 6.0))
    expect(Math.abs(delta)).toBeLessThan(1)
  })
})

describe('pinchCentroid', () => {
  it('is the midpoint of the two touch points', () => {
    expect(
      pinchCentroid([
        { x: 0, y: 0 },
        { x: 100, y: 50 },
      ]),
    ).toEqual({ x: 50, y: 25 })
  })

  it('equals either point when the pair is degenerate', () => {
    expect(
      pinchCentroid([
        { x: 7, y: -3 },
        { x: 7, y: -3 },
      ]),
    ).toEqual({ x: 7, y: -3 })
  })
})

// The done-when item this whole file exists to pin: "pinchScaleToWheelDelta is calibrated so a
// pinch and a wheel notch of equal magnitude produce equal camera distance change — asserted
// directly against ZOOM_WHEEL_SENSITIVITY."
describe('pinchScaleToWheelDelta — calibrated against ZOOM_WHEEL_SENSITIVITY', () => {
  it('maps scale=1 (no pinch motion) to deltaY=0 exactly — no camera change', () => {
    expect(pinchScaleToWheelDelta(1)).toBe(0)
  })

  it('spreading fingers apart (scale > 1) produces a NEGATIVE deltaY, matching wheel-up/zoom-in', () => {
    expect(pinchScaleToWheelDelta(2)).toBeLessThan(0)
  })

  it('pinching together (scale < 1) produces a POSITIVE deltaY, matching wheel-down/zoom-out', () => {
    expect(pinchScaleToWheelDelta(0.5)).toBeGreaterThan(0)
  })

  it('is the exact algebraic inverse of the wheel exponential map, for a range of scales', () => {
    for (const scale of [0.25, 0.5, 0.8, 1, 1.25, 2, 4]) {
      const deltaY = pinchScaleToWheelDelta(scale)
      const ratio = Math.exp(deltaY * ZOOM_WHEEL_SENSITIVITY)
      expect(ratio).toBeCloseTo(1 / scale)
    }
  })

  it('a pinch and a wheel notch of EQUAL MAGNITUDE produce EQUAL camera distance change', () => {
    const distance = 40
    const min = 5
    const max = 500
    // "One wheel notch" — an arbitrary, realistic deltaY.
    const wheelDeltaY = -120
    const afterWheel = zoomedDistance(distance, wheelDeltaY, ZOOM_WHEEL_SENSITIVITY, min, max)

    // The pinch whose magnitude matches that notch: by construction (the derivation in
    // pinch.ts's own doc comment), pinchScaleToWheelDelta is the inverse of the ratio the wheel
    // notch produces, so recovering `scale` from the wheel's own ratio and feeding it back
    // through must reproduce the SAME deltaY, and therefore the same resulting distance.
    const wheelRatio = afterWheel / distance
    const equivalentScale = 1 / wheelRatio
    const pinchDeltaY = pinchScaleToWheelDelta(equivalentScale)
    expect(pinchDeltaY).toBeCloseTo(wheelDeltaY)

    const afterPinch = zoomedDistance(distance, pinchDeltaY, ZOOM_WHEEL_SENSITIVITY, min, max)
    expect(afterPinch).toBeCloseTo(afterWheel)
  })

  it('handles a non-trivial round trip: scale 1.5 in, then scale 1.5 out, returns to start', () => {
    const distance = 40
    const min = 1
    const max = 1000
    const zoomedIn = zoomedDistance(
      distance,
      pinchScaleToWheelDelta(1.5),
      ZOOM_WHEEL_SENSITIVITY,
      min,
      max,
    )
    const backOut = zoomedDistance(
      zoomedIn,
      pinchScaleToWheelDelta(1 / 1.5),
      ZOOM_WHEEL_SENSITIVITY,
      min,
      max,
    )
    expect(backOut).toBeCloseTo(distance)
  })

  it('non-positive or NaN scale is a no-op deltaY rather than -Infinity/NaN', () => {
    expect(pinchScaleToWheelDelta(0)).toBe(0)
    expect(pinchScaleToWheelDelta(-1)).toBe(0)
    expect(pinchScaleToWheelDelta(NaN)).toBe(0)
  })
})
