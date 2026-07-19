/**
 * Pure 2-D "pip" cluster layout (three-independent, unit-tested) — iteration 3, A4.2.
 * Replaces the old 1-D `rowOffsets` row for multiple unit-group tokens sharing one area:
 * a straight horizontal row overflowed the wedge, so tokens are now clustered like the
 * dots on a die around the area's centroid.
 *
 * Local (x, z) offsets for `n` tokens clustered around an area centroid, spaced by `step`.
 * Patterns mirror die pips:
 *   1 → center; 2 → side-by-side; 3 → triangle (one above two);
 *   4 → 2×2 square; 5 → 4 corners + center; 6 → 2×3; 7+ → grid, row-major, centered.
 * +x = right, +z = toward camera ("down" on the face).
 *
 * Every pattern (including the n≥7 fallback) is centered exactly on (0,0) — the mean of
 * the returned offsets is (0,0) for any n — so the cluster is always symmetric about the
 * area centroid regardless of how many tokens share it.
 */
export interface ClusterOffset {
  x: number
  z: number
}

/** n≥7 fallback: a row-major grid with `ceil(sqrt(n))` columns, re-centered on its own
 *  actual mean so a partial last row (n not a multiple of the column count) still yields
 *  an exactly-centered set. */
function gridOffsets(n: number, step: number): ClusterOffset[] {
  const cols = Math.ceil(Math.sqrt(n))
  const raw = Array.from({ length: n }, (_, i) => ({
    x: (i % cols) * step,
    z: Math.floor(i / cols) * step,
  }))
  const meanX = raw.reduce((sum, p) => sum + p.x, 0) / n
  const meanZ = raw.reduce((sum, p) => sum + p.z, 0) / n
  return raw.map((p) => ({ x: p.x - meanX, z: p.z - meanZ }))
}

export function clusterOffsets(n: number, step: number): ClusterOffset[] {
  if (n <= 0) return []
  switch (n) {
    case 1:
      return [{ x: 0, z: 0 }]
    case 2:
      return [
        { x: -step / 2, z: 0 },
        { x: step / 2, z: 0 },
      ]
    case 3:
      // one above two: top is most-negative z ("up"/toward the back), the pair below it.
      return [
        { x: 0, z: -step },
        { x: -step / 2, z: step / 2 },
        { x: step / 2, z: step / 2 },
      ]
    case 4:
      // 2x2 square, deliberately no point at the exact center.
      return [
        { x: -step / 2, z: -step / 2 },
        { x: step / 2, z: -step / 2 },
        { x: -step / 2, z: step / 2 },
        { x: step / 2, z: step / 2 },
      ]
    case 5:
      // dice-5: a center point plus four symmetric corners.
      return [
        { x: 0, z: 0 },
        { x: -step, z: -step },
        { x: step, z: -step },
        { x: -step, z: step },
        { x: step, z: step },
      ]
    case 6:
      // 2x3 grid (two columns, three rows), like the six-pip die face.
      return [
        { x: -step / 2, z: -step },
        { x: step / 2, z: -step },
        { x: -step / 2, z: 0 },
        { x: step / 2, z: 0 },
        { x: -step / 2, z: step },
        { x: step / 2, z: step },
      ]
    default:
      return gridOffsets(n, step)
  }
}
