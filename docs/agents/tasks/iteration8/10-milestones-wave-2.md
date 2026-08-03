# 10 — Wave 2 milestones: the phased flow and the ten changes

**Iteration 8, wave 2.** The design lives in [`09-flow-and-interaction.md`](./09-flow-and-interaction.md);
this file is the execution plan. It is written in [`08-execution-guide.md`](./08-execution-guide.md)'s
style, and **doc 08 still governs everything it covers** — branch topology (§1), the one-owner-per-file
discipline (§3), the definition of done (§6), the closing phase (§8), and hazards **H1–H6** unchanged.

Two new hazards, **H7** and **H8**, are added in §0. Read them before anything else.

---

## 0. Two new hazards, both measured

| # | Hazard | The rule |
|---|---|---|
| **H7** | **The camera fit is solved against band 4's top edge.** `COMBAT_CAMERA_DISTANCE_BASE` (9.6), `COMBAT_AIM_Z` (+0.46), `COMBAT_DISTANCE_ROW_BACKOFF` (5.0) and `BACKDROP_SETBACK` (1.5) were **re-solved numerically after the part-one live smoke run** against the *measured* band-3 window `0.271 … 0.651` of canvas height, minus a 22 px pan rail — see `combatSceneLayout.ts`'s own comments on each. **`0.651` is the top edge of band 4.** Move any band height, or change band 3's `flex: 1 1 auto` / `min-height`, and all four numbers are wrong: rows fall behind the modules strip or the near row is cut off at the knees, which is exactly the defect the retune fixed. | **`hud/combat/combatSceneLayout.ts` has NO owner this wave. It is frozen.** No milestone changes `--combat-header-h`, `--combat-staging-h`, `--combat-modules-h`, `--combat-hands-h`, `COMBAT_BATTLEFIELD_MIN_H_PX`, or band 3's flex rules. **Item 7 is a background-only change** (§2.7) and the new button area **floats, taking no flow space** (§2.9). If a later visual pass genuinely needs band 3 to grow, that is its own milestone, with its own numeric re-solve and its own live smoke run — never a side effect of another change. |
| **H8** | **`CardMarker`'s Euler order mirrors instead of spinning.** Its group is `rotation={[-Math.PI/2, rotationY, 0]}` in THREE's default **XYZ** order, i.e. `v' = Rx(−90°)·Ry(rotationY)·v` — `rotationY` turns the quad while it is **still standing**, before the flatten. **C.1 measured this**: at 180° the card's top edge stays at the far side and the face is mirrored left-right; it does not spin in the ground plane. `CombatCardSlots.tsx`'s own header records the measurement. | An **in-plane** rotation needs an **outer** wrapper: `<group position={…} rotation={[0, θ, 0]}><CardMarker … /></group>`, with `CardMarker` receiving **no** `position` and **no** `rotationY`. Do not "fix" `CardMarker` — it is **shared with the build overlay** (`hud/build/buildModels.tsx`), and this file's standing contract is that *every prop added must default to today's behaviour*. Both `rotationY` and `width` already follow it; keep it. |

---

## 1. Wave 2.0 — the skeleton + composition commit (one agent, blocks everything)

Same reasoning as doc 08 §2, and it paid for itself: after W2.0, **every later milestone fills in
files it alone owns and creates none.**

W2.0 lands, in one commit:

1. **`hud/combat/combatTypes.ts`** — every type change this wave needs, no implementations:
   - `CombatSkirmish.attackerUnit` / `.defenderUnit` widened to `string | null`, with doc 09 §3.2's
     deviation comment.
   - `CombatState.resolvedRows: number[]` (DEVIATION, prototype-only — flag it exactly the way
     `CombatUnit.assist` and `CombatCardPlacement.faceUp` are flagged).
   - `CombatDragPayload` becomes a **discriminated union**: today's `{ kind: 'combatUnit', … }` plus
     `{ kind: 'combatCard'; cardId: CardId; from: { kind: 'hand' } | { kind: 'slot'; row: number;
     slot: 'standard' | 'reinforcement' }; art: string | null; color: string }`. Doc 04 §1 named
     `'combatCard'` as *the* extension point for this controller — this is it. Do **not** add a
     second drag controller.
   - `COMBAT_HOTSEAT: boolean` and `COMBAT_STEP6_FIRST_PLACER: CombatBattleSide` (doc 09 §2.4, §3.3),
     each with its part-two delete note.
   - `CombatCardPreviewState` (doc 09 / §2.4 below): `{ hovered: CardId | null; locked: CardId | null }`
     per side.
2. **Stubs** for every new file in §3's manifest — real props signature, `return null` body for
   components, real signatures throwing `not implemented: <milestone>` for pure modules. Constants
   are **seeded, not stubbed** (doc 08 §2.1 deviation 2 — a `const` has no body to throw from).
3. **The composition points, landed once**, and nobody else edits them afterwards:
   - `CombatChrome.tsx` — mounts `<CombatCommands/>` and `<CombatCardPreview/>` (both new).
   - `CombatSkirmishRows.tsx` — mounts a **fourth** child, `<CombatSkirmishClickTargets table/>`.
   - `CombatViewport.css` — item 7's background removal and the floating-commands rule (§2.7, §2.9).
4. **The `pointer-events` CSS-text test** (§4.2's second folded-in defect) — `CombatViewport.test.tsx`
   gains a `describe` block beside the existing z-index one.

**Green bar must pass on the skeleton alone.** `src/live/importBoundary.test.ts` generates one case
per `src/hud/**` file, so expect the test count to rise by the number of new source files before any
behaviour exists — that is the guard working, not a regression (doc 08 §2.1).

**W2.0 must NOT:** change any band height, change band 3's flex/min-height, or touch
`combatSceneLayout.ts`. **H7.**

---

## 2. §D — The ten changes, as milestones

Each entry: what it owns, what it changes, acceptance criteria (doc 07 §3's style — testable, and
each would genuinely *fail* under the violation it describes), and its wave.

### 2.1 Item 1 — nothing placed by default; the phased flow

The largest item; split into six milestones because six different files own the pieces.

---

#### **F.1 — the phase model** · owns `state/combatModel.ts` (+ `combatModel.test.ts`) · **Wave 1**

Adds, to the module that already owns the engine↔screen bridge:

- `actingBattleSide(s)` / `actingSide(s)` — doc 09 §3.1, **with the `BattleDecider.java` line
  citations in the body**, including the comment explaining why `awaiting` is *not* read for steps 4
  and 7 (doc 09 §1.2 — the stale-`awaiting` trap).
- `canAct(s, side)` — doc 09 §2.4's exact three lines, including the `COMBAT_HOTSEAT` branch.
- The three completeness ports, each citing `BattleQuery.java`:
  `arrangementComplete(s)` (every row's `attackerUnit` **and** `defenderUnit` non-null;
  `BattleQuery.java:130-140`), `supportAssignmentComplete(s, battleSide)` (that side's staging array
  is empty; `:206-208`), `cardPlacementComplete(s, battleSide)` (every row has that side's
  `standard`; `:237-244`).
- `canDragUnit(s, unitId)` and `canDropUnitOn(s, unitId, slot)` — doc 09 §3.3's gate table, as pure
  predicates. `combatDrop.ts` (F.4) consumes them; no component re-derives the table.

`supportersBySide`/`combatLayoutInput` gain null guards for the widened front-line fields.

**Acceptance**

- `actingBattleSide` returns `'ATTACKER'` for `ESTABLISH_SKIRMISHES` **and** `RESOLVE_SKIRMISHES`
  **even when `awaiting` is `'DEFENDER'`** — asserted directly, because that is the exact shape the
  engine leaves the field in (doc 09 §1.2). A negative control that naively returns `s.awaiting` for
  all four steps must **disagree** on a stated, non-zero number of the cases in the table, and every
  agreement must be characterised (they are exactly the steps 5/6 rows).
- `canAct` returns `true` for a non-viewer acting side while `COMBAT_HOTSEAT` is true, and `false`
  for the same input with it false — both directions asserted, so part two's flip is pre-tested.
- Each completeness predicate flips at exactly the boundary: `arrangementComplete` is false with one
  `defenderUnit` null and true when it is filled; `supportAssignmentComplete` is false with one id
  left in that side's staging and true when empty; `cardPlacementComplete` ignores `reinforcement`
  entirely (a row with a reinforcement and no standard is **incomplete**).
- `skirmishCount`'s five-row table (doc 01 §4) still passes **unmodified**.
- Every new function is total on a zero-row battle and on a battle whose `viewer` is a spectator.

---

#### **F.2 — the store's phase actions** · owns `state/combatStore.ts` (+test) · **Wave 2** (needs F.1)

- `EMPTY_COMBAT_STATE.step` becomes `'ESTABLISH_SKIRMISHES'`; `resolvedRows` added to the hoisted
  module-scope empties (the H3 discipline this file already applies from line one).
- New actions, each **named after the engine command it will eventually submit** (the existing
  convention, so the hookup diff reads as *"this action now also submits"*):
  `pairSkirmish(unitId, row)`, `unpairSkirmish(unitId)`, `placeCombatCard(cardId, row, slot)`,
  `unplaceCombatCard(row, slot)`, `confirmPhase()`, `resolveSkirmish(row)`.
- `confirmPhase()` implements doc 09 §3.4's table verbatim, each transition carrying its
  `BattleDecider.java` line. **The step-6 closing transition leaves `awaiting` untouched** — the
  faithful mirror; do not tidy it to `null`.
- Every action keeps the file's existing one-update rule: a unit moves from wherever it sits to
  wherever it is told, in **one** `set`, never remove-then-add; a no-op returns `state` itself so
  zustand's `Object.is` skips the notification.

**Acceptance**

- `pairSkirmish` into a row whose own side is already filled **replaces** that side's unit and
  returns the displaced unit to its owner's staging array — in one update (subscriber called once,
  `vi.fn()` + `toHaveBeenCalledTimes(1)`, the pattern `combatStore.test.ts` already uses).
- `pairSkirmish` with the unit already in that row/side is a no-op: `toBe` on the whole state.
- `confirmPhase()` from each of the five confirmable positions lands on exactly the row of doc 09
  §3.4's table; from `RESOLVE_SKIRMISHES` it is a no-op.
- `confirmPhase()` never moves backwards: after each transition, calling it again from the new
  position never returns a state whose `step` index is lower.
- `resolveSkirmish(row)` appends to `resolvedRows`, is idempotent for an already-resolved row
  (`toBe`), and sets `faceUp = true` on **both** placements of that row only.
- `selectStaging`'s referential-identity contract (H3) still holds after every new action — two
  calls against an unchanged store return the same reference, asserted with `toBe`.

---

#### **F.3 — the fixture** · owns `hud/combat/fixtures/exampleBattle.ts` (+test) · **Wave 2**

`EXAMPLE_BATTLE` and `EXAMPLE_BATTLE_WIDE` are rebuilt to the **start** of a battle:

- `step: 'ESTABLISH_SKIRMISHES'`, `awaiting: 'DEFENDER'` — **deliberately the stale value the engine
  actually leaves behind** (doc 09 §1.2), so the fixture is a live negative control for anyone who
  reads `awaiting` naively.
- `viewer` stays the **DEFENDER** — D3's handedness invariant is only genuinely tested when the
  viewer is not the attacker (doc 06 §3), and under the hot seat this now also puts the *left* panel
  on the critical path of turn 1 (doc 09 §2.3).
- `skirmishes`: exactly `skirmishCount(attackerUnits, defenderUnits)` rows, **every field empty** —
  `attackerUnit: null`, `defenderUnit: null`, `supportingUnits: []`, both placements
  `{ standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }`.
- `staging`: **every** unit of the battle, on its owner's screen side.
- `modules`: air support only (item 8, §2.8).
- `resolvedRows: []`.

**Acceptance**

- `skirmishes.length === skirmishCount(attackerUnits, defenderUnits)` — derived in the test, never a
  literal.
- Every unit in `units` appears **exactly once** across `staging.viewer` + `staging.opponent`, and
  **zero** times in any skirmish.
- No card id appears anywhere in `skirmishes`; the viewer's hand is non-empty (there must be
  something to drag in step 6).
- The wide fixture still crosses the pan-limit threshold — `combatPanLimit` derived live from the
  fixture, not hardcoded, so a geometry retune cannot silently desync the claim (E.1's existing
  test shape, preserved).
- `EXAMPLE_BATTLE.viewer === EXAMPLE_BATTLE.defender` and `actingSide(EXAMPLE_BATTLE) === 'opponent'`
  — pinning the hot seat's first turn explicitly.

> **CORRECTION (F.3).** *"The wide fixture still crosses the pan-limit threshold... (E.1's existing
> test shape, preserved)"* above describes a claim about `EXAMPLE_BATTLE_WIDE`'s RESTING state — but
> item 1 forbids anything being placed at rest, `EXAMPLE_BATTLE_WIDE` included, and `combatPanLimit`
> is driven entirely by placed supporter counts (`supportersBySide` reads only `supportingUnits[]`,
> never `staging`). So at open, `combatPanLimit === 0` for **both** fixtures — E.1's old shape cannot
> be preserved literally; it is now vacuous (`0 > 0` is false, not the intended assertion).
>
> F.3's resolution: "wide" becomes a claim about the fixture's **roster**, not its resting state.
> `EXAMPLE_BATTLE_WIDE`'s `units`/`staging` still carry 8 more viewer units than `EXAMPLE_BATTLE`'s (3
> front-line-eligible + 8 leftover, same as the pre-wave-2 fixture's supporter count), but nothing is
> pre-placed. `exampleBattle.test.ts` proves the roster still earns the name via a test-local
> `arrangedForWidthTest()` helper that pairs each side's first `rowCount` staged units into the front
> line and stacks the rest as row-0 viewer supporters — reconstructing exactly the shape the old
> at-rest fixture shipped, without shipping it pre-placed. Applied to `EXAMPLE_BATTLE_WIDE`'s roster,
> `combatPanLimit > 0`; applied the same way to `EXAMPLE_BATTLE`'s narrower roster, it stays `0`. Both
> compared against the LIVE `findPanCrossover()` result, never a hardcoded count — E.1's actual
> discipline (not its literal test shape) is what carries forward.
>
> Built as a plain `CombatState` object, not driven through `combatStore`'s actions: F.2 (which owns
> `pairSkirmish`/`confirmPhase`/the store's other new phase actions) had not landed when F.3 started,
> and even once it has, routing a pure-geometry probe through six confirm-gated turns of store actions
> would make a one-property assertion depend on five other milestones' code for no benefit —
> `combatPanLimit` never reads `attackerUnit`/`defenderUnit`, only `supportingUnits[]`.
>
> Also folded in: `modules` narrowed to `AIR_SUPPORT` only on both sides (as this section already
> specified), and a new `exampleBattle.test.ts` describe block asserting `actingBattleSide`/
> `actingSide` resolve `EXAMPLE_BATTLE` correctly (`'ATTACKER'`/`'opponent'`) **despite**
> `EXAMPLE_BATTLE.awaiting === 'DEFENDER'` — the fixture-level instance of the stale-`awaiting`
> negative control this section's first bullet already calls for.

---

#### **F.4 — release rules per phase** · owns `hud/combat/combatDrop.ts` (+test) · **Wave 3**

`candidateSlotsFor` gains a third parameter — a plain `CombatState` (it is already pure; a store read
would not be). Its body becomes doc 09 §3.3's gate table:

| Phase | Candidates |
|---|---|
| `ESTABLISH_SKIRMISHES`, `combatUnit` payload | **empty** `frontline` slots on `sideOfUnit(state, unitId)` |
| `ASSIGN_SUPPORT`, `combatUnit` payload, unit owned by the acting side | today's prospective-support slot per row, on that unit's own side |
| `PLACE_COMBAT_CARDS`, `combatCard` payload | the acting side's `standardCard` **and** `reinforcementCard` slots, all rows |
| anything else | `[]` |

`CombatRelease` gains `{ kind: 'pair'; unitId; row }`, `{ kind: 'unpair'; unitId }`,
`{ kind: 'placeCard'; cardId; row; slot }`, `{ kind: 'returnCard'; row; slot }`.

**Acceptance**

- Every row of the table above, both hit and miss, as named cases (`combatDrop.test.ts`'s existing
  "row 1".."row 5" labelling style).
- **A negative control**: a phase-blind `candidateSlotsFor` (today's body, ignoring `step`) must
  disagree on a stated, non-zero number of cases, and every agreement must be characterised — the
  agreements should be exactly the `ASSIGN_SUPPORT` cases. If it agrees everywhere, the test is not
  discriminating (doc 08 §5.2 / H5).
- A `combatUnit` release during `PLACE_COMBAT_CARDS` is a miss in **every** position on the board.
- A front-line slot that already holds a unit is **not** a candidate; the same slot is a candidate
  once that unit is unpaired.
- `rowCount === 0` and an unknown unit id both produce a miss and do not throw.

---

#### **F.5 — the resolve gesture** · owns `hud/combat/CombatSkirmishClickTargets.tsx` (+test) · **Wave 4**

The fourth child of `CombatSkirmishRows`. One invisible ground-plane hit mesh per row, spanning the
row's own footprint (derived from `table.slots`, never a literal), rendered **only** when
`step === 'RESOLVE_SKIRMISHES' && canAct(state, actingSide(state))` and the row is unresolved.
Clicking calls `resolveSkirmish(row)`.

Doc 09 §3.5 is the scope boundary and it is a hard one: **no dice, no reveal animation, no
comparison, no winner, no destruction, no outcome banner, no `ResolveSkirmish` command.**

**Acceptance**

- Renders **nothing at all** in steps 4/5/6 — asserted, because *"a component gated on a condition
  that was never true never appears"* is doc 08 §8's second named crash class and this component's
  gate is the most restrictive in the feature.
- Each target's position/footprint comes from `combatSlots()`'s real output, compared against a
  live call, never a literal.
- A resolved row has no target; the remaining rows still do.
- Clicking every row in turn leaves `resolvedRows.length === rowCount` and does **not** change
  `step`.
- With `COMBAT_HOTSEAT = false` and a viewer who is the defender, no target renders (pre-testing
  part two's flip).

---

#### **G.1 — unit slots: unpaired rows, facing, phase-gated drag** · owns `hud/combat/CombatUnitSlots.tsx` (+test) · **Wave 2**

Three changes in one file, because one file owns them:

1. **Null front lines.** `placedUnits` skips a `null` `attackerUnit`/`defenderUnit` — the same
   per-unit skip it already applies to a dangling id, so one empty row never blanks the board.
2. **Item 2 — units face each other** (see §2.2 for the full note).
3. **Phase-gated drag sources.** Replace today's hardcoded *"only a viewer-side support unit is a
   drag source"* with `canDragUnit(state, unit.id)` (F.1). During step 4 that makes **both** sides'
   staged-and-placed front-line units draggable; during step 5 only the acting side's supporters.
   The "no handler at all, not a disabled one" contract is unchanged — a non-draggable unit gets a
   bare `<UnitModel>` with no wrapping group.

   > **CORRECTION (wave 2, G.1).** "A bare `<UnitModel>` with no wrapping group" is B.5's part-one
   > phrasing, written before item 2 existed in this form. Item 2 (§2.2) requires EVERY placed unit —
   > draggable or not — to sit inside a `<group position=... rotation=...>` wrapper, since `UnitModel`
   > receives neither prop directly. What actually survives from the old contract, and what the
   > acceptance criteria test, is narrower: a non-draggable unit's wrapper carries no `onPointerDown`
   > at all, not a disabled one. `CombatUnitSlots.tsx` ships that narrower reading.
   >
   > **CORRECTION (wave 2, G.1) — the drag payload's `from` has no `'frontline'` variant.**
   > `combatTypes.ts`'s `CombatUnitDragPayload.from` (frozen this wave, W2.0's one-shot type commit)
   > is `{ kind: 'staging' } | { kind: 'support'; row }` — it was never widened for a placed
   > front-line unit's drag origin, even though this very bullet requires one to be draggable in step
   > 4. `CombatUnitSlots.tsx` cannot widen that type (not its file), so a front-line-origin drag uses
   > `{ kind: 'staging' }` — not literally true, but the safer of the two available options: today's
   > (pre-F.4) `combatDrop.ts` only special-cases `from.kind === 'support'` on a miss (calling
   > `unassignSupport`, wrong for a front-line unit); every other `from.kind` resolves a miss to a
   > silent no-op, which is the correct visual result for a missed front-line drag. A HIT still runs
   > the old, phase-blind `assignSupport` path regardless of `from` — a known, already-scoped gap
   > closed once F.4 (wave 3) rewires `combatDrop.ts`, not something to fix in this file.
4. **Item 10 — the hover name tooltip** (§2.11).

**Acceptance**

- A row with `attackerUnit: null` renders that side's front-line slot empty and still renders the
  other side's unit and all supporters — no throw, no blank scene.
- A unit's rendered rotation is `sideSign(side) * COMBAT_UNIT_FACING` on every unit of that side,
  asserted against the exported constant, not a literal; the two sides' rotations differ by exactly
  π.
- Positions still come from `combatSlots()`'s real output (B.5's existing assertion, preserved
  through the added rotation wrapper — **the wrapper carries the position; `UnitModel` receives
  none**, or the rotation would orbit the unit around the world origin).
- A pointer-down handler is attached to exactly the units `canDragUnit` returns true for, at each of
  the four steps — an `it.each` over the steps, not one representative case.
- H4: still renders through `UnitModel` + `unitModelFor` + `ownerColor`; the test proves it
  structurally (distinct model URLs for two races), as today.
- Item 10's acceptance lines, §2.11.

---

### 2.2 Item 2 — the placed units face each other · part of **G.1**

`UnitModel` has **no rotation prop** and applies its `position` to its own outer group, so a rotation
must be applied by a wrapper that also carries the position:

```tsx
<group position={slot.position} rotation={[0, sideSign(side) * COMBAT_UNIT_FACING, 0]}>
  <UnitModel modelUrl={url} color={color} scale={scale * COMBAT_UNIT_SCALE} />
</group>
```

`sideSign(side)` already exists (`combatSceneLayout.ts:346`). `COMBAT_UNIT_FACING` is a **new
constant in `CombatUnitSlots.tsx`** — not in `combatSceneLayout.ts`, which is frozen (H7).

**The value, derived rather than guessed.** A Y-rotation by θ maps `(0,0,−1)` to `(−sinθ, 0, −cosθ)`.
The viewer sits at `+X` and must face `−X`, so `θ = +π/2` **if the models' authored forward is
`−Z`**; and `sideSign('viewer') = +1`, so `COMBAT_UNIT_FACING = Math.PI / 2` gives both sides for
free. If the authored forward is `+Z`, negate it.

> ### ⚠ VERIFY, DO NOT ASSUME — the `.obj` forward axis is **not normalised anywhere**.
>
> `scene/map/tokens/useUnitModel.ts` merges, centres on X/Z and scales to `UNIT_MODEL_HEIGHT`. It
> applies **no rotation**. `unitModelGeometry.ts`'s `unitModelTransform` returns `{ scale, offset }`
> only. The map has never needed a consistent forward axis because it never orients a unit, so
> **nothing in this repo guarantees the 35 models agree.**
>
> **G.1's first task is to measure it**, not to trust this paragraph: load each `.obj` the fixture
> uses, print the bounding box, and check whether the long horizontal axis is X or Z and which end
> the model faces. Then look at it — doc 08 §8's smoke discipline applies.
>
> **The cost if they disagree, stated honestly:** one uniform per-side rotation will make some units
> face each other and others face sideways or away. The fix would be a per-model facing offset
> table, which belongs in `scene/map/tokens/unitModelFor.ts` — **outside README D2's "nothing in
> `src/scene/**` changes" budget**. If G.1 measures a disagreement, it ships the uniform rotation,
> records the measurement in this doc as a `CORRECTION`, and the per-model table becomes its own
> follow-up milestone. It does **not** get smuggled into G.1.

> ### CORRECTION (wave 2, G.1) — measured, and it disagrees with both this section's worked example
> > and (for two models) with itself.
>
> **Method.** Every `.obj` under `public/assets/models/units/` is plain text. Each `v x y z` line was
> parsed directly (no renderer, no `three`/`OBJLoader` needed for this). Every model shares two
> non-body features that had to be stripped first or they swamp the signal: a circular base-disc rim
> (`sqrt(x²+z²) ≈ 0.5`, the token's stand, present on every ground unit) and a thin flight-stand pole
> (`sqrt(x²+z²) < 0.025`, present on flyers). With those stripped, two measurements were taken on the
> remaining body: (1) `|maxX + minX|` — near 0 confirms X is the LEFT/RIGHT axis, never facing; (2)
> `sign(maxZ + minZ)` — which end of Z the body's mass skews toward (a held weapon, a nose). The
> clearest cases (`marine`, `wraith`) were additionally checked against an ASCII density raster
> (top-down and side-profile) of the stripped body, to read the actual silhouette rather than trust
> the number alone — the doc's own *"look at it"* instruction, done textually since no renderer was
> available in this environment.
>
> **Checked:** `marine`, `firebat`, `siegetank`, `wraith`, `goliath`, `ghost`, `vulture`, `medic`,
> `sciencevessel`, `valkyrie`, `zealot`, `dragoon` — the fixture's full race/role sample named in the
> brief.
>
> **Result.** X-axis symmetry holds tightly for every one of them (`|maxX + minX|` under `0.02` for
> all but `medic`/`zealot`, both still an order of magnitude smaller than their own Z skew) — X is
> reliably the left/right axis everywhere, so a single Y-rotation is the right KIND of fix. On Z,
> most humanoid/ground units skew **`+Z`**: `marine` (ASCII-confirmed — a thin rifle-shaped tail
> trails off the torso toward `+Z`), `goliath`, `vulture`, `medic`, `valkyrie`, `dragoon` (weakly).
> **They do not all agree.** `wraith` skews **`-Z`** — its top-down raster shows a symmetric pointed
> nose near `Z ≈ -0.83` and a wide twin-engine cluster near `Z ≈ +0.3..0.4`: the nose (front) points
> `-Z`, the opposite of the ground units' `+Z`-forward gun convention. `sciencevessel` skews `-Z`
> too. `firebat`/`ghost` measure close to zero skew (inconclusive by this method, not a confirmed
> either-direction). `zealot`'s X asymmetry (`0.155`) is comparable to its Z asymmetry — it is
> likely in a non-symmetric idle/lunge pose, so its single-axis reading is not trustworthy at all.
>
> **Per this section's own instruction for exactly this outcome**, the uniform rotation ships anyway,
> tuned to the majority (`+Z`-forward) reading. The cost, stated honestly: `wraith` and
> `sciencevessel` (and, unverified, any other vessel-shaped hull sharing their silhouette rather than
> a held-weapon one) will face AWAY from the opponent instead of toward them once placed;
> `firebat`/`ghost`/`zealot`'s facing is simply unverified by this method, not confirmed correct. A
> per-model facing-offset table (`scene/map/tokens/unitModelFor.ts`) is its own follow-up milestone,
> not shipped here.
>
> **The sign, corrected.** This section's own worked example assumed an authored forward of `-Z` and
> derived `COMBAT_UNIT_FACING = +Math.PI / 2`. The measurement above found the majority forward is
> `+Z`, not `-Z`. Re-deriving with the same formula this section states (`(0,0,f)` under a Y-rotation
> `θ` lands at `(f·sinθ, 0, f·cosθ)`; the viewer at `+X` must face `-X`) with `f = +1` gives
> `sinθ = -1, cosθ = 0 ⇒ θ = -π/2`. **`CombatUnitSlots.tsx` ships `COMBAT_UNIT_FACING = -Math.PI / 2`**
> — the opposite sign from this section's example, not a copy of it.

> ### CORRECTION (iteration 8 wave, maintainer requirement) — this group now carries a SECOND
> ### rotation, on X, and the disagreement above does not reach it.
>
> The maintainer: *"When a skirmish is resolved (and a unit should be destroyed), we want to flip the
> destroyed unit on the side (flip it downwards towards the camera by 90 degrees so it lays on its
> side)."* So this section's snippet is superseded — the wrapper is now:
>
> ```tsx
> <group position={slot.position} rotation={[destroyed ? COMBAT_UNIT_DESTROYED_TILT : 0, sideSign(side) * COMBAT_UNIT_FACING, 0]}>
> ```
>
> `COMBAT_UNIT_DESTROYED_TILT = Math.PI / 2`, a second new constant in `CombatUnitSlots.tsx` (again
> **not** in the frozen `combatSceneLayout.ts`). It is derived, not guessed, and the derivation is
> three separate facts, each with its own anchor test:
>
> 1. **The axis is X.** THREE's default Euler order is `'XYZ'` = `R = RX · RY · RZ`, so RY applies
>    first — and RY's fixed axis IS the model's up axis, so it cannot move it. The tilt therefore
>    acts on an upright unit regardless of facing. X is also the only axis that *can* aim the fall at
>    the camera: azimuth is fixed at 0 (`combatSceneLayout.ts` §1: *"the camera's right vector is
>    exactly `+X`"*), so the camera lies in the YZ plane and "toward the camera" is purely ±Z. Only a
>    rotation about X moves `+Y` into ±Z. A Z rotation topples the unit sideways off the screen.
> 2. **The sign is positive.** `combatCameraPosition(panX, d) − combatCameraTarget(panX)` =
>    `[0, d·sin(34°), d·cos(34°)]` — the camera sits at **`+Z`** relative to its aim point, at every
>    pan position (`panX` cancels: a lateral dolly, never an orbit). A rotation θ about X maps
>    `(0,1,0)` to `(0, cos θ, sin θ)`; wanting `(0,0,+1)` gives **θ = +π/2**. The magnitude is π/2
>    because the ask says ninety degrees. The negated value lays every wreck face-down *away* from
>    the camera — pinned as a negative control.
> 3. **The models' forward-axis disagreement is irrelevant to it.** Per (1), RY cannot move the up
>    axis, so `wraith`/`sciencevessel` tip toward the camera through exactly the same 90° as everyone
>    else. All the disagreement changes is *which face ends up skyward* — a majority-axis unit comes
>    to rest on its back, those two on their front. Cosmetic, and it resolves itself the day the
>    per-model facing table above lands. **That table remains its own follow-up; it was not smuggled
>    into this change either.**
>
> The `.obj` models are authored base-at-`y = 0` (`useUnitModel.ts`), so this rotation about the
> group origin swings the body flat onto the ground plane rather than burying half of it.
>
> A destroyed unit reaches this file as an ordinary `CombatState.units` entry carrying
> `destroyed: true` — see iteration 9 doc 01's CORRECTION on guard 1 for how that tombstone is
> derived and why it is not a fabrication.

---

### 2.3 Item 3 — placed cards lie horizontally · part of **G.2**

**Read H8 first.** The correct shape, in `CombatCardSlots.tsx` only:

```tsx
<group position={[x, y + CARD_PLANE_LIFT, z]} rotation={[0, cardSpin(slot.side), 0]}>
  <CardMarker textureUrl={…} fallbackColor={…} width={slot.half[0] * 2} />
</group>
```

Express it as `-sideSign(side) * Math.PI / 2` so it can never disagree with the handedness the rest
of the scene uses, and pin the two concrete values in a test so a `sideSign` flip is caught.

> ### ⚠ CORRECTION (G.2) — the concrete values above were swapped; the formula and the code are right
>
> This paragraph used to state *"`cardSpin(side)` returns `−π/2` for the **left** (opponent) side and
> `+π/2` for the **right** (viewer) side."* **That is backwards**, and it contradicts its own next
> sentence's formula in the same paragraph: `sideSign('opponent') = -1`, so
> `-sideSign('opponent') * Math.PI / 2 = +π/2`, not `−π/2`; `sideSign('viewer') = +1`, so
> `-sideSign('viewer') * Math.PI / 2 = -π/2`, not `+π/2`. The formula was never wrong — only this
> illustrative pair of numbers was.
>
> **Verified, not just re-derived on paper.** G.2 built the actual nested-group transform with the
> real `three` package (an outer `Object3D` at `rotation.set(0, θ, 0)` wrapping an inner one at
> `rotation.set(-Math.PI / 2, 0, 0)` — this milestone's real runtime shape) and read where the plane's
> local "top of texture" direction (+Y locally) lands in world space after `updateMatrixWorld`:
> `θ=0 → (0,0,-1)` (today's "up-screen" pose), `θ=+π/2 → (-1,0,0)`, `θ=-π/2 → (+1,0,0)`. `sideSign`'s
> own doc comment pins the viewer at screen `+X`, the opponent at screen `-X`. Reading the ask as "the
> card's own top edge turns toward its owner" (this section's own stated reading, and the only one
> that gives both seats a coherent instruction at once): the viewer's top edge must land on `+X` →
> `θ = -π/2`; the opponent's must land on `-X` → `θ = +π/2`. So: **`cardSpin('viewer') === -π/2`,
> `cardSpin('opponent') === +π/2`** — exactly `-sideSign(side) * Math.PI / 2`, and the corrected
> mapping. `CombatCardSlots.tsx`'s own header carries the full derivation and the numeric table;
> `CombatCardSlots.test.tsx` pins both concrete values.
>
> ### ⚠⚠ CORRECTION (Iteration 8, defect fix — "all cards need to be rotated 180 degrees") —
> ### supersedes the concrete values in the CORRECTION directly above
>
> THE CODE WINS: the maintainer looked at the running app and every card renders upside down under
> `cardSpin(side) = -sideSign(side) * Math.PI / 2`. The nested-group geometry verification above was
> internally consistent but tracked the wrong thing (a local geometric axis, not which way the
> textured card ART actually faces). A 180° correction is a sign flip: `cardSpin(side)` is now
> `+sideSign(side) * Math.PI / 2`, i.e. **`cardSpin('viewer') === +π/2`, `cardSpin('opponent') ===
> -π/2`** — the OPPOSITE of the values pinned two paragraphs up. `combatCardGeometry.ts` (which now
> owns `cardSpin`) carries the corrected reasoning in its own header; `combatCardGeometry.test.ts`'s
> anchor test and `CombatCardSlots.test.tsx` both pin the new literals intentionally. Unaffected: the
> outer-wrapper structure, `CardMarker` receiving neither `position` nor `rotationY`, and — because a
> 180° turn doesn't change a rectangle's footprint — `CARD_LOCAL_HALF`, `cardHalf`,
> `sideHalfExtentX`, and the frozen `combatSceneLayout.ts` file itself.

`CardMarker` receives **no `position` and no `rotationY`**: both are now the wrapper's job. This
supersedes `CombatCardSlots.tsx`'s existing header paragraph *"every card slot below passes no
`rotationY` at all … no outer wrapping group is needed"* — that paragraph must be rewritten in the
same commit (doc 08 §6's `CORRECTION` rule), and `CardMarker.tsx`'s own header note pointing at it
updated. **That comment edit is the only thing G.2 touches in `hud/common/CardMarker.tsx`; its code
does not change.**

Note the consequence for the slot table: a card's *footprint* now runs `CARD_W * CARD_ASPECT` across
X and `CARD_W` deep in Z, the transpose of what `combatSlots` assumes. **`combatSceneLayout.ts` is
frozen (H7), so the slot table is not re-derived this wave** — the visual rotation is applied at
render only, and `slot.half` continues to size both the quad's width and the drop hit test as it
does today. G.2 records the mismatch as a known, deliberate deferral in its commit message; a
footprint re-derivation is a geometry milestone with a fit re-solve, not a rendering tweak.

> ### ⚠ CORRECTION (post-G.2 live-review fix) — the deferral above shipped a visible defect; it is now
> ### closed, narrowly, inside H7
>
> The maintainer found it by looking at the running app: *"The card slots for friendly combat cards
> are still vertical!"* A viewer slot with nothing placed renders `EmptyCardOutline` — G.2 rotated the
> **filled** card but never touched `EmptyCardOutline` (it drew straight from `slot.half` with no
> rotation at all) nor `combatSceneLayout.ts`'s `cardHalf`, which is exactly the "known, deliberate
> deferral" this section names. An opponent slot with nothing placed renders a card **back** instead
> (doc 05 §3's honesty rule), which *is* rotated — so the defect was visible on the friendly side only,
> and only once the wave-2 fixture stopped pre-placing every card (item 1), which is why G.2's own
> tests (same WIDTH, never orientation) did not catch it.
>
> **The fix, both halves of it:**
>
> 1. `combatSceneLayout.ts`'s `cardHalf` (§2, ~line 493) is swapped to
>    `[(CARD_W * CARD_ASPECT) / 2, CARD_W / 2]` — landscape, matching the rotated render exactly, as
>    this section's own paragraph above already said it should be. `sideHalfExtentX` (§4) is corrected
>    alongside it: its `+ CARD_W / 2` term reached the OLD portrait card's outer edge; it is now
>    `+ (CARD_W * CARD_ASPECT) / 2`, the landscape card's real outer edge. Both are **X/Z footprint**
>    changes — H7's box explicitly carves these out ("You MAY change the card's X/Z footprint") because
>    the frozen five constants and `ROW_PITCH` govern vertical/depth framing, which reads `CARD_W` and
>    `CARD_ASPECT` directly (never `cardHalf`/`halfExtentX`) and is therefore untouched by this swap —
>    confirmed by grep, not assumed, and the whole suite (including the H7 band-fit block) stays green.
> 2. `CARD_PITCH` (0.96) was **checked, not grown**. The two landscape cards' full width is
>    `CARD_W * CARD_ASPECT` = 0.9256; `CARD_PITCH` (0.96) minus that is 0.0344 — thin, but a real,
>    positive gap, not an overlap. Growing it would move away from the one number in this file's
>    tuning surface that is independently measured twice against the mock to four decimal places, on
>    no new evidence. Kept.
> 3. `CombatCardSlots.tsx`'s render no longer computes `width={slot.half[0] * 2]}` as the illustrative
>    snippet above shows — after step 1, `slot.half[0]` is the card's POST-rotation world X half-extent
>    (0.463), not its pre-rotation local width (0.3), so that expression now feeds the WRONG axis into
>    `CardMarker`. Both call sites (the filled-card wrapper and the now-rotated `EmptyCardOutline`)
>    instead build from a new shared constant, `CARD_LOCAL_HALF` (`combatCardGeometry.ts`) — the card's
>    local, pre-rotation half-extents, `[CARD_W / 2, CARD_W * CARD_ASPECT / 2]`, i.e. `cardHalf`'s own
>    two components swapped back, since a ±90° in-plane rotation is exactly what swaps them. Both the
>    outline and the filled card wrap their local shape in the identical
>    `<group position={…} rotation={[0, cardSpin(side), 0]}>`, so the two are now provably coincident —
>    same position, same rotation, same size — rather than merely same-width as G.2 left it.
>
> See `combatSceneLayout.ts`'s own inline comments on `cardHalf`/`sideHalfExtentX` and
> `combatCardGeometry.ts`'s comment on `CARD_LOCAL_HALF` for the full arithmetic; `CombatCardSlots.tsx`
> and `CombatCardSlots.test.tsx` carry the rendering-side fix and its strengthened orientation test.

---

### 2.4 Item 4 — the prominent card display · **G.5** (+ the trigger half in **G.2**)

Two independent slots, one per screen side. Hover shows; click locks; a locked side is released only
by clicking the same card again or another card **of the same side**.

#### **G.5 — the preview surface** · owns `hud/combat/combatCardPreviewStore.ts` (+test), `hud/combat/combatCardPreviewLayout.ts` (+test), `hud/combat/CombatCardPreview.tsx` (+test), `hud/common/CardEnlargedOverlay.tsx` · **Wave 1**

**Where the state lives.** A small zustand store in `hud/combat/` — the deliberate contrast
`combatStore.ts`'s own header already draws: *transient interaction state with exactly one consumer
subtree stays in `hud/combat/`*, and `combatDragStore.ts` is the precedent. It is **not** on
`combatStore` (that is wire-shaped; a hover is not a battle fact) and **not** React context, because
the trigger is inside the `<Canvas>` and the overlay is in the DOM, and a context spanning both would
mean editing `CombatViewport.tsx`/`CombatDragProvider` — someone else's file.

```ts
interface CombatCardPreviewState {
  hovered: Record<CombatSide, CardId | null>
  locked: Record<CombatSide, CardId | null>
  setHovered(side: CombatSide, id: CardId | null): void
  /** Click semantics, verbatim from the ask: clicking the LOCKED card of this side clears it;
   *  clicking any other card of this side replaces it. The other side is never touched. */
  toggleLocked(side: CombatSide, id: CardId): void
}
/** locked wins over hovered, per side. */
export function selectPreview(s: CombatCardPreviewState, side: CombatSide): CardId | null
```

**The per-frame rule.** The repo's standing rule is *no `setState` in `useFrame`* (B.3's own
acceptance line). R3F's `onPointerOver`/`onPointerOut` are **discrete** events, not per-frame, so a
`set` in those handlers is correct — but the setters must **no-op when the value is unchanged**
(return the same state object so zustand's `Object.is` skips the notification), the same discipline
`combatDragStore.setHoveredSlotId` already has and has a `toBe` test for. Nothing in this feature may
read the pointer in `useFrame`.

**Where it is drawn.** `hud/common/CardEnlargedOverlay.tsx` — **reuse, do not reimplement**. Doc 08
**H4** is a review gate and Iteration 7 failed it. That component already exists precisely for this
case; its own header says so: *"a parked technology is an R3F mesh inside a `<Canvas>` … Extracting
the overlay is what lets the DOM side show the identical popup without a second preview/enlarge/load
path, which the hookup guide §1.5 explicitly forbids."* `StagingModal` is the working precedent for
"R3F hover → caller-owned open state → `CardEnlargedOverlay`".

It needs one **additive** prop:

```ts
/** [Iteration 8 wave 2] An explicit rect, in px. When provided it WINS over `anchor`/`previewRect`;
 *  `undefined` (the default) is byte-identical to today for every existing call site. Same
 *  add-a-prop-with-today's-default contract `CardMarker`'s `rotationY`/`width` already follow. */
rect?: EnlargedRect
```

`combatCardPreviewLayout.ts` computes that rect: pure, DOM-free, `(side, viewportWidth,
viewportHeight) => EnlargedRect`, pinned **below the staging band and hard to that side's outer
edge** — the ask's *"either left or right below the staging areas"*. It derives the band's top from
`combatLayout.ts`'s `COMBAT_HEADER_H` + `COMBAT_STAGING_H` **by reading those exports**, never by
re-declaring a number, exactly as `cardEnlargeAnchor.ts` derives its own band from
`buildLayout.mapDropBandPx`. It reads no band height it would need to change (H7).

`CombatCardPreview.tsx` is a tiny DOM component mounted by `CombatChrome` (W2.0): it renders **two**
`<CardEnlargedOverlay>`s, one per side, each `null` when that side has nothing selected.

**Acceptance (G.5)**

- Both sides can be non-null simultaneously, and setting one never changes the other — asserted, not
  assumed. (This is the ask's one genuinely novel requirement.)
- `toggleLocked(side, x)` on a side already locked to `x` clears it; on a side locked to `y` replaces
  it with `x`; the other side's `locked` is `toBe`-identical across both.
- `locked` wins over `hovered`: with `locked = x` and `hovered = y`, `selectPreview` returns `x`.
  Clearing the lock falls back to `hovered`, not to `null`.
- `setHovered` with the current value returns the **same state object** (`toBe`) and notifies zero
  subscribers — a `vi.fn()` subscriber count, the shape `combatDragStore.test.ts` already uses.
- The layout function is total: at 320×240, at 3840×2160, and at a degenerate `0×0` it returns a rect
  with positive width/height that is fully on-screen; the left side's rect is left of the right
  side's at every tested viewport, and neither overlaps the staging band's own vertical extent.
- **H4 check, stated in the commit message:** the enlarged card renders through
  `CardEnlargedOverlay` → `cardFace`/`CardPlaceholderFace`. A hand-rolled `<img>` is a failed
  milestone.

#### **G.2 — card slots: rotation, lift, and the preview trigger** · owns `hud/combat/CombatCardSlots.tsx` (+test), `hud/common/CardMarker.tsx` (comment only) · **Wave 2**

Items 3 and 6 (§2.3, §2.6) plus the trigger half of item 4: each rendered card's wrapper group gets
`onPointerOver`/`onPointerOut` → `setHovered(slot.side, cardId)` and `onClick` →
`toggleLocked(slot.side, cardId)`. **Only a card whose face is actually visible is a trigger** — a
card back (the opponent's hidden card, doc 05 §3's honesty rule) has no identity to show, so it gets
no handler at all, not a disabled one.

**Acceptance (G.2)**

- The rendered wrapper's `rotation` is `[0, -sideSign(side) * Math.PI/2, 0]` and its `rotation[0]`
  is **0** — the last clause is the H8 regression guard: a naive `rotationY` pass-through would leave
  `CardMarker`'s own `[-π/2, θ, 0]` and produce a mirrored standing quad.
- `CardMarker` receives no `position` and no `rotationY` prop from this file.
- A filled card's rendered `y` is strictly greater than the ground plane's `0` and equal to
  `CARD_PLANE_LIFT`; an empty outline and a filled card in the same slot are still exactly the same
  **size** (C.2's existing assertion, preserved).
- Hovering a face-up card sets that side's `hovered`; hovering a card **back** sets nothing.
- Clicking a face-up card on the left and another on the right leaves both `locked` slots set.
- The three-state face table (`combatCardFace`) and the opponent-null→always-back honesty rule are
  unchanged — C.2's existing tests must pass **unmodified except for the position/rotation
  assertions**.

---

### 2.5 Item 5 — the backdrop fills the screen · **G.3**

#### **G.3 — full-bleed ground and wall** · owns `hud/combat/CombatBackdrop.tsx` (+test) · **Wave 1**

Today: `width = 2 * (table.halfExtentX + GROUND_MARGIN)`. A 3-row battle with no supporters is
narrow, so `COMBAT_SKY` shows down both sides of the screen. Item 5 wants the ground and wall sized
to the **viewport**, not to the battlefield.

Both meshes are unlit, untextured `MeshBasicMaterial` quads, so over-sizing costs one quad's
rasterisation and nothing else. So: size them from the widest the camera could ever see.

```ts
/** The widest viewport aspect the backdrop is sized to cover. 3.0 is well past any real display
 *  (21:9 is 2.33); over-sizing a flat unlit quad is free, and under-sizing it shows sky. */
const BACKDROP_MAX_ASPECT = 3.0

const halfWidth = Math.max(
  table.halfExtentX + GROUND_MARGIN,
  visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX) + COMBAT_PAN_MARGIN,
)
```

`visibleHalfWidth`, `COMBAT_CAMERA_DISTANCE_MAX` and `COMBAT_PAN_MARGIN` are all existing exports of
the frozen `combatSceneLayout.ts` — **imported, never re-declared, never retuned** (H7).
`BACKDROP_MAX_ASPECT` is new and lives in `CombatBackdrop.tsx`, which G.3 owns.

The ground's Z depth (`GROUND_HALF_DEPTH`) already runs off both edges of frame at every row count
and is unchanged. The wall's Z (`rowZ(0, rowCount) - BACKDROP_SETBACK`) is unchanged — item 5 asks
for width, not for the wall to move, and moving it would break the tested "a strip of wall is visible
above the far row" relationship.

**Acceptance**

- Ground width and wall width are **independent of `table.rowCount` and of `table.halfExtentX`** for
  every battle the fixture can produce — asserted with an `it.each` over row counts 0…`MAX_RENDERED_ROWS`
  and over a hand-built wide table; a violating implementation (today's, which scales with
  `halfExtentX`) fails.
- Ground width strictly exceeds `2 * visibleHalfWidth(2.33, COMBAT_CAMERA_DISTANCE_MAX)` — i.e. it
  covers a 21:9 display at maximum camera distance, computed live, not hardcoded.
- The existing B.4 tests pass unmodified: `textureUrl={null}` still loads no texture
  (`TextureLoader.prototype.load` spy uncalled), and the wall base still sits at
  `rowZ(0, n) - BACKDROP_SETBACK` at every row count.
- A pathological `halfExtentX` larger than the viewport-derived floor still widens the ground (the
  `Math.max` branch is exercised in both directions).

> ### ⚠ CORRECTION (Iteration 8, single-plane-backdrop task — G.3's premise no longer holds)
>
> G.3 above reasons from *"Both meshes are unlit, untextured `MeshBasicMaterial` quads, so
> over-sizing costs one quad's rasterisation and nothing else."* **That premise died when the real
> art landed, and the two-mesh model died with it** — the maintainer's ask is now *one* plane
> carrying *one* 2D image (see doc 03 §6.1's own CORRECTION for the full design and the three-attempt
> history).
>
> Over-sizing a **picture** is not free: `BACKDROP_MAX_ASPECT = 3.0` sizes the quad for a display
> nobody owns, and a cover-fitted image on that quad throws away a third of its height at 16:9. So
> `BACKDROP_MAX_ASPECT` and `GROUND_MARGIN` are **gone**, and the plane is fitted to the **live**
> canvas aspect instead (`useThree(s => s.size)` — a resize-only subscription; there is still no
> `useFrame` in `CombatBackdrop.tsx`, so G.3's "no per-frame work" constraint is honoured as written).
>
> **G.3's acceptance list is replaced, not deleted** — each line by the invariant that took over its
> job (the mapping is tabulated at the top of `CombatBackdrop.test.tsx`):
>
> | G.3 acceptance line | replaced by |
> |---|---|
> | width independent of `rowCount` / `halfExtentX` | width now **depends on both, deliberately** (camera distance grows with row count; the pan-travel term grows with `halfExtentX`) — superseded by the coverage sweep, which is what independence was a proxy for |
> | width > `2 · visibleHalfWidth(2.33, MAX)` | half-width ≥ `visibleHalfWidth(aspect, depth) + combatPanLimit(...)` **and** half-height ≥ `visibleHalfWidth(1, depth)`, swept over 7 real viewport sizes (0.5 … 3.0), every row count, both pan extremes — all computed live off the frozen layout module |
> | wall base at `rowZ(0, n) - BACKDROP_SETBACK` | **every slot's footprint corners, at `y = 0` and at `COMBAT_UNIT_HEIGHT_ALLOWANCE`, is nearer the camera than the plane**, plus the same for every visible ground point via `combatGroundPoint` — the setback's *purpose*, asserted directly |
> | both `Math.max` branches exercised | gone with the `Math.max` |
> | `textureUrl={null}` loads no texture | **kept verbatim** — the `TextureLoader.prototype.load` spy is unchanged |
>
> **H7 is untouched**: `combatSceneLayout.ts` has no edit at all. `BACKDROP_SETBACK` is now unused by
> any renderer but is **not** removed — `combatSceneLayout.test.ts` still references it, so `grep`
> does not prove it dead, and that file has no owner this wave.

---

### 2.6 Item 6 — placed cards clip through the ground · part of **G.2**

**The diagnosis, not a guess.** `CombatBackdrop`'s ground mesh sits at exactly `y = 0`.
`CardMarker`'s group is rotated exactly `-π/2` about X, so the quad is *exactly planar* at
`y = position[1]`, and `CombatCardSlots` passes `slot.position`, whose `y` is `0`
(`CombatSlot.position` — *"World position, on the ground plane `y = 0`"*). Two exactly coplanar
meshes ⇒ **z-fighting**, and "partly clipping through" is z-fighting's exact visual signature: the
fragments where the card wins the depth test show, the ones where the ground wins do not.

**The fix: a small `+y` offset**, not `polygonOffset` and not `renderOrder`.

- `renderOrder` alone does nothing here — the depth **test** still runs and still ties.
- `polygonOffset` works but needs the flag set on *both* materials to be reliable, and one of them
  (`CardMarker`'s) is **shared with the build overlay**, where the same coplanarity does not exist.
  Adding a rendering flag to a shared component to fix a caller-specific problem is the wrong
  direction.
- A `+y` offset is what the **sibling in the same file already does**: `EmptyCardOutline` lifts by
  `EMPTY_CARD_OUTLINE_LIFT = 0.01` for exactly this reason, with exactly this comment. Consistency
  with the neighbouring code beats a second mechanism.

So: `export const CARD_PLANE_LIFT = 0.01` in `CombatCardSlots.tsx`, applied to **both** the filled
card and (by reuse of the same constant) the empty outline, so the two can never drift apart. At
`COMBAT_CAMERA_ELEVATION_DEG = 34` and `COMBAT_CAMERA_DISTANCE_BASE = 9.6` a 0.01 world-unit lift is
well under a pixel of parallax — it fixes the depth tie without moving the card visibly.

**This does not touch the camera or the slot table.** `slot.position` is unchanged; the lift is
applied at the render site only (H7).

---

### 2.7 Item 7 — remove the grey bottom bar · part of **W2.0**

**Exactly which element.** `CombatViewport.css` lines 131–142:

```css
.hud-combat__band--modules { …; background: var(--combat-panel-bg); … }
.hud-combat__band--hands   { …; background: var(--combat-panel-bg); }
```

`--combat-panel-bg` is `#0b0d12` (`combatLayout.ts`'s `COMBAT_PANEL_BG`). Those two rules are the
"grey background bar at the bottom". (`--header` also carries it; the header is **not** part of item
7 — the ask names the bottom bar, and the Figma draws the header as a solid orange band.)

**What "float over the map" means, precisely:**

- Remove `background` from `.hud-combat__band--modules` and `.hud-combat__band--hands`. The canvas
  is already full-bleed and already spans all five bands (doc 02 §2), so the ground shows through
  immediately — no new stacking work.
- Set `pointer-events: none` on those two band **containers** and re-enable
  `pointer-events: auto` on their *content* (`.hud-combat-modules`, `.hud-combat-hands`), so the
  now-transparent empty parts of the bands click through to the canvas instead of swallowing drags —
  the same pattern band 3 already uses, and the same pattern §4.2's second defect is about.
- `--combat-panel-bg` **stays** as a token: `CombatStagingArea.css` uses it for the two staging
  panels, which the Figma draws as near-black rectangles and which item 7 does not mention.

> ### 🚨 H7 — the ordering constraint, spelled out
>
> **Band heights do not change. Band 3's `flex: 1 1 auto` and `min-height: 120px` do not change.**
> `--combat-modules-h` stays `10vh`; `--combat-hands-h` stays `15vh`. Only `background` and
> `pointer-events` change.
>
> This is not caution — it is the difference between a CSS edit and a numerical re-solve of four
> camera constants that were **just** retuned against band 4's measured top edge (`0.651` of canvas
> height). Removing the *paint* leaves that edge exactly where the fit put it: the battlefield still
> frames into `0.271…0.651`, and the only change is that the ground below `0.651` becomes visible
> instead of being hidden behind an opaque bar. Removing the *box* would move it.
>
> If a future pass wants the battlefield to use the reclaimed space, it must re-solve
> `COMBAT_CAMERA_DISTANCE_BASE`, `COMBAT_AIM_Z`, `COMBAT_DISTANCE_ROW_BACKOFF` and
> `BACKDROP_SETBACK` against the new window and re-run the live smoke check. **That is a separate
> milestone in a later wave.**

**Acceptance (folded into W2.0)**

- A CSS-text assertion (the `readFileSync` + regex pattern already established in
  `CombatViewport.test.tsx`'s z-index block — jsdom has no CSS engine, `vite.config.ts` sets
  `test.css: false`) proving: neither `--modules` nor `--hands` declares a `background`; both declare
  `pointer-events: none`; `--staging` still does not.
- A second CSS-text assertion pinning the four band-height custom properties to
  `combatLayout.ts`'s exported values, so H7 fails the suite instead of failing a screenshot.
- `combatBandVars()` still returns all seven tokens (A.4's existing test, unmodified).

---

### 2.8 Item 8 — only the air-support module · **G.4**

#### **G.4 — air support only** · owns `hud/combat/CombatModulesStrip.tsx` (+test) · **Wave 1**

One filter, in the combat strip only:

```ts
const modules = useCombatStore((s) => s.modules[side])
const shown = useMemo(() => modules.filter((m) => m.type === 'AIR_SUPPORT'), [modules])
```

`ModuleType` is `'SUPPLY' | 'AIR_SUPPORT' | 'RESEARCH_AND_DEVELOPMENT'`
(`hud/build/moduleMarkerIcons.ts:33`); `AIR_SUPPORT` is the member. **`moduleMarkerIcons.ts`'s
`MODULE_TYPES` and `moduleMarkerFile` are NOT changed** — that module is shared with the build
overlay's Buildings/Modules page (`BuildingModal.tsx`'s `BuildingsModulesPage`), which must keep
showing all three.

`useMemo` rather than a filter in the selector body: the selector must not allocate per
`getSnapshot` (H3, doc 08 §5.1). `s.modules[side]` is a stable field read; the filter runs in the
memo.

The existing honest-absence behaviour is unchanged and now applies more often: a side with no air
support renders the "Active Modules" label and nothing else, and band 4 keeps its height either way.

**Acceptance**

- A side seeded with all three module types renders **exactly one** `<img>`, and its `src` is the
  one `resolveModuleIcon(leader, race, 'AIR_SUPPORT')` returns — re-derived through the same resolver
  chain in the test, never a literal path (C.4's existing discipline).
- A side seeded with only `SUPPLY` + `RESEARCH_AND_DEVELOPMENT` renders the label and **zero**
  `<img>`s — and band 4's container still has its height.
- `MODULE_TYPES.length === 3` — a direct guard that this milestone did not "simplify" the shared
  module.
- `src/hud/build/**` tests pass unmodified; `git diff` on `hud/build/moduleMarkerIcons.ts` is empty.

---

### 2.9 Item 9 — reuse the button area · **J.1**

#### The component the maintainer means, named exactly

`src/live/hud/CommandsArea.tsx` (+ `CommandsArea.css`, + the pure `src/live/commandsArea.ts`),
mounted by `src/live/hud/LiveHud.tsx`. There is exactly one such component in the repo; a
case-insensitive grep for `ActionBar|ButtonArea|ConfirmBar|PhaseBar|CommandBar|action-bar|button-row`
across `src/` returns **zero** matches, and `src/hud/common/**` has no button-row abstraction.

> ### ⛔ It is **not** reusable as-is, and this is a deliberate deviation from the ask's *"we may
> ### reuse the buttonarea"*. Four blocking reasons, each verified:
>
> 1. **It renders nothing outside live mode — three independent gates.** `LiveHud` early-returns
>    `null` on `useIsLiveMode()`; `useCommandsAreaEntries()`/`useStartingForcesConfirm()` return
>    empty constants when `!live`; and `CommandsArea` itself early-returns on `!visible`. It takes
>    **zero props** — everything comes from `consoleStore.activeSeat`/`mapLive`, `liveStore.legal`/
>    `wireView`, `startingForcesStore`, and `sessionRegistry.getLiveSession()`. The combat prototype
>    is client-local with no seat (README D6), so it would render an empty div. **This was already
>    settled once**, in this very plan directory:
>    `06-fixture-store-and-debug-entry.md:287` rejects a `CommandsArea` button for exactly this
>    reason.
> 2. **The import boundary forbids moving it.** `CommandsArea.tsx` imports `labelCommand`,
>    `recoverableCardChoices`, `withCards` directly from `sc-console/core`, and
>    `src/live/importBoundary.test.ts` asserts that **`hud/**` never imports that package**. The
>    reverse edge is blocked too (`live/**` may never import `hud/**`), which is why `.live-chooser`
>    and `.live-retreat` already re-implement modal styling rather than using `hud/common/Modal` —
>    an established precedent for duplicating a skin across that boundary.
> 3. **Every battle command is explicitly excluded from it, with a drift-alarm test.**
>    `commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` lists all 25 `BattleFrame` commands with the reason
>    `'BattleFrame — combat UI planned separately'`, and `promptedCommandTypes`'s `default:` branch
>    names `BattleFrame` as prompting nothing. Making it serve combat means editing that allowlist,
>    which its own test pins.
> 4. **Its positioning is wrong.** `position: fixed; bottom: var(--hud-safe-bottom); z-index: 60` —
>    above the combat modal (`--z-pop-raised`, 45), not inside its band stack.
>
> **Decision: a sibling, `hud/combat/CombatCommands.tsx`, visually modelled on `.live-commands`'s
> skin.** Not an extraction: a shared presentational component could live in neither `hud/common/**`
> (reason 2's reverse edge) nor `live/**` (reason 2's forward edge), so it would need a third
> location invented for one small panel — more machinery than the duplication it saves. The CSS
> being duplicated is ~30 lines (`__tier` panel, `__row` button, hover), and `CommandsArea.css`'s own
> header already says it *"is its own self-contained stylesheet, never borrowing a console skin"*.

#### **J.1 — the combat button area** · owns `hud/combat/CombatCommands.tsx` + `CombatCommands.css` (+test) · **Wave 3**

Content, driven entirely from `combatStore` + F.1's predicates:

- A **status line**: the acting player's name and battle side, and what he is being asked to do —
  *"Attacker (Tassadar): pair front-line units"*. This is the hot seat's legibility requirement
  (doc 09 §2.3), not decoration.
- One **Confirm** button, labelled per phase (*Confirm pairings* / *Confirm support* / *Confirm
  cards*), calling `confirmPhase()`.
- Confirm is **disabled with a visible reason** when the phase's completeness predicate is false
  (*"2 of 4 rows still unpaired"*, *"3 units still in the staging area"*, *"1 row still needs a
  card"*). Doc 09 §4.2 argues why that is a UI affordance and not a client rulebook, and §4.3 lists
  it for deletion in part two.
- In `RESOLVE_SKIRMISHES`: no Confirm; a count (*"2 of 4 skirmishes resolved"*), and *"All
  skirmishes resolved"* when none remain.
- Player names resolve through `playerIdForSide` → `gameStore.players`, with the same
  resolve-then-degrade-never-throw chain `CombatHeader`/`CombatHands` already use.

**Positioning — H7.** It is **absolutely positioned inside `.hud-combat__chrome`**, anchored above
band 5, taking **no flow space**. It is not a sixth flex band. Adding a band would shrink band 3 and
invalidate the camera fit.

**Acceptance**

- Renders the correct actor and label at each of the four steps and both `awaiting` values — an
  `it.each` over the six acting turns of doc 09 §1.3's table, not one representative case.
- In `ESTABLISH_SKIRMISHES` with `awaiting: 'DEFENDER'` (the fixture's deliberately-stale value) it
  names the **ATTACKER** — the stale-`awaiting` regression guard, at the UI level.
- Confirm is disabled with the stated reason for each of the three incomplete predicates and enabled
  the moment each is satisfied; clicking it while disabled does not call `confirmPhase`.
- Clicking Confirm through all five confirmable turns lands the store in `RESOLVE_SKIRMISHES`, driven
  through the real component and the real store.
- It occupies **zero flex height**: a CSS-text assertion that `.hud-combat__commands` is
  `position: absolute`, plus a DOM assertion that band 3's computed flex properties are unchanged
  from a baseline render.
- H4: it renders no `sc-console/core` import (the import-boundary test covers this automatically) and
  reads no `live/**` module.

---

### 2.10 The card drag (required by item 1's steps 4–5)

#### **K.1 — the controller learns a second payload kind** · owns `hud/combat/combatDragApi.ts`, `CombatDragContext.tsx`, `combatDragStore.ts`, `combatDragPointer.ts` (+tests) · **Wave 4** (needs F.4)

`CombatDragPayload` is already a union with `kind` as the discriminator, and doc 04 §1 named
`'combatCard'` as *the* extension point — *"it goes through THIS controller as another `kind`,
exactly as `BuildDragContext` runs two gestures off `payload.target`. **Do not add a third
controller.**"* K.1 routes the release by `payload.kind` into F.4's widened `CombatRelease`.

**Acceptance:** listeners still torn down on every exit path including `pointercancel` and
unmount-mid-drag (D.1's existing spy-and-count tests, unmodified); `setHoveredSlotId` still no-ops on
an unchanged value (`toBe`); a card drag and a unit drag never both run.

#### **K.2 — hand cards become drag sources** · owns `hud/combat/CombatHands.tsx` + `CombatHands.css` (+test) · **Wave 3**

Only during `PLACE_COMBAT_CARDS`, only for the acting side, gated on `canAct`. Uses
`useCombatDrag().startDrag(...)`, which is no-op-safe until K.1 lands — the same "inert until the
provider exists" arrangement `CombatStagingArea` shipped under in part one, and the reason K.2 can
run a wave ahead of K.1.

**Acceptance:** a pointer-down handler exists on the viewer's hand cards **only** in step 6 and only
when `canAct('viewer')`; the opponent's `<CardBack>`s never get one; `<Card>` and `computeHandLayout`
are still the rendering path (C.3's H4 assertions, unmodified).

> ### ⚠ CORRECTION (wave 2, K.2) — "the opponent's `<CardBack>`s never get one" is wrong; it made
> ### turn 4 undriveable, and this section wrote it before the gap was found.
>
> This section's acceptance line above was written under part one's `hands` shape
> (`{ viewer: CardId[]; opponentCount: number }`), where the opponent's cards had no identities at
> all and so genuinely could not be drag sources. But doc 09 §1.3's six acting turns put turn 4
> (`PLACE_COMBAT_CARDS`'s first half) on `COMBAT_STEP6_FIRST_PLACER` (`'ATTACKER'`), and
> `EXAMPLE_BATTLE` makes the OPPONENT the attacker — so under `COMBAT_HOTSEAT` (doc 09 §2.4), turn 4
> is the opponent's own turn to place cards, and "the opponent's `<CardBack>`s never get [a
> pointer-down handler]" would leave that turn with nothing to pick up. F.2's own report flagged
> this as an open gap in the `hands` shape; K.2 was handed the job of resolving it (this is also why
> doc 09 §3.3's own gate table already says "the **acting side's** hand", not "the viewer's hand" —
> that table was always right; only this section's acceptance-line shorthand was stale).
>
> **The resolution, in full, lives in `combatTypes.ts`'s `hands` field (DEVIATION 5) and this
> file's own header.** Short version: `hands.opponent?: CardId[]` is a new, `COMBAT_HOTSEAT`-only,
> prototype-only array of the opponent's real card ids, populated by `EXAMPLE_BATTLE` and consumed
> ONLY by `CombatHands.tsx`'s drag-payload construction. The RENDER path is unchanged and this
> section's underlying intent — the opponent's hand must never show real card faces — is preserved
> exactly: the opponent cluster still renders `hands.opponentCount` `<CardBack>`s unconditionally,
> whichever side is acting. What changes is narrower than the old acceptance line claimed: a
> pointer-down handler now exists on the opponent's `<CardBack>`s too, **but only during
> `PLACE_COMBAT_CARDS` and only when `canAct(state, 'opponent')`** — i.e. only on the opponent's own
> turns 4/5-half, gated by the exact same `canAct` (F.1) the viewer's side already used. Outside
> those turns, the opponent's cards get no handler at all, matching the spirit (if not the letter)
> of the original line.

#### **K.3 — ghost and highlights for both kinds** · owns `hud/combat/CombatDragGhost.tsx`, `CombatSlotHighlights.tsx` (+tests) · **Wave 5**

A card drag's ghost is a `<CardMarker>` at the pointer's ground point (reusing G.2's wrapper
rotation), not a unit model. Candidate outlines come from F.4's `candidateSlotsFor`, so a highlight
can never appear where a drop would not land — the invariant doc 04 §5 already states.

**Acceptance:** outlines appear on **pickup**, not on hover (D.3's existing distinction, preserved);
the candidate set for a card payload in step 6 is exactly the acting side's card slots; the ghost
renders a card face for a card payload and a unit model for a unit payload; doc 08 §5.3's
`transparent` + `alphaTest` trap is not reintroduced.

---

### 2.11 Item 10 — hovering a unit shows its name · part of **G.1**

> *"When hovering over units we want to see the unit's name — the same mechanic may be reusable from
> the main map."*

**It is reusable, and it is already built into the exact component the combat scene renders through.**
`scene/map/tokens/UnitModel.tsx` has an optional `name?: string` prop whose own header describes it
as *"a hover affordance: `UnitModel` owns its own `hovered` boolean … and renders the name in a small
drei `<Html>` pill anchored just above the model while hovered. Omitting `name` … skips the handlers
entirely."* `CombatUnitSlots.tsx` currently passes no `name`, which is the only reason combat units
have no tooltip.

**So item 10 is one prop**, and the milestone is measured by whether the agent resists building
anything else:

```tsx
<UnitModel … name={unitDisplayName(unit.unitDefId, unitNameMap, catalogUnits)} />
```

`unitDisplayName` + `buildUnitNameMap` (`scene/map/tokens/unitDisplayName.ts`) are the same lookup
the map's own hover tooltip uses **and** the same one `CombatStagingArea.tsx` already uses for its
tile labels — never a raw id, never a race-generic fallback. G.1 builds the name map in a `useMemo`
keyed on `catalog.buildTracks`, exactly as `CombatStagingArea` does.

> ### ⚠ H4 applies with full force here.
> A hand-rolled `<Html>`, a `<Text>` sprite, a title attribute, or a second hover-state store where
> `UnitModel`'s own `name` prop already exists is a **failed milestone**, however green the tests
> are. This is the archetype of the reuse failure doc 08 **H4** describes.

Four interaction details, checked rather than assumed:

- **No conflict with the drag.** `UnitModel` attaches `onPointerOver`/`onPointerOut` (and
  `stopPropagation`s them) to its **inner scaled group**; G.1's drag trigger is `onPointerDown` on
  the **outer** wrapper. Different events, different nodes — neither swallows the other.
- **No conflict with item 2's rotation.** The `<Html>` sits at `[0, UNIT_MODEL_HEIGHT * scale + pad,
  0]`, a point on the Y axis, which a Y-rotation leaves exactly where it is. The pill does not
  orbit.
- **Both sides get it.** The tooltip is *information*, not an affordance, so it is **not** gated on
  `canAct`/`canDragUnit` — an opponent unit you may not touch still tells you what it is. This is the
  same reasoning that keeps the opponent's staging panel at full opacity rather than dimmed
  (`CombatStagingArea.tsx`'s own header table).
- **Staging panels already have names** via `StagingTile`'s printed label; item 10 changes nothing
  there.

**Acceptance (folded into G.1)**

- Every rendered `<UnitModel>` receives a non-empty `name`, and that name equals a live call to
  `unitDisplayName(...)` with the same catalog inputs — never a literal, never `unit.unitDefId`.
- Opponent units and non-draggable front-line units receive it too (the "information, not
  affordance" rule) — asserted for a unit that has **no** pointer-down handler.
- `scene/map/tokens/UnitModel.tsx` is **unmodified**: `git diff` on it is empty, and the map's own
  token tests pass unchanged. (README D2: nothing in `src/scene/**` changes.)
- A grep-level guard in G.1's own test file that `CombatUnitSlots.tsx` contains no `Html`, no
  `Text`, and no second hover store — the H4 review gate made mechanical.

---

## 3. §E — The two open defects from `test-audit.md`, assigned

### 3.1 MISSING → **X.1**

#### **X.1 — the staging panel, corrected and phase-aware** · owns `hud/combat/CombatStagingArea.tsx` + `CombatStagingArea.css` (+test) · **Wave 3**

**The defect** (`test-audit.md` §4.1): `CombatStagingArea.tsx` never filters the in-flight dragged
unit out of its own render list, so during a drag the unit renders **twice** — once still sitting in
its tile, once as the 3D ghost. `CombatDragContext.tsx`'s own comment (`:181-183`) promises this is
*"a render-time filter"*, and `CombatUnitSlots.tsx` implements it correctly (`:172`,
`if (unit.id === draggedUnitId) return null`, citing doc 04 §6). **Copy that pattern**, including
its selector shape — `useCombatDragStore((s) => (s.dragging ? (s.payload?.unitId ?? null) : null))`
is a **primitive** read, which is why it is safe straight off the selector (H3).

While in the file, X.1 also lands item 1's staging-side gating: which panel is a drag source is
`canAct(state, side)` + `canDragUnit`, replacing the hardcoded `side === 'viewer'`. During step 4
**both** panels are drag sources (the attacker arranges both sides' front lines); during step 5 only
the acting side's. The "no handler at all, not a disabled one" contract is unchanged, and the header
table in this file — which currently states the old rule — must be rewritten in the same commit.

**Acceptance**

- Mounting with `useCombatDragStore` at `{ dragging: true, payload: { unitId: <one of the staged
  units>, from: { kind: 'staging' } } }` renders that unit's tile **absent** and the other's
  **present**; flipping `dragging` back to `false` brings it back. (Neither case exists today —
  `dragging` does not appear in `CombatStagingArea.test.tsx` at all.)
- A drag whose payload names a unit in the *other* side's panel does not remove anything from this
  one.
- Drag-source handlers are attached to exactly the panels `canAct`/`canDragUnit` allow, at each of
  the four steps — `it.each` over the steps, both sides.
- H4: still renders through `StagingTile` + `UnitModel` + `unitModelFor` + `unitDisplayName` +
  `ownerColor`; the `.hud-staging-tile` structural check (which the audit independently verified
  originates in the shared component) is unmodified.

> **CORRECTION (wave 2, X.1) — this section's own quoted selector shape doesn't type-check.** The
> "copy that pattern, including its selector shape" paragraph above gives
> `useCombatDragStore((s) => (s.dragging ? (s.payload?.unitId ?? null) : null))` as the thing to
> copy. `CombatDragPayload` is a discriminated union (`combatTypes.ts:24`: "Narrow on `payload.kind`
> before reading `unitId`/`cardId`. Never dodge it with `any`."), so `s.payload?.unitId` does not
> compile once `payload` could be a `CombatCardDragPayload` (no `unitId` field on that variant).
> `CombatUnitSlots.tsx` (G.1) — the file this section says to copy — never actually wrote that
> shorthand; its real code narrows on `payload?.kind === 'combatUnit'` first:
> `s.dragging && s.payload?.kind === 'combatUnit' ? s.payload.unitId : null`. Per the standing rule
> (the code wins over the doc), `CombatStagingArea.tsx` ships that narrower, compiling form, copied
> verbatim from `CombatUnitSlots.tsx` — still a primitive read, still safe straight off the selector
> (H3), just accounting for the union type this section's own prose predates.

### 3.2 WEAK → **W2.0**

`test-audit.md` §4.2: band 3's `pointer-events: none` pass-through is asserted by **no** test, and a
regression would silently break every drag in a real browser while the suite stayed green.

Assigned to **W2.0** rather than to a defect milestone, because W2.0 is the milestone editing that
exact CSS file (item 7 adds two *more* `pointer-events: none` bands, which triples the surface). The
template is the z-index block already in `CombatViewport.test.tsx:299-330`: `readFileSync` + regex
against the shipped CSS text, since jsdom has no CSS engine.

Pin all of: `.hud-combat__chrome { pointer-events: none }`, `.hud-combat__band { pointer-events:
auto }`, `.hud-combat__band--battlefield { pointer-events: none }`, and item 7's two new
`--modules` / `--hands` `none` declarations with their content-level `auto` re-enables.

---

## 4. §F — File ownership, waves, dependency graph

### 4.1 The collision map — every file has exactly one owner

| File | Owner | Notes |
|---|---|---|
| `hud/combat/combatTypes.ts` | **W2.0** | Amendable later by whoever finds a type wrong (doc 08 §2) |
| `hud/combat/CombatChrome.tsx` | **W2.0** | Composition point — mounts `CombatCommands`, `CombatCardPreview` |
| `hud/combat/CombatSkirmishRows.tsx` | **W2.0** | Composition point — mounts `CombatSkirmishClickTargets` |
| `hud/combat/CombatViewport.css` | **W2.0** | Item 7 **and** §3.2's CSS-text tests. ⚠ H7 |
| `hud/combat/CombatViewport.tsx` + `.test.tsx` | **W2.0** | Null-guards only; the test file gains §3.2's block |
| `hud/combat/combatLayout.ts` | **W2.0** | ⚠ **The four band heights must not change** (H7) |
| `state/combatModel.ts` (+test) | **F.1** | |
| `state/combatStore.ts` (+test) | **F.2** | |
| `hud/combat/fixtures/exampleBattle.ts` (+test) | **F.3** | |
| `hud/combat/combatDrop.ts` (+test) | **F.4** | |
| `hud/combat/CombatSkirmishClickTargets.tsx` (+test) | **F.5** | New |
| `hud/combat/CombatUnitSlots.tsx` (+test) | **G.1** | Items 1 + 2 |
| `hud/combat/CombatCardSlots.tsx` (+test) | **G.2** | Items 3 + 4 (trigger) + 6 |
| `hud/common/CardMarker.tsx` | **G.2** | **Comment-only.** The only file G.2 touches outside its own |
| `hud/combat/CombatBackdrop.tsx` (+test) | **G.3** | Item 5 |
| `hud/combat/CombatModulesStrip.tsx` (+test) | **G.4** | Item 8 |
| `hud/combat/combatCardPreviewStore.ts` (+test) | **G.5** | New |
| `hud/combat/combatCardPreviewLayout.ts` (+test) | **G.5** | New |
| `hud/combat/CombatCardPreview.tsx` (+test) | **G.5** | New |
| `hud/common/CardEnlargedOverlay.tsx` (+test) | **G.5** | One additive `rect?` prop, default = today |
| `hud/combat/CombatStagingArea.tsx` + `.css` (+test) | **X.1** | Audit defect + item 1 gating |
| `hud/combat/CombatCommands.tsx` + `.css` (+test) | **J.1** | Item 9. New |
| `hud/combat/combatDragApi.ts` / `CombatDragContext.tsx` / `combatDragStore.ts` / `combatDragPointer.ts` | **K.1** | |
| `hud/combat/CombatHands.tsx` + `.css` (+test) | **K.2** | |
| `hud/combat/CombatDragGhost.tsx` / `CombatSlotHighlights.tsx` | **K.3** | |
| **`hud/combat/combatSceneLayout.ts`** | **🚫 NO OWNER — FROZEN** | **H7.** Import from it freely; change nothing in it. A milestone that wants to is doing a geometry re-solve, which is not in this wave. |
| `hud/combat/CombatScene.tsx`, `CombatCameraRig.tsx`, `combatPan.ts`, `CombatPanRail.tsx`, `CombatHeader.tsx`, `combatCardFace.ts`, `combatHandConfig.ts` | — | Untouched this wave |
| Anything under `src/live/**`, `src/scene/**`, `src/console/**`, `src/engine/**` | — | **Untouched.** If a milestone wants to, that is part two leaking in — except G.1's *measurement* of the `.obj` axes, which is read-only |

### 4.2 Waves

```
W2.0  types + composition + CSS + pointer-events tests ───────────►  (1 agent, blocks all)
        │
        ├─► F.1  phase model (combatModel)       ┐
        ├─► G.3  backdrop full-bleed             │  Wave 1 — 4 agents, fully parallel
        ├─► G.4  air support only                │  (pure modules + two leaf components)
        └─► G.5  card-preview store/layout/overlay┘
                │
                ├─► F.2  store phase actions   (needs F.1)         ┐
                ├─► F.3  fixture               (needs W2.0)        │  Wave 2 — 4 agents
                ├─► G.1  unit slots            (needs F.1, W2.0)   │
                └─► G.2  card slots            (needs G.5, W2.0)   ┘
                        │
                        ├─► F.4  release rules   (needs F.1, F.2)  ┐
                        ├─► X.1  staging panel   (needs F.1)       │  Wave 3 — 4 agents
                        ├─► J.1  button area     (needs F.1, F.2)  │
                        └─► K.2  hand drag src   (needs F.1, F.2)  ┘
                                │
                                ├─► K.1  drag controller (needs F.4)   ┐  Wave 4 — 2 agents
                                └─► F.5  resolve targets (needs F.2)   ┘
                                        │
                                        └─► K.3  ghost + highlights (needs K.1, F.4)   Wave 5
                                                │
                                                └─► closing phase (doc 08 §8)
```

**Practical sizing.** Wave 1 is four independent, highly-testable tasks and is the right opening.
Wave 2 is where the wall-clock goes (F.2 and G.1 are the two largest single files). Waves 4–5 must
be serial-ish for the same reason part one's were: K.3 renders what K.1 and F.4 decide.

**⚠ Run the live smoke check the moment Wave 2 lands**, not at the end — doc 08 §8's rule, which
paid for itself twice in part one. Three of this wave's changes are invisible to the unit suite by
construction: the `.obj` facing axis (§2.2), the card z-fight (§2.6), and item 7's transparency.

### 4.3 Cross-milestone hazards

| Hazard | Milestones | Rule |
|---|---|---|
| **H7 — band 4's top edge is the camera fit's target** | W2.0 (CSS + `combatLayout.ts`), J.1 (positioning), G.3 (backdrop sizing) | No band height, band-3 flex rule, or `combatSceneLayout.ts` constant changes. W2.0 lands the CSS-text test that makes a violation fail the suite. J.1's bar is absolutely positioned and takes no flow space. **Ordering: W2.0's band-height pin must land before J.1 starts.** |
| **H8 — `CardMarker`'s Euler order mirrors** | G.2, K.3 | Rotate with an **outer** group. K.3's card ghost must reuse G.2's exported `cardSpin`, not re-derive one. |
| **The widened front-line fields** | W2.0 → F.2, F.3, G.1, F.4 | W2.0 lands `string \| null` **first**; every consumer adds a null guard in its own file. No milestone "fixes" the type back. |
| **`CombatDragPayload` becomes a union** | W2.0 → F.4, K.1, K.2, K.3, X.1, G.1 | Every `payload.unitId` read must first narrow on `payload.kind`. TypeScript catches this; the risk is someone widening with `any`. |
| **`candidateSlotsFor`'s new `state` parameter** | F.4 → K.1, K.3 | One signature change, three call sites. F.4 lands it; K.1/K.3 consume it. Neither re-derives the gate table — F.1 owns it. |
| **G.5 → G.2 store contract** | G.5, G.2, W2.0 | W2.0 stubs the store with its real signature so G.2 codes against it a wave later; G.5 fills the body. G.2 never edits the store file. |
| **`hud/common/CardEnlargedOverlay.tsx` is shared** | G.5 | The `rect?` prop must default to `undefined` and leave `Card.tsx`/`StagingModal.tsx` byte-identical in behaviour. Their existing tests must pass **unmodified** — that is the acceptance line. |
| **`hud/build/moduleMarkerIcons.ts` is shared** | G.4 | Filter at the combat call site only. `git diff` on that file must be empty. |

---

## 5. Verify before trusting (**H6**) — the wave-2 list

Ten minutes, before writing anything. Each was true at wave-2 planning time; `git log` moves.

| Claim | Check |
|---|---|
| `CardMarker`'s group Euler is `[-Math.PI/2, rotationY, 0]` (H8) | `grep -n 'rotation={\[' src/hud/common/CardMarker.tsx` |
| `CombatBackdrop` sizes ground from `table.halfExtentX` (item 5) | `grep -n 'halfExtentX' src/hud/combat/CombatBackdrop.tsx` |
| Bands 4/5 carry `background: var(--combat-panel-bg)` (item 7) | `grep -n 'band--modules' -A 5 src/hud/combat/CombatViewport.css` |
| `MODULE_TYPES` still has three members, `AIR_SUPPORT` among them (item 8) | `grep -n 'MODULE_TYPES\|ModuleType =' src/hud/build/moduleMarkerIcons.ts` |
| `CommandsArea` still renders nothing outside live mode (item 9) | `grep -n 'useIsLiveMode' src/live/hud/LiveHud.tsx src/live/liveReact.ts` |
| `CardEnlargedOverlay` exists and takes `anchor`/`previewRect` (item 4) | read its props |
| `CombatStagingArea` still has no `combatDragStore` import (§3.1) | `grep -n 'combatDragStore' src/hud/combat/CombatStagingArea.tsx` — expected: **no hits** |
| `useUnitModel` applies no rotation (§2.2) | `grep -in 'rotat' src/scene/map/tokens/useUnitModel.ts src/scene/map/tokens/unitModelGeometry.ts` |
| `UnitModel` still has the `name` hover-tooltip prop (§2.11, item 10) | `grep -n 'name' src/scene/map/tokens/UnitModel.tsx` — expected: the optional prop **and** the drei `<Html>` pill |
| The engine's actor checks (doc 09 §1.2) | `../rulesEngine/.../BattleDecider.java` at lines 611, 674, 702, 722, 796, 805, 1154, 1186 — **read-only, do not change that checkout's branch** |
| `git -C ../ui-console status` clean and on `main` (**H1**) | before reporting any build failure |
| Baseline 198 files / 3881 tests | `npx vitest run` (`test-audit.md` §1) |

---

## 6. Definition of done

Doc 08 §6 in full, plus three wave-2 additions:

- [ ] Everything in doc 08 §6 (build/lint/test green; `ui-console` clean on `main`; only owned files
      modified; colocated test per pure module; the H4 reuse check named in the commit message;
      `importBoundary.test.ts` unmodified; every plan/code disagreement written back as a
      `CORRECTION` in the same commit)
- [ ] **H7:** `git diff` on `hud/combat/combatSceneLayout.ts` is **empty**, and the four band-height
      constants in `combatLayout.ts` are unchanged
- [ ] **Ports carry citations.** Every function ported from the engine this wave carries its
      `BattleDecider.java` / `BattleQuery.java` file+line beside it. A port without a citation is a
      client-side rulebook (README D4 as amended)
- [ ] **The mutation pass** (doc 08 §5.2's closing paragraph): revert your own milestone's key
      numbers/formulas one at a time and confirm the suite goes red. ~10 minutes, and it is the only
      thing that tells you whether a green suite means anything
