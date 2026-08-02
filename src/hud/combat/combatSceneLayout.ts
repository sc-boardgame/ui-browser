/**
 * combatSceneLayout — the combat canvas's camera constants AND its screen↔world mapping, in ONE
 * pure module so the two can never disagree (Iteration 8 part one, doc 03; doc 04 §4).
 *
 * ⚠ **Wave-0 SKELETON.** The constants below are seeded verbatim from doc 03 (a constant has no
 * body to throw from, and B.3/B.4/B.5 need importable values); every **function** body is
 * `throw new Error('not implemented: A.3')`. Milestone **A.3** owns this file and
 * `combatSceneLayout.test.ts` beside it, including `nearestSlot` and `COMBAT_SNAP_RADIUS` — no
 * other milestone edits either.
 *
 * ## The load-bearing principle, inherited verbatim from `hud/build/stagingLayout.ts`
 *
 * > One module owns the camera constants *and* the screen↔world mapping, so the two can never
 * > disagree.
 *
 * `stagingLayout.ts`'s own header records what happens otherwise: a drop-position offset that grew
 * toward the edges, plus a scale mismatch that confined every drop to the middle third of the
 * panel, because two hand-written world extents had nothing to do with what the camera framed.
 *
 * ## ⚠ This module's arithmetic is a HYPOTHESIS, not a measurement (doc 03's banner, hazard H5)
 *
 * Every constant and formula here was written against a rough PNG and has **never been rendered**.
 * Iteration 7's plan doc specified a ghost pre-rotation that was itself a defect — a negative
 * control measured **192 of 256 cases disagreeing** with reality, and *the 64 that agreed were
 * exactly the identity case*, so a single-rotation fixture would have passed while shipping it.
 *
 * Therefore A.3's tests must include (doc 08 §5.2):
 *  - **a negative control** — assert a deliberately wrong formula (e.g. `rowZ` without the
 *    `(rowCount - 1) / 2` centring, or `cardColumnX` from a per-row rather than battle-wide max)
 *    DISAGREES on a stated number of cases. If it agrees, the test is not discriminating;
 *  - **non-identity cases everywhere** — `rowCount` ∈ {1, 2, 3, 5}, supporters ∈ {0, 1, 4} per
 *    side, asymmetric sides, aspect ∈ {0.6, 1.0, 2.4}, `panX` ≠ 0;
 *  - **the round-trip** (§4 below) against an INDEPENDENTLY written forward projection.
 *
 * And then: **expect the retune**. When the render disagrees with doc 03, the render wins — retune
 * the constants and write a `CORRECTION` block back into doc 03 in the same commit. They are named
 * exports in one file precisely so that is one edit, and the tests assert *relationships* rather
 * than literals so they survive it.
 *
 * ## Import budget
 *
 * This module imports **nothing** but its own types (and `hud/common/cardGeometry.ts`'s
 * `CARD_ASPECT` once the card footprints are computed) — no THREE, no React, no store. That is
 * what keeps it testable in milliseconds and what lets the drag hit-test run with no canvas at all.
 */
import type {
  CombatLayoutInput,
  CombatSide,
  CombatSlot,
  CombatSlotTable,
} from './combatTypes'

// ---------------------------------------------------------------------------------------------
// 1. The camera (doc 03 §2)
// ---------------------------------------------------------------------------------------------

/** Elevation above the ground plane, degrees. The ask: *"we view units from the side AND top."*
 *  Between the map's 60° (`CAMERA_TILT_DEG`) and horizontal — shallow enough that a unit model's
 *  SILHOUETTE reads (which is the whole identity an untextured `.obj` has, see `UnitModel.tsx`),
 *  steep enough that a flat card lying on the ground is still legible. Deliberately much shallower
 *  than the Staging canvas's 75°, which exists to read a flat ground square-on. */
export const COMBAT_CAMERA_ELEVATION_DEG = 34

/** Azimuth is FIXED at 0 — the camera looks straight down −Z. There is no orbit gesture here
 *  (contrast `usePanZoom.ts`'s right-drag rotate on the map): rotating a left/right battlefield
 *  would break the ask's "the current player is always on the right" invariant outright. */

/** Vertical field of view, degrees. */
export const COMBAT_CAMERA_FOV = 38

/** Viewing distance for a battle at or under `COMBAT_DESIGN_ROWS` rows. */
export const COMBAT_CAMERA_DISTANCE_BASE = 7.2

/** The aim point's height. The ground plane is `y = 0` (doc 03 §1), so the camera aims AT the
 *  plane its inverse projection intersects — the same correction `STAGING_CAMERA_TARGET` needed. */
export const COMBAT_CAMERA_TARGET_Y = 0

/** Framing trim, world units. Negative = aim slightly further from the camera, which pushes the
 *  rows DOWN the screen into band 3's window (whose centre sits at ~53% of the full-bleed canvas
 *  height, not 50% — doc 02 §2). A property of the DOM band layout, not of the battlefield, which
 *  is why it is a separate trim rather than folded into the row positions: retune it if the band
 *  heights change, and nothing else. */
export const COMBAT_AIM_Z = -0.25

/** The row count the constants above were tuned for. */
export const COMBAT_DESIGN_ROWS = 4

/** Clamp, so a pathological battle can't push the camera to infinity. */
export const COMBAT_CAMERA_DISTANCE_MAX = 12

// ---------------------------------------------------------------------------------------------
// 2. The slot geometry (doc 03 §3.1)
// ---------------------------------------------------------------------------------------------

/** > **These seven numbers are the tuning surface.** Initial values, chosen to reproduce the
 *  > Figma's proportions; expect one retune pass against a real screenshot, exactly as
 *  > `STAGING_MODEL_SCALE` needed after Iteration 6. */

/** World Z between adjacent skirmish rows. */
export const ROW_PITCH = 0.95

/** `|x|` of a front-line unit, from the dividing line. */
export const FRONTLINE_X = 0.55

/** `|x|` step per support unit, outward from the front line. */
export const SUPPORT_PITCH = 0.5

/** From the outermost support column to the standard card. */
export const CARD_GAP = 0.45

/** Standard-card column → reinforcement-card column. */
export const CARD_PITCH = 0.62

/** Card footprint across X. Depth is `CARD_W * CARD_ASPECT` — a card lies FLAT on the ground with
 *  its long axis along Z, which at a 34° camera foreshortens it to roughly 1 : 0.86 on screen
 *  (wider than tall), which is what the Figma's card rectangles show. `CARD_ASPECT` comes from
 *  `hud/common/cardGeometry.ts` (`2089 / 1354`) and is **never re-declared here**. */
export const CARD_W = 0.45

/** Unit slot footprint half-extent, both axes. */
export const UNIT_SLOT_HALF = 0.22

/** Defensive cap on rendered rows (doc 03 §3.4). Rows beyond it are DROPPED **and logged** — never
 *  silently truncated. A base-game area unit limit bounds a real battle well below this. */
export const MAX_RENDERED_ROWS = 8

/** `halfExtentX` for a zero-row battle, so the ground/backdrop still have a sane size and
 *  `combatPanLimit` still returns 0 rather than `NaN` (doc 03 §3.4's first degenerate case).
 *  ⚠ Seeded by W0 — doc 03 names the constant but not its value. A.3 owns the number. */
export const MIN_HALF_EXTENT = 1.5

/** How far behind row 0 the backdrop wall stands, world units (doc 03 §6.1).
 *  ⚠ Seeded by W0 — doc 03 names the constant but not its value. A.3/B.4 own the number. */
export const BACKDROP_SETBACK = 1.2

/** Slack added to `halfExtentX` before comparing against the visible width, so the outermost card
 *  is not flush with the frame edge at full pan (doc 03 §5.1).
 *  ⚠ Seeded by W0 — doc 03 names the constant but not its value. A.3 owns the number. */
export const COMBAT_PAN_MARGIN = 0.4

/** One combat-wide multiplier on top of `unitModelFor`'s own per-type `scale`, applied as a
 *  WRAPPING `<group scale>` so `UnitModel` itself is untouched — the identical technique
 *  `StagingCanvas` uses for `STAGING_MODEL_SCALE`, for the identical reason (a model authored for
 *  the map's world scale is far too small in a differently-framed canvas). Doc 03 §6.2.
 *  ⚠ Seeded by W0 at the no-op value — A.3/B.5 own the retune. */
export const COMBAT_UNIT_SCALE = 1

/** Snap radius for the drop hit test, world units. Sized off the slot geometry rather than copied
 *  from the map's `DROP_SNAP_RADIUS` (2.5 world units == half a planet grid step), which is
 *  meaningless at this scale — a whole skirmish row is under 1 unit deep (doc 04 §4). */
export const COMBAT_SNAP_RADIUS = ROW_PITCH * 0.55

// ---------------------------------------------------------------------------------------------
// 3. Derived camera placement (doc 03 §2.1 / §2.3)
// ---------------------------------------------------------------------------------------------

/** `+1` for the viewer (screen right), `-1` for the opponent (screen left). The ONE place the
 *  `CombatSide` vocabulary becomes a sign — README D3, doc 03 §1. */
export function sideSign(_side: CombatSide): 1 | -1 {
  throw new Error('not implemented: A.3')
}

/** The camera's world position — DERIVED from the constants above, never hand-written (exactly as
 *  `STAGING_CAMERA_POSITION` is). `panX` moves the camera **and** its target by the same amount, so
 *  the view direction never changes: a pure lateral dolly, not an orbit. That is what makes the
 *  inverse projection depend on `panX` by a single additive term. */
export function combatCameraPosition(
  _panX: number,
  _distance: number,
): [number, number, number] {
  throw new Error('not implemented: A.3')
}

/** The point the camera looks at, on the ground plane, trimmed by `COMBAT_AIM_Z`. */
export function combatCameraTarget(_panX: number): [number, number, number] {
  throw new Error('not implemented: A.3')
}

/**
 * Camera distance for a battle of `rowCount` skirmishes — computed **once, at open**, and then
 * never changed for that battle. Constant up to `COMBAT_DESIGN_ROWS`; beyond that it backs off
 * linearly so extra rows stay in frame, clamped by `COMBAT_CAMERA_DISTANCE_MAX`.
 *
 * Depth only. A wide ROW is handled by the x-axis pan (§5), never by zooming out — the ask is
 * explicit that the camera is fixed and *"may only be moved on the x-axis"*.
 */
export function combatCameraDistance(_rowCount: number): number {
  throw new Error('not implemented: A.3')
}

// ---------------------------------------------------------------------------------------------
// 4. The slot table (doc 03 §3)
// ---------------------------------------------------------------------------------------------

/** Row depth. Rows are centred about `z = 0`, so a 1-row battle and a 5-row battle are both
 *  centred and the camera constants hold for both:
 *
 *  ```ts
 *  (row - (rowCount - 1) / 2) * ROW_PITCH
 *  ```
 *
 *  Row 0 is the FARTHEST from the camera (most negative z, top of screen), matching the Figma's
 *  top-to-bottom row order and `skirmishes[]` array order. */
export function rowZ(_row: number, _rowCount: number): number {
  throw new Error('not implemented: A.3')
}

/**
 * The standard-card column for a side:
 *
 * ```ts
 * FRONTLINE_X + SUPPORT_PITCH * (maxSupportOnSide + 1) + CARD_GAP
 * ```
 *
 * **Battle-wide max, not per row**, so the card columns ALIGN across rows — which the Figma shows
 * and which is what makes the board scannable ("all my standard cards are in that column"). The
 * cost is that one long row pushes every row's cards outward; the ask calls that case RARE and
 * answers it with the x-axis pan (§5), so alignment is the better trade.
 *
 * **Per SIDE, not globally**: an asymmetric battle (5 v 3 is the common shape — `CBT-BG-050` means
 * the bigger side always has the leftovers) must not waste half the screen padding the light side.
 *
 * With zero supporters it still leaves one `SUPPORT_PITCH` of clearance, so an empty support band
 * still reads as a band (doc 03 §3.4).
 */
export function cardColumnX(_maxSupportOnSide: number): number {
  throw new Error('not implemented: A.3')
}

/**
 * The whole battlefield's slot table. **Every** unit, card and highlight in the scene is positioned
 * from this one pure function, so the renderer, the drag hit test and the tests all read the same
 * table (doc 03 §3).
 *
 * Must be TOTAL — three named degenerate cases, each with its own test (doc 03 §3.4):
 *  - `rowCount === 0` → `{ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT }`. **Reachable**:
 *    doc 01 §4's empty-side case gives zero skirmishes. Never throws, never `NaN`.
 *  - `rowCount > MAX_RENDERED_ROWS` → extra rows dropped **and logged**.
 *  - a side with 0 supporters → `cardColumnX(0)`'s clearance, above.
 */
export function combatSlots(_layout: CombatLayoutInput): CombatSlotTable {
  throw new Error('not implemented: A.3')
}

// ---------------------------------------------------------------------------------------------
// 5. The inverse projection (doc 03 §4) and the hit test (doc 04 §4)
// ---------------------------------------------------------------------------------------------

/**
 * The ground-plane (`y = 0`) point a normalized canvas position lands on — the exact inverse of
 * `combatCameraPosition`/`combatCameraTarget`'s projection. Because the camera is fixed and known
 * this is closed-form, **not** a raycast against a live camera: there is no camera registry
 * (README D2) and it is unit-testable with no canvas at all.
 *
 * `x`/`y` are 0..1 across the CANVAS rect (y measured **downward**, as DOM rects are). `aspect` is
 * the live canvas width/height, read per-frame off R3F's `size` — `stagingLayout.ts`'s header
 * records exactly what happens when a mapping ignores it (a systematic drop offset that grows
 * toward the edges). `panX` enters as a single additive term (§2.1).
 *
 * PORTED, not re-derived, from `hud/build/stagingLayout.ts`'s `stagingGroundPoint`: same basis
 * construction (forward, right = forward × worldUp, up = right × forward), same NDC ray, same
 * `y = 0` intersection, same degenerate guard (a ray that never descends returns the target rather
 * than dividing by ~zero). The two differ only in which camera constants they close over.
 *
 * ⚠ **The round-trip test is the single most valuable test in the iteration** (doc 03 §4): for a
 * grid of normalized points × three aspects × three pan offsets, project the returned world point
 * back to NDC with an INDEPENDENTLY written forward projection and assert it lands on the input
 * within 1e-6. `stagingGroundPoint` has no such test today; the drop-offset defect it was written
 * to fix would have been caught by one.
 */
export function combatGroundPoint(
  _x: number,
  _y: number,
  _aspect: number,
  _panX: number,
  _distance: number,
): [number, number, number] {
  throw new Error('not implemented: A.3')
}

/**
 * Mirrors `hud/common/dnd/snapRegistry.ts`'s `nearestSnap` for WORLD space: the slot whose position
 * is nearest `point` on the ground plane and within `radius`, or `null`.
 *
 * Ties break deterministically in favour of the earlier slot in `slots` (strict `<` keeps the
 * first-seen winner), so the result never depends on iteration order — the same contract, and the
 * same wording, as `nearestSnap`. Mirror `snapRegistry.test.ts`'s own tie case (doc 04 §8).
 *
 * Lives here, beside the table it searches, rather than in `combatDrop.ts` — one module owns the
 * geometry (doc 04 §7).
 */
export function nearestSlot(
  _point: { x: number; z: number },
  _slots: CombatSlot[],
  _radius: number,
): CombatSlot | null {
  throw new Error('not implemented: A.3')
}

// ---------------------------------------------------------------------------------------------
// 6. The x-axis pan bound (doc 03 §5.1)
// ---------------------------------------------------------------------------------------------

/** Half the world width the camera can see at the ground plane, at this distance and aspect. */
export function visibleHalfWidth(_aspect: number, _distance: number): number {
  throw new Error('not implemented: A.3')
}

/**
 * How far the camera may travel each way:
 *
 * ```ts
 * Math.max(0, halfExtentX + COMBAT_PAN_MARGIN - visibleHalfWidth(aspect, distance))
 * ```
 *
 * `0` when the whole battlefield already fits — the common case — and then **the rail is not
 * rendered at all**, the same "vanish entirely when nothing is legal" rule
 * `live/hud/CommandsArea.tsx` follows. `halfExtentX` comes straight off the slot table, so the pan
 * bound and the thing being panned over are derived from one source.
 */
export function combatPanLimit(
  _halfExtentX: number,
  _aspect: number,
  _distance: number,
): number {
  throw new Error('not implemented: A.3')
}
