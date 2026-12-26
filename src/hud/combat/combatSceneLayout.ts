/**
 * combatSceneLayout — the combat canvas's camera constants AND its screen↔world mapping, in ONE
 * pure module so the two can never disagree (Iteration 8 part one, doc 03; doc 04 §4).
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
 * ## ⚠ The constants were a HYPOTHESIS. They have now been MEASURED (A.3, hazard H5)
 *
 * Doc 03 stated its own arithmetic as "written against a rough PNG and never rendered". A.3 did the
 * measurement the doc never did: it inverted `combatGroundPoint` over
 * `docs/agents/tasks/iteration8/combat-design-figma-ROUGH.png` (1426 × 1026, aspect 1.3899) and
 * read the world coordinates the mock's own pixel positions imply. Five constants moved. The
 * derivation for every one of them is recorded on the constant itself, and folded back into doc 03
 * as `CORRECTION` blocks (§2.3 and §3.1). In summary:
 *
 * | Constant | doc 03 | here | why |
 * |---|---|---|---|
 * | `ROW_PITCH` | 0.95 | **1.05** | the mock's row screen-pitch inverts to 1.054 |
 * | `CARD_PITCH` | 0.62 | **0.96** | the mock's two card columns are 0.9575 apart — measured twice, agreeing to 4 d.p. |
 * | `CARD_W` | 0.45 | **0.60** | fills the corrected pitch, subject to `CARD_W * CARD_ASPECT < ROW_PITCH` |
 * | `COMBAT_DESIGN_ROWS` | 4 | **3** | `COMBAT_CAMERA_DISTANCE_BASE` = 7.2 exactly frames **3** rows in band 3 (the fit distance is 7.18); 4 rows needs 9.32 |
 * | distance backoff | `ROW_PITCH * 0.8` | **`* 2.2`** | the exact per-row fit slope is `ROW_PITCH * 2.03` |
 *
 * ## ⚠ SECOND PASS: the live smoke run, and what the mock could not tell us
 *
 * The measurement above was right about the *battlefield* and wrong about the *window it had to fit
 * into*, in two ways that only a running browser could show. The smoke run clipped the nearest
 * row's unit models at their feet, and the retune below is the fix. Both errors are recorded here
 * because both are the kind that will recur.
 *
 * **Error 1 — doc 02 §2's band table is the mock's proportions, not the shipped CSS's.** The fit
 * used band 3 = screen y 0.312…0.750. Measured off the live render at three viewport heights, the
 * real window is **0.271…0.651** at its tightest. It is not even a constant: band 4's top sits at
 * 0.651 (800 px tall), 0.681 (900 px) and 0.703 (1000 px), because band 5 (the hands) exceeds its
 * `15vh` flex-basis — `min-height: auto` on a flex item resolves to its content's min-content
 * height — and band 3 is the `flex: 1` remainder that absorbs it. So the shorter the viewport, the
 * less battlefield there is. The geometry now targets the **tightest** measured window, minus the
 * 22 px pan rail that sits in band 3's bottom gutter.
 *
 * **Error 2 — the fit was card-plane-only; a unit model is not a flat card.** The original fit
 * measured the far row's card edge to the near row's card edge and nothing else. Two corrections,
 * and note that the obvious one is the wrong one:
 *  - *Downward, the unit is NOT the problem.* A unit's footprint reaches `UNIT_SLOT_HALF` (0.22)
 *    toward the camera; a card reaches `CARD_W * CARD_ASPECT / 2` (0.463). The card plane already
 *    extended further down-screen than any unit, so the near-row clipping was **entirely** Error 1.
 *  - *Upward, the unit very much is.* A model stands up to `COMBAT_UNIT_HEIGHT_ALLOWANCE` and the
 *    far row's tops are the highest thing on screen — 0.08 of canvas height above the far card
 *    edge, at every row count. The old fit had no term for it and left a battlecruiser in row 0
 *    eleven pixels short of the staging panels. That term now exists.
 *
 * The retune, all four numbers, derived by solving the fit numerically for rowCount 1…5:
 * `COMBAT_AIM_Z` −0.25 → **+0.46** (the window's centre moved UP, from 0.531 to 0.461),
 * `COMBAT_CAMERA_DISTANCE_BASE` 7.2 → **9.6**, `COMBAT_DISTANCE_ROW_BACKOFF` 2.2 → **5.0**,
 * `COMBAT_CAMERA_DISTANCE_MAX` 12 → **21**. `BACKDROP_SETBACK` 1.25 → **1.5** follows the aim.
 *
 * **The projection itself needed no correction** — the live render confirmed it exactly. The
 * backdrop wall's base was predicted at screen y 0.313 and measured at 282/900 = **0.3133**. That
 * is worth stating plainly: the round-trip and the camera maths were right, and every number that
 * moved was a *framing target*, not the geometry.
 *
 * **Known consequence, deliberate:** backing off to 9.6 widens the visible ground, so the x-axis
 * pan's crossover at 16:9 moves from 3 supporters on the widest row to **6**. At a wide aspect the
 * battlefield now simply fits, and `combatPanLimit` correctly returns 0. The pan still engages
 * readily on narrow/tall viewports, which is where a long row actually runs out of room.
 *
 * What is still a hypothesis, stated honestly: `CARD_GAP` (the mock draws both sides' card columns
 * at the same x despite different supporter counts, so it implies 0.04 on one side and 0.62 on the
 * other — 0.45 is kept). `SUPPORT_PITCH` and `UNIT_SLOT_HALF`/`UNIT_SLOT_HALF_Z` are NOT hypotheses
 * any more — see the THIRD PASS below, which replaces this paragraph's original claim about them.
 *
 * ## ⚠ THIRD PASS: the support-slot clip, and measuring the models the mock could never show
 *
 * A live browser check (`/tmp/verify10-shots/58-row0-crop.png`) dropped a Siege Tank as row-0
 * support next to a Marine front-liner and the Siege Tank's model visibly clipped into the Marine's
 * base. This file's own SECOND-PASS paragraph above had already named the reason: `SUPPORT_PITCH`
 * (0.5) was never measured against a real model, only picked so `2 * UNIT_SLOT_HALF < SUPPORT_PITCH`
 * held for a `UNIT_SLOT_HALF` (0.22) that was itself "the mock's units are dots, not models."
 *
 * **Method.** Every `.obj` under `public/assets/models/units/` was parsed directly (plain `v x y z`
 * lines, no renderer needed — the same technique `CombatUnitSlots.tsx`'s `COMBAT_UNIT_FACING` derivation
 * already used) to get each model's raw local bounding box. `useUnitModel.ts`'s `unitModelTransform`
 * scales that box UNIFORMLY (one scalar) to `UNIT_MODEL_HEIGHT` tall, so the raw X/Z aspect ratio
 * survives into world space untouched; `unitModelScale`'s per-type multiplier and `COMBAT_UNIT_SCALE`
 * apply on top of that, exactly as `UnitModel.tsx` renders it. `scv`/`probe`/`drone` are EXCLUDED: they
 * are workers, which have no `UnitId` in the rules engine at all (`WorkerPool` is a bare integer count
 * — `state/WorkerPool.java`) and so can never occupy a combat slot; their `.obj` files are also, as it
 * happens, 64-vertex flat placeholder discs, not real geometry, so including them would have corrupted
 * the measurement rather than just being over-conservative.
 *
 * **The result the mock could not show: `COMBAT_UNIT_FACING` (`CombatSkirmishRows.tsx`'s sibling file)
 * rotates every placed unit ±90° about Y, which SWAPS a model's local X/Z extents into world Z/X.**
 * The mock's "units are dots" blind spot was therefore never going to catch this even with a to-scale
 * drawing — the swap is a rendering fact, not a layout one. Measured post-swap, across the 32
 * combat-eligible models:
 *  - **World-X half-extent** (what `SUPPORT_PITCH`/`FRONTLINE_X` must clear): **ultralisk, 0.496**
 *    (from its raw LOCAL-Z depth of 0.993 — an elongated body, not a scale artifact: ultralisk's
 *    `UNIT_MODEL_SCALE` is 2.0, the same tier as battlecruiser/arbiter/devourer, but its raw aspect
 *    ratio is what actually drives the worst case here, not its height multiplier).
 *  - **World-Z half-extent** (what `ROW_PITCH`, frozen this wave, must clear): **battlecruiser, 0.340**
 *    — well under the card's own conservative Z reach (0.463, see the SECOND-PASS section), so
 *    `ROW_PITCH` needed no change and stays untouched.
 *
 * **The fix is anisotropic, matching how a card's footprint already works.** A single isotropic
 * `UNIT_SLOT_HALF` big enough to clear 0.496 on X (0.50) would also inflate Z to 0.50 — MORE than the
 * card's 0.463, which would falsify "the card reaches further toward the camera than a unit does" (a
 * premise the frozen camera fit above depends on) on a number that was never physically real to begin
 * with. So `UNIT_SLOT_HALF` (X) and the new `UNIT_SLOT_HALF_Z` are now two constants, each measured
 * against the axis it actually bounds:
 *  - `UNIT_SLOT_HALF` 0.22 → **0.50** (covers 0.496 with a small margin for mesh/float precision).
 *  - `UNIT_SLOT_HALF_Z` (new) → **0.35** (covers 0.340 with the same margin; stays under the card's
 *    0.463, so every SECOND-PASS camera-fit assertion keeps holding — `ROW_PITCH` is untouched).
 *  - `SUPPORT_PITCH` 0.5 → **1.1** (`2 * UNIT_SLOT_HALF` = 1.0, plus ~10% margin — the same order of
 *    margin `COMBAT_DISTANCE_ROW_BACKOFF`'s own retune used).
 *  - `FRONTLINE_X` stays at **0.55** — it already cleared `UNIT_SLOT_HALF` (0.50) by the same ~10%
 *    ratio the new `SUPPORT_PITCH` uses, which is what makes it a KEPT value with a real justification
 *    now, not the "10% noise" reading its old comment gave against the mock.
 *
 * **This widens the support band (empty or not) roughly 2×.** That is absorbed entirely by the x-axis
 * pan (§5) — the ask's "camera is fixed and may only be moved on the x-axis" — never by the camera's Z
 * framing, which this pass does not touch. `combatPanLimit`'s crossover (already described as a moving
 * target by the SECOND-PASS section) moves again as a direct, intended consequence; nothing here treats
 * a specific supporter count as load-bearing, exactly as that section already established.
 *
 * ## ⚠ FOURTH PASS: reviewed. Three follow-ups, all now closed except one genuine, reported tension
 *
 * **1. Eligibility, checked the same way the workers were.** `ultralisk`/`battlecruiser` are not
 * merely "non-worker" — `rulesEngine/.../query/BattleQuery.java`'s `unassignedSupportCandidates`
 * offers ANY of a controller's own contested-area units that are neither already front-line nor
 * already supporting, with no unit-type restriction at all (only `UnitDef.assist` gates FRONT-LINE
 * eligibility, `KEY-BG-080`); `CatalogFixtures.java` gives both `assist = false`, so both can be
 * front-line AND — on the heavier side of an asymmetric battle (`CBT-BG-050`'s "the bigger side
 * always has the leftovers") — legitimately end up support instead. Genuinely combat-eligible, both
 * slots, not an artifact of the measurement sweeping in something that can't occur.
 *
 * **2. No viewport-specific scale.** `CombatUnitSlots.tsx`'s `renderEntry` computes `scale * COMBAT_
 * UNIT_SCALE` identically for `kind === 'frontline'` and `kind === 'support'` — one number, same
 * `unitModelScale`/`UNIT_MODEL_HEIGHT` the map tokens and `StagingCanvas` read, `COMBAT_UNIT_SCALE`
 * a documented `1` (no-op). A support-slot unit is not rendered smaller than a front-line one; the
 * single measured footprint applies to both without qualification.
 *
 * **3. The frame fit, X axis — proved, not asserted.** A card is the outermost thing on X at every
 * supporter count `m`: `sideHalfExtentX`'s card term exceeds the outermost unit's own reach by
 * `SUPPORT_PITCH + CARD_GAP + CARD_PITCH + CARD_W * CARD_ASPECT / 2 − UNIT_SLOT_HALF` ≈ **2.39** world
 * units, independent of `m` (both grow by exactly one `SUPPORT_PITCH` per step). Since `halfExtentX`
 * — and therefore `combatPanLimit`'s pan-to-fit guarantee, already proved generically for the
 * outermost CARD by this file's own "a full pan brings the outermost card inside the frame" test — is
 * always set by a card, a unit can never be the thing left outside the frame, panned fully or not.
 * `combatSceneLayout.test.ts`'s new "the outermost UNIT stays inside the frame" block makes this an
 * assertion instead of an argument, at `MAX_RENDERED_ROWS` with a deliberately large supporter count.
 *
 * **4. The one genuine tension: `SUPPORT_PITCH`'s margin against `combatPanLimit`'s crossover — real,
 * measured, and NOT resolved by picking a different margin.** `fixtures/exampleBattle.test.ts` encoded
 * "a routine small battle never needs to pan" against the OLD, unmeasured `SUPPORT_PITCH` (0.5); the
 * live geometry it actually measures moved the pan crossover for a 3-row battle at 16:9 from 6 down to
 * 2 — and `EXAMPLE_BATTLE`'s own fixture, arranged the same way its sibling WIDE test stresses width
 * (every leftover unit stacked into ONE row), has exactly 2 supporters in its widest row. This is not
 * a case of the wrong margin: the SUPPORT_PITCH that keeps `m = 2` fitting (< 1.018, solved exactly
 * against the frozen camera's visible width at this aspect/distance) sits ~1.6–2.5% above the bare
 * `2 * UNIT_SLOT_HALF` overlap floor — which measures out to roughly **2 screen px** of clearance
 * between two adjacent unit footprints on a 1440px-wide canvas (verified numerically, not eyeballed).
 * That is not a real, visually-distinct gap; it is indistinguishable from the clip this whole pass
 * exists to fix. `SUPPORT_PITCH` stays at the safely-margined **1.1** (≈11px of clearance at the same
 * canvas width) rather than shrinking to chase the crossover, and the regression this creates —
 * `EXAMPLE_BATTLE`'s worst-case-STACKED arrangement (both spare units piled into row 0) now needs a
 * small pan to see its second supporter — is accepted and recorded, not hidden: a NATURALLY-arranged
 * version of the identical roster (spare units spread one-per-row, the shape `arrangementComplete`'s
 * own leftover distribution actually produces when a player has a choice) still needs none, which is
 * the invariant that matters and is now its own explicit test. See `fixtures/exampleBattle.test.ts`'s
 * own CORRECTION at the affected test for the full argument — this file does not own that fixture.
 *
 * ## Import budget
 *
 * This module imports **nothing** but its own types and `hud/common/cardGeometry.ts`'s
 * `CARD_ASPECT` — no THREE, no React, no store. That is what keeps it testable in milliseconds and
 * what lets the drag hit-test run with no canvas at all.
 */
import { CARD_ASPECT } from '../common/cardGeometry'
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
 *  than the Staging canvas's 75°, which exists to read a flat ground square-on.
 *
 *  MEASURED-CONSISTENT: at 34° a card lying flat with its long axis along Z renders 1 : 0.80 on
 *  screen (wider than tall), which is the shape the mock's card rectangles have. */
export const COMBAT_CAMERA_ELEVATION_DEG = 34

/** Azimuth is FIXED at 0 — the camera looks straight down −Z. There is no orbit gesture here
 *  (contrast `usePanZoom.ts`'s right-drag rotate on the map): rotating a left/right battlefield
 *  would break the ask's "the current player is always on the right" invariant outright.
 *
 *  This is load-bearing for the maths, not just the UX: with azimuth 0 the camera's right vector is
 *  exactly `+X`, so the x-axis pan is a pure additive term in both directions of the projection. */

/** Vertical field of view, degrees. */
export const COMBAT_CAMERA_FOV = 38

/** Viewing distance for a battle at or under `COMBAT_DESIGN_ROWS` rows.
 *
 *  **9.6, retuned from 7.2 after the live smoke run** (see this file's second-pass header). 7.2 was
 *  solved against doc 02 §2's *stated* band 3 window (0.312…0.750) using card extents only; the
 *  measured window is 0.271…0.651 minus a 22 px pan rail, and the fit also has to clear a standing
 *  unit model. 9.6 is the smallest base distance that leaves every row count 1…5 a margin of
 *  ≥ 0.025 of canvas height (~20 px on the shortest viewport measured) at BOTH edges.
 *
 *  Cost, stated honestly: a wraith renders ~61 px tall on a 900 px canvas instead of ~84 px. That
 *  is the price of the near row not being cut off at the knees. If B.3 moves the pan rail out of
 *  band 3's gutter, ~8% of that is recoverable. */
export const COMBAT_CAMERA_DISTANCE_BASE = 9.6

/** The aim point's height. The ground plane is `y = 0` (doc 03 §1), so the camera aims AT the
 *  plane its inverse projection intersects — the same correction `STAGING_CAMERA_TARGET` needed. */
export const COMBAT_CAMERA_TARGET_Y = 0

/** Framing trim, world units. **Positive = aim nearer the camera, which pushes the rows UP the
 *  screen**; negative pushes them down. A property of the DOM band layout, not of the battlefield,
 *  which is why it is a separate trim rather than folded into the row positions: retune it if the
 *  band heights change, and nothing else.
 *
 *  **+0.46, retuned from −0.25 after the live smoke run.** −0.25 centred the battlefield on screen
 *  y 0.529, which was correct for doc 02 §2's *stated* band 3 (centre 0.531) and wrong for the
 *  shipped one. Measured live, the real window is 0.271…0.651 at its tightest — centre **0.461** —
 *  so the aim had to move toward the camera, flipping the sign. */
export const COMBAT_AIM_Z = 0.46

/**
 * The row count `COMBAT_CAMERA_DISTANCE_BASE` frames.
 *
 * > **CORRECTED from doc 03's 4 → 3.** At `distance = 7.2` a 4-row battle's near card edge projects
 * > to screen y 0.85, well below band 3's floor at 0.750 — i.e. occluded by band 4's module strip.
 * > The exact band-3 fit distances are 7.18 (3 rows) and 9.32 (4 rows); the doc's own
 * > `COMBAT_CAMERA_DISTANCE_BASE` is the former. The rough mock draws three rows, which is the
 * > other half of the evidence.
 */
export const COMBAT_DESIGN_ROWS = 3

/**
 * How far the camera backs off per row beyond `COMBAT_DESIGN_ROWS`, as a multiple of `ROW_PITCH`.
 *
 * > **CORRECTED from doc 03's inline `0.8` → 2.2.** Backing off by `0.8 * ROW_PITCH` per row does
 * > not keep the extra row in frame: a row added at the near end moves *toward* the camera by a
 * > full `ROW_PITCH/2` while every other row also moves, and the ground plane is seen at 34°, so
 * > the required distance grows by `ROW_PITCH * 2.03` per row (measured by solving the band-3 fit
 * > numerically for rowCount 3…6). 2.2 is that slope plus ~8% margin, chosen so rowCount 5 still
 * > lands under `COMBAT_CAMERA_DISTANCE_MAX`.
 *
 * **Retuned 2.2 → 5.0 after the live smoke run.** The slope is inversely proportional to the height
 * of the window being fitted into, and the measured window (0.271…0.651, minus the pan rail) is
 * 20% shorter than doc 02 §2's stated one. Re-solved against the real one for rowCount 4 and 5.
 *
 * Named rather than inlined because it is part of §3.1's tuning surface: it moves with `ROW_PITCH`
 * and with the card depth, and a retune of either should re-check it (there is a test).
 */
export const COMBAT_DISTANCE_ROW_BACKOFF = 5.0

/** Clamp, so a pathological battle can't push the camera to infinity.
 *
 *  **21, retuned from 12** — it moved with `COMBAT_DISTANCE_ROW_BACKOFF`, and is still sized by the
 *  same rule: it binds only *past* the row counts the fit is designed for. `combatCameraDistance(5)`
 *  is 20.1, so rowCount 1–5 all frame inside band 3 and the clamp first bites at 6 — which a
 *  base-game area unit limit puts out of reach. Beyond it the near rows overflow rather than the
 *  whole battle shrinking to nothing, which is why `MAX_RENDERED_ROWS` exists as a second, harder
 *  cap. Well inside the `far: 100` clip plane doc 03 §6 sets on the canvas. */
export const COMBAT_CAMERA_DISTANCE_MAX = 21

/** The same, for backing off because a row is wide. Beyond it the field pans instead. */
export const COMBAT_FIT_DISTANCE_MAX = 26

// ---------------------------------------------------------------------------------------------
// 2. The slot geometry (doc 03 §3.1)
// ---------------------------------------------------------------------------------------------

/** > **These seven numbers are the tuning surface.** Measured off the rough mock by inverting the
 *  > projection below (see this file's header); expect one more retune pass against a real
 *  > screenshot, exactly as `STAGING_MODEL_SCALE` needed after Iteration 6.
 *
 *  Their **relationships** — not their values — are asserted by
 *  `combatSceneLayout.test.ts`'s "geometry invariants that must survive a retune" block, so a
 *  retune that makes cards overlap their neighbouring row, or unit footprints overlap each other,
 *  fails the suite rather than reaching a screenshot. */

/** World Z between adjacent skirmish rows.
 *
 *  > **CORRECTED from doc 03's 0.95 → 1.05.** The mock's rows sit 129.5 px apart on a 1026 px
 *  > canvas; at the screen-centre row the projection's local scale is 122.9 px per world unit, so
 *  > the mock implies **1.054**. Independently: a card lying flat is `CARD_W * CARD_ASPECT` = 0.926
 *  > deep, and 0.95 left no room for it between rows at all. */
export const ROW_PITCH = 1.05

/** `|x|` of a front-line unit, from the dividing line.
 *
 *  KEPT at doc 03's value (0.55) — but its justification changed in the THIRD PASS. It used to rest
 *  on the mock's own 10% left/right asymmetry (0.498 vs 0.545), which was noise, not evidence. Now it
 *  rests on the same measurement `SUPPORT_PITCH` does: `UNIT_SLOT_HALF` is 0.50 (see this file's
 *  header), and 0.55 clears it by the same ~10% margin `SUPPORT_PITCH`'s retune uses — the gap between
 *  the two opposing front-liners, worst case, is `2 * (FRONTLINE_X - UNIT_SLOT_HALF)` = 0.10. Kept
 *  because it already happened to land exactly where the real measurement wants it, not re-derived to
 *  a different number for its own sake. */
export const FRONTLINE_X = 0.55

/** `|x|` step per support unit, outward from the front line.
 *
 *  > **CORRECTED (THIRD PASS, live-defect fix) from 0.5 → 1.1.** The live smoke run dropped a Siege
 *  > Tank support next to a Marine front-liner and their models visibly clipped — see this file's
 *  > header "THIRD PASS" section for the full measurement. `2 * UNIT_SLOT_HALF` (1.0, the worst-case
 *  > two adjacent unit footprints touching) plus ~10% margin. Two adjacent occupied slots — front
 *  > line + first support, or two supports — are the ONLY pair this constant governs; a front-line
 *  > unit against the OPPOSING side's front-line is `FRONTLINE_X`'s job, below. */
export const SUPPORT_PITCH = 1.1

/** The closest two units can stand side by side without their models touching. */
export const SUPPORT_PITCH_MIN = 1.02
/** The closest step along X when supporters alternate between a back and a front line. */
export const STAGGER_PITCH_MIN = 0.52
/** How far each of the two lines stands from the row's middle: just clear of the other line. */
export const STAGGER_Z = 0.36
/** Row spacing once a row is staggered. Two rows at this pitch stay within the depth of three
 *  normal ones; more rows would not, so only battles of up to two rows stagger. */
export const STAGGERED_ROW_PITCH = 1.5
export const STAGGER_MAX_ROWS = 2
/** The least room between the last supporter and the standard card, centre to centre. */
export const CARD_CLEARANCE_MIN = 1

/** From the outermost support column to the standard card.
 *
 *  KEPT at doc 03's value. The mock cannot resolve this one: it draws both sides' card columns at
 *  the same `|x|` despite the left side having a supporter and the right side none, which implies
 *  `CARD_GAP` = 0.04 read off the left and 0.62 read off the right. 0.45 sits between them. */
export const CARD_GAP = 0.45

/** Standard-card column → reinforcement-card column.
 *
 *  > **CORRECTED from doc 03's 0.62 → 0.96.** This is the single best-evidenced number in the mock:
 *  > the standard→reinforcement centre distance inverts to **0.9575 on the left and 0.9575 on the
 *  > right**, two independent samples agreeing to four decimal places. Doc 03's 0.62 is 1.5× too
 *  > small. Unlike the card *boxes*' size (see `CARD_W`), a distance between two column centres is
 *  > exactly the kind of thing a rough positional mock is authoritative for.
 *
 *  > **CHECKED, not grown, after item 3's rotation fix (`cardHalf` below).** A landscape card's full
 *  > width is `CARD_W * CARD_ASPECT` = 0.9256; two adjacent columns clash only if that exceeds
 *  > `CARD_PITCH`. `0.96 − 0.9256 = 0.0344` — thin, but a real, positive gap, not an overlap
 *  > (`combatSceneLayout.test.ts`'s "the two card columns do not overlap each other" asserts this
 *  > directly, not via `CARD_W` alone). Growing it would move away from the one number in this file
 *  > that is independently measured *twice* against the mock, to four decimal places, on no new
 *  > evidence — so it is kept at 0.96. */
export const CARD_PITCH = 0.96

/** Card footprint across X. Depth is `CARD_W * CARD_ASPECT` — a card lies FLAT on the ground with
 *  its long axis along Z, which at a 34° camera foreshortens it to 1 : 0.80 on screen (wider than
 *  tall). `CARD_ASPECT` comes from `hud/common/cardGeometry.ts` (`2089 / 1354`) and is **never
 *  re-declared here**.
 *
 *  > **CORRECTED from doc 03's 0.45 → 0.60.** DERIVED, not measured, and the distinction matters.
 *  > The mock's card rectangles invert to 0.671 wide — but they are 143 × 89 px, i.e. **1 : 0.62**,
 *  > and a real portrait card lying flat at this camera renders **1 : 0.80**. The mock's boxes are
 *  > therefore text-label placeholders, not to-scale card faces, and their size is not evidence.
 *  > What IS evidence is `CARD_PITCH` = 0.96 above; 0.60 fills that pitch the way the mock fills
 *  > its own (0.63 vs 0.70) while satisfying the hard constraint `CARD_W * CARD_ASPECT` (0.926)
 *  > `< ROW_PITCH` (1.05), i.e. a card does not bleed into the next row. Both halves are tests. */
export const CARD_W = 0.6

/** Unit slot footprint half-extent, WORLD-X axis — what `SUPPORT_PITCH` and `FRONTLINE_X` must clear.
 *
 *  > **CORRECTED (THIRD PASS, live-defect fix) from 0.22 → 0.50.** The mock's units were plain dots;
 *  > 0.22 said nothing about a real model footprint. Measured off the 32 combat-eligible `.obj`
 *  > models (workers excluded — see this file's header), through `useUnitModel.ts`'s uniform height
 *  > normalization AND `COMBAT_UNIT_FACING`'s ±90° render rotation (which swaps a model's local X/Z
 *  > into world Z/X): the worst case is **ultralisk at 0.496** (its raw body is deeper than it is
 *  > wide, and that depth becomes the world-X extent post-rotation). 0.50 covers it with a small
 *  > margin for mesh/float precision. Constrained by `2 * UNIT_SLOT_HALF < SUPPORT_PITCH` and
 *  > `UNIT_SLOT_HALF < FRONTLINE_X` (both tested). See `UNIT_SLOT_HALF_Z` for the other axis — the two
 *  > differ because a unit's rendered footprint is NOT square, exactly like a card's isn't. */
export const UNIT_SLOT_HALF = 0.5

/** Unit slot footprint half-extent, WORLD-Z axis — what `ROW_PITCH` (frozen this wave) must clear.
 *
 *  **NEW in the THIRD PASS.** Same measurement as `UNIT_SLOT_HALF`, the other axis: worst case is
 *  **battlecruiser at 0.340**. Deliberately NOT folded into one isotropic `UNIT_SLOT_HALF` — a single
 *  0.50 square would overstate a unit's true reach toward the camera past the card's own 0.463
 *  (`combatSceneLayout.test.ts`'s "a card reaches further toward the camera than a unit does" test),
 *  which would falsify a premise the frozen camera fit (§2.2/§6.1) depends on for no physical reason.
 *  0.35 covers the measured 0.340 with the same small margin `UNIT_SLOT_HALF` uses, and stays under
 *  the card's 0.463 with room to spare — `ROW_PITCH` needed no change. */
export const UNIT_SLOT_HALF_Z = 0.35

/** Defensive cap on rendered rows (doc 03 §3.4). Rows beyond it are DROPPED **and logged** — never
 *  silently truncated. A base-game area unit limit bounds a real battle well below this. */
export const MAX_RENDERED_ROWS = 8

/** How far behind row 0 the backdrop wall stands, world units (doc 03 §6.1).
 *
 *  A.3 owns this number (W0 seeded 1.2). **1.5, retuned from 1.25 after the smoke run** — it
 *  follows `COMBAT_AIM_Z`, and nothing else. The requirement is a *relationship*, not a value: the
 *  wall's base must project just INSIDE band 3's top edge, so a strip of wall is visible above the
 *  far row (the ask's "stone wall behind the units") and the true horizon stays off-screen above
 *  it. At 1.5 the base lands at screen y 0.298 against a band 3 top of 0.271 — a ~24 px strip on a
 *  900 px canvas, which is what the live render shows. Too large and the wall hides behind the
 *  staging band; too small and it crowds the far row's cards. Both bounds are tested. */
export const BACKDROP_SETBACK = 1.5

/** Slack added to `halfExtentX` before comparing against the visible width, so the outermost card
 *  is not flush with the frame edge at full pan (doc 03 §5.1).
 *
 *  A.3 owns this number; W0's 0.4 is kept. `halfExtentX` already includes the outermost card's own
 *  half-width, so this is pure clearance beyond the card's outer edge — two thirds of a card width. */
export const COMBAT_PAN_MARGIN = 0.4

/** One combat-wide multiplier on top of `unitModelFor`'s own per-type `scale`, applied as a
 *  WRAPPING `<group scale>` so `UnitModel` itself is untouched — the identical technique
 *  `StagingCanvas` uses for `STAGING_MODEL_SCALE`. Doc 03 §6.2.
 *
 *  **1 is a measured answer, not a placeholder.** `UNIT_MODEL_HEIGHT` is 0.374 world units; at this
 *  camera that projects to ~6.4% of the canvas height, i.e. ~15% of band 3's height, against a unit
 *  slot 0.44 wide. That reads. Staging's 2.5× is NOT a precedent to copy: Staging frames ~9.4 world
 *  units into a **730 px-wide panel**, where the same model came out at ~29 px. B.5 owns the retune
 *  against a real screenshot. */
export const COMBAT_UNIT_SCALE = 1

/**
 * How far above the ground plane the TALLEST unit model can reach, world units — the vertical
 * budget the camera framing must leave for a standing model in the far row.
 *
 * `UNIT_MODEL_HEIGHT` (0.374) × the largest `UNIT_MODEL_SCALE` (2.0 — battlecruiser, ultralisk,
 * arbiter, devourer) × `COMBAT_UNIT_SCALE` = **0.748**. Worst case on purpose: any of those four
 * can legally stand in row 0, and if the framing only fitted a marine then a battlecruiser would be
 * decapitated by the staging band.
 *
 * **Held as a plain number rather than imported**, so this module keeps its "imports nothing but
 * `cardGeometry`" budget (doc 03 §7) and stays free of the model catalog. The colocated test
 * imports the real `UNIT_MODEL_HEIGHT` and `UNIT_MODEL_SCALE` and asserts this equals them — so if
 * a bigger model is ever added, the test fails and names this constant, rather than the framing
 * silently going wrong.
 *
 * This term is what the pre-smoke-run fit was missing: it measured the far row's flat CARD edge and
 * nothing standing up, and left a battlecruiser 11 px from the staging panels.
 */
export const COMBAT_UNIT_HEIGHT_ALLOWANCE = 0.748

/** Snap radius for the drop hit test, world units. Sized off the slot geometry rather than copied
 *  from the map's `DROP_SNAP_RADIUS` (2.5 world units == half a planet grid step), which is
 *  meaningless at this scale — a whole skirmish row is ~1 unit deep (doc 04 §4).
 *
 *  Deliberately a little MORE than half a row pitch, so the ground between two rows has no dead
 *  zone; `nearestSlot`'s nearest-wins arbitration decides which row a between-rows point belongs
 *  to. Derived from `ROW_PITCH`, so it follows a retune of the row spacing automatically. */
export const COMBAT_SNAP_RADIUS = ROW_PITCH * 0.55

// ---------------------------------------------------------------------------------------------
// 3. Derived camera placement (doc 03 §2.1 / §2.3)
// ---------------------------------------------------------------------------------------------

type Vec3 = readonly [number, number, number]

/** A finite fallback for any externally-supplied number. Every public function here must be TOTAL
 *  (doc 03 §3.4): the drag feeds these from live pointer/canvas measurements, and a single `NaN`
 *  reaching a `position` prop puts THREE's matrix maths into an unrecoverable state. */
function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

function sub(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: Vec3, b: Vec3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function normalize(v: Vec3): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2])
  return len === 0 ? [0, 0, 0] : [v[0] / len, v[1] / len, v[2] / len]
}

/** `+1` for the viewer (screen right), `-1` for the opponent (screen left). The ONE place the
 *  `CombatSide` vocabulary becomes a sign — README D3, doc 03 §1. */
export function sideSign(side: CombatSide): 1 | -1 {
  return side === 'viewer' ? 1 : -1
}

/** The camera's world position — DERIVED from the constants above, never hand-written (exactly as
 *  `STAGING_CAMERA_POSITION` is). `panX` moves the camera **and** its target by the same amount, so
 *  the view direction never changes: a pure lateral dolly, not an orbit. That is what makes the
 *  inverse projection depend on `panX` by a single additive term. */
export function combatCameraPosition(
  panX: number,
  distance: number,
  aimZ: number = COMBAT_AIM_Z,
): [number, number, number] {
  const elevation = (COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180
  const d = safeDistance(distance)
  return [
    finite(panX, 0),
    COMBAT_CAMERA_TARGET_Y + d * Math.sin(elevation),
    aimZ + d * Math.cos(elevation),
  ]
}

/** The point the camera looks at, on the ground plane, trimmed by `COMBAT_AIM_Z`. */
export function combatCameraTarget(
  panX: number,
  aimZ: number = COMBAT_AIM_Z,
): [number, number, number] {
  return [finite(panX, 0), COMBAT_CAMERA_TARGET_Y, aimZ]
}

/** A usable viewing distance for any input — 0, negative and non-finite all degrade to the design
 *  distance rather than collapsing the camera onto its own target. */
function safeDistance(distance: number): number {
  return Number.isFinite(distance) && distance > 0 ? distance : COMBAT_CAMERA_DISTANCE_BASE
}

/**
 * Camera distance for a battle of `rowCount` skirmishes. Constant up to `COMBAT_DESIGN_ROWS`; beyond that it backs off
 * linearly so extra rows stay in frame, clamped by `COMBAT_CAMERA_DISTANCE_MAX`.
 *
 * Depth only: a row too wide for this distance is `combatSlots`' to fit.
 */
export function combatCameraDistance(rowCount: number): number {
  const rows = Math.max(0, finite(rowCount, 0))
  const extra = Math.max(0, rows - COMBAT_DESIGN_ROWS)
  return Math.min(
    COMBAT_CAMERA_DISTANCE_BASE + extra * ROW_PITCH * COMBAT_DISTANCE_ROW_BACKOFF,
    COMBAT_CAMERA_DISTANCE_MAX,
  )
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
 *  Row 0 is the FARTHEST from the camera (most negative z, top of screen), matching the mock's
 *  top-to-bottom row order and `skirmishes[]` array order. */
export function rowZ(row: number, rowCount: number, rowPitch: number = ROW_PITCH): number {
  return (finite(row, 0) - (finite(rowCount, 1) - 1) / 2) * rowPitch
}

/** Where a row's supporters stand: `first` from the front-line unit, then every `step`, `z` to
 *  either side of the row's middle in turn. */
interface SupportSpacing {
  first: number
  step: number
  z: number
}

const lastSupport = (spacing: SupportSpacing, count: number): number =>
  count === 0 ? 0 : spacing.first + spacing.step * (count - 1)

/**
 * Spaces `count` supporters into `room` (front-line unit to standard card): the normal pitch while
 * it fits, then closer together, then in two staggered lines. Never closer than the models allow,
 * so the result can be wider than `room`.
 */
function supportSpacing(count: number, room: number, mayStagger: boolean): SupportSpacing {
  const free = room - CARD_CLEARANCE_MIN
  const even = count === 0 ? SUPPORT_PITCH : Math.min(SUPPORT_PITCH, free / count)
  if (even >= SUPPORT_PITCH_MIN - 1e-9) return { first: even, step: even, z: 0 }
  if (!mayStagger || count < 2) {
    return { first: SUPPORT_PITCH_MIN, step: SUPPORT_PITCH_MIN, z: 0 }
  }
  const step = (free - SUPPORT_PITCH_MIN) / (count - 1)
  return {
    first: SUPPORT_PITCH_MIN,
    step: Math.min(SUPPORT_PITCH_MIN, Math.max(STAGGER_PITCH_MIN, step)),
    z: STAGGER_Z,
  }
}

/** The front-line-to-card distance for a side whose longest row has `count` supporters. */
function supportRoom(count: number, available: number, mayStagger: boolean): number {
  const roomy = SUPPORT_PITCH * (count + 1) + CARD_GAP
  const least = lastSupport(supportSpacing(count, available, mayStagger), count) + CARD_CLEARANCE_MIN
  return Math.min(roomy, Math.max(available, least))
}

/** Where supporter `index` of a row stands. An index past the row's last supporter is the spot the
 *  next one would take. */
export function supportPosition(
  table: Pick<CombatSlotTable, 'cardColumn' | 'rowCount' | 'rowPitch'>,
  row: number,
  side: CombatSide,
  count: number,
  index: number,
): [number, number, number] {
  const spacing = supportSpacing(
    count,
    table.cardColumn[side] - FRONTLINE_X,
    table.rowCount <= STAGGER_MAX_ROWS,
  )
  return [
    sideSign(side) * (FRONTLINE_X + spacing.first + spacing.step * index),
    0,
    rowZ(row, table.rowCount, table.rowPitch) + (index % 2 === 0 ? -spacing.z : spacing.z),
  ]
}

/** From a side's standard-card column to the outer edge of its reinforcement card. */
/** A card lies on its side, so this is how far it reaches along X. */
export const CARD_L = CARD_W * CARD_ASPECT
const CARDS_REACH = CARD_PITCH + CARD_L / 2

/** The standard-card column of a side with no supporters. */
export const MIN_CARD_COLUMN = FRONTLINE_X + SUPPORT_PITCH + CARD_GAP

/** `halfExtentX` for a zero-row battle, so the ground/backdrop still have a sane size and
 *  `combatPanLimit` still returns 0 rather than `NaN` (doc 03 §3.4's first degenerate case).
 *
 *  A.3 owns this number (W0 seeded 1.5). **Derived, not chosen**: it is exactly the half-extent a
 *  minimal one-row, zero-supporter battle would have had, so an empty battle's ground is the same
 *  size as the smallest non-empty one's and the scene does not visibly shrink when the last
 *  skirmish resolves. Follows a retune of the card constants automatically. */
export const MIN_HALF_EXTENT = MIN_CARD_COLUMN + CARDS_REACH

/** Non-negative integer supporter count from a possibly-ragged fixture array. */
function supportCountAt(counts: readonly number[] | undefined, row: number): number {
  const raw = counts?.[row]
  return raw === undefined ? 0 : Math.max(0, Math.floor(finite(raw, 0)))
}

const SIDES: readonly CombatSide[] = ['opponent', 'viewer']

/** Slack beyond `COMBAT_PAN_MARGIN`, so a battle that was made to fit never offers a pan. */
const FIT_SLACK = 0.02

/** What `visibleHalfWidth` loses at the nearest row's front edge, which is closer to the camera
 *  than the point it aims at. */
function nearRowDepth(rowCount: number, rowPitch: number): number {
  const front = rowZ(rowCount - 1, rowCount, rowPitch) + CARD_W / 2
  return Math.max(0, front - COMBAT_AIM_Z) * Math.cos((COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180)
}

/**
 * The whole battlefield's slot table. **Every** unit, card and highlight in the scene is positioned
 * from this one pure function, so the renderer, the drag hit test and the tests all read the same
 * table (doc 03 §3).
 *
 * Slot order is deterministic — row ascending (far to near), then `opponent` before `viewer`, then
 * front line, supporters in ordinal order, standard card, reinforcement card. `nearestSlot`'s tie
 * break is defined against this order, so it must not be changed casually.
 *
 * TOTAL — three named degenerate cases, each with its own test (doc 03 §3.4):
 *  - `rowCount === 0` → `{ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT }`. **Reachable**:
 *    doc 01 §4's empty-side case gives zero skirmishes. Never throws, never `NaN`.
 *  - `rowCount > MAX_RENDERED_ROWS` → extra rows dropped **and logged** via `console.warn`.
 *
 * Supporters are spaced by how many there are and by how much of the field `aspect` shows. The
 * camera only backs off when the tightest spacing is still too wide. The card columns line up
 * across the rows of a side, so a side's longest row decides them.
 */
export function combatSlots(layout: CombatLayoutInput, aspect: number): CombatSlotTable {
  const requested = Math.max(0, Math.floor(finite(layout.rowCount, 0)))
  if (requested > MAX_RENDERED_ROWS) {
    console.warn(
      `[combat] battle has ${requested} skirmishes; rendering the first ${MAX_RENDERED_ROWS} ` +
        `(MAX_RENDERED_ROWS). Rows beyond the cap are dropped, not scrolled.`,
    )
  }
  const rowCount = Math.min(requested, MAX_RENDERED_ROWS)
  if (rowCount === 0) {
    return {
      slots: [],
      rowCount: 0,
      rowPitch: ROW_PITCH,
      cardColumn: { viewer: MIN_CARD_COLUMN, opponent: MIN_CARD_COLUMN },
      halfExtentX: MIN_HALF_EXTENT,
      distance: combatCameraDistance(0),
    }
  }

  // Battle-wide, per-side supporter maxima — computed over the RENDERED rows only, so a dropped
  // row's supporters cannot push the visible card columns outward for nothing.
  const maxSupport: Record<CombatSide, number> = { viewer: 0, opponent: 0 }
  for (const side of SIDES) {
    const counts = layout.supportCounts?.[side]
    for (let row = 0; row < rowCount; row++) {
      maxSupport[side] = Math.max(maxSupport[side], supportCountAt(counts, row))
    }
  }

  const mayStagger = rowCount <= STAGGER_MAX_ROWS
  const rowsDistance = combatCameraDistance(rowCount)
  // The depth of staggered rows, which is the deepest a battle that may stagger gets.
  const nearDepth = nearRowDepth(rowCount, mayStagger ? STAGGERED_ROW_PITCH : ROW_PITCH)
  const margin = COMBAT_PAN_MARGIN + FIT_SLACK
  const available =
    visibleHalfWidth(aspect, rowsDistance - nearDepth) - margin - CARDS_REACH - FRONTLINE_X
  const cardColumn: Record<CombatSide, number> = {
    viewer: FRONTLINE_X + supportRoom(maxSupport.viewer, available, mayStagger),
    opponent: FRONTLINE_X + supportRoom(maxSupport.opponent, available, mayStagger),
  }
  const halfExtentX = Math.max(cardColumn.viewer, cardColumn.opponent) + CARDS_REACH
  const distance = Math.min(
    COMBAT_FIT_DISTANCE_MAX,
    Math.max(rowsDistance, (halfExtentX + margin) / visibleHalfWidth(aspect, 1) + nearDepth),
  )
  const staggered = SIDES.some((side) =>
    Array.from({ length: rowCount }, (_, row) => supportCountAt(layout.supportCounts?.[side], row))
      .some((n) => supportSpacing(n, cardColumn[side] - FRONTLINE_X, mayStagger).z > 0),
  )
  const geometry = {
    rowCount,
    rowPitch: staggered ? STAGGERED_ROW_PITCH : ROW_PITCH,
    cardColumn,
    halfExtentX,
    distance,
  }

  // > **CORRECTED (post-G.2 live-review fix — "the card slots for friendly combat cards are still
  // > vertical").** This used to be `[CARD_W / 2, (CARD_W * CARD_ASPECT) / 2]` — portrait — left that
  // > way when item 3 (doc 10 §2.3) put a ±90° in-plane spin on the RENDERED card but never revisited
  // > this table, exactly the "known, deliberate deferral" doc 10 §2.3's own paragraph on this line
  // > names. A card lying flat with its long axis spun into X reaches `CARD_W * CARD_ASPECT / 2`
  // > across X and only `CARD_W / 2` across Z — the transpose of the old tuple — so this is now the
  // > slot table's one and only footprint, matching the render, the drop hit test, the highlight ring
  // > and the click target all at once (`CARDS_REACH` above agrees with it).
  const cardHalf: [number, number] = [(CARD_W * CARD_ASPECT) / 2, CARD_W / 2]
  // Anisotropic, like `cardHalf` above — see `UNIT_SLOT_HALF_Z`'s own comment (THIRD PASS) for why a
  // unit's rendered footprint is NOT a square: `COMBAT_UNIT_FACING`'s render rotation makes the two
  // axes measure two different things about the model, and they were measured separately.
  const unitHalf: [number, number] = [UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z]
  const slots: CombatSlot[] = []

  for (let row = 0; row < rowCount; row++) {
    const z = rowZ(row, rowCount, geometry.rowPitch)
    for (const side of SIDES) {
      const sign = sideSign(side)
      const standardX = cardColumn[side]
      slots.push({
        id: `sk${row}-${side}-frontline`,
        row,
        side,
        kind: 'frontline',
        index: 0,
        position: [sign * FRONTLINE_X, 0, z],
        half: unitHalf,
      })
      const supporters = supportCountAt(layout.supportCounts?.[side], row)
      for (let k = 0; k < supporters; k++) {
        slots.push({
          id: `sk${row}-${side}-support-${k}`,
          row,
          side,
          kind: 'support',
          index: k,
          position: supportPosition(geometry, row, side, supporters, k),
          half: unitHalf,
        })
      }
      slots.push({
        id: `sk${row}-${side}-standardCard`,
        row,
        side,
        kind: 'standardCard',
        index: 0,
        position: [sign * standardX, 0, z],
        half: cardHalf,
      })
      slots.push({
        id: `sk${row}-${side}-reinforcementCard`,
        row,
        side,
        kind: 'reinforcementCard',
        index: 0,
        position: [sign * (standardX + CARD_PITCH), 0, z],
        half: cardHalf,
      })
    }
  }

  return { slots, ...geometry }
}

// ---------------------------------------------------------------------------------------------
// 5. The inverse projection (doc 03 §4) and the hit test (doc 04 §4)
// ---------------------------------------------------------------------------------------------

/**
 * ⚠ **Iteration 13, M9 — this file's "aspect handling" (M9's slice of file ownership) is confined
 * to the ray's X term below (`right[…] * ndcX * tanHalfFov * safeAspect`).** The Y term
 * (`up[…] * ndcY * tanHalfFov`) has no `aspect` factor at all, and neither does
 * `combatCameraPosition`/`combatCameraTarget`/`combatCameraDistance` above. That means the vertical
 * framing fit `combatSceneLayout.test.ts`'s "the framing fits the battlefield window" block proves
 * at 16:9 — the fit the iteration-8 live smoke run's feet-clipping defect was actually about — is
 * the exact same number at ANY aspect, portrait included: doc 04 §2's M9 done-when #3 ("at a
 * portrait aspect (~0.46), no unit model clips at the feet ... verify the arithmetic is sane"),
 * pinned directly in that test file's own "M9" block rather than re-derived here. Nothing in this
 * function changed to make that true — it was already true, because band heights are `vh` (height-
 * only proportions, doc 04 §2's own hazard H6 is why) and this projection's vertical component was
 * already width-blind. M9's contribution is the test, not a code change.
 */

/**
 * The ground-plane (`y = 0`) point a normalized canvas position lands on — the exact inverse of
 * `combatCameraPosition`/`combatCameraTarget`'s projection. Because the camera is fixed and known
 * this is closed-form, **not** a raycast against a live camera: there is no camera registry
 * (README D2) and it is unit-testable with no canvas at all.
 *
 * `x`/`y` are 0..1 across the CANVAS rect (y measured **downward**, as DOM rects are). `aspect` is
 * the live canvas width/height, read per-frame off R3F's `size` — `stagingLayout.ts`'s header
 * records exactly what happens when a mapping ignores it (a systematic drop offset that grows
 * toward the edges), and `combatSceneLayout.test.ts`'s aspect-blind negative control measures it.
 * `panX` enters as a single additive term (§2.1).
 *
 * PORTED, not re-derived, from `hud/build/stagingLayout.ts`'s `stagingGroundPoint`: same basis
 * construction (forward, right = forward × worldUp, up = right × forward), same NDC ray, same
 * `y = 0` intersection, same degenerate guard (a ray that never descends returns the target rather
 * than dividing by ~zero). The two differ only in which camera constants they close over, and in
 * this one's `panX`/`distance` parameters.
 *
 * Kept as the cross-product port on purpose even though azimuth 0 makes the basis writable by
 * inspection (`right = +X`): the test writes the basis THAT way, so the round trip cross-checks two
 * independent derivations rather than one formula against itself.
 */
export function combatGroundPoint(
  x: number,
  y: number,
  aspect: number,
  panX: number,
  distance: number,
  aimZ: number = COMBAT_AIM_Z,
): [number, number, number] {
  const target = combatCameraTarget(panX, aimZ)
  const camera = combatCameraPosition(panX, distance, aimZ)
  const forward = normalize(sub(target, camera))
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)

  const tanHalfFov = Math.tan((COMBAT_CAMERA_FOV * Math.PI) / 360)
  const ndcX = finite(x, 0.5) * 2 - 1
  const ndcY = 1 - finite(y, 0.5) * 2 // NDC +y is UP; the normalized canvas pair measures DOWN
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1

  const ray = normalize([
    forward[0] + right[0] * ndcX * tanHalfFov * safeAspect + up[0] * ndcY * tanHalfFov,
    forward[1] + right[1] * ndcX * tanHalfFov * safeAspect + up[1] * ndcY * tanHalfFov,
    forward[2] + right[2] * ndcX * tanHalfFov * safeAspect + up[2] * ndcY * tanHalfFov,
  ])

  if (ray[1] >= -1e-6) return target
  const t = -camera[1] / ray[1]
  return [camera[0] + ray[0] * t, 0, camera[2] + ray[2] * t]
}

/**
 * Mirrors `hud/common/dnd/snapRegistry.ts`'s `nearestSnap` for WORLD space: the slot whose position
 * is nearest `point` on the ground plane and within `radius`, or `null`.
 *
 * Distance is measured on the ground plane only (x and z); a slot's `y` is always 0 and a drag
 * point's height is meaningless to the hit test.
 *
 * Ties break deterministically in favour of the earlier slot in `slots` (strict `<` keeps the
 * first-seen winner), so the result never depends on iteration order — the same contract, and the
 * same wording, as `nearestSnap`. `combatSlots` documents the order that produces.
 *
 * Lives here, beside the table it searches, rather than in `combatDrop.ts` — one module owns the
 * geometry (doc 04 §7).
 */
export function nearestSlot(
  point: { x: number; z: number },
  slots: CombatSlot[],
  radius: number,
): CombatSlot | null {
  const px = finite(point.x, 0)
  const pz = finite(point.z, 0)
  const maxSq = Math.max(0, finite(radius, 0)) ** 2
  let best: CombatSlot | null = null
  let bestSq = Infinity
  for (const slot of slots) {
    const dx = px - slot.position[0]
    const dz = pz - slot.position[2]
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      best = slot
    }
  }
  return best
}

// ---------------------------------------------------------------------------------------------
// 6. The x-axis pan bound (doc 03 §5.1)
// ---------------------------------------------------------------------------------------------

/**
 * Half the world width the camera can see at the ground plane, at this distance and aspect.
 *
 * Measured **at the aim point** — which is on the ground plane, at exactly `distance` from the
 * camera, at the centre of the screen. Rows nearer the camera see less than this and rows further
 * see more; the screen-centre row is the honest single number, and it is exact rather than
 * approximate: a point at `(panX + visibleHalfWidth(aspect, d), 0, COMBAT_AIM_Z)` projects to
 * `ndcX === 1` precisely, which is a test.
 *
 * Independent of the elevation, because azimuth is 0: the camera's right vector is exactly `+X`,
 * so the horizontal half-extent of the frustum at the aim depth is `d * tan(fov/2) * aspect` with
 * no tilt correction at all.
 */
export function visibleHalfWidth(aspect: number, distance: number): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  return safeDistance(distance) * Math.tan((COMBAT_CAMERA_FOV * Math.PI) / 360) * safeAspect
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
 *
 * With the measured constants and a 16:9 canvas the crossover is at **3 supporters** on the widest
 * row: 0–2 supporters pan not at all, 3+ do.
 */
export function combatPanLimit(
  halfExtentX: number,
  aspect: number,
  distance: number,
): number {
  const half = Math.max(0, finite(halfExtentX, MIN_HALF_EXTENT))
  return Math.max(0, half + COMBAT_PAN_MARGIN - visibleHalfWidth(aspect, distance))
}
