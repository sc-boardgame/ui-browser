# Test audit — Iteration 8, combat-flow wave (wave 2)

Doc 08 §8's closing pass, part two. Read-only against `src/**`; this file is the one output. Covers
every acceptance line in `docs/agents/tasks/iteration8/10-milestones-wave-2.md`: W2.0, F.1–F.5,
G.1–G.5, J.1, K.1–K.3, X.1. Part one's audit (`test-audit.md`, 27 ASSERTED / 1 WEAK / 1 MISSING) is
not re-litigated here except where wave 2 explicitly re-touches its findings (X.1, W2.0's
pointer-events block).

---

## 1. Measured baseline

```
npx vitest run   → Test Files  205 passed (205)
                    Tests      4175 passed (4175)

npm run build     → prebuild (ui-console) + tsc -b && vite build — exit 0
npm run lint      → oxlint — no output (clean)

git diff ce0ebb4..HEAD -- src/hud/combat/combatSceneLayout.ts  → empty (0 lines)
git diff ce0ebb4..HEAD -- src/hud/combat/combatLayout.ts       → empty (0 lines)
```

`ce0ebb4` is the wave-2 planning commit (the last commit before W2.0 landed), so this is the correct
baseline for H7's "frozen this wave" claim — not `d425d23` (part-one's baseline, against which both
files would show as wholesale new). **H7 holds**: neither frozen file was touched by any wave-2
milestone. Part one's baseline was 198 files / 3881 tests; wave 1 alone landed 202/4011; the full
wave (W2.0 through the six-turn-flow commit) landed **205 files / 4175 tests** — +7 files, +294 tests
over part one's own baseline.

Four commits carry the wave: `8b1a19b` (W2.0 skeleton), `b14dee6` (Wave 1: F.1, G.3, G.4, G.5),
`8978994` (Wave 2: G.1, G.2), `32df589` (Waves 3–5: F.2–F.5, J.1, K.1–K.3, X.1, closing). Each
commit message's own claims (negative-control counts, mutation passes) were independently checked
against the actual test code below, not trusted at face value.

---

## 2. Headline verdict

Of **87 distinct acceptance-line checks** evaluated (milestone acceptance bullets, split into their
independently-checkable clauses where the doc or the brief calls for that — e.g. F.1's negative
control and J.1's D4 line each got their own row):

- **ASSERTED: 84**
- **WEAK: 2** — F.2's "`selectStaging` H3 holds after every new action" (title over-claims what the
  body exercises); G.1's shipped `COMBAT_UNIT_FACING` sign (a self-referential assertion that cannot
  catch a sign flip)
- **MISSING: 1** — F.2's `EMPTY_COMBAT_STATE.step === 'ESTABLISH_SKIRMISHES'`

This wave is, again, strongly covered. The two most safety-critical claims in the whole wave — H8's
card-mirroring guard (G.2) and the D4 disabled-vs-permitted distinction (J.1) — are both genuinely,
rigorously proven, each checked from two independent angles. The negative controls named in the
brief (F.1's 2-of-6, F.4's 15-of-16) are real: independently-written wrong functions, not the real
one with a token changed, with every agreement individually characterized. The two mutation claims
I could evaluate without re-running them (F.4, K.3) would in fact be caught by the cited tests; F.4
also has one narrow mutation shape (a default-branch special case for an untested step) that would
slip through, noted below. K.2's honesty rule is genuinely adversarial — it renders the opponent's
hand mid-way through the opponent's *own* draggable turn and asserts no real art or `<Card>` markup
leaks into the DOM, not just the easy non-acting case. Structural reuse claims (X.1's `StagingTile`,
K.3's `cardSpin` import-and-`sideSign`-absence check, G.5's `CardEnlargedOverlay`) all independently
verified to originate in the shared component, not a class-name coincidence.

The one MISSING item is low-severity (a cold-start default, easy to have covered incidentally by an
integration test but isn't). The two WEAK items are real gaps worth closing, detailed in §4.

---

## 3. Acceptance-line tables

### W2.0 — skeleton + pointer-events CSS-text test

| Line | Verdict | Test | Note |
|---|---|---|---|
| `.hud-combat__chrome{none}` / `.hud-combat__band{auto}` / `.hud-combat__band--battlefield{none}` pinned | ASSERTED | `CombatViewport.test.tsx:353-363` | regex against shipped CSS text, matches `CombatViewport.css:100/106/130` |
| Item 7's new `--modules`/`--hands` bands: no `background`, `pointer-events: none` | ASSERTED | `CombatViewport.test.tsx:365-372` | matches `CombatViewport.css:147/157` |
| `.hud-combat-modules`/`.hud-combat-hands` content re-enables `pointer-events: auto` | ASSERTED | `CombatViewport.test.tsx:374-377` | reads `CombatModulesStrip.css`/`CombatHands.css` directly |
| H7: `combatSceneLayout.ts` + `combatLayout.ts` untouched this wave | ASSERTED | `git diff ce0ebb4..HEAD` (§1) | both empty |

Part one's WEAK finding (pointer-events pass-through never verified) is now closed — this was the
part-one audit's own recommended template (the z-index block) applied verbatim.

### F.1 — the phase model (`state/combatModel.ts`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| `actingBattleSide` ignores stale `awaiting` at `ESTABLISH_SKIRMISHES`/`RESOLVE_SKIRMISHES` | ASSERTED | `combatModel.test.ts:386-412` | both steps, both stale values of `awaiting` |
| Negative control: naive `awaiting`-reader disagrees on exactly 2/6, agreements characterized | ASSERTED | `combatModel.test.ts:414-458` | `disagreements` and `agreements` both asserted as exact arrays, not just counts; agreements independently confirmed to be exactly the ASSIGN_SUPPORT/PLACE_COMBAT_CARDS rows |
| `canAct` — `COMBAT_HOTSEAT` true/false, both directions | ASSERTED | `combatModel.test.ts:503-541` | `vi.doMock` flips the real module-scope constant; both the affected and unaffected case tested |
| `arrangementComplete` flips exactly at the boundary | ASSERTED | `combatModel.test.ts:545-573` | one-null-left / last-null-filled / zero-row-vacuous-true / attacker-null-alone |
| `supportAssignmentComplete` — that side's staging empty, both handedness | ASSERTED | `combatModel.test.ts:575-589` | |
| `cardPlacementComplete` ignores `reinforcement` entirely | ASSERTED | `combatModel.test.ts:591-630` | reinforcement-only-no-standard case explicit |
| `skirmishCount`'s 5-row table unmodified | ASSERTED | `combatModel.test.ts:195-220` | same describe block, untouched |
| Every wave-2 function total on zero-row + spectator | ASSERTED | `combatModel.test.ts:782-813` | all 8 functions probed in both degenerate states |

`canDragUnit`/`canDropUnitOn`'s gate-table matrix (not a numbered acceptance bullet, but the
function the rest of the wave depends on) is independently exercised per-step, per-side, including
degenerate dangling-id and unowned-unit cases (`combatModel.test.ts:633-780`) — all ASSERTED.

### F.2 — the store's phase actions (`state/combatStore.ts`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| `pairSkirmish` into a filled slot replaces + displaces, one update | ASSERTED | `combatStore.test.ts:412-426` | `toHaveBeenCalledTimes(1)` + displaced unit lands in its own owner's staging |
| `pairSkirmish` same row/side is a no-op (`toBe`) | ASSERTED | `combatStore.test.ts:428-440` | |
| `confirmPhase()` from each of 5 confirmable positions lands on the right row; RESOLVE is a no-op | ASSERTED | `combatStore.test.ts:628-708, 739-759` | drives all 5 real transitions sequentially |
| The step-6 closing transition leaves `awaiting` untouched (not tidied to null) | ASSERTED | `combatStore.test.ts:687-693` | direct `expect(state.awaiting).toBe('DEFENDER')` |
| `confirmPhase()` never moves backwards | ASSERTED | `combatStore.test.ts:710-737` | 6-call loop, step index monotonic |
| `resolveSkirmish(row)` appends/idempotent/`faceUp` on both placements of that row only | ASSERTED | `combatStore.test.ts:584-608` | other rows explicitly checked to stay `false` |
| `selectStaging` H3 identity holds after every new action | **WEAK** | `combatStore.test.ts:761-781` | title claims `pairSkirmish`/`placeCombatCard`/`confirmPhase`/`resolveSkirmish`; body only calls `pairSkirmish` (×2) and `confirmPhase` |
| `EMPTY_COMBAT_STATE.step === 'ESTABLISH_SKIRMISHES'` | **MISSING** | — | never asserted; every other test builds its own explicit state |

### F.3 — the fixture (`hud/combat/fixtures/exampleBattle.ts`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| `skirmishes.length === skirmishCount(...)`, derived not literal | ASSERTED | `exampleBattle.test.ts:170-176` | |
| Every unit exactly once in staging, zero in any skirmish | ASSERTED | `exampleBattle.test.ts:178-201` | |
| No card id in skirmishes; viewer hand non-empty | ASSERTED | `exampleBattle.test.ts:216-224` | |
| **CORRECTED claim**: `combatPanLimit===0` both fixtures at rest; `arrangedForWidthTest()` roster crosses the LIVE threshold for WIDE, stays under for narrow | ASSERTED | `exampleBattle.test.ts:263-265, 347-369` | compared against live `findPanCrossover()`, never hardcoded |
| `viewer===defender`, `actingSide===opponent` | ASSERTED | `exampleBattle.test.ts:240-248, 318-322` | |
| Stale `awaiting:'DEFENDER'` + fixture-level negative control | ASSERTED | `exampleBattle.test.ts:313-327` | `expect(EXAMPLE_BATTLE.awaiting).not.toBe(actingBattleSide(EXAMPLE_BATTLE))` — genuinely fails if `actingBattleSide` degenerated to reading `awaiting` |
| `modules` narrowed to AIR_SUPPORT both sides | ASSERTED | `exampleBattle.test.ts:304-311` | direct on `EXAMPLE_BATTLE`; WIDE inherits the same object via spread, not independently re-asserted (harmless — structural, not a gap) |

### F.4 — release rules per phase (`hud/combat/combatDrop.ts`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| Every gate-table row, hit + miss, named cases | ASSERTED | `combatDrop.test.ts:174-297` | all 3 rows + catch-all, both sides |
| Negative control: phase-blind rule disagrees on 15/16, single agreement characterized | ASSERTED | `combatDrop.test.ts:322-385` | independently hand-written wrong function (not the real one with a token swapped); see §5 |
| `combatUnit` release during `PLACE_COMBAT_CARDS` is a miss everywhere | ASSERTED | `combatDrop.test.ts:502-521` | main claim (candidates always `[]`) is solid; see §4 for a narrow sub-case caveat |
| Occupied front-line slot excluded; candidate again once unpaired | ASSERTED | `combatDrop.test.ts:195-211` | direct before/after |
| `rowCount===0` / unknown unit id: miss, no throw | ASSERTED | `combatDrop.test.ts:213-217, 300-311, 426-438, 538-545` | both functions, both degeneracies |

### F.5 — the resolve gesture (`hud/combat/CombatSkirmishClickTargets.tsx`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| Renders nothing outside `RESOLVE_SKIRMISHES` | ASSERTED | `CombatSkirmishClickTargets.test.tsx:145-162` | 8-step `OTHER_STEPS` sweep, superset of "steps 4/5/6" |
| Position/footprint from real `combatSlots()`, never literal | ASSERTED | `:182-224` | independently recomputed; supporter-count variation exercised |
| Resolved row has no target; remaining rows still do | ASSERTED | `:265-273` | direct before(3)/after(2) mesh count |
| Clicking every row: `resolvedRows.length===rowCount`, `step` unchanged | ASSERTED | `:317-331` | |
| `COMBAT_HOTSEAT=false` + defender viewer → no target | ASSERTED | `:362-401, 403-436` | genuine module-level flip (`vi.doMock` on the resolved module path); companion test proves it's load-bearing (flips `viewer` too and asserts 1 mesh instead of 0) |

### G.1 — unit slots (`hud/combat/CombatUnitSlots.tsx`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| Null front line: empty slot + other side + supporters render, no throw | ASSERTED | `CombatUnitSlots.test.tsx:416-442` | minor: no single fixture combines a null front-line row with a *present* supporter in the same row, so that specific joint case is inferred rather than directly proven |
| Rotation *relationship*: `sideSign*COMBAT_UNIT_FACING`, sides differ by exactly π | ASSERTED | `:312-348` | all 6 units per side (front + support) |
| Rotation's **shipped literal sign** (`-Math.PI/2`, per the doc's measured correction) | **WEAK** | `:312-348` | see §4 — self-referential, imports the constant under test and compares the formula against itself |
| Position from `combatSlots()`; `UnitModel` receives no `position` prop | ASSERTED | `:260-282, 350-357` | `capturedModels[i].position === undefined` checked directly |
| Pointer-down attached exactly per `canDragUnit`, at each of the 4 steps | ASSERTED | `:484-538` | genuine `it.each`, 5 cases covering all 4 `CombatBattleStep` values (`ASSIGN_SUPPORT` both `awaiting`) |
| H4: `UnitModel`+`unitModelFor`+`ownerColor`, structurally distinct URLs for two races | ASSERTED | `:284-293` | |
| Item 10: name from a live `unitDisplayName(...)` call, never a literal/raw id | ASSERTED | `:591-617` | explicitly checks `name !== 'marine'` |
| Item 10: opponent + non-draggable units still get a name | ASSERTED | `:619-640` | relies on a separate test having established zero drag sources in that phase — cross-test-coupled but valid |
| Item 10: `UnitModel.tsx` unmodified | ASSERTED | `git diff d425d23..HEAD` | 0 lines |
| Item 10: grep guard, no `Html`/`Text`/second hover store | ASSERTED | `:643-651` | regexes against the real source text |

### G.2 — card slots: rotation, lift, preview trigger (`hud/combat/CombatCardSlots.tsx`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| Wrapper `rotation` pinned to the **corrected** `cardSpin` values; `rotation[0]===0` (H8 guard) | ASSERTED | `CombatCardSlots.test.tsx:296-347` | see §5 — this is the strongest single assertion in the wave |
| `CardMarker` receives no `position`/`rotationY` from this file | ASSERTED | source read + `:340-346` | inner group's `position` attribute genuinely `null` in the rendered DOM |
| Filled card `y > 0`, `y === CARD_PLANE_LIFT`; outline/card same size | ASSERTED | `:357-382, 602-673` | |
| Hover face-up sets `hovered`; hover a back sets nothing | ASSERTED | `:405-440` | real `pointerover`/`pointerout` DOM events |
| Click both sides independently locks both | ASSERTED | `:442-466` | |
| C.2's face-table / honesty-rule tests unchanged | ASSERTED | `:469-592` | present, unmodified in substance |

### G.3 — full-bleed backdrop (`hud/combat/CombatBackdrop.tsx`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| Ground/wall width independent of `rowCount`/`halfExtentX` | ASSERTED | `CombatBackdrop.test.tsx:154-176` | `it.each` 0..MAX_RENDERED_ROWS + a hand-built wide table; today's (pre-G.3) scaling-with-`halfExtentX` behaviour would fail this |
| Ground width exceeds the live 21:9-at-max-distance floor | ASSERTED | `:199-202` | computed live via `visibleHalfWidth` |
| B.4 tests (no texture load; wall base) unmodified | ASSERTED | `:89-131` | |
| Pathological `halfExtentX` still widens ground; both `Math.max` branches exercised | ASSERTED | `:178-197` | |

### G.4 — air support only (`hud/combat/CombatModulesStrip.tsx`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| All-3-types side → exactly 1 `<img>`, `src` re-derived via resolver chain | ASSERTED | `CombatModulesStrip.test.tsx:234-264` | never a literal path |
| SUPPLY+R&D-only side → label, zero `<img>`s; band 4 keeps height | ASSERTED | `:266-289` (icons) + `CombatViewport.test.tsx:402,413` (band height, separate file) | |
| `MODULE_TYPES.length===3` | ASSERTED | `:224-231` | |
| `hud/build/**` unmodified; `moduleMarkerIcons.ts` diff empty | ASSERTED | `git diff d425d23..HEAD` | empty |

### G.5 — the card-preview surface

| Line | Verdict | Test | Note |
|---|---|---|---|
| Both sides non-null simultaneously, independently settable | ASSERTED | `combatCardPreviewStore.test.ts:61-67, 123-129` | |
| `toggleLocked` clear/replace; other side `toBe`-identical across both | ASSERTED | `:131-152` | reference captured before, compared after — genuine |
| `locked` wins over `hovered`; unlock falls back to `hovered`, not `null` | ASSERTED | `:30-50` | the specific fallback-not-null case is directly tested |
| `setHovered` same-value → `toBe` same state, zero subscriber calls | ASSERTED | `:78-98` | |
| Layout total at 320×240 / 3840×2160 / 0×0; left<right; no band overlap | ASSERTED | `combatCardPreviewLayout.test.ts` (VIEWPORTS incl. both endpoints; `:33-43, 56-62, 95-104`) | band-overlap check derived live via `combatPreviewBandBottomPx` |
| H4: renders through `CardEnlargedOverlay`→`cardFace`/`CardPlaceholderFace` | ASSERTED | `CombatCardPreview.test.tsx:105-113` | no-art case: no `<img>`, placeholder text shown |
| `rect?` defaults to `undefined`; `Card.tsx`/`StagingModal.tsx` tests unmodified | ASSERTED | `git diff d425d23..HEAD -- CardEnlargedOverlay.tsx` (purely additive) + `Card.test.tsx`/`StagingModal.technologyHover.test.tsx` diffs both empty | |

### J.1 — the combat button area (`hud/combat/CombatCommands.tsx`)

| Line | Verdict | Test | Note |
|---|---|---|---|
| Correct actor + label at each of the 6 acting turns | ASSERTED | `CombatCommands.test.tsx:170-251` | genuine `it.each` over a 6-row `TURNS` table |
| `ESTABLISH_SKIRMISHES` + stale `awaiting:'DEFENDER'` names ATTACKER | ASSERTED | `TURNS[0]`, `:239` | |
| Clicking Confirm through all 5 confirmable turns lands in `RESOLVE_SKIRMISHES`, real component + real store | ASSERTED | `:416-456` | |
| Zero flex height: CSS-text + band-3-unchanged DOM check | ASSERTED | `:469-476, 485-498` | |
| H4: no `sc-console/core`, no `live/**` import | ASSERTED | `:507-517` | |
| **D4 line**: disabled-in-UI AND permitted-if-called-directly, both halves | ASSERTED | `:375-389` (UI half) + `:391-399` (store half, same file) + `combatStore.test.ts:739-758` (store half, independently, in a *different* file) | see §5 — the strongest-proven distinction in the wave |

### K.1 — the drag controller learns a second payload kind

| Line | Verdict | Test | Note |
|---|---|---|---|
| Listeners torn down on every exit path incl. `pointercancel`/unmount | ASSERTED | `CombatDragContext.test.tsx:249-308` | unmodified from D.1 |
| `setHoveredSlotId` still no-ops (`toBe`) | ASSERTED | `combatDragStore.test.ts:43-56` | |
| Card drag and unit drag never both run | ASSERTED | `CombatDragContext.test.tsx:310-329` | re-entrant `startDrag` tears down the stale kind first |

### K.2 — hand cards become drag sources

| Line | Verdict | Test | Note |
|---|---|---|---|
| Viewer handler only in step 6 + `canAct('viewer')` | ASSERTED | `CombatHands.test.tsx:297-344` | positive + negative case |
| Opponent handler only in step 6 + `canAct(state,'opponent')` | ASSERTED | `:360-437` | positive (own turn) + 2 negative cases |
| Honesty rule: opponent still renders backs, even mid-way through the opponent's own draggable turn | ASSERTED | `:440-461` | see §5 — genuinely adversarial |

### K.3 — ghost and highlights for both kinds

| Line | Verdict | Test | Note |
|---|---|---|---|
| Outlines on pickup, not hover | ASSERTED | `CombatSlotHighlights.test.tsx:196-221` | |
| Candidate set for a card payload = acting side's card slots | ASSERTED | `:240-273` | unit payload draws 0 in the same step, checked |
| Ghost: card face for card payload, unit model for unit payload | ASSERTED | `CombatDragGhost.test.tsx:260-281` | `capturedModels.length===0` for a card payload |
| `transparent`+`alphaTest` trap not reintroduced | ASSERTED | `CombatSlotHighlights.test.tsx:345-360` | source-text scan |
| `cardSpin` reused, not re-derived (structural) | ASSERTED | `CombatDragGhost.test.tsx:298-306` | see §5 |

### X.1 — the staging panel, corrected and phase-aware

| Line | Verdict | Test | Note |
|---|---|---|---|
| Dragging unit's own tile absent, other's present; reappears when `dragging:false` | ASSERTED | `CombatStagingArea.test.tsx:347-384` | this is part one's own MISSING defect, now closed |
| Drag naming a unit in the OTHER panel removes nothing here | ASSERTED | `:386-401` | |
| Drag-source handlers = exactly `canAct`/`canDragUnit`'s allowance, 4 steps × 2 sides | ASSERTED | `:248-293` | 10-case matrix, positive and negative both asserted |
| H4: `StagingTile`/`UnitModel`/`unitModelFor`/`unitDisplayName`/`ownerColor`; `.hud-staging-tile` unmodified | ASSERTED | `:152-190` | mocks `UnitModel` at the module boundary, confirms real props reach it |

---

## 4. The three gaps, in detail

### 4.1 WEAK — `COMBAT_UNIT_FACING`'s shipped sign is never independently pinned (G.1)

The doc's own worked example assumed the models' authored forward was `-Z` and derived
`COMBAT_UNIT_FACING = +Math.PI/2`; G.1's own measurement pass (parsing every `.obj`, stripping the
base disc and flight-stand pole, reading Z-skew and cross-checking against an ASCII raster) found the
majority forward is actually `+Z`, and the doc's own CORRECTION re-derives and ships
`COMBAT_UNIT_FACING = -Math.PI / 2` — the opposite sign from the worked example. This sign is the
entire content of item 2 (units facing each other rather than away from each other), so getting it
backwards is a total visual regression for the feature.

`CombatUnitSlots.test.tsx` imports `COMBAT_UNIT_FACING` from `CombatUnitSlots.tsx` itself (the file
under test) and asserts every rendered rotation equals `sideSign(side) * COMBAT_UNIT_FACING` —
grepping the whole test file for `Math.PI` finds exactly one hit, the cross-side `toBeCloseTo(Math.PI)`
difference check; there is no `Math.PI / 2` literal anywhere. **A regression that silently flipped the
constant back to `+Math.PI / 2` (the doc's own superseded, wrong worked-example value) would pass
every assertion in this file unchanged**, because the expected value is derived from the same constant
the source renders with — the test can only ever agree with itself.

The doc's acceptance line literally asks for this shape ("asserted against the exported constant, not
a literal") to avoid a hardcoded-literal drift hazard — but taken to the letter it also makes a sign
regression untestable. Both properties matter; they need two separate assertions, not one.

**Fix**: add one line, e.g. `expect(COMBAT_UNIT_FACING).toBeCloseTo(-Math.PI / 2)`, alongside the
existing relationship checks. This is a five-minute fix and the gap is real.

### 4.2 WEAK — the `selectStaging` H3 test doesn't exercise what its title claims (F.2)

`combatStore.test.ts:761-781`'s test is titled to cover "`pairSkirmish`/`placeCombatCard`/
`confirmPhase`/`resolveSkirmish`" but its body only calls `pairSkirmish` (twice) and `confirmPhase`
before the `toBe` checks. **A referential-identity break introduced specifically inside
`placeCombatCard`, `unplaceCombatCard`, or `resolveSkirmish`** (e.g. one of those three accidentally
reassigning `state.staging` to a new object even on a call that never touches staging) would pass this
test untouched, since neither of those three actions is ever invoked in it.

**Fix**: either extend the existing test to actually call all four action kinds before the `toBe`
checks (matching its own title), or add per-action sub-cases. Low effort, since the store already
exposes all four actions and the pattern (call action, then assert `selectStaging` reference
unchanged) is established three times over in the same file.

### 4.3 MISSING — `EMPTY_COMBAT_STATE.step` is never independently checked

Nothing in `combatStore.test.ts` asserts `EMPTY_COMBAT_STATE.step === 'ESTABLISH_SKIRMISHES'`. Every
test in the file constructs its own explicit state (via `openCombat(phaseBattle())`/`makeBattle()`)
rather than reading the store's cold-start default, so a regression that left `EMPTY_COMBAT_STATE.step`
at the pre-wave-2 value (`'ASSIGN_SUPPORT'`) — i.e. forgot the wave-2 rebase this milestone's own
bullet calls out by name — would leave a freshly-opened battle skipping turn 1 (`ESTABLISH_SKIRMISHES`,
pairing front lines) entirely, and no test would catch it. Only `open === false` is checked on
`EMPTY_COMBAT_STATE` (line ~184-186).

**Fix**: `expect(EMPTY_COMBAT_STATE.step).toBe('ESTABLISH_SKIRMISHES')`, one line, or fold it into
whatever test already asserts `open === false` on the same object.

### 4.4 Minor, non-blocking notes (not downgraded, but worth a reader's attention)

- **F.4's default-branch coverage is partial.** The `default:` case in `candidateSlotsFor` is one
  code path shared by 5 steps (`PLACE_ORDER_TOKEN`, `START_OF_BATTLE_ABILITIES`, `DRAW_COMBAT_CARDS`,
  `RESOLVE_SKIRMISHES`, `RESOLVE_SPLASH_DAMAGE`, `RESOLVE_RETREATS`), but only 2 of those 6 are
  exercised (`combatDrop.test.ts:286-297`). A mutation carving a special case for one of the other 4
  would slip through. Low priority since it's a single shared branch, not per-step logic.
- **F.4's PLACE_COMBAT_CARDS-miss "forced hit" sub-case** (`:519-520`) asserts
  `.not.toBe('placeCard')` rather than an exact miss shape — the main claim (candidates are always
  `[]`, so a real drag always misses) is solidly proven elsewhere in the same block; this sub-case is
  narrower than its own label suggests but not load-bearing.
- **G.1's null-front-line test** doesn't combine a null front line with a *present* supporter in the
  same row in one fixture — the two are proven separately, not jointly, so a bug specific to that
  combination (unlikely, but possible) wouldn't be caught. Low priority.
- **F.3's `modules` AIR_SUPPORT-only claim** is directly tested only on `EXAMPLE_BATTLE`;
  `EXAMPLE_BATTLE_WIDE` inherits the same object via a spread, so it's covered structurally rather
  than by an independent assertion. Not a gap — a spread genuinely cannot silently diverge — but
  worth knowing if the WIDE fixture's construction is ever refactored away from the spread.

---

## 5. Negative-control, mutation-claim, and named spot-checks (per the brief)

**F.1's negative control** (`combatModel.test.ts:414-458`): the wrong function is `s.awaiting` for
every step, hand-written, not a copy-with-a-token-changed of the real one. Disagreements and
agreements are both asserted as **exact arrays** (not counts): disagreements are exactly the
`ESTABLISH_SKIRMISHES`/`RESOLVE_SKIRMISHES` turns (2 of 6), agreements are exactly the
`ASSIGN_SUPPORT`/`PLACE_COMBAT_CARDS` turns (4 of 6) — matching doc 09's own prediction from reading
the Java. Genuine.

**F.4's negative control** (`combatDrop.test.ts:322-385`): `candidateSlotsForIgnoringPhase` is an
independently hand-written function (hardcoded `sideSign('viewer')`, its own loop building a
`CombatSlot` literal) — not the real `candidateSlotsFor` with `step` stubbed out. The matrix
(4 steps × 2 `awaiting` × 2 units = 16 cases) asserts `disagreements === 15` and
`agreements === ['ASSIGN_SUPPORT/awaiting=ATTACKER/viewer/attacker-owned']` — a single, individually
named agreement, not a bare count. Genuine, and matches the commit message's own claim exactly.

**Mutation-claim spot-checks:**
- **F.4**: swapping the `ESTABLISH_SKIRMISHES`/`ASSIGN_SUPPORT` candidate-kind bodies would be caught
  — `ESTABLISH_SKIRMISHES` tests assert `kind:'frontline'` (`:184`), `ASSIGN_SUPPORT` tests assert
  `kind:'support'` (`:226`); a swap flips both. Removing the "already occupied" filter is caught by
  the direct before/after unpair test (`:195-211`).
- **K.3**: mutating the ghost to always render `<UnitModel>` even for a card payload is caught —
  `CombatDragGhost.test.tsx:260-265` sets a card payload and asserts `capturedModels.length===0`; the
  mutation would push that to 1.
- **K.2**: not a numeric mutation but a rendering one — the adversarial test (§below) would catch a
  regression that rendered `<Card>` for the opponent whenever `draggable` is true.

**J.1's D4 line — both halves, independently.** UI half: `CombatCommands.test.tsx:375-389`
(`describe('D4: the gate is in the UI, not the store', ...)`) captures `before = useCombatStore.
getState()`, clicks the disabled button, then asserts `expect(useCombatStore.getState()).toBe(before)`
— referential identity, so it fails if `handleConfirm` were ever invoked at all, not just if `step`
happened not to move. Store half: the SAME describe block (`:391-399`) calls
`useCombatStore.getState().confirmPhase()` **directly**, bypassing the component, against the
identical incomplete battle, and asserts it still transitions — independently corroborated in a
**different file**, `combatStore.test.ts:739-758`
(`describe('confirmPhase — permits confirming an incomplete phase (D4 as amended)', ...)`), with a
second case for `ASSIGN_SUPPORT`. Both halves of the "disabled ≠ forbidden" distinction are proven,
from two independently-authored test files. This is the strongest-proven claim in the wave.

**K.2's honesty rule — adversarial, not the easy case.** `CombatHands.test.tsx:440-461` sets
`step:'PLACE_COMBAT_CARDS', awaiting:'DEFENDER'` with the opponent as the acting (defender) side, so
`draggable` is `true` for the opponent's cards (`CombatHands.tsx:181`) — the exact state in which the
opponent's cards ARE drag sources, i.e. the state where a leak is most likely. Against that state it
asserts `.hud-cardback` count is 2, `.hud-card` count is 0, and — critically — collects every `<img
src>` in the opponent cluster and asserts the blacklist `not.toContain` the two real card art paths.
That last check closes the loophole a bare "no `.hud-card` element" assertion would leave open (a
hand-rolled CardBack-lookalike that still points its `src` at real art). Genuinely adversarial.

**K.3's `cardSpin`-reuse structural check.** `CombatDragGhost.test.tsx:298-306` reads the component's
own source text and asserts an import line (`cardSpin` from `'./combatCardGeometry'`), a call site
(`cardSpin(side)`), and `expect(src).not.toMatch(/sideSign/)` — confirmed by `grep -rn sideSign` on
the real source: zero hits. Since `cardSpin`'s formula is itself built from `sideSign`, a hand-rolled
re-derivation inside `CombatDragGhost.tsx` would have to either import `sideSign` directly (caught by
the ban) or duplicate the sign logic without naming it (an edge case, but the import-line-plus-
call-site checks together make an undetected duplicate unlikely). Genuine structural check, not a
class-name coincidence.

**H8's regression guard (G.2)** — the single most safety-critical claim in the wave, and the most
rigorously proven. `CombatCardSlots.test.tsx:296-347` builds the real nested-group DOM (outer H8
wrapper around `CardMarker`'s own inner group) and reads both groups' *actual serialized rotation
attributes*, asserting: outer `rotation[0]===0`, `rotation[1]≈cardSpin(side)` (the **corrected**
values — `cardSpin('viewer')===-π/2`, `cardSpin('opponent')===+π/2`, verified to be the corrected
pair and not the doc's own earlier swapped illustrative numbers), `rotation[2]===0`; inner group's
`position` attribute genuinely `null` and `rotation[0]≈-π/2`. A naive `rotationY` pass-through — the
exact violation H8 exists to prevent — would put the spin on the inner group instead of the outer one,
failing this block immediately. `combatCardGeometry.test.ts` independently pins the same two concrete
values a second time, so a `sideSign` flip is caught in two files at once.

---

## 6. Deliberately untested (doc 07 §5 / doc 08 §8) — confirmed present, correctly substituted

Same two named exclusions as part one, both still honoured this wave:

- **No rendered-pixel assertions.** Every position/rotation/URL claim (G.1's facing, G.2's spin,
  G.3's backdrop width, K.3's ghost) is checked against a real prop/attribute in the serialized DOM
  or against a live call to the real geometry function — never a screenshot, never a computed-style
  read (jsdom has no CSS engine; `vite.config.ts` sets `test.css: false`, which is exactly why every
  CSS-only claim in this wave — W2.0's pointer-events block, item 7's background removal, J.1's
  `position: absolute` — uses the established `readFileSync`+regex-against-shipped-CSS-text pattern
  instead).
- **No live pointer sequences against a real `<Canvas>`.** K.1/K.2/K.3's drag-and-drop is exercised
  through captured handlers and dispatched synthetic `pointerover`/`pointerout`/`pointerdown` DOM
  events on the jsdom-rendered tree, never a Playwright-style gesture against a mounted WebGL canvas.
  This matches the doc's own stated exclusion; no reviewer should look for one here.

One thing worth flagging for the next audit rather than this one: **the live smoke run doc 10 §4.2
explicitly calls for** ("run the moment Wave 2 lands... the `.obj` facing axis, the card z-fight, and
item 7's transparency" are all named as invisible to the unit suite by construction) is outside this
audit's scope — it's a manual/visual check, not a test-suite gap, and this pass is READ-ONLY against
`src/**` with no browser available.

---

## 7. Calibration note

87 acceptance-line checks evaluated; 84 ASSERTED, 2 WEAK, 1 MISSING. All three non-ASSERTED items are
genuine, not manufactured: two are self-referential or under-exercised tests that would visibly pass
under a real regression (the G.1 sign flip is the more serious of the two — it's the entire content
of item 2), and one is a bare omission with low blast radius. Everything else — the H8 guard, the D4
distinction, the K.2 honesty rule, the two negative controls, both evaluable mutation claims, and
every structural-reuse claim I independently verified against source — held up under the same
"read the assertion body, not the test name" standard part one used, and in most cases held up more
rigorously than the acceptance line technically required (two independent files pinning the same
numeric constant, cross-file corroboration of the D4 line, adversarial rather than easy-case honesty
testing).
