/**
 * World scale, layout, camera, and chrome constants for the map scene.
 * Single source of truth (see docs .../06-assets-and-data.md §4) — the Scene agent
 * should pull every "magic number" for the Canvas from here, not inline literals.
 *
 * World scale is DERIVED FROM THE MODELS, not guessed: verified against
 * assets/main/shared/models/WorldULRD.obj, whose vertices span
 * x,z ∈ [-2.5, 2.5], y ∈ [0, 0.2] (a Blender Y-up export, disc + route-stub cylinder).
 */
import type { Direction } from '../engine/types'

// --- world scale (from the model — see file header) ---
/** Planet disc radius, world units. */
export const PLANET_DISC_RADIUS = 1.7
/** Route-stub reach from planet center, world units (== the model's bbox half-extent). */
export const STUB_REACH = 2.5

// --- coordinate system (see docs .../02-tech-architecture.md §4) ---
// World plane = XZ, Y up (matches the OBJs — they drop in with no axis remapping).
// Fixed direction <-> world-axis convention:
//   U -> -Z (away/back)   D -> +Z (toward camera/front)
//   L -> -X               R -> +X
// If a model's authored stub orientation doesn't match this, correct it with a fixed
// `rotationY` on the planet (PlanetState.rotationY) rather than editing geometry.
export const DIRECTION_AXIS: Record<Direction, { x: number; z: number }> = {
  U: { x: 0, z: -1 },
  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },
  R: { x: 1, z: 0 },
}

/**
 * Grid spacing between adjacent planet cells, world units. Neighbors are placed one
 * grid step apart along X (L/R) or Z (U/D) so both planets' ~STUB_REACH route stubs
 * meet in the middle: spacing = 2 * STUB_REACH.
 */
export const GRID_SPACING = 2 * STUB_REACH

/** Fixtures store planets in integer grid/map coords (PlanetState.pos); convert here. */
export function gridToWorld(col: number, row: number): { x: number; z: number } {
  return { x: col * GRID_SPACING, z: row * GRID_SPACING }
}

// --- directions -> World*.obj filename map ---
// Filenames enumerate present directions in this fixed order (matches the authored
// asset names in assets/main/shared/models/ — NOT alphabetical):
const DIRECTION_ORDER: Direction[] = ['U', 'L', 'R', 'D']

/**
 * Only these combos exist as real files under assets/main/shared/models/ (and are
 * copied into public/assets/models/ by scripts/prep-assets.mjs): LR, UD, UL, UR, ULD,
 * ULR, LRD, ULRD. There is no single-direction (dead-end) or DL/DR/URD variant — a
 * planet with only one real connection must be given a 2-way model with an unconnected
 * "dead" stub (see the fixtures for examples: antigaprime, chausara, paladinobelt).
 */
export function worldModelUrl(directions: Direction[]): string {
  const present = new Set(directions)
  const key = DIRECTION_ORDER.filter((d) => present.has(d)).join('')
  return `/assets/models/World${key}.obj`
}

// --- camera (see docs .../04-main-viewport.md §2) ---
export const CAMERA_FOV_DEG = 40
/** Fixed downward tilt, degrees from horizontal. Never changes (no orbit). */
export const CAMERA_TILT_DEG = 60
/** Camera position offset from its look-at target, world units, at default zoom. */
export const CAMERA_OFFSET = { y: 9, z: 5.2 } as const
export const CAMERA_MIN_DISTANCE = 4
export const CAMERA_MAX_DISTANCE = 22
/** Default distance the camera eases to on planet-click focus (see §6.5). Also the
 *  initial camera distance at bootstrap — tuned (Phase 7 integration pass) so ~4
 *  planets are comfortably visible at once on a 1280+ wide viewport, echoing the
 *  mockup's default framing (was 10, too tight: planets/labels clipped at the edges). */
export const CAMERA_DEFAULT_FOCUS_DISTANCE = 15

// --- planet texture black-background handling (see 04-main-viewport.md §6.1) ---
// Preferred approach is geometry/UV crop (free); this threshold is only used if a
// luminance/chroma-key material fallback is needed. Texel luminance below this
// (0..1 scale) is treated as background and keyed to transparent.
export const BLACK_KEY_LUMINANCE_THRESHOLD = 0.06

// --- chrome / frame colors (see docs .../03-layout-system.md §5) ---
export const CHROME_BG = '#0b0e14'
export const CHROME_BG_ALT = '#12151d'
export const PANEL_ACCENT = '#3ad0b0'
/** The mockup's green play-boundary frame — screen-fixed (HUD overlay), see §6.6. */
export const PLAY_BOUNDARY_COLOR = '#3ad0b0'
export const SPACE_BACKGROUND = '#05060a'
