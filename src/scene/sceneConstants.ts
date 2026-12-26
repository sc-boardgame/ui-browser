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

// camera rotation ---
/** Radians of azimuth per pixel of horizontal right-drag travel. Tuned so a ~full-width
 *  drag (~1200px on a typical viewport) is roughly a half-turn (~180°): π / 1200 ≈ 0.0026. */
export const ROTATE_DRAG_SENSITIVITY = 0.0026
/** Max gap (ms) between two right-button clicks (each under CLICK_TRAVEL_THRESHOLD_PX of
 *  travel) for the pair to count as the "reset view" double-right-click affordance, rather
 *  than two independent clicks. Matches the OS-standard double-click window ballpark. */
export const DOUBLE_RIGHT_CLICK_MS = 400

// --- drag / drop ---
/** Height (world units) the dragged token floats above the board. */
export const DRAG_LIFT_Y = 1.2
/** Max world distance from a drop target's anchor for it to be a candidate.
 *  Half a grid step (== STUB_REACH): a drop counts if the token is nearer this
 *  planet than to any neighbor. */
export const DROP_SNAP_RADIUS = STUB_REACH

// --- token / attachment sizing (derived from the disc radius) ---
export const TOKEN_Y = 0.22 // just above the 0.2-high disc top
/**
 * Halved+ from the Iteration-2 value (disc·0.34) — the numbered unit tokens read as oversized
 * squares crowding the wedge (current-looks.png). UnitModel's fontSize/outline both derive from
 * this, so the count digit shrinks in lock-step.
 */
export const UNIT_TOKEN_SIZE = PLANET_DISC_RADIUS * 0.16
export const UNIT_TOKEN_HEIGHT = 0.12
/**
 * [B2] Target standing height (world units) for the real per-race unit `.obj` models rendered by
 * `UnitModel` (replaces the old box-chip `UnitChip`). Every model is scaled by
 * `unitModelTransform` (see `tokens/unitModelGeometry.ts`) to exactly this height, base at y=0.
 */
export const UNIT_MODEL_HEIGHT = PLANET_DISC_RADIUS * 0.22
/**
 * [D1] Cluster-layout spacing (world units) between individual unit-model instances laid out by
 * `clusterOffsets` in `UnitGroupTokens` — a `UnitGroup` with `count: N` now renders N separate
 * `UnitModel`s instead of one model + a count label, so the old `UNIT_TOKEN_SIZE` spacing (tuned
 * for a small flat chip) reads as overlapping for the taller standing models.
 */
export const UNIT_MODEL_SPACING = UNIT_MODEL_HEIGHT * 0.9
/**
 * [Size-aware layout] Base on-board FOOTPRINT radius (world units) for a scale-`1` unit model,
 * fed into `tokens/unitLayout.ts`'s `relaxUnitLayout` as `radius` (after multiplying by that
 * unit's own `unitModelScale`, via `tokens/unitModels.ts`'s `unitFootprintRadius`).
 */
export const UNIT_FOOTPRINT_BASE_RADIUS = UNIT_MODEL_SPACING / 2
/** [Size-aware layout] Extra required gap (world units) between two units' footprint circles,
 *  beyond bare touching — passed to `relaxUnitLayout`'s `margin` so adjacent units read as
 *  visually separate instead of skin-to-skin. */
export const UNIT_LAYOUT_MARGIN = UNIT_FOOTPRINT_BASE_RADIUS * 0.3
/** [Size-aware layout] Cap on `relaxUnitLayout`'s relaxation passes — see that function's own
 *  doc comment for why a cap is needed (guarantees termination even when an area is asked to
 *  hold more/bigger units than comfortably fit inside its bounds). */
export const UNIT_LAYOUT_MAX_ITERATIONS = 60
/**
 * [Size-aware layout] Radius (world units) of the circular area-bounds approximation
 * `relaxUnitLayout` clamps unit positions into — centered on the area's own centroid
 * (`AreaSnap.local`).
 */
export const UNIT_AREA_BOUNDS_RADIUS = PLANET_DISC_RADIUS * 0.3
export const ORDER_SLOT_RADIUS = PLANET_DISC_RADIUS * 0.16 // legacy primitive size (kept for reference)

// iteration 2: area / route / order snappoints ---
/** Distance of each area's centroid marker from the disc center, as a fraction of the
 *  disc radius. Uniform inset knob applied to the per-layout unit centroids in
 *  `map/areas.ts` — nudge here during calibration to keep markers inside their wedge.
 *  (02 §2.1 lists per-area art fractions ~0.42–0.45; this is the tuned uniform value.) */
export const AREA_SNAP_RADIUS_FRAC = 0.44
/** Radius of the subtle per-area anchor ring drawn on the disc. */
export const AREA_ANCHOR_RADIUS = PLANET_DISC_RADIUS * 0.13
/** Per-marker vertical lift for the stacked order-marker pile (a thin token thickness). */
export const ORDER_MARKER_STACK_DY = 0.06
/** Radius of a route-midpoint marker anchor (world-space layer). */
export const ROUTE_MARKER_RADIUS = PLANET_DISC_RADIUS * 0.16
/**
 * Thickness of the draggable placeholder route-marker token (RouteMarkerToken) — a thin hex
 * prism, matching UNIT_TOKEN_HEIGHT's scale.
 */
export const ROUTE_MARKER_HEIGHT = 0.12
/**
 * A route snappoint is a small point feature sitting between two planets (unlike an area, which
 * covers a wide wedge of a whole planet disc), so the thin ring alone would be a fiddly target
 * to hit at default zoom.
 *
 * ⚠ UNVERIFIED AGAINST THE RUNNING APP.
 */
export const ROUTE_PICK_RADIUS = ROUTE_MARKER_RADIUS * 2.5
// --- colors (chrome colors that aren't in the frozen constants) ---
export const STUB_MATERIAL_COLOR = '#0a0d13' // neutral dark for route stubs / block sides
export const DROP_HIGHLIGHT_COLOR = '#3ad0b0'
export const FOCUS_RING_COLOR = '#3ad0b0'
export const ORDER_SLOT_EMPTY_COLOR = '#2a3140'
/** Subtle color for the (unfilled) area / route marker-anchor rings. */
export const SNAP_ANCHOR_COLOR = '#3a4658'
/**
 * Neutral color for the draggable placeholder route-marker token. SUPERSEDED: `RouteMarkerToken`
 * now renders the real textured transport coin (`coin8.obj` + per-leader `transport.jpg`); kept
 * only for reference / in case a neutral-color fallback is ever needed again.
 */
export const ROUTE_MARKER_COLOR = '#c9d1dc'
/** Target world-space diameter for the real transport coin token (`coin8.obj`), matching the
 *  old placeholder hex-prism's footprint (that cylinder's radius was `ROUTE_MARKER_RADIUS *
 *  0.7`, i.e. diameter `ROUTE_MARKER_RADIUS * 1.4`) so swapping the placeholder for real art
 *  didn't change how much board space a transport visually occupies. */
export const TRANSPORT_COIN_DIAMETER = ROUTE_MARKER_RADIUS * 1.4
/**
 * `coin8.obj`'s own authored UVs already put its default +Y-facing cap over the LEFT half (u <
 * 0.5) of the 672-wide `transport.jpg` (verified by parsing the OBJ's `vt` data for the two
 * cap-center vertices) — so at rotation 0 the up-facing side shows that half.
 */
export const TRANSPORT_COIN_FLIP_X = 0
/**
 * Spacing (world units) between adjacent transport coins when multiple route markers share the
 * same route snappoint — fed into `clusterOffsets` (`tokens/clusterLayout.ts`, the same
 * pip-layout helper `UnitGroupTokens`/`DebugUnitTokens` use) so N coins on one route spread out
 * around the snappoint instead of rendering on top of each other.
 */
export const TRANSPORT_SPREAD_SPACING = TRANSPORT_COIN_DIAMETER * 0.9

/**
 * Target world-space footprint (widest X/Z span) for the z-axis route marker (`square.obj`,
 * `ZAxisMarkers.tsx`) — sized to roughly match the route-stub bridge's own width at its outer
 * end, so the marker reads as capping the stub the way a neighboring planet's disc edge would,
 * rather than a small tile floating past the tip.
 */
export const Z_AXIS_MARKER_SIZE = 2.0
/** Extra outward push (world units) along the stub for a z-axis marker, so its half-disc
 *  sits ON the connector stub tip rather than overlapping the planet disc. Screenshot-tuned. */
export const Z_AXIS_MARKER_OUTWARD_OFFSET = 1.0
/** [#34] Gap (world units) a z-axis marker keeps from a grid-adjacent planet's disc when its stub
 *  points straight at that planet. Without it the marker's outward offset drops it onto the
 *  neighbour, so the marker is squashed along the stub instead. */
export const Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE = 0.3

// --- debug ---
/** Draw thin lines per logical connection (routes really come from the OBJ stubs). */
export const DEBUG_CONNECTIONS = false
/**
 * Draw an in-scene play-boundary frame. Default off: the mockup's frame is screen-fixed, so the
 * HUD/Integration agent owns it.
 */
export const SHOW_IN_SCENE_PLAY_BOUNDARY = false
