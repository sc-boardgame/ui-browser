# 03 — The combat scene: camera, ground, slot geometry, x-axis pan

What this doc owns: everything inside the one combat `<Canvas>` — the coordinate system, the fixed
camera, the ground and backdrop placeholder, the deterministic slot table that every unit and card
is positioned by, and the x-axis pan rail. The drag gesture that *uses* the slot table is doc 04.

> ### ⚠ This document's arithmetic is a hypothesis, not a measurement
>
> Every constant and formula below was written against a **rough PNG** and has never been rendered.
> Iteration 7's plan doc specified a ghost pre-rotation that was itself a defect — a negative control
> measured **192 of 256 cases disagreeing** with reality, and *the 64 that agreed were exactly the
> identity case*, so a single-rotation fixture would have passed while shipping it.
>
> **Therefore: test with negative controls and non-identity cases** (doc 08 §5.2), and when the render
> disagrees with this doc, **the render wins** — retune the constants and write a `CORRECTION` block
> back into this file in the same commit. They are seven named exports in one pure module precisely
> so that is one edit.

The load-bearing principle, inherited verbatim from `hud/build/stagingLayout.ts`'s header:

> **One module owns the camera constants *and* the screen↔world mapping, so the two can never
> disagree.** That module is `src/hud/combat/combatSceneLayout.ts`. Every constant below lives
> there, is pure, and is unit-tested without a canvas.

---

## 1. Coordinate system

```
                          ─ backdrop wall (z = BACKDROP_Z, most negative) ─
        row 0  (far)      ·  ·  ·  ·  ·  ·  ·│·  ·  ·  ·  ·  ·  ·      z = rowZ(0)
        row 1             ·  ·  ·  ·  ·  ·  ·│·  ·  ·  ·  ·  ·  ·      z = rowZ(1)
        row 2  (near)     ·  ·  ·  ·  ·  ·  ·│·  ·  ·  ·  ·  ·  ·      z = rowZ(2)
                  −X ◄──────────────────────  0  ──────────────────────► +X
                       OPPONENT (left)              VIEWER (right)
                                       camera ▲ (at +Z, above)
```

- **+X is the viewer's side (screen right); −X is the opponent's (screen left).** Fixed forever —
  README D3. Layout code speaks `CombatSide = 'viewer' | 'opponent'` and converts to a sign exactly
  once: `sideSign(side) = side === 'viewer' ? 1 : -1`.
- **Z is row depth.** Row 0 is the **farthest** (most negative z, top of screen); the last row is
  nearest the camera. This matches the Figma's top-to-bottom row order and `Skirmish[]` array order.
- **Y is up. The ground plane is `y = 0`** — the same convention `stagingGroundPoint` inverts and
  `GroundPlane.tsx` uses on the map, so a reader coming from either is not surprised.
- The **battlefield origin (0, 0, 0)** is the centre of the centre row, on the dividing line between
  the two sides.

---

## 2. The camera

```ts
/** Elevation above the ground plane, degrees. The ask: "we view units from the side AND top."
 *  Between the map's 60° (CAMERA_TILT_DEG) and horizontal — shallow enough that a unit model's
 *  SILHOUETTE reads (which is the whole identity an untextured .obj has; see UnitModel.tsx), steep
 *  enough that a flat card lying on the ground is still legible. Deliberately much shallower than
 *  the Staging canvas's 75°, which exists to read a flat ground square-on. */
export const COMBAT_CAMERA_ELEVATION_DEG = 34

/** Azimuth is FIXED at 0 — the camera looks straight down −Z. There is no orbit gesture here
 *  (contrast usePanZoom.ts's right-drag rotate on the map): rotating a left/right battlefield would
 *  break the ask's "the current player is always on the right" invariant outright. */

export const COMBAT_CAMERA_FOV = 38
export const COMBAT_CAMERA_DISTANCE_BASE = 7.2
export const COMBAT_CAMERA_TARGET_Y = 0
```

### 2.1 Position, derived — never hand-written

Exactly as `STAGING_CAMERA_POSITION` is derived from its three constants:

```ts
export function combatCameraPosition(panX: number, distance: number): [number, number, number] {
  const e = (COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180
  return [panX, distance * Math.sin(e), COMBAT_AIM_Z + distance * Math.cos(e)]
}
export function combatCameraTarget(panX: number): [number, number, number] {
  return [panX, COMBAT_CAMERA_TARGET_Y, COMBAT_AIM_Z]
}
```

`panX` is the x-axis pan (§5); it moves the camera **and** its target by the same amount, so the
view direction never changes — a pure lateral dolly, not an orbit. This is what makes the inverse
projection in §4 depend on `panX` by a single additive term.

### 2.2 `COMBAT_AIM_Z` — the framing trim

The canvas is full-bleed (doc 02 §2) but the *unoccluded* battlefield window is band 3, whose centre
sits at ~53% of the canvas height rather than 50%. `COMBAT_AIM_Z` nudges the aim point a little
away from the camera so the rows settle into that window instead of the canvas centre:

```ts
/** Framing trim, world units. Negative = aim slightly further from the camera, which pushes the
 *  rows DOWN the screen into band 3's window. Measured once against the shipped band heights
 *  (doc 02 §2) — retune it if those change, and nothing else. */
export const COMBAT_AIM_Z = -0.25
```

Recorded as a *trim* rather than folded into the row positions on purpose: it is a property of the
DOM band layout, not of the battlefield, and mixing the two is how a geometry module starts lying
about what it means.

### 2.3 Distance, derived from the row count

The camera is "fixed" in the ask's sense — no user zoom, no user tilt, no orbit. But a two-row
battle and a six-row battle cannot share one framing, so the distance is computed **once, at open**,
from the row count, and then never changes for that battle:

```ts
/** Camera distance for a battle of `rowCount` skirmishes. Constant up to COMBAT_DESIGN_ROWS (the
 *  framing the constants above were tuned for); beyond that it backs off linearly so extra rows
 *  stay in frame, clamped so a pathological battle can't push the camera to infinity. Depth only —
 *  a wide row is handled by the x-axis pan (§5), never by zooming out. */
export const COMBAT_DESIGN_ROWS = 4
export const COMBAT_CAMERA_DISTANCE_MAX = 12
export function combatCameraDistance(rowCount: number): number {
  const extra = Math.max(0, rowCount - COMBAT_DESIGN_ROWS)
  return Math.min(COMBAT_CAMERA_DISTANCE_BASE + extra * ROW_PITCH * 0.8, COMBAT_CAMERA_DISTANCE_MAX)
}
```

> ### CORRECTION (A.3 — `COMBAT_DESIGN_ROWS` is 3, and the backoff is 2.75× what this says)
>
> Both numbers above were checked by solving, numerically, for the distance at which a battle's
> content — the far row's card edge to the near row's card edge — spans **doc 02 §2's band 3
> window** (screen y 0.312–0.750). Results:
>
> | rows | distance that fits band 3 | this section's formula |
> |---|---|---|
> | 3 | **7.18** | 7.2 ✅ |
> | 4 | 9.32 | 7.2 ❌ |
> | 5 | 11.46 | 8.04 ❌ |
> | 6 | 13.59 | 8.88 ❌ |
>
> Two conclusions, both shipped in `combatSceneLayout.ts`:
>
> 1. **`COMBAT_DESIGN_ROWS = 3`, not 4.** `COMBAT_CAMERA_DISTANCE_BASE = 7.2` is *exactly* the
>    3-row fit distance — this section's own constant identifies its own design row count, and the
>    rough mock draws three rows. At 4 rows and distance 7.2 the near row's cards project to screen
>    y 0.85, i.e. **underneath band 4's module strip**.
> 2. **The backoff is `ROW_PITCH * 2.2`, not `* 0.8`.** The fit distances above are linear in the
>    row count with slope `ROW_PITCH * 2.03`; 0.8 is roughly a third of what is needed, so every
>    battle past the design size would have overflowed. It is now a named export,
>    `COMBAT_DISTANCE_ROW_BACKOFF`, because it moves with `ROW_PITCH` and with the card depth.
>
> `COMBAT_CAMERA_DISTANCE_MAX = 12` is kept as-is, and is now *sized*: it binds at **6** rows and
> not before, so rowCount 1–5 all frame inside band 3. Test:
> `combatSceneLayout.test.ts` → "every battle from 1 to COMBAT_DESIGN_ROWS + 2 rows fits inside
> band 3, cards included". A negative control confirms it: reverting all four numbers to this
> section's originals fails that test.

> ### CORRECTION 2 (A.3, after the LIVE SMOKE RUN — the fit above was solved against the wrong window, and it was card-plane-only)
>
> The smoke run clipped the nearest row's unit models at their feet. Two independent errors, and
> **the obvious diagnosis was the wrong one**, so both are recorded.
>
> **Error 1 — doc 02 §2's band table is the mock's proportions, not the shipped CSS's.** Everything
> above was fitted to band 3 = screen y 0.312…0.750. Measured off the live render, the real window
> is **0.271…0.651** at its tightest — and it is not a constant. Band 4's top sits at 0.651 / 0.681
> / 0.703 of canvas height on 800 / 900 / 1000 px-tall viewports, because band 5 (hands) exceeds its
> `15vh` flex-basis (`min-height: auto` on a flex item resolves to its content's min-content height)
> and band 3 is the `flex: 1` remainder that absorbs the difference. **The shorter the viewport, the
> less battlefield there is.** `0.271` is the bottom edge of the opaque staging *panels*, which is
> the real occluder and stops ~8 px short of the band boundary. The 22 px pan rail in band 3's
> bottom gutter is now budgeted for too.
>
> **Error 2 — the fit measured card edges and nothing standing up.** Note carefully which direction
> this matters in:
>
> - **Downward, a unit is NOT the problem.** A unit footprint reaches `UNIT_SLOT_HALF` = 0.22 toward
>   the camera; a card reaches `CARD_W * CARD_ASPECT / 2` = 0.463. The card plane already extended
>   further down-screen than any unit, so the near-row clipping was **entirely Error 1**. The
>   plausible-sounding "a 3D model overhangs further than a flat card" is false, and there is now a
>   test asserting the inequality so nobody re-derives it.
> - **Upward, a unit very much is.** A model stands up to the new `COMBAT_UNIT_HEIGHT_ALLOWANCE`
>   (`UNIT_MODEL_HEIGHT` × the largest `UNIT_MODEL_SCALE` × `COMBAT_UNIT_SCALE` = **0.748**), and the
>   far row's tops are the highest thing on screen — ~0.08 of canvas height above the far card edge,
>   at every row count. The old fit had no term for it and left a battlecruiser in row 0 **11 px**
>   from the staging panels.
>
> **The retune**, solved numerically for rowCount 1…5 against the measured window:
>
> | | before | after |
> |---|---|---|
> | `COMBAT_AIM_Z` | −0.25 | **+0.46** (sign flip — the window's centre moved up, 0.531 → 0.461) |
> | `COMBAT_CAMERA_DISTANCE_BASE` | 7.2 | **9.6** |
> | `COMBAT_DISTANCE_ROW_BACKOFF` | 2.2 | **5.0** |
> | `COMBAT_CAMERA_DISTANCE_MAX` | 12 | **21** (still binds first at 6 rows) |
> | `BACKDROP_SETBACK` | 1.25 | **1.5** (follows the aim; the requirement is the *relationship* — a visible strip of wall inside band 3's top) |
>
> Every row count 1…5 now clears both edges by ≥ 0.025 of canvas height (~20 px on the shortest
> viewport measured). **`COMBAT_DESIGN_ROWS = 3` and the seven §3.1 constants are unchanged** — the
> battlefield was right; the window it was aimed at was not.
>
> **The projection needed no correction at all.** The live render put the backdrop wall's base at
> 282 / 900 = 0.3133 where this module predicted 0.313. The round trip and the camera maths were
> right; everything that moved was a framing *target*.
>
> **Two consequences to hand on, both deliberate:**
>
> 1. **The x-axis pan's crossover at 16:9 moves from 3 supporters to 6** — a camera 33% further away
>    sees proportionally more ground, so at a wide aspect the battlefield now genuinely fits and
>    `combatPanLimit` correctly returns 0. `EXAMPLE_BATTLE_WIDE`'s 4-supporter row therefore no
>    longer pans at 16:9 (it still pans from aspect ≈1.6 downward). E.1/B.3 pick one: assert the
>    rail at aspect 1.0 (`panLimit` 1.854 — and a tall viewport is where a long row actually runs
>    out of room), or widen the fixture to 8 supporters (`panLimit` 1.283 at 16:9). Forcing it by
>    inflating `COMBAT_PAN_MARGIN` was rejected: it would make the rail appear when the battlefield
>    already fits, contradicting §5.1.
> 2. **Apparent size**: a wraith renders ~61 px tall on a 900 px canvas instead of ~84. If B.3 moves
>    the pan rail out of band 3's gutter, ~8% of that is recoverable.

### 2.4 Aspect

Every screen↔world function takes the **live canvas aspect** as a parameter, read off R3F's own
`size` via a `useCombatAspect()` hook that is a verbatim copy of
`StagingCanvas.tsx`'s `useStagingAspect`. `stagingLayout.ts`'s header records exactly what happens
when a mapping ignores the aspect — a systematic drop offset that grows toward the edges. Do not
repeat it.

---

## 3. The slot table — `combatSlots()`

This is the heart of the doc. **Every** unit, card and highlight in the scene is positioned by one
pure function, so the renderer, the drag hit test and the tests all read the same table.

```ts
export type CombatSlotKind = 'frontline' | 'support' | 'standardCard' | 'reinforcementCard'

export interface CombatSlot {
  id: string                 // `sk<row>-<side>-<kind>[-<index>]`, e.g. "sk1-viewer-support-0"
  row: number                // skirmish index
  side: CombatSide
  kind: CombatSlotKind
  index: number              // support ordinal; 0 for the three singleton kinds
  position: [number, number, number]   // world, on y = 0
  /** Footprint half-extents on the ground (x, z) — used by the drop hit test and the highlight. */
  half: [number, number]
}

export interface CombatSlotTable {
  slots: CombatSlot[]
  rowCount: number
  /** Half-width of the whole battlefield in world X, cards included — the pan bound's input (§5). */
  halfExtentX: number
}

export function combatSlots(layout: CombatLayoutInput): CombatSlotTable
```

`CombatLayoutInput` is deliberately tiny — `{ rowCount, supportCounts: Record<CombatSide, number[]> }`
— i.e. the table depends on *nothing but* how many rows there are and how many supporters each side
has in each. No store access, no React, no THREE.

### 3.1 The constants

```ts
export const ROW_PITCH = 0.95            // world Z between adjacent skirmish rows
export const FRONTLINE_X = 0.55          // |x| of a front-line unit, from the dividing line
export const SUPPORT_PITCH = 0.50        // |x| step per support unit, outward from the front line
export const CARD_GAP = 0.45             // from the outermost support column to the standard card
export const CARD_PITCH = 0.62           // standard card column -> reinforcement card column
export const CARD_W = 0.45               // card footprint across X; depth is CARD_W * CARD_ASPECT
export const UNIT_SLOT_HALF = 0.22       // unit slot footprint half-extent (both axes)
```

`CARD_ASPECT` is imported from `hud/common/cardGeometry.ts` (`2089 / 1354`) — **not** re-declared.
A card lies **flat on the ground with its long axis along Z**, which at a 34° camera foreshortens it
to roughly 1 : 0.86 on screen (wider than tall) — which is what the Figma's card rectangles show.

> **These seven numbers are the tuning surface.** They are initial values, chosen to reproduce the
> Figma's proportions; expect one retune pass against a real screenshot, exactly as
> `STAGING_MODEL_SCALE` needed after Iteration 6. That is why they are seven named exports in one
> file and not literals scattered through a component — see doc 07 §5's acceptance step.

> ### CORRECTION (A.3 — three of the seven moved; here is the measurement that moved them)
>
> This section says the values were "chosen to reproduce the Figma's proportions". They were not
> checked against it, because doing so requires the projection this doc defines two sections later.
> A.3 did that: it inverted `combatGroundPoint` over `combat-design-figma-ROUGH.png` (1426 × 1026,
> aspect 1.3899) at the screen-centre row, turning each of the mock's pixel positions into the world
> coordinate it implies. Verdict per constant:
>
> | Constant | doc value | mock implies | shipped | why |
> |---|---|---|---|---|
> | `ROW_PITCH` | 0.95 | **1.054** | **1.05** | rows are 129.5 px apart; the local scale at the centre row is 122.9 px/world unit |
> | `FRONTLINE_X` | 0.55 | 0.498 / 0.545 | 0.55 | *kept* — the mock is itself 10% asymmetric here |
> | `SUPPORT_PITCH` | 0.50 | ~0.40 | 0.50 | *kept* — **one** supporter exists in the whole mock; and 0.50 is what clears two `UNIT_SLOT_HALF` footprints |
> | `CARD_GAP` | 0.45 | 0.04 **or** 0.62 | 0.45 | *kept* — unresolvable: the mock draws both sides' card columns at the same x although one side has a supporter and the other none |
> | `CARD_PITCH` | 0.62 | **0.9575 / 0.9575** | **0.96** | the best-evidenced number in the mock: two independent samples agreeing to 4 d.p. The doc value is 1.5× too small |
> | `CARD_W` | 0.45 | (0.671, not usable) | **0.60** | see below |
> | `UNIT_SLOT_HALF` | 0.22 | — | 0.22 | *kept* — the mock's units are dots, not models |
>
> **On `CARD_W`, because the reasoning is not "measure it".** The mock's card rectangles invert to
> 0.671 wide, but they are 143 × 89 px — **1 : 0.62** — and this section's own claim that a flat
> card reads "roughly 1 : 0.86" is also off: the true figure at a 34° *perspective* camera is
> **1 : 0.80** (0.86 is `CARD_ASPECT * sin(34°)`, which is the orthographic answer). Either way the
> mock's boxes are text-label placeholders, not to-scale card faces, so their **size** is not
> evidence — their **centres** are, and those give `CARD_PITCH`. 0.60 is derived: it fills the
> corrected pitch the way the mock fills its own (0.63 vs 0.70) subject to the hard constraint
> **`CARD_W * CARD_ASPECT` (0.926) `< ROW_PITCH` (1.05)** — a card lying flat must not bleed into
> the neighbouring row. Doc 03's own pairing (0.45 × 0.95) left 0.03 of clearance; that constraint
> is now a test.
>
> **What corroborates the constants that did *not* move** — three independent checks, all tests:
>
> - `COMBAT_AIM_Z = -0.25` projects the world origin to screen y **0.529**; doc 02 §2's band 3 spans
>   0.312–0.750, centre **0.531**. §2.2's "~53%" is right.
> - `BACKDROP_SETBACK = 1.25` (§6.1's W0-seeded 1.2, retuned by 0.05) puts the wall's base at screen
>   y **0.313**; band 3's top edge is 0.312 and the mock's own ground/wall horizon is at 320/1026 =
>   **0.312**. That is what makes the true horizon irrelevant to the framing.
> - `COMBAT_CAMERA_ELEVATION_DEG`, `COMBAT_CAMERA_FOV` and `COMBAT_CAMERA_DISTANCE_BASE` reproduce
>   the mock's front-line and supporter screen positions to within 1–2%.
>
> **The tests assert relationships, not these values**, so the post-B.5 retune (doc 07 §8 R1) is
> still one edit to `combatSceneLayout.ts`. Start that retune with `SUPPORT_PITCH`, `CARD_GAP` and
> `UNIT_SLOT_HALF` — the three the mock could not resolve.

> ### CORRECTION (this task — the post-B.5 retune the block above called for, and it was `SUPPORT_PITCH`/`UNIT_SLOT_HALF` exactly as predicted)
>
> A live browser check (`/tmp/verify10-shots/58-row0-crop.png`) found the predicted defect directly:
> a Siege Tank dropped as row-0 support **visibly clipped into** the Marine front-liner beside it.
> The block above already named the cause — `SUPPORT_PITCH` "kept" at 0.50 against a `UNIT_SLOT_HALF`
> of 0.22 that was itself "the mock's units are dots, not models" — this correction is that
> measurement, finally taken against the real assets instead of the mock.
>
> **What was wrong.** `UNIT_SLOT_HALF` (0.22) was never checked against a real model's footprint.
> Worse, this doc's own §3.4 table earlier in this section describes a unit slot as `both axes` one
> number — but `COMBAT_UNIT_FACING` (added in wave 2, `CombatUnitSlots.tsx`) rotates every placed
> unit ±90° about Y at render time, which **swaps a model's local X/Z extents into world Z/X**. A
> single isotropic number was never going to be right once that rotation existed, independent of
> which value it held.
>
> **The measurement.** Every `.obj` under `public/assets/models/units/` (32 of them — `scv`/`probe`/
> `drone` excluded: workers have no `UnitId` in the rules engine and can never occupy a combat slot)
> was parsed directly for its raw bounding box, scaled the way `useUnitModel.ts` scales it (uniform,
> to `UNIT_MODEL_HEIGHT`, times `UNIT_MODEL_SCALE`), then the facing rotation's X/Z swap applied:
>
> | axis | worst-case model | measured half-extent |
> |---|---|---|
> | world X (`SUPPORT_PITCH`/`FRONTLINE_X`'s axis) | **ultralisk** | 0.496 — its raw body is deeper than tall, and depth becomes X post-rotation |
> | world Z (`ROW_PITCH`'s axis, frozen this wave) | **battlecruiser** | 0.340 — comfortably under the card's own 0.463 Z reach, so `ROW_PITCH` needed no change |
>
> **The fix, anisotropic like a card's footprint already is:**
>
> | Constant | pre-fix | measured worst case | shipped | why |
> |---|---|---|---|---|
> | `UNIT_SLOT_HALF` (X) | 0.22 | 0.496 | **0.50** | covers the ultralisk with a small margin |
> | `UNIT_SLOT_HALF_Z` (Z, NEW) | *(none — was folded into the above)* | 0.340 | **0.35** | covers the battlecruiser; stays under the card's 0.463, so the SECOND-PASS camera fit's premises still hold |
> | `SUPPORT_PITCH` | 0.50 | needs `> 2 * UNIT_SLOT_HALF` = 1.00 | **1.1** | ~10% margin |
> | `FRONTLINE_X` | 0.55 | needs `> UNIT_SLOT_HALF` = 0.50 | **0.55**, unchanged | already clears it by the same ~10% margin — kept, not re-derived |
>
> **Consequence, deliberate:** the support band is roughly 2× wider, empty or not (`cardColumnX`
> depends on `SUPPORT_PITCH`). Absorbed entirely by the x-axis pan (§5) — the camera's Z framing
> (frozen this wave) is untouched, and `combatPanLimit`'s crossover point moves again, exactly as the
> SECOND-PASS's own known-consequence note already anticipated for a `SUPPORT_PITCH` retune.
>
> Full derivation, the anisotropic-footprint reasoning, and the "no two occupied slots overlap" test
> live in `combatSceneLayout.ts`'s own header (search "THIRD PASS") and `combatSceneLayout.test.ts`'s
> "THIRD PASS" describe block, which re-measures the assets independently rather than asserting the
> constants against themselves.
>
> **Reviewed (FOURTH PASS) — three follow-ups, closed.** (1) Eligibility checked the same way workers
> were excluded, not assumed: `BattleQuery.java`'s `unassignedSupportCandidates` gates only on
> `UnitDef.assist` (front-line eligibility), never on unit type, and `ultralisk`/`battlecruiser` are
> both `assist = false` in `CatalogFixtures.java` — genuinely reachable in a support slot, on the
> heavier side of an asymmetric battle (`CBT-BG-050`). (2) No combat-viewport-specific scale exists:
> `CombatUnitSlots.tsx` applies `scale * COMBAT_UNIT_SCALE` (a documented no-op `1`) identically to
> `frontline` and `support` kinds, off the same `unitModelScale` table the map/staging views read — a
> support-slot unit is not smaller than a front-line one. (3) The X-axis frame fit is now a direct
> assertion, not an inference: a card is always further out on X than the outermost unit, by a FIXED
> (supporter-count-independent) margin of ≈2.39 world units — `combatSceneLayout.test.ts`'s "the
> outermost UNIT ... stays inside the frame at full pan, worst case" proves this at `MAX_RENDERED_ROWS`
> with 7 supporters, at four aspect ratios, using the real camera/pan machinery.
>
> **One genuine tension found, and NOT resolved by picking a smaller margin.**
> `fixtures/exampleBattle.test.ts` asserted a routine (5-unit) battle never needs to pan, checked
> against the SAME worst-case-stacking construction `EXAMPLE_BATTLE_WIDE`'s sibling test uses to prove
> the opposite for a wide roster. The live crossover for a 3-row battle at 16:9 moved from 6 (against
> the old, unmeasured 0.50 `SUPPORT_PITCH`) to 2 — and `EXAMPLE_BATTLE`'s worst-case-stacked arrangement
> has exactly 2 supporters in its widest row. The `SUPPORT_PITCH` that would keep `m = 2` fitting
> (solved exactly: < 1.018) sits only ~1.6–2.5% above the bare anti-overlap floor (`2 * UNIT_SLOT_HALF`
> = 1.00) — measured out, that is **~2 screen px** of clearance between two adjacent unit footprints on
> a 1440px canvas, i.e. not a real, visually-distinct gap, and reintroduces the exact clip this pass
> exists to fix. `SUPPORT_PITCH` was kept at the safely-margined 1.1 (≈11px of clearance) rather than
> shrunk to chase the crossover.
>
> The regression this creates is real and is accepted, not hidden: `EXAMPLE_BATTLE`'s
> worst-case-STACKED arrangement (both spare units piled into row 0) now needs a small, bounded pan
> (< one `SUPPORT_PITCH` step) to reach its second supporter. What is NOT true is that a routine battle
> needs to pan — a naturally-arranged version of the identical roster (spare units spread one-per-row,
> which `arrangementComplete` never forces a player away from) still needs none, which is now its own
> explicit test (`arrangedNaturallyForWidthTest`, `exampleBattle.test.ts`) rather than an assumption
> folded into the stacked one. The player-visible consequence, stated plainly: choosing to stack every
> spare unit into one row costs a small pan; spreading them, which is the unforced/likely choice, does
> not.

> ### CORRECTION 3 (A.3, after the live smoke run — `CARD_W` is NOT what sizes a rendered card, and the 34° camera is not why they read badly)
>
> The smoke run reported placed cards rendering as near-edge-on slivers, and asked whether
> `CARD_W`/`CARD_PITCH` are simply too small at this camera angle. **They are not, and retuning them
> would not help.** Measured on the live 1440 × 900 render, a placed card in row 1 is **83 × 20 px**.
> What the geometry above says it should be, at that row: **79 × 65 px, i.e. 1 : 0.83** — comfortably
> readable, and almost exactly the "wider than tall" proportion §3.1 predicts.
>
> **The elevation is exonerated.** At 34° the ground's z-axis foreshortening factor is 0.52, so a
> correctly-sized card lying flat is 1 : 0.83 on screen. The live 1 : 0.24 is not a camera problem.
> (Steepening the camera would help card legibility but would *expand* the rows' screen depth, and
> CORRECTION 2 above shows there is no vertical room to pay for that. It stays at 34°.)
>
> **The real cause, found by reading rather than guessing:** `hud/common/CardMarker.tsx` sizes itself
> from its own private `CARD_MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1` (= 0.411 world) and derives its
> depth from the loaded texture's aspect. `CombatCardSlots.tsx` passes it only `position` — never
> `slot.half`. So **a placed card ignores `CARD_W` entirely**, while `EmptyCardOutline` in the same
> file *does* use `slot.half`: an empty slot and a filled slot in the same column are different
> sizes, and the drop hit-test footprint matches neither.
>
> That is a C.1/C.2 defect, not a geometry retune — §3.1 above and doc 05 §2 both say the card is
> sized from the slot table. `CardMarker` needs a width prop (or `CombatCardSlots` must derive one
> from `slot.half`). A second, separate observation for whoever picks it up: even
> `CARD_MARKER_WIDTH`'s own arithmetic predicts 54 × 45 px, not 83 × 20 — so the depth is wrong by a
> further ~3× on top of the width being wrong, which points at the texture-aspect path
> (`useState(1 / CARD_ASPECT)` → `height = width / aspect`) rather than at the width constant.
>
> **`CARD_W` and `CARD_PITCH` are therefore left exactly as CORRECTION 1 set them.** Changing them
> to chase the rendered size would only move the outlines and the hit test further away from the
> art. Re-measure once the cards are sized from the slot table; *then* a retune is meaningful.

### 3.2 Row positions

```ts
export function rowZ(row: number, rowCount: number): number {
  return (row - (rowCount - 1) / 2) * ROW_PITCH
}
```

Rows are centred about `z = 0`, so a 1-row battle and a 5-row battle are both centred and the camera
constants hold for both.

### 3.3 Column positions, and why the card columns are battle-wide

Within a row, from the dividing line outward on each side:

| Slot | `|x|` |
|---|---|
| front line | `FRONTLINE_X` |
| support *k* (k = 0, 1, 2, …) | `FRONTLINE_X + SUPPORT_PITCH * (k + 1)` |
| standard card | `cardColumnX(side)` |
| reinforcement card | `cardColumnX(side) + CARD_PITCH` |

```ts
/** The standard-card column for a side, pushed out past that side's WIDEST row's supporters:
 *
 *     cardColumnX(side) = FRONTLINE_X + SUPPORT_PITCH * (maxSupport(side) + 1) + CARD_GAP
 *
 * Battle-wide max, not per row, so the card columns ALIGN across rows — which the Figma shows and
 * which is what makes the board scannable ("all my standard cards are in that column"). The cost is
 * that one long row pushes every row's cards outward; the ask calls that case RARE and answers it
 * with the x-axis pan (§5), so alignment is the better trade.
 *
 * Per SIDE, not globally: an asymmetric battle (5 v 3 is the common shape — CBT-BG-050 means the
 * bigger side always has the leftovers) must not waste half the screen padding the light side. */
export function cardColumnX(maxSupportOnSide: number): number
```

### 3.4 Degenerate inputs

`combatSlots` must be total. Three cases, each with a named test:

| Input | Behaviour |
|---|---|
| `rowCount === 0` | returns `{ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT }`. **Reachable**: doc 01 §4's empty-side case gives zero skirmishes. The scene renders ground + backdrop and nothing else; the header and staging areas still render. Never throws, never `NaN`. |
| `rowCount > MAX_RENDERED_ROWS` (= 8) | rows beyond the cap are **dropped, and `log`ged** — never silently truncated. A base-game area unit limit bounds this well below 8, so it is a defensive cap. |
| a side with 0 supporters | `cardColumnX(0)` still leaves one `SUPPORT_PITCH` of clearance between the front line and the card, so an empty support band still reads as a band. |

> **CORRECTION (A.3 — `MIN_HALF_EXTENT` is derived, not a chosen number).** W0 seeded it at 1.5.
> It ships as `cardColumnX(0) + CARD_PITCH + CARD_W / 2` (**2.76** with the constants above), i.e.
> *exactly the half-extent a minimal one-row, zero-supporter battle would have had*. So an empty
> battle's ground plane is the same size as the smallest non-empty one's — the scene does not
> visibly shrink when the last skirmish resolves — and it follows a retune of the card constants
> automatically instead of drifting away from them. A stray fourth degenerate case is also handled
> and tested: the battle-wide supporter maxima are taken over the **rendered** rows only, so a row
> dropped by `MAX_RENDERED_ROWS` cannot push the visible card columns outward for nothing.

---

## 4. The inverse projection — `combatGroundPoint()`

The drag needs "what ground point is under this screen pixel?". Because the camera is fixed and
known, this is a closed-form inverse, **not** a raycast against a live camera — so there is no
camera registry (README D2) and it is unit-testable with no canvas at all.

```ts
/**
 * The ground-plane (y = 0) point a normalized canvas position lands on — the exact inverse of
 * `combatCameraPosition`/`combatCameraTarget`'s projection.
 *
 * `x`/`y` are 0..1 across the CANVAS rect (y measured downward, as DOM rects are). `aspect` is the
 * live canvas width/height. `panX` is the current x-axis pan, which enters as a single additive
 * term because the pan moves camera and target together (§2.1).
 *
 * PORTED, not re-derived, from `hud/build/stagingLayout.ts`'s `stagingGroundPoint` — same basis
 * construction (forward, right = forward × worldUp, up = right × forward), same NDC ray, same
 * y = 0 intersection, same degenerate guard (a ray that never descends returns the target rather
 * than dividing by ~zero). The two differ only in which camera constants they close over.
 */
export function combatGroundPoint(
  x: number, y: number, aspect: number, panX: number, distance: number,
): [number, number, number]
```

**Round-trip test (`combatSceneLayout.test.ts`, the single most valuable test in the iteration):**
for a grid of normalized points × three aspects × three pan offsets, project the returned world
point back to NDC with an independently-written forward projection and assert it lands on the input
within 1e-6. `stagingGroundPoint` has no such test today; the drop-offset defect it was written to
fix would have been caught by one.

---

## 5. The x-axis pan

The ask: *"The camera is fixed and can only be moved on the x-axis in the RARE event that there are
too many support units in a skirmish and the row gets too long."*

### 5.1 The bound

```ts
/** Half the world width the camera can see at the ground plane, at this distance/aspect. */
export function visibleHalfWidth(aspect: number, distance: number): number
// as shipped: distance * tan(COMBAT_CAMERA_FOV / 2) * aspect — measured AT THE AIM POINT, which is
// on the ground plane at the centre of the screen. Independent of the elevation, because azimuth is
// 0 makes the camera's right vector exactly +X, so there is no tilt correction. EXACT, not an
// approximation: a point at (panX + visibleHalfWidth, 0, COMBAT_AIM_Z) projects to ndcX === 1, and
// `combatGroundPoint(1, 0.5, …)` returns that point. Both are tests. Rows nearer the camera see
// less than this and rows further see more; the screen-centre row is the honest single number.

/** The pan limit: 0 when the whole battlefield already fits (the common case — no pan affordance is
 *  shown at all), otherwise how far the camera may travel each way. */
export function combatPanLimit(halfExtentX: number, aspect: number, distance: number): number {
  return Math.max(0, halfExtentX + COMBAT_PAN_MARGIN - visibleHalfWidth(aspect, distance))
}
```

`halfExtentX` comes straight off the slot table (§3), so the pan bound and the thing being panned
over are derived from one source. When `combatPanLimit === 0` the rail is **not rendered** — the
affordance appears only when it does something, which is the same rule
`live/hud/CommandsArea.tsx` follows ("vanishing entirely when nothing is legal").

### 5.2 The gesture and the state

`panX` is a **continuous value written on every pointer move**, so per the repo's standing rule
(hookup guide §1.8, `placementStore.ts`'s header) it lives in a **module-level ref**, not in
zustand and not in React state:

```ts
// src/hud/combat/combatPan.ts
export function setCombatPanX(x: number): void   // clamped to ±combatPanLimit
export function getCombatPanX(): number
```

`CombatCameraRig` reads it in `useFrame` and writes `camera.position`/`lookAt` imperatively — the
same shape `scene/camera/cameraController.ts` uses for the map (*"imperative pan/zoom/focus/rotate,
refs not state"*). **No `setState` in `useFrame`.**

The gesture: a thin horizontal rail rendered in band 3's bottom gutter (DOM, `pointer-events: auto`),
draggable left/right; plus `←`/`→` arrow keys while the viewport has focus. **Not** a drag on the
ground itself — the ground is the drop surface, and one surface cannot own two conflicting drags
(this is exactly the collision `usePanZoom.ts` had to solve on the map by moving orbit onto the
right button, and here there is no second button to spend).

> ### CORRECTION (B.3 — `combatPan.ts` needed three more exports than the two-function sketch)
>
> The sketch above says `setCombatPanX` is "clamped to ±`combatPanLimit`" but that number is
> computed nowhere near this module — it lives in `<CombatViewport>` (from the slot table's
> `halfExtentX`) and is only ever handed to `<CombatPanRail limit={...}/>`. For the clamp to live
> IN `combatPan.ts`, as this section requires ("the clamp lives here so no caller can push the
> camera past the battlefield"), the module needs the limit as its own piece of state, not a
> per-call argument every caller would have to thread through correctly. Shipped, `combatPan.ts`
> also exports:
>
> ```ts
> export function setCombatPanLimit(limit: number): void  // re-clamps the stored panX too
> export function getCombatPanLimit(): number
> export const PAN_KEY_STEP: number
> export function panXAfterKey(current: number, direction: -1 | 1, limit: number): number
> export function panXAfterDrag(startPanX: number, deltaClientX: number, trackWidthPx: number, limit: number): number
> ```
>
> `CombatPanRail` calls `setCombatPanLimit` once per render of its own `limit` prop (which can
> change mid-battle per §5.1's D.4 interaction) and feeds `panXAfterKey`/`panXAfterDrag`'s result
> straight to `setCombatPanX`. The last two are pure and colocated precisely so `combatPan.test.ts`
> can assert clamping, key steps and drag deltas without a DOM — doc 07 §5's own test-bar line for
> this file.

---

## 6. What renders in the canvas

`src/hud/combat/CombatScene.tsx` — one `<Canvas dpr={[1, 2]}>`:

```tsx
<Canvas dpr={[1, 2]} camera={{ fov: COMBAT_CAMERA_FOV, near: 0.01, far: 100 }}>
  <color attach="background" args={[COMBAT_SKY]} />
  <CombatCameraRig />            {/* imperative camera from combatPan.ts + combatSceneLayout */}
  <PieceLights />                {/* hud/common/staging/PieceLights.tsx — reused verbatim */}
  <CombatBackdrop textureUrl={null} />
  <CombatSkirmishRows />         {/* slot-driven: units, cards, highlights */}
  <CombatDragGhost />            {/* the in-flight dragged unit — doc 04 §4 */}
</Canvas>
```

### 6.1 `CombatBackdrop` — ground + wall (README D5)

Two meshes, no textures, both tinted from `combatLayout.ts`'s `--combat-ground` / `--combat-backdrop`
values exported as TS constants:

- **Ground**: a `planeGeometry` on `y = 0`, rotated flat, sized `2 * (halfExtentX + margin)` across
  X and generously deep in Z so it runs off both the near and far edges of frame at any row count.
- **Backdrop wall**: a vertical `planeGeometry` at `z = rowZ(0) - BACKDROP_SETBACK`, tall enough to
  reach the top of the frame at the maximum camera distance. This is the ask's *"stone wall / hill /
  mountain behind the units"*, and it is what makes the horizon irrelevant to the framing (§2.2) —
  the true horizon sits off-screen above the wall.

```tsx
export function CombatBackdrop({ textureUrl }: { textureUrl: string | null })
```

> **CORRECTION (Wave-0 skeleton, iteration 8 — that signature cannot express this section's own
> requirements.)** The two bullets directly above size the ground from `halfExtentX` and stand the
> wall at `rowZ(0, rowCount) - BACKDROP_SETBACK`; neither value is reachable from `textureUrl`
> alone. The shipped signature therefore also takes the slot table, which already carries both:
>
> ```tsx
> export function CombatBackdrop({ textureUrl, table }: {
>   textureUrl: string | null
>   table: CombatSlotTable
> })
> ```
>
> **`textureUrl` remains the one seam README D5 names** — `null` is still the only value the
> prototype ever passes, and swapping in a per-planet image is still a one-line change. Also
> recorded while here: this section names `BACKDROP_SETBACK` (and §3.4 names `MIN_HALF_EXTENT`,
> §5.1 `COMBAT_PAN_MARGIN`, §6.2 `COMBAT_UNIT_SCALE`) without giving values. Wave 0 seeded all four
> in `combatSceneLayout.ts` with an explicit *"seeded by W0 — A.3 owns the number"* comment; they
> are part of §3.1's tuning surface and part of the expected retune.
>
> **A.3 has now valued all four** (W0's seed → shipped): `MIN_HALF_EXTENT` 1.5 → **2.76, derived**
> (see §3.4's correction); `BACKDROP_SETBACK` 1.2 → **1.25, measured** — it stands the wall's base
> on band 3's top edge at screen y 0.313, where both the band table and the mock's own ground/wall
> horizon sit at 0.312; `COMBAT_PAN_MARGIN` **0.4, kept** — `halfExtentX` already includes the
> outermost card's half-width, so this is pure clearance beyond its outer edge; `COMBAT_UNIT_SCALE`
> **1, and that is a measured answer rather than a placeholder** — `UNIT_MODEL_HEIGHT` (0.374)
> projects to ~6.4% of the canvas height here, i.e. ~15% of band 3. Staging's 2.5× is **not** a
> precedent to copy: Staging frames ~9.4 world units into a *730 px-wide panel*, where the same
> model came out at ~29 px. B.5 still owns a screenshot retune of this one.

`textureUrl={null}` is the **only** value the prototype ever passes, and the component renders flat
colour for it. This one prop is the entire seam a later per-planet pre-generated image drops into
(README D5) — so "wire up the real background" becomes a one-line change plus an art manifest, not a
rewrite of the scene.

The `[PLACEHOLDER]` badge in the header (doc 02 §4) is driven by the same `null`.

> ### CORRECTION (Iteration 8 wave 2, item 5, milestone G.3 — the ground/wall no longer size from `halfExtentX` alone)
>
> This section's opening bullets state the ground is `sized 2 * (halfExtentX + margin) across X`.
> That was true through part one and is no longer the whole story: a narrow battle produced a
> narrow strip of ground with the sky visible down both sides, and the maintainer's ask (doc 10
> §2.5) is that the ground and wall fill the viewport regardless of battle width.
>
> The shipped width is `2 * halfWidth`, where:
>
> ```ts
> const halfWidth = Math.max(
>   table.halfExtentX + GROUND_MARGIN,
>   visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX) + COMBAT_PAN_MARGIN,
> )
> ```
>
> `BACKDROP_MAX_ASPECT` (3.0, past any real display) is new and lives in `CombatBackdrop.tsx`.
> `visibleHalfWidth`/`COMBAT_CAMERA_DISTANCE_MAX`/`COMBAT_PAN_MARGIN` are unchanged, frozen exports
> of `combatSceneLayout.ts` (H7) — imported, not re-derived. `CombatBackdrop.tsx`'s own header proves
> this bound covers the visible width at every aspect, every row count's camera distance, and both
> pan extremes, not just the typical case. The wall's `z` placement
> (`rowZ(0, table.rowCount) - BACKDROP_SETBACK`) is untouched — item 5 is about extent, not
> placement. `CombatBackdrop.test.tsx` covers both branches of the `Math.max` and the pan-coverage
> claim with an `it.each` sweep.

> ### ⚠ CORRECTION (Iteration 8, single-plane-backdrop task — **this whole section is superseded**)
>
> **Everything above §6.1 says about "two meshes" is gone.** The maintainer, verbatim: *"The
> background images are not correctly used. The background needs to be refactored. Currently the
> background consists of 2 elements, however now we only have one 2d image for the background. We
> need to refactor the background to only have one plain which has the 2d image background asset."*
>
> Three approaches have now been tried here and two were rejected by the maintainer — **the history
> is recorded in `CombatBackdrop.tsx`'s own header and should be read before proposing a fourth**:
> (1) B.4's flat-colour ground + wall; (2) splitting one photo across those two meshes by
> UV-cropping — *flagged wrong mid-task and reverted*; (3) texturing the wall only and leaving the
> ground flat colour — *rejected, because the two-mesh model itself is wrong*.
>
> **What ships instead: ONE camera-facing image plane.**
>
> ```tsx
> export function CombatBackdrop({ textureUrl, table, distance }: {
>   textureUrl: string | null
>   table: CombatSlotTable   // only `halfExtentX` is read now — it sizes the pan-travel term
>   distance: number         // the SAME value CombatCameraRig and CombatDragGhost get
> })
> ```
>
> - **Orientation.** A single `planeGeometry` perpendicular to the camera's view axis and centred on
>   it. That is the only orientation that shows a 2D image as authored: the quad's local axes land on
>   the camera's own right/up vectors, so there is no keystoning and no foreshortening. A *vertical*
>   plane at 34° elevation would keystone the picture (its top edge is nearer the camera than its
>   base); a plane on `y = 0` would apply the camera's perspective on top of the perspective already
>   painted into the photo.
> - **Depth.** The plane sits at along-axis depth `d·sin e / (sin e − cos e·tan(fov/2))` (× 1.05
>   clearance) — the depth of the ground point at the **top edge of frame**, i.e. past the entire
>   visible extent of the `y = 0` half-space. Every point of a view-perpendicular plane is at the
>   *same* depth, and any `y ≥ 0` point deeper than that projects off the top of frame, so **every**
>   unit, card and drag ghost is provably in front of it, at every row count, aspect and pan.
> - **Size.** `halfHeight = visibleHalfWidth(1, depth)·1.02`,
>   `halfWidth = visibleHalfWidth(aspect, depth)·1.02 + combatPanLimit(halfExtentX, aspect, d)`, with
>   `aspect` read **live** from `useThree(s => s.size)` (resize-only; there is still no `useFrame`
>   here). **`BACKDROP_MAX_ASPECT = 3.0` is deliberately NOT carried over**: over-sizing was free for
>   a flat colour quad and is *not* free for a picture — a plane sized for aspect 3.0 shown at 16:9
>   throws away a third of the image height for everyone, to cover a display nobody has.
> - **The picture.** Cover-fitted via the texture's `repeat`/`offset` (`backdropCoverCrop`), never by
>   stretching the geometry — CSS `background-size: cover`, exactly. The art is 2.01 : 1, so at every
>   viewport aspect at or below that the **full image height** is shown and only the sides are
>   cropped, which is what keeps the painted ground line at a fixed fraction of canvas height across
>   a resize.
>
> **The horizon question, answered.** The art (looked at, not assumed) is 15 whole establishing shots
> at 2.01 : 1 — `desert*`/`asteroid_minerals`/`spacestation_*` paint a ground filling the lower ~2/3
> with a rock/station wall above it and sky above that (ground line ≈ 0.32 of image height);
> `asteroid_space` and `spacestation_space` are **pure space with no ground line at all**, which is
> why no "align the painted horizon to a geometric one" scheme can work. Shown whole and frame-fitted,
> the painted ground line lands at ≈ 0.32 of canvas height against a measured band-3 window of
> 0.271 … 0.651 — i.e. **just below band 3's top edge, right at the far row**, with the painted wall
> rising behind it and disappearing under the staging band. §6.1's original hand-built composition put
> its wall base at screen y **0.298**; the art's own line is at ≈ 0.32. Two independent derivations,
> 0.02 of canvas height apart.
>
> **`BACKDROP_SETBACK` was NOT removed.** It exists solely to place the wall and the wall is gone, but
> `grep` does not prove it dead — `combatSceneLayout.test.ts` still asserts on it. Retiring it (and
> that assertion) belongs to that file's owner. `combatSceneLayout.ts` is otherwise **untouched** (H7).
>
> The arithmetic lives in a new pure module, `hud/combat/combatBackdropPlane.ts` (imports nothing but
> `combatSceneLayout.ts`); `CombatBackdrop.tsx` keeps only the React/THREE plumbing. `textureUrl` is
> still the one seam README D5 names, and `null` still renders flat colour with **no** texture load.

### 6.2 `CombatSkirmishRows`

Maps the slot table to content. One component per slot kind, each a thin renderer:

| Slot kind | Renders | Reuses |
|---|---|---|
| `frontline`, `support` | `<UnitModel>` at the slot position, in the owner's `playerColor()` | `scene/map/tokens/UnitModel.tsx`, `unitModelFor.ts` (which is the documented helper for resolving a **wire** unit id to a model — this is its fourth call site, exactly the case its header names), `state/palette.ts` |
| `standardCard`, `reinforcementCard` | a flat card quad, or a card **back** when the placement is hidden | the extracted `<CardMarker>` — doc 05 §2 |
| any, while a compatible drag hovers | a highlight ring on the slot footprint | doc 04 §5 |

**Model scale.** Units render through `unitModelFor`'s own per-type `scale`, multiplied by one
combat-wide factor `COMBAT_UNIT_SCALE`, applied as a wrapping `<group scale>` so `UnitModel` itself
is untouched — the identical technique `StagingCanvas` uses for `STAGING_MODEL_SCALE` and for the
identical reason (a model authored for the map's world scale is far too small in a differently-framed
canvas).

### 6.3 Empty slots

A front-line slot is never empty (`CBT-BG-040` pairs one unit per side per skirmish). A **card** slot
is routinely empty (step 6 not yet done for that skirmish) and must render an **empty slot outline**
on the ground, not nothing — the Figma draws every card rectangle, and an outlined empty slot is what
tells the player where a card *goes*. A **support** slot list is simply as long as that side's
supporter count in that row; there are no reserved empty support slots (they would be meaningless —
support count is unbounded).

The one exception is the **drop preview**: while a unit drag is in flight, each row shows one *extra*
prospective support slot per row on the viewer's side, as an outline — that is the thing being
dropped onto. See doc 04 §5.

---

## 7. Files this doc creates

```
src/hud/combat/
  combatSceneLayout.ts        — PURE: camera constants, combatCameraPosition/Target/Distance,
                                combatSlots + the slot table types, rowZ, cardColumnX,
                                combatGroundPoint, visibleHalfWidth, combatPanLimit
  combatSceneLayout.test.ts   — colocated; the §4 round-trip test lives here
  combatPan.ts                — the module-level panX ref + clamp
  combatPan.test.ts
  CombatScene.tsx             — the <Canvas>
  CombatCameraRig.tsx         — imperative camera, useFrame, no setState
  CombatBackdrop.tsx          — ground + wall, textureUrl seam
  CombatSkirmishRows.tsx      — a COMPOSITION POINT: renders exactly three children and owns no
                                content itself, so three milestones can fill it without colliding
                                (doc 08 §3) — <CombatUnitSlots/>, <CombatCardSlots/> (doc 05),
                                <CombatSlotHighlights/> (doc 04)
  CombatUnitSlots.tsx         — front-line + support unit models at slot positions
  CombatPanRail.tsx           — the DOM rail (lives in the chrome, but is documented here)
```

`CombatScene.tsx` is a composition point too, on the same rule: it renders the five children of §6
and nothing else. Whoever lands it never edits them; whoever fills a child never edits it.

**Import boundary check.** Everything above is under `src/hud/**`, which may import `src/scene/**`
and `src/live/**` freely (the forbidden direction is `live -> scene|hud`, enforced by
`src/live/importBoundary.test.ts`). `combatSceneLayout.ts` imports **nothing** but
`hud/common/cardGeometry.ts` — no THREE, no React, no store — which is what keeps it testable in
milliseconds.
