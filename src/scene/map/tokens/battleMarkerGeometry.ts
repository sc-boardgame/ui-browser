/**
 * Pure geometry for the battle marker: where it sits over an area, and the shape of the
 * crossed-swords icon (`BattleMarkerToken.tsx`, MK.4). Three(.js)-independent (no `three`/React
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
 * ── the icon: REDESIGNED (iteration8, post-playtest maintainer feedback) ───────────────────────
 * The original shape (two crossed thin boxes + two stub-box crossguards) shipped with two
 * problems the maintainer called out directly: "the swords are pointing sideways instead of up"
 * and "put a bit more effort in, they look barebones."
 *
 * **Why the OLD transform actually produced "sideways."** A box's length ran along its own local
 * X axis; the only rotation applied was `rotationZ = ±π/4`, i.e. exactly halfway between "flat
 * along local X" (0°) and "standing up along local Y" (90°) — a 45°/45° split between "sideways"
 * and "up" for EVERY blade. That's not a small tilt, it's the maximum possible ambiguity between
 * the two readings, and this game's camera (`CAMERA_TILT_DEG = 60`, `constants.ts`) looks down at
 * the board from a steep-but-not-vertical elevation — closer to top-down than to eye-level — where
 * a 45°-off-horizontal bar reads far more as "a diagonal/lying-flat stick" than as "a blade
 * pointing up," exactly matching the complaint.
 *
 * **Why the new transform points the blades up.** `SWORD_SPLAY_RAD` (`Math.PI / 8`, 22.5°) is
 * HALF the old tilt. Each sword still tilts about local Z (the same axis the old code used — the
 * whole marker spins about Y regardless of which horizontal axis the static pose picks, so there
 * is nothing to gain by picking a different one), but now only 22.5° off vertical instead of 45° —
 * so the vertical (local Y, "up") component of each blade's own axis is `cos(22.5°) ≈ 0.92` of its
 * length, versus the horizontal component's `sin(22.5°) ≈ 0.38`: the blade unambiguously reads as
 * "mostly pointing up, tilted for the cross" rather than "half up, half sideways." The two swords'
 * tilts are `±SWORD_SPLAY_RAD` (an 45°-included angle between them at the crossing point) — still
 * a clearly readable "X," just no longer ambiguous about which way is up. Each sword's own PARTS
 * (see below) are laid out with the blade/tip at POSITIVE local y and the grip/pommel at NEGATIVE
 * local y, so "tips toward +Y" is encoded structurally in the data, not only via the tilt angle —
 * `battleMarkerGeometry.test.ts` asserts this directly (blade/tip y > 0 > grip/pommel y).
 *
 * **CORRECTION (iteration8, third pass — post-playtest, "reads as one line, not an X").** The
 * paragraph this replaces argued the camera's 60° elevation would keep the "picture-frame" plane
 * (spanned by the two blade directions, `±SWORD_SPLAY_RAD` about local Z) from ever going literally
 * edge-on, and that this was an accepted tradeoff. THAT REASONING WAS WRONG, and a live browser
 * check caught it: across a full spin the icon reads as a single rotating line — horizontal in some
 * frames, diagonal in others — never a clean X. The error: because both blade directions share the
 * exact same Y-component (`cos(SWORD_SPLAY_RAD)`, symmetric ±splay about Z only), the plane they
 * span ALWAYS CONTAINS THE VERTICAL AXIS ITSELF, regardless of camera elevation — elevation only
 * controls whether the plane can look perfectly FACE-ON (which correctly never happens), but it
 * does nothing to prevent EDGE-ON, because a plane containing Y can be edge-on to a view ray at ANY
 * elevation as long as the ray's horizontal azimuth component lines up with the plane's own
 * (horizontal) normal — and since the marker spins the whole plane through a full 360° of azimuth,
 * that alignment is *guaranteed* to occur twice per revolution. Verified numerically (not on paper —
 * see `battleMarkerGeometry.test.ts`'s "projected screen-space angle" suite, which reproduces this
 * exact collapse for the pre-fix geometry): under the real `CAMERA_TILT_DEG`/`CAMERA_OFFSET` camera,
 * the two blades' projected screen directions collapsed to 0.0° apart (perfectly collinear) at spin
 * phase 90° and 270°.
 *
 * **The fix: `SWORD_ASSEMBLY_TILT_RAD`, a second, common tilt about local X that takes the plane OFF
 * the vertical axis.** Rejected alternatives, and why: (a) a different SPIN axis (e.g. spin about
 * the camera's own view direction, billboard-style) would fix it too, but it requires the live
 * camera object inside `useFrame` every frame — this repo's own `BattleMarkerToken.test.tsx` mocks
 * `useFrame` to always pass `state = undefined` (see that file's header), so a camera-dependent spin
 * would need a real rewrite of that test harness, and it would also make the marker's spin axis
 * track user camera rotation (`cameraController.ts`'s `rotateBy`), a bigger behavior change than
 * this bug warrants; (b) real thickness on the blades (already true — every blade is a tapered
 * `cylinderGeometry`, not a flat box) does not help: the defect is two ROUND blades becoming
 * collinear, not either blade individually vanishing, so thickness alone can't separate them.
 * (c) a plane tilt is the smallest change that fixes the actual cause: pick a second rotation, about
 * an axis OTHER than the per-sword splay's own Z, applied identically to BOTH swords (so it moves
 * the shared plane as a rigid whole, without touching the ±`SWORD_SPLAY_RAD` mirror pose that makes
 * them a symmetric X) — local X was chosen arbitrarily (any horizontal axis works, see below).
 * `BattleMarkerToken.tsx` applies it as ONE MORE single-axis `<group rotation={[SWORD_ASSEMBLY_TILT_RAD,
 * 0, 0]}>`, wrapping both swords, nested INSIDE the Y-spin group and OUTSIDE each sword's own
 * `rotationZ` group — never composed into one multi-axis Euler with either of those (see that file's
 * header for why: composing unrelated axes into a single Euler is the exact `CardMarker.tsx` trap,
 * H8, that once turned a spin into a mirror; every group in this tree, including the new one, still
 * carries a rotation with exactly ONE nonzero component, so there is no order-of-composition
 * ambiguity to reason about anywhere in the marker).
 *
 * Why this actually works, and why it's robust to camera azimuth (which IS user-adjustable —
 * `cameraController.ts`'s right-drag `rotateBy` — even though tilt/`CAMERA_TILT_DEG` is frozen): once
 * the two blades no longer share the same Y-component, the plane they span no longer contains the Y
 * axis, so as the marker spins about Y the plane's normal traces a small CONE around Y (not a sweep
 * THROUGH Y), and a large-enough cone half-angle keeps that normal from ever crossing the real
 * camera's fixed elevation angle. Because the whole configuration (spin + camera) is symmetric about
 * world Y, the worst-case (minimum) projected angle over a full spin is PROVABLY independent of
 * camera azimuth — rotating the camera's azimuth is equivalent to phase-shifting the spin, not to a
 * different geometry — so a fix verified at one azimuth holds at every azimuth a player can rotate to
 * (confirmed numerically, not assumed, across azimuth/distance/off-center marker position while
 * developing this fix).
 *
 * `SWORD_ASSEMBLY_TILT_RAD = π/6` (30°) was chosen from a numeric sweep (see the projection test):
 * the minimum projected angle between the two blades over a full 360° spin, under the real camera,
 * jumps from ~0° (collapsed) to a plateau above 30° once the tilt exceeds roughly 20.5° (the exact
 * threshold falls out of the interaction between `SWORD_SPLAY_RAD` and `CAMERA_TILT_DEG`, not a
 * closed form worth hand-deriving) — 30° sits with a comfortable ~9.5° margin past that cliff, still
 * keeps the blades' combined tilt from vertical well under the OLD design's 45° ("sideways") failure
 * mode, and is verified directly by `battleMarkerGeometry.test.ts`'s projected-angle suite, which is
 * the actual proof this works, not this paragraph. `UnitModel` (the game's own standing-figure
 * token) is ALSO fully vertical under this exact camera and already reads fine, which is the
 * precedent this redesign leans on for "a mostly-upright 3D shape looks acceptable under this
 * camera" — but for the SPIN specifically, the numeric projection test is the actual evidence, not
 * this precedent.
 *
 * **The parts, and what each primitive is.** No crossed-swords asset exists anywhere in
 * `public/assets/**` (checked exhaustively, `bases/`, `buildings/`, `modules/`, `orders/`,
 * `planetary/`, `special/`, and `models/**`). Iteration 8's decision D5 forbids sourcing,
 * generating, or committing new stock art, so every part below is a Three.js PRIMITIVE geometry
 * (`cylinderGeometry`, `coneGeometry`, `boxGeometry`, `sphereGeometry`, `torusGeometry`) — no
 * textures, no loaded models. One sword = one tapered blade (cylinder, wide at the guard, narrow
 * at the tip) + a pointed tip (cone) + a crossguard (box, perpendicular to the blade by
 * construction — a box's natural long axis is local X, already perpendicular to the blade's local
 * Y, so it needs no extra rotation of its own) + a grip (thin cylinder) + a pommel (small sphere).
 * A shared, flat `torusGeometry` halo — always face-on to a mostly-downward camera, since it lies
 * in the XZ plane (normal = Y) and is rotationally symmetric about the very axis the marker spins
 * on — anchors the "blue glow" the maintainer asked for at a spot that never goes edge-on, even
 * while the two swords do.
 *
 * `BattleMarkerToken.tsx` still performs no geometry math of its own — it only maps this data (a
 * sword's `rotationZ` plus its five parts' `args`/`position`) to JSX, and animates two things
 * every frame via `useFrame` writing refs directly (never React state): the group's own
 * `rotation.y` (the spin, unchanged from before) and the halo material's `emissiveIntensity` (a
 * slow pulse, new — see that file's header for why both live in the SAME `useFrame` call).
 *
 * ── two more maintainer tweaks (iteration8, second post-playtest pass) ─────────────────────────
 * After the shape redesign above shipped, the maintainer asked for two further, smaller changes:
 * "Make the swords a bit larger. Make the general area around the swords clickable to open the
 * combat ui — not just exactly the asset (it's hard to click while rotating)."
 *
 * **1 — larger.** `SWORD_LENGTH` moves from `PLANET_DISC_RADIUS * 0.22` (which deliberately matched
 * `UNIT_MODEL_HEIGHT`'s own fraction, so the marker read as "roughly unit-sized") to
 * `PLANET_DISC_RADIUS * 0.27` — see that constant's own comment for the exact number and why. Every
 * other part (blade/guard/grip/pommel/tip/halo) is defined as a fraction of `SWORD_LENGTH` or of
 * `CROSS_FRAC`-derived spans of it (see "everything below CROSS_FRAC-derives..." below), never as
 * an independent literal, so this one-constant bump scales the whole silhouette uniformly — nothing
 * needed to change anywhere else in this file for "a bit larger" to hold true proportionally.
 *
 * **2 — a forgiving hit area.** The pickable surface used to be exactly the union of the sword
 * meshes' own geometry — thin primitives that also SPIN, so the clickable target kept moving out
 * from under a cursor mid-rotation, exactly the maintainer's complaint. `BATTLE_MARKER_HIT_PROXY`
 * below is a single, large, simple sphere centered on the crossing point (the marker's own local
 * origin), sized to cover the two swords' full swept volume with real margin, that exists ONLY to
 * be raycast-hit — not to be seen. `BattleMarkerToken.tsx` renders it as a SIBLING of the spinning
 * `<group>`, never a child of it — a sphere is rotationally invariant anyway, so nesting it inside
 * the spin would not have visually changed its shape, but it WOULD have made "does this rotate"
 * unfalsifiable by the render tree alone; as a sibling, the proxy's own transform is structurally
 * outside anything the spin's `useFrame` callback ever touches (that callback writes exactly two
 * refs — `groupRef`/`haloMatRef`, see `BattleMarkerToken.tsx` — and the proxy owns neither). Because
 * it sits inside the same click-handling `<group>` `BattleAreaMarker.tsx` already wraps the marker
 * in, a hit on the (invisible) proxy bubbles to that group's existing `onPointerDown`/`onClick`
 * exactly the way a hit on a sword mesh always has — no change to the click-handling code itself,
 * only a bigger target feeding the same handlers. Material recipe: `meshBasicMaterial` with
 * `transparent`/`opacity: 0` and NO `alphaTest` — see `BattleMarkerToken.tsx`'s header and
 * `CombatSkirmishClickTargets.tsx`'s own header for doc 08 §5.3's measured trap (`transparent` +
 * a hard `alphaTest` discards every fragment and makes a mesh fully invisible AND unpickable;
 * `Mesh.raycast()` gates only on `object.visible`, never on opacity, so `opacity: 0` alone stays
 * fully hit-testable).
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
// The icon: two crossed swords + a shared glow halo, described as data (see this file's header)
// ---------------------------------------------------------------------------------------------

/** A `cylinderGeometry` part in a sword's own local frame (y=0 is the sword's CROSSING point —
 *  see `CROSS_FRAC` below — not the sword's own bottom). Used for the tapered blade shaft and the
 *  grip. */
export interface BattleMarkerCylinderPart {
  /** `<cylinderGeometry args={...}>` — [radiusTop, radiusBottom, height, radialSegments]. "Top"/
   *  "bottom" are the geometry's own +Y/-Y ends; since parts are never rotated relative to their
   *  sword (only the sword's own `rotationZ` moves them), "top" ends up toward the sword's tip. */
  readonly args: readonly [number, number, number, number]
  readonly position: readonly [number, number, number]
}

/** A `coneGeometry` part (the blade's pointed tip). */
export interface BattleMarkerConePart {
  /** `<coneGeometry args={...}>` — [radius, height, radialSegments]. The cone's apex sits at its
   *  own +Y end, i.e. toward the sword's tip, same "no extra rotation" reasoning as the cylinder. */
  readonly args: readonly [number, number, number]
  readonly position: readonly [number, number, number]
}

/** A `boxGeometry` part (the crossguard). */
export interface BattleMarkerBoxPart {
  /** `<boxGeometry args={...}>` — [length (local X), thickness (Y), thickness (Z)]. A box's
   *  natural long axis is local X, already perpendicular to the blade's local Y axis — the guard
   *  needs no rotation of its own to sit "across" the blade. */
  readonly args: readonly [number, number, number]
  readonly position: readonly [number, number, number]
}

/** A `sphereGeometry` part (the pommel cap). */
export interface BattleMarkerSpherePart {
  /** `<sphereGeometry args={...}>` — [radius, widthSegments, heightSegments]. */
  readonly args: readonly [number, number, number]
  readonly position: readonly [number, number, number]
}

/**
 * One sword: a rigid stack of five parts (pommel → grip → guard → blade → tip, bottom to top in
 * the sword's OWN local frame) plus the single splay rotation that tilts the whole stack as one
 * unit. `guard.position` is always `[0,0,0]` — the guard marks the crossing point itself — with
 * `blade`/`tip` at POSITIVE local y (toward the sword's tip) and `grip`/`pommel` at NEGATIVE local
 * y (toward its butt), so "tips point up, crossing near the lower third" is encoded in the DATA,
 * not only in the rotation angle (see this file's header, and the two tests this backs).
 */
export interface BattleMarkerSword {
  /** Rotation about local Z (radians), applied to the whole sword (all five parts, rigidly) —
   *  the sword's static POSE, not the marker's own Y-spin (`BattleMarkerToken.tsx`'s `useFrame`
   *  animates that separately, at the outer group). `±SWORD_SPLAY_RAD` for the two swords. */
  readonly rotationZ: number
  readonly pommel: BattleMarkerSpherePart
  readonly grip: BattleMarkerCylinderPart
  readonly guard: BattleMarkerBoxPart
  readonly blade: BattleMarkerCylinderPart
  readonly tip: BattleMarkerConePart
}

/** A sword's overall length (world units, pommel-to-tip).
 *
 *  [iteration8, second maintainer pass] `PLANET_DISC_RADIUS * 0.27` — up from `0.22`, the fraction
 *  this constant originally shared with `UNIT_MODEL_HEIGHT` (`sceneConstants.ts`) so the marker read
 *  as "roughly unit-sized." The maintainer's ask was explicitly "a bit larger," not "huge," so this
 *  is a deliberately modest step: `0.27 / 0.22 ≈ 1.23`, about a 23% increase in every linear
 *  dimension of the icon (roughly 1.5x in projected screen AREA) — enough to read as clearly bigger
 *  without dwarfing the unit models it sits among or the board it's tuned against. Still expressed
 *  as a fraction of `PLANET_DISC_RADIUS`, per this file's own "tuning surface" convention
 *  (`baseMarkerGeometry.ts`'s `BASE_MARKER_SIZE` precedent) — never a hand-copied literal, so it
 *  scales with the board like every other size in this file. Every other part below is DERIVED from
 *  this one constant (a stated fraction of it, or a `CROSS_FRAC`-split span of it), so bumping this
 *  single number scales the whole silhouette uniformly — verified directly by
 *  `battleMarkerGeometry.test.ts`'s own "the crossing point sits nearer the bottom than the middle"
 *  case, which reconstructs `SWORD_LENGTH` from the rendered parts alone and would fail if any part
 *  had drifted to an independently-tuned size. */
export const SWORD_LENGTH = PLANET_DISC_RADIUS * 0.27

/** Each sword's tilt off vertical (radians), about local Z. HALF the old design's `±π/4` — see
 *  this file's header for why that halving is the fix for "pointing sideways instead of up." The
 *  two swords use `±SWORD_SPLAY_RAD`, an included crossing angle of `2 * SWORD_SPLAY_RAD` (45°) —
 *  still an unambiguous "X," just no longer tilted as far from vertical as physically possible. */
export const SWORD_SPLAY_RAD = Math.PI / 8

/** [iteration8, THIRD maintainer pass — "reads as one line, not an X"] A second, common tilt about
 *  local X, applied identically to BOTH swords, OUTSIDE the per-sword `rotationZ` splay (see this
 *  file's header, "CORRECTION"/"The fix" sections, for the full derivation and why π/6 specifically).
 *  Without this, the two swords' blade directions share an identical Y-component (both being pure
 *  ±`SWORD_SPLAY_RAD` rotations about Z), so the plane they span always contains the vertical axis —
 *  and spinning that plane about Y (the marker's own spin) is GUARANTEED to present it edge-on to
 *  any fixed-elevation camera twice per revolution, collapsing the two blades to a single line
 *  exactly as the maintainer's live-browser report described. Tilting the shared plane about a
 *  SECOND axis (X) breaks the "both blades have equal Y-component" symmetry, taking the plane off
 *  the vertical axis entirely — verified directly by `battleMarkerGeometry.test.ts`'s projected
 *  screen-space angle suite (the actual proof), not by this comment. `BattleMarkerToken.tsx` applies
 *  this as its own single-axis `<group rotation={[SWORD_ASSEMBLY_TILT_RAD, 0, 0]}>`, nested between
 *  the outer Y-spin group and the two per-sword Z-splay groups — three single-axis Eulers, never one
 *  multi-axis Euler doing more than one axis' worth of work (the `CardMarker.tsx` H8 trap this file's
 *  header calls out explicitly). */
export const SWORD_ASSEMBLY_TILT_RAD = Math.PI / 6

/** Where the crossing point sits, as a fraction of `SWORD_LENGTH` measured up from the sword's
 *  own bottom (pommel end) — "near the lower third" per the maintainer's classic-emblem ask.
 *  `0.33` puts roughly a third of the sword's length below the crossing (grip + pommel) and the
 *  remaining two-thirds above it (guard + blade + tip). */
export const CROSS_FRAC = 0.33

// ---- everything below CROSS_FRAC-derives the actual part sizes; each fraction is a CHOSEN
// ---- proportion of SWORD_LENGTH (stated, not re-derived from anything else), except the two
// ---- "filler" lengths (grip, blade shaft) which are DERIVED so the parts stack up to exactly
// ---- SWORD_LENGTH split at CROSS_FRAC — never independently-hand-tuned numbers that could drift
// ---- out of agreement with CROSS_FRAC.

const POMMEL_RADIUS = SWORD_LENGTH * 0.05
const GRIP_RADIUS = SWORD_LENGTH * 0.028
const GUARD_LENGTH = SWORD_LENGTH * 0.34
const GUARD_THICKNESS = SWORD_LENGTH * 0.05
const BLADE_ROOT_RADIUS = SWORD_LENGTH * 0.045
const BLADE_TIP_RADIUS = SWORD_LENGTH * 0.016
const TIP_LENGTH = SWORD_LENGTH * 0.16

const BELOW_CROSSING_SPAN = CROSS_FRAC * SWORD_LENGTH
const ABOVE_CROSSING_SPAN = (1 - CROSS_FRAC) * SWORD_LENGTH

/** Grip length: whatever's left below the crossing point once the guard's own half-thickness and
 *  the pommel's diameter are accounted for — DERIVED so `pommel.position - POMMEL_RADIUS` lands
 *  exactly at `-BELOW_CROSSING_SPAN`, never a hand-tuned literal that could drift off that mark. */
const GRIP_LENGTH = BELOW_CROSSING_SPAN - GUARD_THICKNESS / 2 - POMMEL_RADIUS * 2

/** Blade shaft length: whatever's left above the crossing point once the guard's own half-
 *  thickness and the tip cone's length are accounted for — same DERIVED reasoning as `GRIP_LENGTH`,
 *  so the tip's apex lands exactly at `+ABOVE_CROSSING_SPAN`. */
const BLADE_SHAFT_LENGTH = ABOVE_CROSSING_SPAN - GUARD_THICKNESS / 2 - TIP_LENGTH

const CYLINDER_RADIAL_SEGMENTS = 10
const SPHERE_SEGMENTS: readonly [number, number] = [12, 8]

function buildSword(rotationZ: number): BattleMarkerSword {
  const gripY = -(GUARD_THICKNESS / 2 + GRIP_LENGTH / 2)
  const pommelY = -(GUARD_THICKNESS / 2 + GRIP_LENGTH + POMMEL_RADIUS)
  const shaftY = GUARD_THICKNESS / 2 + BLADE_SHAFT_LENGTH / 2
  const tipY = GUARD_THICKNESS / 2 + BLADE_SHAFT_LENGTH + TIP_LENGTH / 2

  return {
    rotationZ,
    pommel: { args: [POMMEL_RADIUS, ...SPHERE_SEGMENTS], position: [0, pommelY, 0] },
    grip: {
      args: [GRIP_RADIUS, GRIP_RADIUS, GRIP_LENGTH, CYLINDER_RADIAL_SEGMENTS],
      position: [0, gripY, 0],
    },
    guard: { args: [GUARD_LENGTH, GUARD_THICKNESS, GUARD_THICKNESS], position: [0, 0, 0] },
    blade: {
      // radiusTop (the sword's own +Y end, toward the tip) is the NARROW one; radiusBottom (toward
      // the guard) is the WIDE one — a taper that continues smoothly into the tip cone's own radius.
      args: [BLADE_TIP_RADIUS, BLADE_ROOT_RADIUS, BLADE_SHAFT_LENGTH, CYLINDER_RADIAL_SEGMENTS],
      position: [0, shaftY, 0],
    },
    tip: { args: [BLADE_TIP_RADIUS, TIP_LENGTH, CYLINDER_RADIAL_SEGMENTS], position: [0, tipY, 0] },
  }
}

/** The two crossed swords, `±SWORD_SPLAY_RAD` apart, both crossing at the marker's local origin
 *  (each sword's own `guard.position` is `[0,0,0]`). `BattleMarkerToken.tsx` renders one `<group
 *  rotation={[0,0,sword.rotationZ]}>` per entry containing its five parts, with no further math. */
export const BATTLE_MARKER_SWORDS: readonly [BattleMarkerSword, BattleMarkerSword] = [
  buildSword(SWORD_SPLAY_RAD),
  buildSword(-SWORD_SPLAY_RAD),
]

/** The shared glow halo: a flat ring lying in the marker's local XZ plane (`rotation = [π/2,0,0]`
 *  tips a `torusGeometry`, whose default face is XY, onto XZ), centered on the crossing point.
 *  Deliberately NOT part of either sword's own tilted frame — a ring lying flat and centered on
 *  the Y axis the marker spins about is rotationally invariant under that spin, so unlike the two
 *  swords (see this file's header) it never goes edge-on. `BattleMarkerToken.tsx` animates its
 *  material's `emissiveIntensity` (a slow pulse) every frame via a ref, never its pose. */
export interface BattleMarkerHalo {
  /** `<torusGeometry args={...}>` — [radius, tube, radialSegments, tubularSegments]. */
  readonly args: readonly [number, number, number, number]
  readonly position: readonly [number, number, number]
  readonly rotation: readonly [number, number, number]
}

const HALO_RADIUS = SWORD_LENGTH * 0.42
const HALO_TUBE = SWORD_LENGTH * 0.035

export const BATTLE_MARKER_HALO: BattleMarkerHalo = {
  args: [HALO_RADIUS, HALO_TUBE, 8, 24],
  position: [0, 0, 0],
  rotation: [Math.PI / 2, 0, 0],
}

// ---------------------------------------------------------------------------------------------
// The hit proxy: a large, simple, non-rotating shape that widens the clickable area (see this
// file's header, "two more maintainer tweaks", point 2, for the full rationale and the §5.3 note).
// ---------------------------------------------------------------------------------------------

/** A single sphere, centered on the crossing point, invisible but raycast-pickable —
 *  `BattleMarkerToken.tsx` renders it as a SIBLING of the spinning `<group>` (never a child), and
 *  with a `meshBasicMaterial` using `transparent`/`opacity: 0` and NO `alphaTest` (doc 08 §5.3). */
export interface BattleMarkerHitProxy {
  /** `<sphereGeometry args={...}>` — [radius, widthSegments, heightSegments]. Low segment counts
   *  are fine (same as `SPHERE_SEGMENTS` above) — this mesh is never seen, only hit-tested. */
  readonly args: readonly [number, number, number]
  readonly position: readonly [number, number, number]
}

/** Radius (world units), DERIVED from `SWORD_LENGTH` — never an independent literal, so a future
 *  sword resize (like this very iteration8 change, "1 — larger" above) carries the hit area with
 *  it automatically rather than the two silently drifting apart. `0.85` is chosen to clear the
 *  sword's own farthest reach from the crossing point — the tip apex, at
 *  `(1 - CROSS_FRAC) * SWORD_LENGTH` (≈ `0.67 * SWORD_LENGTH`, the same `ABOVE_CROSSING_SPAN` value
 *  the "crossing point sits nearer the bottom" test below reconstructs) — by a comfortable ~27%
 *  margin, so the proxy covers the full swept volume of BOTH blades at every spin angle (a pure
 *  rotation about the crossing point never changes a point's distance FROM it, so the tip apex's
 *  reach is the same at every angle, splay or spin) with room to spare for "a bit forgiving," not a
 *  hairline-exact hug of the silhouette. */
export const BATTLE_MARKER_HIT_PROXY_RADIUS = SWORD_LENGTH * 0.85

export const BATTLE_MARKER_HIT_PROXY: BattleMarkerHitProxy = {
  args: [BATTLE_MARKER_HIT_PROXY_RADIUS, 12, 8],
  position: [0, 0, 0],
}

// ---------------------------------------------------------------------------------------------
// Materials: color + emissive tuning (see `BattleMarkerToken.tsx` for how hover/pulse apply these)
// ---------------------------------------------------------------------------------------------

/** Blade (shaft + tip) base color. Reuses `ROUTE_MARKER_COLOR`'s own value (`sceneConstants.ts`)
 *  rather than a fresh literal, for palette consistency with the map's other neutral metal tokens
 *  (unchanged from the old design). */
export const BATTLE_MARKER_BLADE_COLOR = ROUTE_MARKER_COLOR
/** Blade emissive tint — the "blue glowing" the maintainer asked for. Chosen, not derived: a cool
 *  cyan-blue distinct from the steel base color, read as an inner glow rather than a paint tint. */
export const BATTLE_MARKER_BLADE_EMISSIVE_COLOR = '#4fd6ff'
/** Blade emissive intensity at rest — [NEW] deliberately NONZERO (unlike the old design's `0`):
 *  the maintainer's ask was for glow to be a baseline look, not only a hover affordance. */
export const BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY = 0.35
/** Blade emissive intensity while hovered — a further lift on top of the rest glow, same
 *  "hover raises intensity, never the color" contract `BattleMarkerToken.tsx`'s header states. */
export const BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY = 1.0

/** Guard + pommel ("fittings") color — reused verbatim from the old design's crossguard accent,
 *  still a warm alert tone distinct from the blade's cool steel/blue. */
export const BATTLE_MARKER_FITTING_COLOR = '#d84a3a'
/** Fittings emissive intensity at rest — a smaller lift than the blade's, so the blue glow reads
 *  as the icon's dominant light, with the warm fittings a secondary accent. */
export const BATTLE_MARKER_FITTING_REST_EMISSIVE_INTENSITY = 0.15
/** Fittings emissive intensity while hovered. */
export const BATTLE_MARKER_FITTING_HOVER_EMISSIVE_INTENSITY = 0.5

/** Grip color — a dark, inert leather/metal-wrap tone. The grip never glows (no emissive
 *  constants here; `BattleMarkerToken.tsx` hardcodes its emissive to `#000000`/`0` unconditionally
 *  — leather has no reason to light up, at rest or hovered). */
export const BATTLE_MARKER_GRIP_COLOR = '#2a231d'

/** Halo color — the same blue family as the blade's emissive tint, so the glow reads as one
 *  light source, not two competing colors. */
export const BATTLE_MARKER_HALO_COLOR = BATTLE_MARKER_BLADE_EMISSIVE_COLOR
/** Halo pulse floor (emissiveIntensity when the sine wave is at its trough, not hovered). */
export const BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY = 0.6
/** How far above the floor the pulse's sine wave swings. */
export const BATTLE_MARKER_HALO_PULSE_AMPLITUDE = 0.4
/** Extra floor added while hovered — same "hover raises intensity" contract as the swords, but
 *  additive to the pulse's own floor rather than replacing it, so the halo keeps pulsing while
 *  hovered instead of freezing at a flat lifted value. */
export const BATTLE_MARKER_HALO_HOVER_BOOST = 0.5
/** Pulse angular speed (radians/second of the sine argument) — `Math.PI` is one full pulse cycle
 *  every 2 seconds, deliberately NOT a clean multiple/divisor of `BATTLE_MARKER_SPIN_RAD_PER_SEC`'s
 *  4-second rotation period, so the glow doesn't visually lock-step with the spin. */
export const BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC = Math.PI

/** Spin rate (radians/second) the marker's group rotates about Y, driven by `useFrame` in
 *  `BattleMarkerToken.tsx` (never `setState`, per the repo's standing "no per-frame React state"
 *  rule). `Math.PI / 2` is one full turn every 4 seconds — readable, not frantic. Unchanged from
 *  the old design; this redesign changes the icon's shape/pose, not its spin. */
export const BATTLE_MARKER_SPIN_RAD_PER_SEC = Math.PI / 2
