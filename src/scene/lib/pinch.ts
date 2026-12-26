/**
 * Pure two-finger pinch/twist math (three-independent, no DOM, unit-tested) — the map gesture
 * layer's recognizer core. Deliberately mirrors `orbit.ts`'s discipline: plain functions over
 * point/pair values, nothing here knows about pointer events, React, or the camera controller.
 */
import { ZOOM_WHEEL_SENSITIVITY } from '../sceneConstants'

export interface Point {
  x: number
  y: number
}

/** Two touch points, in a fixed order across a `prev` → `next` pair. Keeping the SAME finger at
 *  the same array index in both is the caller's job (by `pointerId`), not this module's — these
 *  functions only compare the geometry of the two positions given. */
export type TouchPair = readonly [Point, Point]

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/**
 * Multiplicative change in finger separation, `prev` → `next`. `> 1` means the fingers spread
 * apart (the "zoom in" pinch direction); `< 1` means they pinched together; `1` means the
 * separation did not change.
 */
export function pinchScale(prev: TouchPair, next: TouchPair): number {
  const prevDist = distance(prev[0], prev[1])
  if (prevDist === 0) return 1
  return distance(next[0], next[1]) / prevDist
}

/**
 * Change in the angle of the line between the two fingers, `prev` → `next`, in radians, wrapped
 * into `(-π, π]` so a twist through the ±π seam reports the SHORT way around rather than a
 * spurious near-2π jump — the same failure mode `orbit.ts`'s `wrapAzimuth` exists to prevent for
 * the mouse rotate gesture, restated here because this is a one-step delta (not an accumulator),
 * so the wrap is inline rather than a shared call.
 */
export function pinchAngleDelta(prev: TouchPair, next: TouchPair): number {
  const prevAngle = Math.atan2(prev[1].y - prev[0].y, prev[1].x - prev[0].x)
  const nextAngle = Math.atan2(next[1].y - next[0].y, next[1].x - next[0].x)
  let delta = nextAngle - prevAngle
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta <= -Math.PI) delta += Math.PI * 2
  return delta
}

/** Midpoint of the two touch points — the pinch's zoom-toward focus, the same role
 *  `(clientX, clientY)` plays for the wheel listener's `ctrl.zoomAt` call. */
export function pinchCentroid(points: TouchPair): Point {
  return { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
}

/**
 * Convert a pinch's multiplicative `scale` (this event's `pinchScale`) into the additive wheel
 * `deltaY` that `cameraController.zoomAt` / `panZoom.ts`'s `zoomedDistance` expect — calibrated
 * so a pinch and a wheel notch of EQUAL MAGNITUDE change the camera's dolly distance by the SAME
 * ratio.
 */
export function pinchScaleToWheelDelta(scale: number): number {
  if (!(scale > 0)) return 0 // guards 0/negative/NaN — no separation to convert
  // `|| 0` folds `-0` (scale === 1, `-Math.log(1)` is `-0`) back to `0` — a real, signed zero
  // would otherwise compare unequal to the plain `0` every caller and test expects.
  return -Math.log(scale) / ZOOM_WHEEL_SENSITIVITY || 0
}
