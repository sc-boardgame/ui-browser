/**
 * Pure camera-orbit math (three-independent, unit-tested) — the azimuth half of the right-drag
 * rotation gesture. Tilt (encoded in the frozen `CAMERA_OFFSET` base direction) is never touched
 * by anything here: only the X/Z mix of the eye-offset direction changes: azimuth (compass
 * direction) becomes user-controllable while the polar angle (tilt) and dolly distance do not.
 */

export interface XZ {
  x: number
  z: number
}

/** Rotate an XZ point about Y by `phi` (three.js's Y-axis rotation-matrix convention). */
function rotateY(p: XZ, phi: number): XZ {
  if (!phi) return { x: p.x, z: p.z }
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

/**
 * Wrap an angle (radians) into `[-π, π)` — keeps `azimuth` bounded across an arbitrarily
 * long drag/session instead of growing without limit (accumulating float error and
 * eventually losing precision).
 */
export function wrapAzimuth(radians: number): number {
  const twoPi = Math.PI * 2
  let a = radians % twoPi // (-2π, 2π)
  if (a >= Math.PI) a -= twoPi
  if (a < -Math.PI) a += twoPi
  return a
}

/**
 * Rotate the frozen base eye-offset direction (`{ x: 0, y: CAMERA_OFFSET.y, z: CAMERA_OFFSET.z
 * }`, normalized — encodes `CAMERA_TILT_DEG`) about world Y by `azimuth`.
 */
export function rotateOffsetDir(
  base: { x: number; y: number; z: number },
  azimuth: number,
): { x: number; y: number; z: number } {
  const r = rotateY({ x: base.x, z: base.z }, azimuth)
  return { x: r.x, y: base.y, z: r.z }
}

/** Pointer horizontal travel (client px, one pointermove step) -> azimuth delta (radians). */
export function azimuthDelta(dxPixels: number, sensitivity: number): number {
  return dxPixels * sensitivity
}
