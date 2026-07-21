/**
 * Pure math for normalizing a loaded unit `.obj` model to a consistent on-board size and
 * pose, regardless of the scale/origin it was authored at. Three-independent (no `three`
 * import) so it's directly unit-testable — the caller (`useUnitModel`) bakes the returned
 * transform into the model's geometry.
 *
 * Convention: given the model's local-space bounding box and a desired world-space height,
 * compute a uniform `scale` and a post-scale `offset` such that applying
 *   `worldPoint = localPoint * scale + offset`
 * to every vertex yields a model that:
 *   - is exactly `targetHeight` tall along Y (`scale = targetHeight / (max.y - min.y)`),
 *   - is centered on X and Z (the scaled bbox center maps to x=0, z=0), and
 *   - sits on the ground plane (the scaled bbox's min.y maps to y=0).
 * `offset` is applied AFTER scaling — i.e. it is in the already-scaled coordinate space,
 * not the original model space.
 */
export interface Bounds {
  min: { x: number; y: number; z: number }
  max: { x: number; y: number; z: number }
}

export interface ModelTransform {
  scale: number
  offset: { x: number; y: number; z: number }
}

export function unitModelTransform(bounds: Bounds, targetHeight: number): ModelTransform {
  const rawHeight = bounds.max.y - bounds.min.y
  // Degenerate (zero/negative-height, e.g. empty or flat bbox) bounds: don't divide by
  // zero or produce NaN/Infinity — fall back to an identity scale.
  const scale = rawHeight > 0 ? targetHeight / rawHeight : 1

  const scaledMinX = bounds.min.x * scale
  const scaledMaxX = bounds.max.x * scale
  const scaledMinY = bounds.min.y * scale
  const scaledMinZ = bounds.min.z * scale
  const scaledMaxZ = bounds.max.z * scale

  const centerX = (scaledMinX + scaledMaxX) / 2
  const centerZ = (scaledMinZ + scaledMaxZ) / 2

  return {
    scale,
    offset: {
      x: -centerX,
      y: -scaledMinY,
      z: -centerZ,
    },
  }
}
