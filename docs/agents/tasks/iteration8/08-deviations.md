*Closing pass, doc 08 §8 — the combat viewport, both waves.*

# Iteration 8 — deviations from the plan

This is the deviation ledger for the combat viewport prototype: everywhere the as-built code
disagrees with what docs 01–10 originally proposed. Nearly all of it was found and recorded **in
the plan docs themselves**, as `CORRECTION` blocks written while the code was being built — this
file collects and organizes them rather than re-deriving anything. Where a `CORRECTION` block
exists in the plan, the code is authoritative and the plan doc has already been amended in place;
this file exists so the deviations are readable as one list instead of scattered across ten
documents. The as-built reference for the feature itself is
[`../../design/ui-design/15-combat-viewport.md`](../../design/ui-design/15-combat-viewport.md).

Two waves: **part one** ("the board," docs 01–08, closed at 198 files / 3881 tests) and **part two**
("the flow rework," docs 09–10, landed after nine maintainer-requested changes). Both are folded
into one list below, grouped by theme rather than by wave, because several of part two's corrections
amend decisions part one made (README's own D3/D4).

---

## 1. The nine high-value deviations

These are the ones most likely to bite someone extending this feature, called out ahead of the full
catalogue in §2.

### 1.1 `CardPlacement.faceUp` is not a wire field

Docs 01 §2 and 05 §3 both described the wire's `CardPlacement` as carrying a `faceUp: boolean`,
"never redacted." Re-measured against `../ui-console/src/core/model/view.ts:135` on `main`: the real
`CardPlacement` has exactly three fields — `standard: CardId | null`, `reinforcement: CardId | null`,
`standardFromDeck: boolean`. No `faceUp` anywhere. The face-up *concept* does exist, one level up, as
`BattleFrame.mustPlayCardsFirstFaceUp: BattleSide | null` (an Event-card constraint on which side
must reveal first) — a battle-wide flag, not a per-placement one.

**What shipped**: doc 05 §3's three-state card-face design (empty / face-up / back) is unchanged and
correct — the prototype still needs to render all three states. `faceUp` is kept on
`hud/combat/combatTypes.ts`'s `CombatCardPlacement` as a **prototype fixture field**, flagged exactly
the way `CombatUnit.assist` already is, and set by hand in `exampleBattle.ts`. It is also what backs
turn 6's resolve gesture (§15.3 of the as-built doc): clicking a row flips `faceUp = true` on both
its placements, client-locally, with no server behind it. Part two of the hookup (a real projection)
must either derive it from `mustPlayCardsFirstFaceUp` + the resolution step, or get a real field
added upstream — the second projection gap this feature carries (the first, from doc 01, is
`UnitDef.assist` not being mapped into this repo's own catalog).

### 1.2 Five geometry constants were wrong, and the camera fit was re-solved twice

`combatSceneLayout.ts`'s slot-table and camera constants were originally written "against a rough
PNG and never rendered" (the module's own words). Two separate correction passes followed:

**Pass 1 — measuring the mock properly** (still before any render). Inverting the module's own
`combatGroundPoint` over `combat-design-figma-ROUGH.png` (1426×1026) and reading what the mock's own
pixel positions imply moved five constants:

| Constant | doc value | shipped | why |
|---|---|---|---|
| `ROW_PITCH` | 0.95 | **1.05** | mock rows invert to 1.054 world units apart |
| `CARD_PITCH` | 0.62 | **0.96** | mock's two card columns invert to 0.9575 apart — measured twice, agreeing to 4 d.p.; doc value was 1.5× too small |
| `CARD_W` | 0.45 | **0.60** | derived (not measured) to fill the corrected `CARD_PITCH`, subject to `CARD_W * CARD_ASPECT < ROW_PITCH` |
| `COMBAT_DESIGN_ROWS` | 4 | **3** | `COMBAT_CAMERA_DISTANCE_BASE = 7.2` exactly frames 3 rows (fit distance 7.18); 4 rows needs 9.32 |
| per-row backoff | `ROW_PITCH * 0.8` | **`ROW_PITCH * 2.2`** | true fit slope measured at `ROW_PITCH * 2.03` |

Mutation-testing confirmed the suite actually pins these: reverting all five to their original,
wrong values leaves 65/67 tests green — only the band-3 fit test and the backdrop test catch it —
but retuning `CARD_PITCH` back to 0.62 *alone* leaves all 67 green, proving the suite pins
*relationships between* the constants, not any one value in isolation.

**Pass 2 — the live smoke run, after part one actually rendered.** The smoke run clipped the
nearest row's unit models at the feet. Two errors, found by reading the shipped CSS rather than the
plan doc:

- **Doc 02 §2's band table describes the mock's proportions, not the shipped CSS's.** The fit had
  used band 3 = screen y 0.312–0.750; the real, live-measured window is **0.271–0.651** at its
  tightest, and it is not even a constant — band 4's top sits at 0.651/0.681/0.703 of canvas height
  at 800/900/1000px viewport heights, because band 5 (hands) exceeds its `15vh` flex-basis
  (`min-height: auto` resolves to content size) and band 3, the flex remainder, absorbs the
  difference. Shorter viewport → less battlefield.
- **The original fit measured card edges only, never anything standing up.** A unit model reaches
  `COMBAT_UNIT_HEIGHT_ALLOWANCE = 0.748` world units tall, and the far row's tops — not the near
  row's card edges — were the highest thing on screen, 0.08 canvas-heights above the far card edge,
  leaving a battlecruiser 11px from the staging panels.

Retune (four camera constants, re-solved numerically for rowCount 1–5 against the *measured*
window):

| Constant | pass-1 value | final value |
|---|---|---|
| `COMBAT_AIM_Z` | −0.25 | **+0.46** (sign flip — window centre moved from 0.531 to 0.461) |
| `COMBAT_CAMERA_DISTANCE_BASE` | 7.2 | **9.6** |
| `COMBAT_DISTANCE_ROW_BACKOFF` | 2.2 | **5.0** |
| `COMBAT_CAMERA_DISTANCE_MAX` | 12 | **21** (still binds at 6 rows) |
| `BACKDROP_SETBACK` | 1.25 | **1.5** (follows the aim point) |

The projection math itself needed **no** correction in pass 2 — the live render put the backdrop
wall's base at screen y 0.3133 against a prediction of 0.313. Every number that moved was a framing
*target*, not the geometry. Side effects, both deliberate: the x-axis pan's crossover at 16:9 moved
from 3 supporters to 6 (the camera backing off 33% sees proportionally more ground), and apparent
unit size shrank (a wraith renders ~61px tall on a 900px canvas instead of ~84px).

A separate, related bug found in the same smoke run (not a geometry error): a placed card rendered
as an 83×20px edge-on sliver. Cause — `CombatCardSlots.tsx` passed `<CardMarker>` only a `position`,
never the slot's own `CARD_W`; `CardMarker` sizes itself from an unrelated private constant
(`CARD_MARKER_WIDTH`) and derives depth from the loaded texture's aspect, so a placed card ignored
`CARD_W` entirely while the empty-slot outline in the same file correctly used it — an empty and a
filled slot in the same column were different sizes, and the drop hit-test matched neither.

### 1.3 The engine's flow is six acting turns, not five

The maintainer's ask, read literally, implies the attacker also arranges the defender's supporters,
which the defender then adjusts: "attacker places all → confirm → defender rearranges his own
supporters → confirm → …". The engine disagrees. `BattleDecider.java:729`'s `decideAssignSupport`
checks `!entity.id().owner().equals(assign.player())` and refuses — **a player may only assign units
he owns.** There is no propose/adjust mechanic anywhere in the battle code, and no `Rejection` type
suggesting one was ever planned. So the attacker never touches the defender's supporters; the
defender assigns his own from nothing, and the attacker confirms **twice** — once to close
`ESTABLISH_SKIRMISHES` (`ConfirmArrangement`), once to close his own half of `ASSIGN_SUPPORT`
(`ConfirmSupport`) — rather than once. The corrected six-turn sequence, with engine citations, is in
[`ui-design/15-combat-viewport.md`](../../design/ui-design/15-combat-viewport.md) §15.3.

### 1.4 `BattleFrame.awaiting` is stale during two of the six steps — by the engine's own design

There is no `awaitingSide(frame)` or `nextAwaiting()` anywhere in the engine (grepped, zero hits).
`awaiting` is a stored `Optional<BattleSide>` written by exactly one event,
`Event.BattleSideAwaited`. `applyBattleStepAdvanced` (`BattleApplier.java:53-59`) advances `step` but
never clears `awaiting`, and that event is never emitted entering `ESTABLISH_SKIRMISHES` or
`RESOLVE_SKIRMISHES` (the complete emission list is `BattleDecider.java:110, 398, 711, 796, 805,
1154` — none on those two paths). So `awaiting` reads whatever the *previous* awaited step left
behind throughout both steps — the wrong player, in general. The engine gets away with it because
those two steps' own commands compare `frame.attacker()` directly rather than reading `awaiting`.

`actingBattleSide(s)` (`state/combatModel.ts`) handles this by never reading `s.awaiting` for those
two steps — it hard-codes `'ATTACKER'` for both instead. `EXAMPLE_BATTLE` deliberately ships the
stale value (`step: 'ESTABLISH_SKIRMISHES'`, `awaiting: 'DEFENDER'`) as a **live negative control**:
`exampleBattle.test.ts` asserts `actingBattleSide(EXAMPLE_BATTLE) === 'ATTACKER'` and
`actingSide === 'opponent'` despite that stale value, and the button-area acceptance criteria
independently re-assert the same thing at the UI level.

### 1.5 The `.obj` unit models disagree on forward axis — `wraith` and `sciencevessel` face backwards

A raw-geometry measurement (parsed `v x y z` lines directly from 12 fixture-relevant `.obj` files,
no renderer) found the models do **not** universally agree on a forward axis. Most
humanoid/ground units (`marine`, confirmed by an ASCII density raster; also `goliath`, `vulture`,
`medic`, `valkyrie`, `dragoon`-weakly) skew `+Z`. `wraith` and `sciencevessel` — both vessel-shaped
hulls rather than held-weapon silhouettes — skew `−Z`, the opposite way. `firebat`/`ghost` measured
near-zero (inconclusive); `zealot`'s X-asymmetry was comparable to its Z-asymmetry, likely a
non-symmetric idle/lunge pose, so its reading isn't trustworthy either.

**Decision, stated honestly rather than hidden**: ship one uniform per-side rotation
(`CombatUnitSlots.tsx`'s `COMBAT_UNIT_FACING = -Math.PI / 2`), tuned to the majority (`+Z`-forward)
reading. Cost: `wraith` and `sciencevessel` — and, unverified, any other vessel-shaped hull sharing
their silhouette — face **away** from the opponent instead of toward them once placed.
`firebat`/`ghost`/`zealot` are simply unverified, not confirmed correct. A per-model facing-offset
table (`scene/map/tokens/unitModelFor.ts`) is named as its own follow-up milestone, explicitly out
of scope for this iteration and explicitly not to be smuggled into the milestone that shipped the
uniform rotation. Note also a sign flip from the plan's own worked example: that example assumed
`−Z` forward and derived `+π/2`; the measured majority is `+Z`, so the correct, shipped sign is
`−π/2` — the opposite of the plan's own worked derivation.

### 1.6 `CardMarker`'s rotation mirrors, not spins — an outer group is required for in-plane rotation

`CardMarker`'s own inner group uses `rotation={[-Math.PI/2, rotationY, 0]}` — THREE's default XYZ
Euler order. At `rotationY = 180°` this **mirrors the card face left-right** rather than spinning it
in the ground plane, verified by building the real nested-`Object3D` transform in `three` and reading
where the plane's local +Y ("top of texture") lands in world space after `updateMatrixWorld`.
`CardMarker`'s own `rotationY` prop is therefore unusable for the in-plane spin needed to make the
two players' cards lie in opposite orientations.

**Fix**: `CardMarker` itself is untouched (it's shared with `hud/build/buildModels.tsx` — not this
milestone's file to change). An **outer** `<group position rotation={[0, θ, 0]}>` wraps a
`<CardMarker>` that receives *neither* `position` nor `rotationY` — the flatten happens first,
inside `CardMarker`'s own group; the in-plane spin is applied afterward, from outside, in world
space. `θ = cardSpin(side)`, and its concrete values were themselves corrected once: an earlier
draft claimed `−π/2` for the opponent and `+π/2` for the viewer — backwards, and self-contradicting
its own stated formula. Verified the same way (building the real transform and reading where the
card's "top edge" lands): `cardSpin('viewer') = −π/2`, `cardSpin('opponent') = +π/2`, exactly
`-sideSign(side) * Math.PI / 2`.

### 1.7 `hands.opponent` exists only for the hot seat, and is slated for deletion in part two

Part one's `hands` shape gave the opponent no card identities at all — only `opponentCount`. That
stranded turn 4 of the six-turn flow whenever the fixture's opponent happens to be the attacker
(`COMBAT_STEP6_FIRST_PLACER` defaults to `'ATTACKER'`, and `EXAMPLE_BATTLE`'s opponent *is* the
attacker): under the hot seat, turn 4 is the opponent's own turn, and there was nothing to drag.

**Fix**: `hands.opponent?: CardId[]`, new, `COMBAT_HOTSEAT`-only, populated by `EXAMPLE_BATTLE` with
real `CardId`s. Consumed **only** by `CombatHands.tsx`'s drag-payload construction — never to decide
what renders; the opponent cluster still renders exactly `hands.opponentCount` `<CardBack>`s
unconditionally (a regression test pins this — the honesty rule that a hidden hand never leaks its
contents through rendering, even though the *store* now technically knows them). Explicitly marked
`PART-TWO DELETE`: once a real second client sits behind the opponent seat and `COMBAT_HOTSEAT`
flips to `false`, there is no wire source for this field and no reason to invent one.

### 1.8 `CommandsArea` could not be reused for the confirm bar — a sibling was built instead

The obvious move for part two's confirm/status bar was reusing the already-shipped
`live/hud/CommandsArea.tsx`. Four independent reasons it doesn't work:

1. `CommandsArea`'s parent, `LiveHud.tsx:33`, gates the whole overlay on `useIsLiveMode()` — the
   combat viewport is client-local with no seat connected.
2. `CommandsArea.tsx` imports `labelCommand`/`recoverableCardChoices`/`withCards` directly from
   `sc-console/core`, which `src/live/importBoundary.test.ts` forbids to anything under `hud/**`.
3. `src/live/commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` already excludes all 25 `BattleFrame`
   command types outright, with the stated reason `'BattleFrame — combat UI planned separately'`.
4. `CommandsArea.css` is `position: fixed; bottom: var(--hud-safe-bottom); z-index: 60` — the wrong
   layer and anchor for the combat modal's own chrome.

**Shipped**: `CombatCommands.tsx`, a deliberate sibling, with a header section spelling out all four
reasons so a future reader doesn't propose the same reuse again. `CombatCommands.css` deliberately
*duplicates* `.live-commands`'s panel/row/hover visual conventions — with no shared import — "so the
two read as the same UI element."

### 1.9 README's D3 and D4 were amended for the hot seat and phase gating

Both amendments are stated in full in the plan's own README (`docs/agents/tasks/iteration8/README.md`
§"Cross-cutting decisions," D3 and D4) and are load-bearing enough to restate here:

- **D3** ("right is always the viewer") survives unchanged and is strengthened —
  `CombatState.viewer` is now explicitly immutable for the life of a battle, so nothing can flip the
  screen's handedness between two Confirm presses. What changed is D3's *corollary*: "only the right
  staging area is controllable" becomes **"only the acting side is controllable"** — required because
  the attacker, who may sit on either side depending on the fixture, acts in 4 of the 6 turns and
  arranges *both* sides' front lines in turn 1. The hot seat (§15.3 of the as-built doc) is what makes
  one local user able to drive both sides under this amended rule, with `COMBAT_HOTSEAT` as the one
  boolean seam to a real second client.
- **D4** ("nothing enforces a rule") splits into two honest halves rather than being simply
  retracted. **Still true and non-negotiable**: no client-side rulebook decides whether a *particular*
  drop is legal — a third supporter, a reinforcement card with no standard card under it, any
  attacker-unit-to-any-defender-unit pairing all still work, unchecked. **Newly true**: the *phase*
  now decides which *gesture is offered* at all — during `PLACE_COMBAT_CARDS` there are no unit
  drags, because that step isn't about units. The test that separates the two: offering a gesture the
  server would reject is a client rulebook; not offering a gesture nobody is being asked for is a UI.
  And the "one derived quantity" (`skirmishCount`) becomes **four**: `actingBattleSide` plus the three
  completeness predicates (`arrangementComplete`, `supportAssignmentComplete`,
  `cardPlacementComplete`), each required to carry its own `rulesEngine` file+line citation beside
  it — "a port without a citation is a rulebook."

---

## 2. Full catalogue of `CORRECTION` blocks, by document

Every remaining correction not already covered in §1, in doc order. Each is a real, in-place
amendment the plan docs already carry; this is an index into them, not a duplicate of the reasoning.

**Doc 01** (`01-combat-model-inventory.md`) — §4's `grep -rn assist src/` claim was stale by the time
Wave 0 landed (two hits exist, both wire-shaped fixture literals typed against `sc-console/core`, not
this repo's own projection); the narrower, substantive check (`grep -n assist src/engine/types.ts
src/live/projection/projectCatalog.ts`) still returns nothing, so the conclusion (`UnitDef.assist`
not mapped into this repo's own catalog) stands. Two smaller wire-shape drifts noted alongside the
`faceUp` correction (§1.1): `BattleFrame` also carries `pendingAdaptiveDraw: AdaptiveStrategyDraw |
null`, not listed in doc 01 §2's trimmed field list; and the field this plan calls `planetId` is
spelled `planet` on the real `BattleFrame` (doc 06 §1 renames it deliberately in the client-local
store).

**Doc 02** (`02-viewport-shell-and-layout.md`) — §2.2: `color` is not a literal `CombatUnit` field;
resolving a unit's color needs a second lookup (`owner` → `gameStore.players` → `colorIndex` →
`playerColor`), degrading to `raceColor(unit.race)` when the owner can't be resolved, not throwing.
§2.2 (follow-up): the fixture's opponent player id changed from `'tassadar'` (unseeded in mock
`players`, so the degrade path fired live, showing a raw id as the header name) to `'aldaris'`, a
real seeded `PlayerSummary` — the degrade path itself is unchanged and still correct. §5 (live smoke):
the console panel needed a fourth z-index tier (§15.1 of the as-built doc has the full account). §6:
the token budget was undercounted at 6; the shipped budget is 7 (`--combat-hands-h` was omitted from
an earlier list).

**Doc 03** (`03-combat-scene-3d.md`) — §2.3, §3.1, §3.4, §5.2, §6.1: the geometry/camera corrections,
fully covered in §1.2 above (five constants, two correction passes) plus: `MIN_HALF_EXTENT` is
**derived** (`cardColumnX(0) + CARD_PITCH + CARD_W/2 ≈ 2.76`), not chosen, so an empty battle's
ground doesn't visibly shrink relative to the smallest non-empty one, and a fourth degenerate case —
battle-wide supporter maxima are computed over *rendered* rows only, so a `MAX_RENDERED_ROWS`-dropped
row can't push visible card columns outward for nothing; `CombatBackdrop`'s signature needed a
`table: CombatSlotTable` parameter beyond `textureUrl` alone, since sizing the ground/wall from
`halfExtentX` and `rowZ(0)` needs the slot table, not just a texture URL (the `textureUrl` prop
itself remains the one seam for README D5's future per-planet backdrop image; `null` is still the
only value ever passed); part two's item 5 (full-bleed background) changed the ground/wall sizing
formula from `2 * (halfExtentX + margin)` — a narrow strip with visible sky for small battles — to
`max(halfExtentX + margin, visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX) +
COMBAT_PAN_MARGIN)`, with a new `BACKDROP_MAX_ASPECT = 3.0`; `combatPan.ts` needed three more exports
than originally sketched (`setCombatPanLimit`, `getCombatPanLimit`, `PAN_KEY_STEP`,
`panXAfterKey`, `panXAfterDrag`) because the pan clamp has to live *in* that module for the "no
caller can push past the battlefield" contract to hold.

**Doc 05** (`05-cards-modules-and-hands.md`) — §3: cross-references the `faceUp` correction (§1.1
above); no independent content.

**Doc 06** (`06-fixture-store-and-debug-entry.md`) — §1.1: the store's action is `openCombat`, not
`open` (a flat zustand store can't hold both an `open: boolean` field and an `open` action under one
key). §2: `CombatSide`/`CombatBattleSide` live in `combatTypes.ts`, not `combatModel.ts` — doc 08 §2's
Wave-0 rule is that every shared type lands in exactly one file so no two milestones append to the
same declaration block; this creates a legal type-only `state/** → hud/**` import edge (erased at
build time). §3.1: the original fixture table described something arithmetically impossible — a
side can't simultaneously be the one with 2 leftover units *and* the one whose row-1 supporter is
pre-placed, because the side whose eligible count equals `skirmishCount` (always the smaller side)
is left with zero leftovers by construction; the fixture keeps the leftovers on the viewer's side
instead. §4: reseed-vs-preserve tension, resolved by the `TopBar.tsx` ref described in §15.6 of the
as-built doc.

**Doc 07** (`07-milestones-testing-acceptance.md`) — §7 (the live-verification script): two
corrections mirroring doc 06's fixture corrections above — the "opponent's pre-placed supporter" step
is impossible as originally written (moved to the viewer's row 1); the reopen-vs-reseed distinction
needed its own clarifying steps.

**Doc 08** (`08-execution-guide.md`) — §5.2: the outcome record for hazard H5 (the geometry-constants
correction, §1.2 above) — five numbers wrong, found only by negative controls, confirmed by mutation
testing.

**Doc 10** (`10-milestones-wave-2.md`) — §2.1: "a bare `<UnitModel>` with no wrapping group" was
stale — item 2 (facing) requires *every* placed unit, draggable or not, inside a `<group position
rotation>` wrapper, since `UnitModel` takes neither prop directly (a non-draggable unit's wrapper
just carries no `onPointerDown`, not a disabled one); and the unit drag payload's `from` has no
`'frontline'` variant even though item 2 requires front-line units to be draggable —
`CombatUnitSlots.tsx` reuses `{kind: 'staging'}` for a front-line-origin drag, which is not literally
true but safe under the current miss-handling rules, and is flagged as a known gap for the milestone
that eventually rewires `combatDrop.ts`'s hit-handling fully. §2.2, §2.3: the forward-axis and
`cardSpin` corrections, §1.5/§1.6 above. §2.10: the `hands.opponent` correction, §1.7 above. §3.1: a
quoted "copy this selector shape" instruction in an earlier draft didn't type-check once
`CombatDragPayload` became a discriminated union — the real code narrows on `payload?.kind ===
'combatUnit'` before reading `unitId`, not `payload?.unitId ?? null` directly.

---

## 3. Test-audit gaps and their fold-in

`test-audit.md` (part one's closing audit) found **27 ASSERTED, 1 WEAK, 1 MISSING** across ~29
acceptance items — called, in the audit itself, "the strongest-covered iteration I've seen audited by
this method." Both gaps were assigned into wave 2 rather than fixed ad hoc:

- **MISSING → fixed.** `CombatStagingArea.tsx` never filtered the in-flight dragged unit out of its
  own render list, despite `CombatDragContext.tsx`'s own code comment promising exactly that filter.
  `CombatUnitSlots.tsx` (the 3D-scene renderer) implemented and tested the equivalent filter
  correctly; the DOM staging panel never imported `combatDragStore` at all, so a unit rendered twice
  during its own drag. No test caught it because `CombatStagingArea.test.tsx` never mounted with
  `dragging: true`. Fixed in the same milestone that added item 1's phase-gated staging eligibility,
  reusing `CombatUnitSlots.tsx`'s own selector pattern as the template.
- **WEAK → addressed, not fully closed.** The `pointer-events` pass-through chain (`.hud-combat__
  chrome` none → `.hud-combat__band` auto → `.hud-combat__band--battlefield` none) is asserted only
  by dispatching `PointerEvent`s directly on DOM nodes in tests, never by reading the actual CSS
  declarations (jsdom has no CSS engine; `vite.config.ts` sets `test.css: false`). Folded into the
  wave-2 skeleton commit (the milestone already touching that CSS file for item 7's background
  removal), but as of this writing **still WEAK, not closed** — no CSS-text regex test equivalent to
  the z-index-tier pin exists yet. Flagged again in the as-built doc's §15.1 as the next thing to add
  if this file is touched further.

---

## 4. What did not change

Worth stating plainly, since a deviations list can otherwise read as "everything moved": README's D1
(the store is wire-shaped, not screen-shaped — a later hookup is a projection swap, not a render-tree
rewrite), D2 (the viewport owns its own registries, joins neither `live/cameraRegistry.ts` nor
`uiStore.dropTargets`), D5 (the background is a placeholder and says so — the `[PLACEHOLDER]` badge
convention), and D6 (mock mode only, byte-identical live path when idle) all shipped exactly as
planned, with no correction recorded against any of them in either wave.
