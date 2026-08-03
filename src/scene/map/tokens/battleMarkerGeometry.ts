/**
 * Pure geometry for the battle marker: where it sits over an area, and the shape of the
 * crossed-swords icon (`BattleMarkerToken.tsx`, MK.4). Three-independent (no `three`/React
 * import) so it is directly unit-testable with no canvas, mirroring `baseMarkerGeometry.ts`'s
 * own shape exactly — same split between a tiny position helper and a "tuning surface" of named
 * constants (`baseMarkerGeometry.ts`'s `BASE_MARKER_SIZE` comment: "THE ONE KNOB...").
 *
 * ── position ─────────────────────────────────────────────────────────────────────────────────
 * Like the base marker, this file does NOT pick an area's centroid itself — it has no
 * `areaCount`/`areaIndex` in scope. `Planet.tsx` already computes `areas = areaSnappoints(...)`
 * once and shares it with every per-area token renderer (`AreaMarkers`, `BaseMarker`); the
 * battle-marker composition (`BattleAreaMarker.tsx`, MK.5) does the same `areas[areaIndex].local`
 * lookup and passes the result down to `battleMarkerPosition` here. This file only owns the
 * "area-local x/z + height -> render tuple" arithmetic — the same division of labor
 * `baseMarkerPosition` already established.
 *
 * ── height ───────────────────────────────────────────────────────────────────────────────────
 * `BATTLE_MARKER_Y` is deliberately its OWN constant, not `TOKEN_Y` (the flat-token plane) and
 * not `DRAG_LIFT_Y` reused verbatim (the "floats clearly above the board" height a currently-
 * dragged piece uses — `SetupCarriedPiece.tsx`, `DragLayer.tsx`, `BuildPlacementLayer.tsx`, all
 * via `sceneConstants.ts`'s `DRAG_LIFT_Y`). Reusing `DRAG_LIFT_Y` verbatim would let a persistent
 * battle marker visually coincide with a transient drag ghost in the same area — confusing on the
 * one board state where both can be true at once (dragging a unit while a battle sits on a
 * neighbouring, or even the same, area). `BATTLE_MARKER_Y` is DERIVED from `DRAG_LIFT_Y` (never a
 * separately-hand-copied literal), so a future retune of the drag-lift height can't silently
 * collide the two planes without also moving this one.
 *
 * ── the icon: an HONEST admission ───────────────────────────────────────────────────────────
 * No crossed-swords asset exists anywhere in `public/assets/**` (checked exhaustively, `bases/`,
 * `buildings/`, `modules/`, `orders/`, `planetary/`, `special/`, and `models/**` — nothing
 * resembling a weapon). Iteration 8's decision D5 forbids sourcing, generating, or committing new
 * stock art. So the icon below is built from THREE.js PRIMITIVES ONLY: two crossed boxes as
 * blades, plus two small perpendicular boxes as crossguards — described here as plain data
 * (`BATTLE_MARKER_BLADES` / `BATTLE_MARKER_CROSSGUARDS`) so `BattleMarkerToken.tsx` (MK.4) has
 * nothing to compute, only to render, and so the shape can be retuned/tested without touching a
 * component.
 *
 * **Say plainly: this will NOT read as a rendered sword.** Two crossed boxes with stub
 * crossguards reads as "an X with handles" — closer to a wireframe glyph than to the game's real
 * unit models. That is the honest state of it. If a later art pass replaces this with a real
 * model, `BATTLE_MARKER_BLADES`/`BATTLE_MARKER_CROSSGUARDS` (and the two color constants) are the
 * whole surface it needs to swap out — nothing else in this file, and no consumer of it, encodes
 * "boxes" as an assumption.
 */
import { PLANET_DISC_RADIUS } from '../../constants'
import { DRAG_LIFT_Y, ROUTE_MARKER_COLOR } from '../../sceneConstants'

// ---------------------------------------------------------------------------------------------
// Position
// ---------------------------------------------------------------------------------------------

/**
 * Height (world units) the battle marker floats above the board — see this file's header for why
 * it is not `TOKEN_Y` (the flat-token plane) and not `DRAG_LIFT_Y` reused verbatim.
 *
 * DERIVED, not a hand-copied sum: `DRAG_LIFT_Y + 0.4` (currently 1.6) is imported from
 * `sceneConstants.ts` and added to, so a future retune of `DRAG_LIFT_Y` moves this constant with
 * it rather than silently reintroducing the same-plane collision. `0.4` is chosen headroom, not
 * derived from anything else — clearly more than the two planes' own thicknesses, enough that a
 * spinning marker and an in-flight drag ghost read as two distinct heights, not almost-touching.
 */
export const BATTLE_MARKER_Y = DRAG_LIFT_Y + 0.4

/**
 * The battle marker's planet-local render position: the given area centroid (`local`, from
 * `areaSnappoints` via `Planet.tsx`/`BattleAreaMarker.tsx` — see this file's header) lifted to
 * `y` (normally `BATTLE_MARKER_Y`, passed in rather than hardcoded so a caller can still use this
 * for e.g. a hover-lift variant later). Pure/tested, mirroring `baseMarkerGeometry.ts`'s
 * `baseMarkerPosition` exactly.
 */
export function battleMarkerPosition(local: { x: number; z: number }, y: number): [number, number, number] {
  return [local.x, y, local.z]
}

// ---------------------------------------------------------------------------------------------
// The icon: crossed blades + crossguards, described as data (see this file's header)
// ---------------------------------------------------------------------------------------------

/**
 * A single box primitive making up the icon, in the marker's own local space (the marker
 * `<group>` is what spins, per `useFrame` in `BattleMarkerToken.tsx` — nothing here rotates
 * itself over time; `rotationZ` below is the icon's static POSE, not its animation).
 */
export interface BattleMarkerBox {
  /** `<boxGeometry args={...}>` — [length (local X before rotation), thickness, thickness]. */
  readonly args: readonly [number, number, number]
  /** Local offset from the marker group's origin. */
  readonly position: readonly [number, number, number]
  /** Rotation about local Z (radians), applied to the box before any group-level spin. Tilts the
   *  box's length axis within the local XY plane — the plane the icon's "X" silhouette lives in,
   *  since blades stand vertical (Y up) rather than lying flat like the map's flat tokens. */
  readonly rotationZ: number
}

/** Blade footprint length (world units). `≈ PLANET_DISC_RADIUS * 0.22` — the same order as
 *  `UNIT_MODEL_HEIGHT` (`sceneConstants.ts`), so the icon reads on-board at roughly a standing
 *  unit's scale rather than dwarfing or vanishing next to one. */
export const BLADE_LENGTH = PLANET_DISC_RADIUS * 0.22
/** Blade cross-section (world units), both the Y and Z box dimensions — a thin box, not a bar:
 *  ~12% of the blade's own length, so two crossed blades read as slim rather than as a solid
 *  block. */
export const BLADE_THICKNESS = BLADE_LENGTH * 0.12
/** Crossguard length (world units) — deliberately SHORT relative to `BLADE_LENGTH` (40% of it)
 *  so it reads as a small perpendicular stub marking a hilt, not as a third blade. */
export const CROSSGUARD_LENGTH = BLADE_LENGTH * 0.4
/** Crossguard cross-section (world units) — same thickness as a blade's, so the two primitive
 *  families read as one consistent "metal bar" material rather than two different weights. */
export const CROSSGUARD_THICKNESS = BLADE_THICKNESS
/** How far a crossguard sits from the crossing point (the group origin), along its own blade's
 *  length, as a fraction of `BLADE_LENGTH`. `0.3` (30%) keeps it well inside the blade's own
 *  half-length (0.5) — sitting ON the blade, short of its tip — while still clearly off-center so
 *  the silhouette reads as "a guard partway down the blade," not "a second crossbar through the
 *  crossing point." */
export const CROSSGUARD_OFFSET_FRAC = 0.3

/** Blade material color. Reuses `ROUTE_MARKER_COLOR`'s own value (`sceneConstants.ts`) rather
 *  than a fresh literal, for palette consistency with the map's other neutral metal tokens
 *  (the transport coin's placeholder color, before it got real art). */
export const BATTLE_MARKER_BLADE_COLOR = ROUTE_MARKER_COLOR
/** Crossguard material color — a warm accent, chosen (not derived) so the icon reads as *alert*,
 *  distinct from the map's neutral route/order tokens. */
export const BATTLE_MARKER_CROSSGUARD_COLOR = '#d84a3a'

/** Spin rate (radians/second) the marker's group rotates about Y, driven by `useFrame` in
 *  `BattleMarkerToken.tsx` (never `setState`, per the repo's standing "no per-frame React state"
 *  rule). `Math.PI / 2` is one full turn every 4 seconds — readable, not frantic. */
export const BATTLE_MARKER_SPIN_RAD_PER_SEC = Math.PI / 2

/** The two blades' local Z-rotations: `+Math.PI / 4` and `-Math.PI / 4`, i.e. a quarter-turn
 *  either side of straight-up — together they form the icon's "X". Named as its own constant
 *  (rather than inlined into `BATTLE_MARKER_BLADES` below) so the crossing angle is one visible
 *  number, not two literals a copy-paste edit could quietly make equal. */
const BLADE_ROTATIONS_Z: readonly [number, number] = [Math.PI / 4, -Math.PI / 4]

/** The two crossed blades, both centered at the marker's local origin — an "X" in the local XY
 *  plane. `BattleMarkerToken.tsx` renders one `<mesh>` per entry with no further math. */
export const BATTLE_MARKER_BLADES: readonly BattleMarkerBox[] = BLADE_ROTATIONS_Z.map((rotationZ) => ({
  args: [BLADE_LENGTH, BLADE_THICKNESS, BLADE_THICKNESS],
  position: [0, 0, 0],
  rotationZ,
}))

/** A crossguard's local offset for a blade rotated by `bladeRotationZ`: `CROSSGUARD_OFFSET_FRAC`
 *  of the blade's length, measured out along the blade's OWN length axis (the axis its
 *  `rotationZ` tilts local +X onto), so the guard sits ON that blade rather than at a fixed
 *  world-axis offset that would drift off the blade for one of the two rotations. */
function crossguardOffset(bladeRotationZ: number): readonly [number, number, number] {
  const distance = BLADE_LENGTH * CROSSGUARD_OFFSET_FRAC
  return [distance * Math.cos(bladeRotationZ), distance * Math.sin(bladeRotationZ), 0]
}

/** One crossguard per blade (same order as `BATTLE_MARKER_BLADES`), positioned via
 *  `crossguardOffset` and rotated a further quarter-turn (`+ Math.PI / 2`) from its own blade so
 *  it sits PERPENDICULAR to that blade's length — the "small guard crossing the blade" silhouette
 *  §5 of the plan calls for. Derived from `BATTLE_MARKER_BLADES`, not a second hand-written
 *  rotation pair, so the two families can never drift out of correspondence. */
export const BATTLE_MARKER_CROSSGUARDS: readonly BattleMarkerBox[] = BATTLE_MARKER_BLADES.map((blade) => ({
  args: [CROSSGUARD_LENGTH, CROSSGUARD_THICKNESS, CROSSGUARD_THICKNESS],
  position: crossguardOffset(blade.rotationZ),
  rotationZ: blade.rotationZ + Math.PI / 2,
}))
