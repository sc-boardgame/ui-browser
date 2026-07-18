/**
 * Scene-LOCAL constants owned by the Scene agent. The shared/frozen world-scale,
 * camera, and chrome numbers live in `constants.ts` (read-only) — this file only adds
 * values that are internal to the 3D viewport implementation (token sizes, interaction
 * thresholds, damping, highlight colors, debug flags). No magic numbers inline in
 * components — pull them from here or from the frozen `constants.ts`.
 */
import { PLANET_DISC_RADIUS, STUB_REACH } from './constants'

// --- pan / zoom feel ---
/** Wheel notch -> multiplicative distance change (per 100px of deltaY). */
export const ZOOM_WHEEL_SENSITIVITY = 0.0015
/** Extra world-unit margin around the planet cluster for pan clamping. */
export const MAP_BOUNDS_MARGIN = 6
/** Lerp factor per frame for camera look-at easing toward a focus target (0..1). */
export const CAMERA_FOCUS_LERP = 0.12
/** Squared world distance below which an easing focus is considered "arrived". */
export const FOCUS_ARRIVED_EPS_SQ = 0.0004

// --- click vs. drag discrimination (screen pixels) ---
/** Pointer travel (px) under which a pointerup counts as a click, not a pan/drag. */
export const CLICK_TRAVEL_THRESHOLD_PX = 5

// --- drag / drop ---
/** Height (world units) the dragged token floats above the board. */
export const DRAG_LIFT_Y = 1.2
/** Max world distance from a drop target's anchor for it to be a candidate.
 *  Half a grid step (== STUB_REACH): a drop counts if the token is nearer this
 *  planet than to any neighbor. */
export const DROP_SNAP_RADIUS = STUB_REACH

// --- token / attachment sizing (derived from the disc radius) ---
export const TOKEN_Y = 0.22 // just above the 0.2-high disc top
export const UNIT_TOKEN_SIZE = PLANET_DISC_RADIUS * 0.34
export const UNIT_TOKEN_HEIGHT = 0.12
export const ORDER_SLOT_RADIUS = PLANET_DISC_RADIUS * 0.16
export const BASE_MARKER_SIZE = PLANET_DISC_RADIUS * 0.22
export const CONQUEST_CHIP_RADIUS = PLANET_DISC_RADIUS * 0.28
export const LABEL_SIZE = PLANET_DISC_RADIUS * 0.3

// --- colors (chrome colors that aren't in the frozen constants) ---
export const STUB_MATERIAL_COLOR = '#0a0d13' // neutral dark for route stubs / block sides
export const DROP_HIGHLIGHT_COLOR = '#3ad0b0'
export const FOCUS_RING_COLOR = '#3ad0b0'
export const ORDER_SLOT_EMPTY_COLOR = '#2a3140'
export const BASE_MARKER_NEUTRAL = '#c9d1dc'
export const CONQUEST_CHIP_COLOR = '#e0b53a'
export const LABEL_COLOR = '#e8edf5'
export const LABEL_OUTLINE_COLOR = '#05060a'

// --- debug ---
/** Draw thin lines per logical connection (routes really come from the OBJ stubs). */
export const DEBUG_CONNECTIONS = false
/** Draw an in-scene play-boundary frame. Default off: the mockup's frame is
 *  screen-fixed, so the HUD/Integration agent owns it (doc 04 §6.6). Exposed here so
 *  it can be flipped on for a world-anchored variant. */
export const SHOW_IN_SCENE_PLAY_BOUNDARY = false
