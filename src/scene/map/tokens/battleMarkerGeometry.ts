/**
 * Pure geometry for the battle marker: where it sits over an area, and the shape of the
 * crossed-swords icon (`BattleMarkerToken.tsx`, MK.4). Three(.js)-independent (no `three`/React
 * import) so it is directly unit-testable with no canvas, mirroring `baseMarkerGeometry.ts`'s
 * own shape exactly — same split between a tiny position helper and a "tuning surface" of named
 * constants (`baseMarkerGeometry.ts`'s `BASE_MARKER_SIZE` comment: "THE ONE KNOB...").
 */
import { PLANET_DISC_RADIUS } from '../../constants'
import { DRAG_LIFT_Y, ROUTE_MARKER_COLOR } from '../../sceneConstants'

// ---------------------------------------------------------------------------------------------
// Position
// ---------------------------------------------------------------------------------------------

/**
 * Height (world units) the battle marker floats above the board — see this file's header for why
 * it is not `TOKEN_Y` (the flat-token plane) and not `DRAG_LIFT_Y` reused verbatim.
 */
export const BATTLE_MARKER_Y = DRAG_LIFT_Y + 0.4

/**
 * The battle marker's planet-local render position: the given area centroid lifted to `y`
 * (normally `BATTLE_MARKER_Y`, passed in rather than hardcoded so a caller can still use this
 * for e.g. a hover-lift variant later). Pure/tested, mirroring `baseMarkerGeometry.ts`'s
 * `baseMarkerPosition` exactly.
 */
export function battleMarkerPosition(
  local: { x: number; z: number },
  y: number,
): [number, number, number] {
  return [local.x, y, local.z]
}

// The icon: two crossed swords + a shared glow halo, described as data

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
 * unit.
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

/**
 * A sword's overall length (world units, pommel-to-tip).
 *
 * Still expressed as a fraction of `PLANET_DISC_RADIUS`, per this file's own "tuning surface"
 * convention (`baseMarkerGeometry.ts`'s `BASE_MARKER_SIZE` precedent) — never a hand-copied
 * literal, so it scales with the board like every other size in this file.
 */
export const SWORD_LENGTH = PLANET_DISC_RADIUS * 0.27

/** Each sword's tilt off vertical (radians), about local Z. */
export const SWORD_SPLAY_RAD = Math.PI / 8

/**
 * A second, common tilt about local X, applied identically to BOTH swords, OUTSIDE the per-sword
 * `rotationZ` splay.
 */
export const SWORD_ASSEMBLY_TILT_RAD = Math.PI / 6

/**
 * Where the crossing point sits, as a fraction of `SWORD_LENGTH` measured up from the sword's
 * own bottom (pommel end) — "near the lower third" per the maintainer's classic-emblem ask.
 * `0.33` puts roughly a third of the sword's length below the crossing (grip + pommel) and the
 * remaining two-thirds above it (guard + blade + tip).
 */
export const CROSS_FRAC = 0.33

// everything below CROSS_FRAC-derives the actual part sizes; each fraction is a CHOSEN ----
// proportion of SWORD_LENGTH (stated, not re-derived from anything else), except the two ----
// "filler" lengths (grip, blade shaft) which are DERIVED so the parts stack up to exactly ----
// SWORD_LENGTH split at CROSS_FRAC — never independently-hand-tuned numbers that could drift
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

/**
 * The shared glow halo: a flat ring lying in the marker's local XZ plane (`rotation = [π/2,0,0]`
 * tips a `torusGeometry`, whose default face is XY, onto XZ), centered on the crossing point.
 */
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

// The hit proxy: a large, simple, non-rotating shape that widens the clickable area.

/**
 * A single sphere, centered on the crossing point, invisible but raycast-pickable —
 * `BattleMarkerToken.tsx` renders it as a SIBLING of the spinning `<group>` (never a child), and
 * with a `meshBasicMaterial` using `transparent`/`opacity: 0` and NO `alphaTest`.
 */
export interface BattleMarkerHitProxy {
  /** `<sphereGeometry args={...}>` — [radius, widthSegments, heightSegments]. Low segment counts
   *  are fine (same as `SPHERE_SEGMENTS` above) — this mesh is never seen, only hit-tested. */
  readonly args: readonly [number, number, number]
  readonly position: readonly [number, number, number]
}

/**
 * Radius (world units), DERIVED from `SWORD_LENGTH` — never an independent literal, so a future
 * sword resize carries the hit area with it automatically rather than the two silently drifting
 * apart.
 */
export const BATTLE_MARKER_HIT_PROXY_RADIUS = SWORD_LENGTH * 0.85

export const BATTLE_MARKER_HIT_PROXY: BattleMarkerHitProxy = {
  args: [BATTLE_MARKER_HIT_PROXY_RADIUS, 12, 8],
  position: [0, 0, 0],
}

// ---------------------------------------------------------------------------------------------
// Materials: color + emissive tuning (see `BattleMarkerToken.tsx` for how hover/pulse apply these)
// ---------------------------------------------------------------------------------------------

/** Blade (shaft + tip) base color. */
export const BATTLE_MARKER_BLADE_COLOR = ROUTE_MARKER_COLOR
/**
 * Blade emissive tint — the "blue glowing" the maintainer asked for. Chosen, not derived: a cool
 * cyan-blue distinct from the steel base color, read as an inner glow rather than a paint tint.
 */
export const BATTLE_MARKER_BLADE_EMISSIVE_COLOR = '#4fd6ff'
/**
 * Blade emissive intensity at rest — [NEW] deliberately NONZERO (unlike the old design's `0`):
 * the maintainer's ask was for glow to be a baseline look, not only a hover affordance.
 */
export const BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY = 0.35
/** Blade emissive intensity while hovered — a further lift on top of the rest glow, same
 *  "hover raises intensity, never the color" contract `BattleMarkerToken.tsx`'s header states. */
export const BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY = 1.0

/**
 * Guard + pommel ("fittings") color — reused verbatim from the old design's crossguard accent,
 * still a warm alert tone distinct from the blade's cool steel/blue.
 */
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

/**
 * Spin rate (radians/second) the marker's group rotates about Y, driven by `useFrame` in
 * `BattleMarkerToken.tsx` (never `setState`, per the repo's standing "no per-frame React state"
 * rule). `Math.PI / 2` is one full turn every 4 seconds — readable, not frantic.
 */
export const BATTLE_MARKER_SPIN_RAD_PER_SEC = Math.PI / 2
