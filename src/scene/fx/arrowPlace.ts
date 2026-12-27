interface Point {
  x: number
  y: number
}

const STEP_PX = 12
/** Between the arrow and what it may not lie on. */
const CLEAR_PX = 30
const AROUND = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y] as const))

/**
 * Where the arrow to `target` goes: on the way from there to the middle of the map, the first spot
 * where the map is free of panels. Null when the target itself can be seen.
 */
export function arrowPlace(
  target: Point,
  box: { left: number; top: number; width: number; height: number },
  mapVisibleAt: (x: number, y: number) => boolean,
): (Point & { angle: number }) | null {
  const inside = (p: Point, margin: number): boolean =>
    p.x >= box.left + margin &&
    p.x <= box.left + box.width - margin &&
    p.y >= box.top + margin &&
    p.y <= box.top + box.height - margin
  if (inside(target, 0) && mapVisibleAt(target.x, target.y)) return null

  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  const dx = middle.x - target.x
  const dy = middle.y - target.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return null
  const free = (p: Point): boolean =>
    inside(p, CLEAR_PX) &&
    mapVisibleAt(p.x, p.y) &&
    AROUND.every(([x, y]) => mapVisibleAt(p.x + x * CLEAR_PX, p.y + y * CLEAR_PX))
  for (let gone = 0; gone <= length; gone += STEP_PX) {
    const p = { x: target.x + (dx / length) * gone, y: target.y + (dy / length) * gone }
    if (free(p)) return { ...p, angle: Math.atan2(-dy, -dx) }
  }
  return null
}
