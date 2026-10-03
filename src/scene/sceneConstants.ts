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

// --- camera rotation (right-drag orbit, docs .../iteration5/08-camera-rotation.md) ---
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
/** [Iteration 3, A4.1] Halved+ from the Iteration-2 value (disc·0.34) — the numbered unit
 *  tokens read as oversized squares crowding the wedge (current-looks.png). UnitModel's
 *  fontSize/outline both derive from this, so the count digit shrinks in lock-step. */
export const UNIT_TOKEN_SIZE = PLANET_DISC_RADIUS * 0.16
export const UNIT_TOKEN_HEIGHT = 0.12
/** [B2] Target standing height (world units) for the real per-race unit `.obj` models
 *  rendered by `UnitModel` (replaces the old box-chip `UnitChip`). Every model is scaled
 *  by `unitModelTransform` (see `tokens/unitModelGeometry.ts`) to exactly this height,
 *  base at y=0. Chosen a bit taller
 *  than `UNIT_TOKEN_SIZE` (disc·0.16 ≈ 0.27) so a standing figure reads distinctly from the
 *  flat token footprint rather than looking squashed. */
export const UNIT_MODEL_HEIGHT = PLANET_DISC_RADIUS * 0.22
/** [D1] Cluster-layout spacing (world units) between individual unit-model instances laid
 *  out by `clusterOffsets` in `UnitGroupTokens` — a `UnitGroup` with `count: N` now renders
 *  N separate `UnitModel`s instead of one model + a count label, so the old `UNIT_TOKEN_SIZE`
 *  spacing (tuned for a small flat chip) reads as overlapping for the taller standing models.
 *  `UNIT_MODEL_HEIGHT * 0.9` gives adjacent models visible daylight without spreading a large
 *  group's cluster past the area wedge. */
export const UNIT_MODEL_SPACING = UNIT_MODEL_HEIGHT * 0.9
/** [Size-aware layout] Base on-board FOOTPRINT radius (world units) for a scale-`1` unit model,
 *  fed into `tokens/unitLayout.ts`'s `relaxUnitLayout` as `radius` (after multiplying by that
 *  unit's own `unitModelScale`, via `tokens/unitModels.ts`'s `unitFootprintRadius`). Half of
 *  `UNIT_MODEL_SPACING`, so two scale-1 units exactly touching (no overlap, no gap) sit exactly
 *  `UNIT_MODEL_SPACING` apart center-to-center — matching the old fixed-spacing cluster's own
 *  spacing for uniformly-sized tokens, so the size-aware layout doesn't gratuitously shrink or
 *  grow the common case. */
export const UNIT_FOOTPRINT_BASE_RADIUS = UNIT_MODEL_SPACING / 2
/** [Size-aware layout] Extra required gap (world units) between two units' footprint circles,
 *  beyond bare touching — passed to `relaxUnitLayout`'s `margin` so adjacent units read as
 *  visually separate instead of skin-to-skin. */
export const UNIT_LAYOUT_MARGIN = UNIT_FOOTPRINT_BASE_RADIUS * 0.3
/** [Size-aware layout] Cap on `relaxUnitLayout`'s relaxation passes — see that function's own
 *  doc comment for why a cap is needed (guarantees termination even when an area is asked to
 *  hold more/bigger units than comfortably fit inside its bounds). */
export const UNIT_LAYOUT_MAX_ITERATIONS = 60
/** [Size-aware layout] Radius (world units) of the circular area-bounds approximation
 *  `relaxUnitLayout` clamps unit positions into (see `tokens/unitLayout.ts`'s header comment
 *  for the circle-vs-sector rationale) — centered on the area's own centroid
 *  (`AreaSnap.local`). Tuned smaller than `AREA_SNAP_RADIUS_FRAC * PLANET_DISC_RADIUS` (the
 *  centroid's OWN distance from the disc center) so a unit relaxed to the bounds edge still
 *  reads as "inside its wedge" rather than drifting toward a neighboring area or off the disc,
 *  across all of the game's 2/3/4-area layouts. */
export const UNIT_AREA_BOUNDS_RADIUS = PLANET_DISC_RADIUS * 0.3
export const ORDER_SLOT_RADIUS = PLANET_DISC_RADIUS * 0.16 // legacy primitive size (kept for reference)
/** Uniform scale for the real order-marker model (hexagon.obj, FIX 2). The raw OBJ half-spans
 *  0.4 world units in X; this scales it to ~PLANET_DISC_RADIUS·0.27 half-width.
 *  [Iteration 3, A2] Trimmed slightly from the Iteration-2.1 value (0.30) — "a very tiny bit
 *  smaller" per the defect screenshot, still comfortably larger than the old primitive token
 *  (radius ORDER_SLOT_RADIUS = disc·0.16) and sitting cleanly on ORDER_HEX_IMAGE_UV. */
export const ORDER_MARKER_SCALE = (PLANET_DISC_RADIUS * 0.27) / 0.4

// --- iteration 2: area / route / order snappoints (see docs .../iteration2/02) ---
/** Distance of each area's centroid marker from the disc center, as a fraction of the
 *  disc radius. Uniform inset knob applied to the per-layout unit centroids in
 *  `map/areas.ts` — nudge here during calibration to keep markers inside their wedge.
 *  (02 §2.1 lists per-area art fractions ~0.42–0.45; this is the tuned uniform value.) */
export const AREA_SNAP_RADIUS_FRAC = 0.44
/** Radius of the subtle per-area anchor ring drawn on the disc. */
export const AREA_ANCHOR_RADIUS = PLANET_DISC_RADIUS * 0.13
/**
 * The lower-left order-marker hexagon's location on the planet JPG itself, as a RAW IMAGE
 * UV fraction (u = image right 0..1, v = image up 0..1 — the same convention the model's own
 * `vt` data uses, matching three.js's default `Texture.flipY = true`). Mapped to planet-local
 * via `imageUvToLocal` (`topFaceUvTransform.ts`) using the CURRENT PLANET'S OWN `World*.obj`
 * variant's derived UV transform — NOT a fixed disc-radius scale.
 *
 * [Fix: per-model UV drift] The old `ORDER_HEX_LOCAL` (art-space fractions run through a
 * single fixed `artToLocal(u, v, PLANET_DISC_RADIUS)`) assumed every `World*.obj` variant
 * puts the disc at the same place/scale within its own UV atlas. It doesn't — verified by
 * fitting all 8 shipped variants' top-face UVs (see `topFaceUvTransform.ts`'s header): each
 * variant's own (u0, v0, scale) drifts independently, which is exactly why the marker landed
 * off the painted hexagon by a DIFFERENT amount/direction per connector type. This constant is
 * now a raw JPG pixel-fraction instead, measured directly off several planet JPGs (the painted
 * hexagon sits at essentially the same image position on every planet template regardless of
 * connector type — a cross-check against `dylariv`/`torus`/`tarsonis`/`antigaprime`/
 * `pridewater`/`helios`/`braken` confirmed this within measurement noise), then converted
 * per-model at render time.
 *
 * THE ONE KNOB: if a screenshot shows every planet's marker consistently off by roughly the
 * same amount/direction, nudge u/v here (u right, v up, as a fraction of the full 1024×1024
 * JPG) — do NOT reintroduce a per-model fixed local offset; the per-model correction itself is
 * derived from the model, not tunable, so any remaining residual is this constant needing a
 * better measurement of the art, not a per-model fudge.
 */
export const ORDER_HEX_IMAGE_UV = { u: 0.343, v: 0.309 } as const
/** Per-marker vertical lift for the stacked order-marker pile (a thin token thickness). */
export const ORDER_MARKER_STACK_DY = 0.06
/** Radius of a route-midpoint marker anchor (world-space layer). */
export const ROUTE_MARKER_RADIUS = PLANET_DISC_RADIUS * 0.16
/** [Iteration 3, A5] Thickness of the draggable placeholder route-marker token
 *  (RouteMarkerToken) — a thin hex prism, matching UNIT_TOKEN_HEIGHT's scale. */
export const ROUTE_MARKER_HEIGHT = 0.12
/**
 * [Iteration 12, M3] The event-card ROUTE-TARGET hit-test radius (Stellar Maelstrom — the card
 * the maintainer actually reported) — a plain filled circle, layered UNDER the visible
 * `ROUTE_MARKER_RADIUS` ring as a bigger, invisible click target. A route snappoint is a small
 * point feature sitting between two planets (unlike an area, which covers a wide wedge of a whole
 * planet disc), so the thin ring alone would be a fiddly target to hit at default zoom.
 *
 * Sized comfortably inside the gap between two ADJACENT route snaps around the SAME planet: two
 * perpendicular stubs (e.g. one route north, one east) are each `STUB_REACH` from the shared
 * planet center, `STUB_REACH * Math.SQRT2 ≈ 3.54` world units apart — well over double this
 * radius — so two live route targets around one planet can never overlap.
 *
 * ⚠ UNVERIFIED AGAINST THE RUNNING APP. Chosen by geometry reasoning only, not a live check: the
 * maintainer has excluded live smoke runs from this milestone, and a live run is normally how a
 * pick radius like this gets tuned (`04-milestones.md` §7's own note on this exact constant).
 * **This is the one number to tune** if a live session finds the route pick target too small (or
 * too large) at default zoom — nothing else in this file's route/area geometry needs to change
 * alongside it.
 */
export const ROUTE_PICK_RADIUS = ROUTE_MARKER_RADIUS * 2.5
// --- colors (chrome colors that aren't in the frozen constants) ---
export const STUB_MATERIAL_COLOR = '#0a0d13' // neutral dark for route stubs / block sides
export const DROP_HIGHLIGHT_COLOR = '#3ad0b0'
export const FOCUS_RING_COLOR = '#3ad0b0'
export const ORDER_SLOT_EMPTY_COLOR = '#2a3140'
/** Subtle color for the (unfilled) area / route marker-anchor rings. */
export const SNAP_ANCHOR_COLOR = '#3a4658'
/** [Iteration 3, A5] Neutral color for the draggable placeholder route-marker token
 *  (no real art this iteration — [PLACEHOLDER] geometry). SUPERSEDED: `RouteMarkerToken` now
 *  renders the real textured transport coin (`coin8.obj` + per-leader `transport.jpg`); kept
 *  only for reference / in case a neutral-color fallback is ever needed again. */
export const ROUTE_MARKER_COLOR = '#c9d1dc'
/** Target world-space diameter for the real transport coin token (`coin8.obj`), matching the
 *  old placeholder hex-prism's footprint (that cylinder's radius was `ROUTE_MARKER_RADIUS *
 *  0.7`, i.e. diameter `ROUTE_MARKER_RADIUS * 1.4`) so swapping the placeholder for real art
 *  didn't change how much board space a transport visually occupies. */
export const TRANSPORT_COIN_DIAMETER = ROUTE_MARKER_RADIUS * 1.4
/** `coin8.obj`'s own authored UVs already put its default +Y-facing cap over the LEFT half
 *  (u < 0.5) of the 672-wide `transport.jpg` (verified by parsing the OBJ's `vt` data for the
 *  two cap-center vertices) — so at rotation 0 the up-facing side shows that half. THE ONE
 *  KNOB: if a screenshot shows the wrong half of the coin facing up, flip this from `0` to
 *  `Math.PI` (a 180° turn about X — physically "flipping the coin over" swaps which cap faces
 *  up) rather than scattering a second rotation value anywhere else. */
export const TRANSPORT_COIN_FLIP_X = 0
/** Spacing (world units) between adjacent transport coins when multiple route markers share
 *  the same route snappoint — fed into `clusterOffsets` (`tokens/clusterLayout.ts`, the same
 *  pip-layout helper `UnitGroupTokens`/`DebugUnitTokens` use) so N coins on one route spread
 *  out around the snappoint instead of rendering on top of each other. Based on
 *  `TRANSPORT_COIN_DIAMETER` (not a bare magic number) so adjacent coins read as "next to each
 *  other" — slightly less than a full diameter apart so the cluster stays tight to the snap. */
export const TRANSPORT_SPREAD_SPACING = TRANSPORT_COIN_DIAMETER * 0.9

/**
 * Target world-space footprint (widest X/Z span) for the z-axis route marker
 * (`square.obj`, `ZAxisMarkers.tsx`) — sized to roughly match the route-stub bridge's own
 * width at its outer end, so the marker reads as capping the stub the way a neighboring
 * planet's disc edge would, rather than a small tile floating past the tip. The stub bridge
 * cross-section spans x ∈ [−1, 1] at z = ±STUB_REACH in every World*.obj variant (measured off
 * the models directly — a width of 2), so 2.0 is the natural match; `square.obj` itself is only
 * ~0.67 units wide before scaling (`useZAxisMarkerModel.ts` bakes the scale in).
 */
export const Z_AXIS_MARKER_SIZE = 2.0
/** Extra outward push (world units) along the stub for a z-axis marker, so its half-disc
 *  sits ON the connector stub tip rather than overlapping the planet disc. Screenshot-tuned. */
export const Z_AXIS_MARKER_OUTWARD_OFFSET = 1.0
/** [#29] The minor end of a z-axis route is the smaller piece (`MOB-BG-110` calls the major end
 *  "the larger"), so its marker renders at this fraction of `Z_AXIS_MARKER_SIZE`. */
export const Z_AXIS_MINOR_MARKER_SCALE = 0.65
/** [#34] Gap (world units) a z-axis marker keeps from a grid-adjacent planet's disc when its stub
 *  points straight at that planet. Without it the marker's outward offset drops it onto the
 *  neighbour. */
export const Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE = 0.3

// --- debug ---
/** Draw thin lines per logical connection (routes really come from the OBJ stubs). */
export const DEBUG_CONNECTIONS = false
/** Draw an in-scene play-boundary frame. Default off: the mockup's frame is
 *  screen-fixed, so the HUD/Integration agent owns it (doc 04 §6.6). Exposed here so
 *  it can be flipped on for a world-anchored variant. */
export const SHOW_IN_SCENE_PLAY_BOUNDARY = false
