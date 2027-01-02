/**
 * Pure math for the z-axis route marker (`square.obj`, `ZAxisMarkers.tsx`): sizing the loaded
 * model to a consistent on-board footprint, and orienting it per connector direction so the
 * marker's arrow points outward along the stub.
 */
import type { Direction } from '../../../engine/types'
import { DIRECTION_AXIS, GRID_SPACING, PLANET_DISC_RADIUS, STUB_REACH } from '../../constants'
import {
  Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE,
  Z_AXIS_MARKER_OUTWARD_OFFSET,
  Z_AXIS_MARKER_SIZE,
} from '../../sceneConstants'
import type { Bounds, ModelTransform } from './unitModelGeometry'

export type { Bounds, ModelTransform }

// alpha-test / opacity invariant ( defect fix — the half-placed preview) --------
//
// Kept here (not in `ZAxisMarkers.tsx`) so `zAxisMarkerGeometry.test.ts` can pin the invariant
// with a plain node-environment unit test — `ZAxisMarkers.tsx` pulls in `three`/`@react-three/
// fiber`, which this three-independent module deliberately avoids.
/** The alphaTest threshold every `ZAxisMarkers` caller's `opacity` must stay ABOVE — see the note
 *  above. Comfortably below every opacity this component is ever called with (1 for a real,
 *  placed marker; {@link ZAXIS_HALF_PLACED_OPACITY} for the half-placed Setup preview), while
 *  still safely above 0 so the luma-keyed background (alpha exactly 0) is always discarded. */
export const ZAXIS_MARKER_ALPHA_TEST = 0.05

/**
 * The Setup z-axis gesture's half-placed major-end preview opacity (`SetupPlacementLayer.tsx`'s
 * `ZAxisHalfPlacedMarker`) — the app's established "chosen, not yet confirmed" band. Named and
 * exported here, alongside {@link ZAXIS_MARKER_ALPHA_TEST}, so the two can never drift apart
 * without the regression test below catching it.
 */
export const ZAXIS_HALF_PLACED_OPACITY = 0.45

// --- sizing (mirrors transportModelGeometry.ts's footprint-diameter convention) -------------

export function zAxisMarkerTransform(bounds: Bounds, targetSize: number): ModelTransform {
  const rawWidth = bounds.max.x - bounds.min.x
  const rawDepth = bounds.max.z - bounds.min.z
  const rawSize = Math.max(rawWidth, rawDepth)
  // Degenerate (zero/negative, e.g. empty bounds) footprint: don't divide by zero or produce
  // NaN/Infinity — fall back to an identity scale.
  const scale = rawSize > 0 ? targetSize / rawSize : 1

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

/**
 * Texture coordinates for a point of the tile's top face. The picture's top edge lies at `+z`, so
 * its left edge has to lie at `+x`; otherwise the printed number is mirrored.
 */
export function zAxisMarkerUv(x: number, z: number, { min, max }: Bounds): [number, number] {
  const rangeX = max.x - min.x
  const rangeZ = max.z - min.z
  return [rangeX > 0 ? (max.x - x) / rangeX : 0.5, rangeZ > 0 ? (z - min.z) / rangeZ : 0.5]
}

// --- orientation ------------------------------------------------------------------------------

// Local, minimal duplicate of galaxyLayout.ts's direction-cycle arithmetic (src/scene/** may not
// import src/live/**) — same U→R→D→L cycle, same rotationY sign convention.
const DIR_CYCLE: readonly Direction[] = ['U', 'R', 'D', 'L']
const DIR_INDEX: Record<Direction, number> = { U: 0, R: 1, D: 2, L: 3 }

function oppositeDirection(d: Direction): Direction {
  return DIR_CYCLE[(DIR_INDEX[d] + 2) % 4]
}

function turnsBetween(from: Direction, to: Direction): number {
  return (DIR_INDEX[to] - DIR_INDEX[from] + 4) % 4
}

/** The tile's baseline (no extra yaw) arrow-pointing direction, per `useZAxisMarkerModel.ts`'s
 *  UV convention — see header derivation. */
const BASELINE_ARROW_DIRECTION: Direction = 'U'

/**
 * Screenshot-calibration knob (radians), added to the derived yaw below. Set to `0`: with the
 * half-disc rendered (dome at the connector, arrow toward the flat edge), the product owner
 * wants the arrow pointing ONTO the planet — i.e. the marker reads as "connected to this planet,
 * pointing at it".
 */
const Z_AXIS_MARKER_YAW_ADJUSTMENT = 0

/**
 * Y-rotation (radians) for a z-axis marker attached to a planet's `direction` connector, so its
 * arrow points ONTO the planet (INWARD, toward the planet center along the stub) — the marker
 * reads as connected to and pointing at its planet.
 */
export function zAxisMarkerRotationY(direction: Direction): number {
  const targetArrowDirection = oppositeDirection(direction)
  const quarterTurns = turnsBetween(BASELINE_ARROW_DIRECTION, targetArrowDirection)
  const base = quarterTurns === 0 ? 0 : -quarterTurns * (Math.PI / 2)
  return base + Z_AXIS_MARKER_YAW_ADJUSTMENT
}

// --- placement along the stub (#34 neighbour clearance) --------------------------------------

/**
 * Where a z-axis marker sits along its stub and how deep it is, planet-local.
 *
 * `depthScale` squashes the tile along the stub only.
 */
export function zAxisMarkerPlacement(facesPlanet = false): { reach: number; depthScale: number } {
  const half = Z_AXIS_MARKER_SIZE / 2
  const flatEdge = STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET - half
  const fullReach = flatEdge + half
  if (!facesPlanet) return { reach: fullReach, depthScale: 1 }
  const limit = GRID_SPACING - PLANET_DISC_RADIUS - Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE
  if (fullReach <= limit) return { reach: fullReach, depthScale: 1 }
  return { reach: limit, depthScale: (limit - flatEdge) / half }
}

/** Grid placement of a planet as the scene sees it (`PlanetState`'s `pos` + `rotationY`). */
export interface GridPlanet {
  id: string
  pos: { x: number; z: number }
  rotationY?: number
}

/**
 * Whether `planetId`'s connector in PRINTED `direction` points straight at another planet on the
 * grid (#34). That happens when a planet sits next to a neighbour that has no matching
 * connector: no normal route joins them, the stub stays free, and a z-axis end may be placed on
 * it.
 */
export function stubFacesPlanet(
  planets: readonly GridPlanet[],
  planetId: string,
  direction: Direction,
): boolean {
  const planet = planets.find((p) => p.id === planetId)
  if (!planet) return false
  const axis = DIRECTION_AXIS[direction]
  const phi = planet.rotationY ?? 0
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  const dx = Math.round(axis.x * c + axis.z * s)
  const dz = Math.round(-axis.x * s + axis.z * c)
  const x = planet.pos.x + dx
  const z = planet.pos.z + dz
  return planets.some((p) => p.id !== planetId && p.pos.x === x && p.pos.z === z)
}
