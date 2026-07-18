/**
 * Pure screen->world helpers for the map's y=0 ground plane.
 *
 * These are deliberately three-independent (plain numbers) so the pan/zoom/drop math
 * is unit-testable without a live Canvas or camera. The R3F glue (turning a live camera
 * + pointer into a ray) lives in the camera controller, which calls into these.
 *
 * This is the reusable screen -> NDC -> ground helper the cross-boundary DOM->Canvas
 * drop (doc 04 §5.4) will reuse — keep it free of any mesh's onPointerMove.
 */

export interface Vec2 {
  x: number
  y: number
}

export interface Ground {
  x: number
  z: number
}

/**
 * Convert a client-space pointer position (clientX/clientY, e.g. from a DOM pointer or
 * wheel event) into normalized device coordinates in [-1, 1], y-up, relative to the
 * canvas bounding rect.
 */
export function screenToNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): Vec2 {
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -(((clientY - rect.top) / rect.height) * 2 - 1),
  }
}

/**
 * Intersect a ray with the infinite plane y=0. Returns the {x,z} hit, or null if the
 * ray is parallel to the plane or points away from it (no forward hit).
 */
export function rayGroundIntersection(
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
): Ground | null {
  if (Math.abs(dir.y) < 1e-9) return null
  const t = -origin.y / dir.y
  if (!Number.isFinite(t) || t < 0) return null
  return { x: origin.x + dir.x * t, z: origin.z + dir.z * t }
}
