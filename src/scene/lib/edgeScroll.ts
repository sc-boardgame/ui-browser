/**
 * Pure edge-scroll math: how fast the board moves while a piece is dragged near the edge of the
 * map, so a piece can reach planets that were off screen when it was picked up.
 */

/** Width of the band along each edge that scrolls, as a share of the canvas's shorter side. */
const ZONE_FRACTION = 0.1
const ZONE_MIN_PX = 40
const ZONE_MAX_PX = 56
/** Shortest way from standstill to full speed, for a piece picked up right at the edge. */
const FULL_SPEED_MIN_PX = 24
/** Bridges the gaps between two panels in a row, so the edge does not jump back between them. */
const PANEL_GAP_PX = 12

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** The map canvas and the panels that lie over its edges. */
export interface MapView {
  canvas: Rect
  /** Panels by the edge they hang on: where one covers the map, the map ends at the panel. */
  panels: { left: Rect[]; top: Rect[]; bottom: Rect[] }
}

/** Pointer distance to each edge of the map. Negative once the pointer is past it. */
export interface EdgeDistances {
  left: number
  right: number
  top: number
  bottom: number
}

function zoneOf({ width, height }: Rect): number {
  return Math.min(ZONE_MAX_PX, Math.max(ZONE_MIN_PX, Math.min(width, height) * ZONE_FRACTION))
}

const within = (value: number, start: number, size: number) =>
  value >= start - PANEL_GAP_PX && value <= start + size + PANEL_GAP_PX

export function edgeDistances(x: number, y: number, { canvas, panels }: MapView): EdgeDistances {
  // Half the band lies under the panel, half in front of it: a push against the panel scrolls,
  // and as much as possible of the map beside it stays still.
  const under = zoneOf(canvas) / 2
  const right = canvas.left + canvas.width
  const bottom = canvas.top + canvas.height
  const leftEdges = panels.left
    .filter((p) => within(y, p.top, p.height))
    .map((p) => p.left + p.width - under)
  const topEdges = panels.top
    .filter((p) => within(x, p.left, p.width))
    .map((p) => p.top + p.height - under)
  const bottomEdges = panels.bottom
    .filter((p) => within(x, p.left, p.width))
    .map((p) => p.top + under)
  return {
    left: x - Math.max(canvas.left, ...leftEdges),
    right: right - x,
    top: y - Math.max(canvas.top, ...topEdges),
    bottom: Math.min(bottom, ...bottomEdges) - y,
  }
}

/** The farthest the pointer has been from each edge since the piece was picked up. */
export function farthest(a: EdgeDistances, b: EdgeDistances): EdgeDistances {
  return {
    left: Math.max(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.max(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom),
  }
}

/**
 * Scroll speed as a fraction of full speed per screen axis (x right, y down), each in [-1, 1].
 *
 * `reached` narrows the band for a piece picked up inside it: the board only starts to move once
 * the piece is taken closer to that edge, so picking up a unit near the edge moves nothing.
 */
export function edgeScrollVelocity(
  now: EdgeDistances,
  reached: EdgeDistances,
  canvas: Rect,
): { x: number; y: number } {
  const zone = zoneOf(canvas)
  const pull = (edge: keyof EdgeDistances): number => {
    const start = Math.min(zone, reached[edge])
    const depth = start - now[edge]
    if (depth <= 0) return 0
    // Squared, so the outer part of the band only creeps and a piece can still be placed there.
    return Math.min(1, depth / Math.max(start, FULL_SPEED_MIN_PX)) ** 2
  }
  return { x: pull('right') - pull('left'), y: pull('bottom') - pull('top') }
}
