/**
 * Pure math for the z-axis route marker (`square.obj`, `ZAxisMarkers.tsx`): sizing the loaded
 * model to a consistent on-board footprint, and orienting it per connector direction so the
 * marker's arrow points outward along the stub (docs .../06-assets-and-data.md §4;
 * `assets/main/shared/marker/planetary/z-axis/<color>.jpg`).
 *
 * Three-independent (no `three` import) so both pieces are directly unit-testable — the caller
 * (`useZAxisMarkerModel.ts` for the size, `ZAxisMarkers.tsx` for the rotation) bakes/derives the
 * transforms below.
 *
 * ── how the ART maps onto the tile (baseline, before any yaw) ───────────────────────────────
 * [Screenshot fix, half-disc shape] `useZAxisMarkerModel.ts` no longer uses `square.obj`'s own
 * authored (partial, box-atlas) UVs — that crop lost the marker's actual rounded half-disc
 * SILHOUETTE (it rendered as a solid colored square). Instead it maps the FULL 1024² z-axis jpg
 * onto the box's TOP face via a fresh planar-projected UV: `u` from local `x` (no mirror — keeps
 * the jpg's z-level NUMBER un-mirrored), `v` from local `z`. `useZAxisMarkerTexture.ts` then keys
 * the jpg's solid-black background to transparent by luminance, so only the actual half-disc
 * pixels render (`lumaAlphaKey.ts`).
 *
 * Opening the real `z-axis/<color>.jpg` directly: the half-disc's flat/diameter edge is flush
 * against the image's very BOTTOM row, arrow tip at that same edge, dome curving up to the
 * image's vertical middle; the image's top half is solid black (keyed transparent).
 *
 * Three.js's default `Texture.flipY = true` keeps the OBJ convention (v = 0 → the image's bottom
 * row as normally viewed, v = 1 → the top row — see `orderMarkerAssets.ts`'s header for the same
 * fact independently re-derived against `hexagon.obj`). Combined with `useZAxisMarkerModel.ts`'s
 * `v` = local `z` mapping: local z = −(half-width) lands at v = 0 (the image's bottom row — the
 * flat edge / arrow tip) and z = +(half-width) lands at v = 1 (top row, black). So in the tile's
 * own baseline (no extra yaw) local frame, the arrow points toward local −Z, the SAME axis vector
 * as `Direction` `'U'` (`DIRECTION_AXIS.U = {x:0, z:-1}`) — unchanged by the shape fix above, since
 * that fix only changed WHICH UVs are used, not the v-vs-z direction convention.
 *
 * ── the per-direction Y-rotation ─────────────────────────────────────────────────────────────
 * A marker attached to a planet's `dir` connector sits (planet-local) at `DIRECTION_AXIS[dir] *
 * STUB_REACH`. The product owner's call (screenshot-verified — see
 * `Z_AXIS_MARKER_YAW_ADJUSTMENT` below): the arrow must point OUTWARD, AWAY from the planet
 * center, along the stub — i.e. toward `DIRECTION_AXIS[dir]` itself. Since the baseline (no extra
 * yaw) arrow already points along `DIRECTION_AXIS['U']`, the BASE yaw below is however many
 * quarter-turns carry `'U'` onto `oppositeDirection(dir)` around the same `U→R→D→L` cycle
 * `galaxyLayout.ts` uses, converted to a `rotationY` with that SAME sign convention
 * (`-quarterTurns · π/2` — proven against `AreaMarkers.tsx`'s own `rotateY` in
 * `galaxyLayout.test.ts`; duplicated here in miniature since `src/scene/**` may not import
 * `src/live/**`) — that base value alone would point the arrow INWARD; the constant `π` in
 * `Z_AXIS_MARKER_YAW_ADJUSTMENT` below is what turns it the other 180° to point OUTWARD instead.
 *
 * Worked example: `dir = 'D'` ⇒ base target `'U'` ⇒ 0 turns ⇒ base `rotationY = 0`, PLUS the `π`
 * adjustment ⇒ final `rotationY = π` (a marker on the D stub needs a half-turn from the inward
 * baseline to point outward, back down the D stub). `dir = 'U'` ⇒ base target `'D'` ⇒ 2 turns ⇒
 * base `rotationY = -π`, PLUS `π` ⇒ final `rotationY = 0` (already outward before the adjustment;
 * the two half-turns cancel).
 *
 * `Z_AXIS_MARKER_YAW_ADJUSTMENT` is the one screenshot-calibration knob (mirrors
 * `TRANSPORT_COIN_FLIP_X`'s own "one knob" convention). [Screenshot fix] The product owner
 * confirmed against the running app that the arrow pointed INWARD (toward the connector) with
 * this constant at `0` — wrong; they want it pointing OUTWARD (away from the planet, along the
 * stub) instead. Set to `Math.PI` to flip every marker's yaw by the needed extra half-turn.
 * Leave the base per-direction derivation above alone — only this constant changes. Accepted
 * trade-off (product owner's call): the arrow and the z-level number are one baked image, so this
 * rigid 180° yaw rotates the digit too — it now reads upright from the planet side rather than
 * the outward side. Do NOT try to mirror/decouple the digit; a mirror would flip the glyph.
 */
import type { Direction } from '../../../engine/types'
import { DIRECTION_AXIS, GRID_SPACING, PLANET_DISC_RADIUS, STUB_REACH } from '../../constants'
import {
  Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE,
  Z_AXIS_MARKER_OUTWARD_OFFSET,
  Z_AXIS_MARKER_SIZE,
  Z_AXIS_MINOR_MARKER_SCALE,
} from '../../sceneConstants'
import type { Bounds, ModelTransform } from './unitModelGeometry'

export type { Bounds, ModelTransform }

// --- alpha-test / opacity invariant (Iteration 7 defect fix — the half-placed preview) --------
//
// `ZAxisMarkers.tsx`'s material combines `transparent: true` with a hard `alphaTest` cutoff (a
// binary 0/255 luma-keyed texture, so a fragment is either fully background or fully marker — see
// that file's header). three.js's fixed shader chain multiplies the material's own `opacity`
// uniform into the fragment's alpha BEFORE the alphaTest comparison runs
// (`diffuseColor.a = opacity * texelColor.a`, then `if (diffuseColor.a < alphaTest) discard`). So
// alphaTest is really being tested against `opacity × textureAlpha`, not against the texture's raw
// alpha alone — any caller passing an `opacity` BELOW the threshold has every one of its fragments
// discarded, rendering nothing at all, not merely "faint".
//
// That is exactly what broke the Setup z-axis gesture's half-placed major-end preview
// (`SetupPlacementLayer.tsx`'s `ZAxisHalfPlacedMarker`): it renders the real marker art at reduced
// opacity so "I have chosen this end" reads as the same object that will land there, but the
// opacity it used (0.45) sat BELOW the alphaTest threshold that had only ever been tuned against
// the real marker's opacity of 1 (0.5) — so the preview was rendered completely invisible, not
// dimly visible, and only the REAL marker (opacity 1, once the second end submits) ever showed.
//
// Kept here (not in `ZAxisMarkers.tsx`) so `zAxisMarkerGeometry.test.ts` can pin the invariant
// with a plain node-environment unit test — `ZAxisMarkers.tsx` pulls in `three`/`@react-three/
// fiber`, which this three-independent module deliberately avoids (see this file's own header).
/** The alphaTest threshold every `ZAxisMarkers` caller's `opacity` must stay ABOVE — see the note
 *  above. Comfortably below every opacity this component is ever called with (1 for a real,
 *  placed marker; {@link ZAXIS_HALF_PLACED_OPACITY} for the half-placed Setup preview), while
 *  still safely above 0 so the luma-keyed background (alpha exactly 0) is always discarded. */
export const ZAXIS_MARKER_ALPHA_TEST = 0.05

/** The Setup z-axis gesture's half-placed major-end preview opacity (`SetupPlacementLayer.tsx`'s
 *  `ZAxisHalfPlacedMarker`) — the app's established "chosen, not yet confirmed" band (see
 *  `docs/design/ui-design/10-known-limitations.md`'s opacity notes). Named and exported here,
 *  alongside {@link ZAXIS_MARKER_ALPHA_TEST}, so the two can never drift apart without the
 *  regression test below catching it.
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

/** Screenshot-calibration knob (radians), added to the derived yaw below. [Screenshot fix, final]
 *  Set to `0`: with the half-disc rendered (dome at the connector, arrow toward the flat edge),
 *  the product owner wants the arrow pointing ONTO the planet — i.e. the marker reads as
 *  "connected to this planet, pointing at it". At `0` the arrow points INWARD (toward the planet
 *  center along the stub), which is the intended "correctly connected" look. (An earlier round set
 *  this to `Math.PI` for an outward arrow; the owner then asked to turn it 180° back.) See this
 *  file's header for the full derivation. */
const Z_AXIS_MARKER_YAW_ADJUSTMENT = 0

/**
 * Y-rotation (radians) for a z-axis marker attached to a planet's `direction` connector, so its
 * arrow points ONTO the planet (INWARD, toward the planet center along the stub) — the marker
 * reads as connected to and pointing at its planet. See this file's header for the full derivation.
 */
export function zAxisMarkerRotationY(direction: Direction): number {
  const targetArrowDirection = oppositeDirection(direction)
  const quarterTurns = turnsBetween(BASELINE_ARROW_DIRECTION, targetArrowDirection)
  const base = quarterTurns === 0 ? 0 : -quarterTurns * (Math.PI / 2)
  return base + Z_AXIS_MARKER_YAW_ADJUSTMENT
}

// --- placement along the stub (#29 major/minor size, #34 neighbour clearance) ----------------

/**
 * Where a z-axis marker sits along its stub and how big it is, planet-local.
 *
 * `reach` is the distance from the planet centre to the tile's centre, which is also the
 * half-disc's dome apex (the half-disc fills the tile's planet-facing half, its flat edge toward
 * the planet — see this file's header). `scale` multiplies the baked `Z_AXIS_MARKER_SIZE`.
 *
 * - The major end renders full size and the minor end at `Z_AXIS_MINOR_MARKER_SCALE`, so the two
 *   ends of a route read as the larger and smaller piece (#29). Both keep their flat edge at the
 *   same spot, `STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET - Z_AXIS_MARKER_SIZE / 2`.
 * - When the stub points straight at a grid-adjacent planet (`facesPlanet`), the apex is pulled
 *   in so it stops `Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE` short of that planet's disc (#34). At the
 *   default reach the marker would sit on top of the neighbour.
 */
export function zAxisMarkerPlacement(
  end: 'major' | 'minor' = 'major',
  facesPlanet = false,
): { reach: number; scale: number } {
  const scale = end === 'minor' ? Z_AXIS_MINOR_MARKER_SCALE : 1
  const flatEdge = STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET - Z_AXIS_MARKER_SIZE / 2
  const reach = flatEdge + (Z_AXIS_MARKER_SIZE * scale) / 2
  if (!facesPlanet) return { reach, scale }
  const limit = GRID_SPACING - PLANET_DISC_RADIUS - Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE
  return { reach: Math.min(reach, limit), scale }
}

/** Grid placement of a planet as the scene sees it (`PlanetState`'s `pos` + `rotationY`). */
export interface GridPlanet {
  id: string
  pos: { x: number; z: number }
  rotationY?: number
}

/**
 * Whether `planetId`'s connector in PRINTED `direction` points straight at another planet on the
 * grid (#34). That happens when a planet sits next to a neighbour that has no matching connector:
 * no normal route joins them, the stub stays free, and a z-axis end may be placed on it.
 *
 * The printed direction is rotated into the world by the planet's own `rotationY` (the same
 * `RotationY` convention `routes.ts`'s `zAxisSnappoints` uses) and rounded back onto the grid.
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
