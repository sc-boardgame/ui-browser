# 07 — Milestones, testing, acceptance

---

## 1. Measured baseline

Measured on `main` at **`d425d23`** (the Iteration 7 merge, PR #37) at plan time, by actually
running the suite — not copied from a previous plan:

```
npm test   → Test Files  170 passed (170)
             Tests      3433 passed (3433)
```

> This measurement is recorded because Iteration 6's own plan recorded a baseline that *was already
> stale when written* (`docs/design/summarization.md` documents the discrepancy at length: the plan
> quoted a pre-merge branch number rather than `main`'s). Re-measure before starting if `main` has
> moved; do not trust this number blind.

`npm run build` and `npm run lint` are assumed green at that commit and must stay green (§6).

---

## 2. Streams

> **This section defines the streams and their content. For how they are actually scheduled —
> waves, which agent can run in parallel with which, the Wave-0 skeleton that must land first, and
> the one-owner-per-file map that keeps them from colliding — see
> [`08-execution-guide.md`](./08-execution-guide.md) §2–§4.** Where the two disagree on ordering,
> doc 08 is authoritative; it accounts for the composition points this section doesn't mention.

Five streams. **A and B are the critical path and are strictly ordered**; C, D and E are parallel
once A is in.

```
A  Geometry & model         ──┬──►  B  Scene & shell  ──┬──►  D  Drag & drop
   (pure, no React)           │        (the canvas)      │
                              ├──►  C  Cards & hands ────┤
                              └──►  E  Fixture & debug ──┘   (E can start immediately;
                                                              it only needs A's types)
```

| Stream | Milestones | What it lands |
|---|---|---|
| **A — Geometry & model** | A.1–A.4 | Everything pure: `combatModel.ts`, `combatStore.ts`, `combatSceneLayout.ts`, `combatLayout.ts`. **No React, no THREE, no canvas.** ~40% of the iteration's tests. |
| **B — Scene & shell** | B.1–B.5 | The modal shell, the bands, the header, the canvas, the camera, the backdrop, the slot-driven renderer. |
| **C — Cards, hands, modules** | C.1–C.4 | The `<CardMarker>` extraction, placed cards, the two hands, the modules strip. |
| **D — Drag & drop** | D.1–D.4 | The controller, the hit test, the highlights, the release rules. |
| **E — Fixture & debug entry** | E.1–E.2 | The two fixtures and the TopBar debug menu. |

---

## 3. Milestones

Each is one commit (or a tight commit pair), each leaves the suite green, each has its own
acceptance line.

### Stream A — Geometry & model

| # | Milestone | Acceptance |
|---|---|---|
| **A.1** | `state/combatModel.ts` — `CombatSide`, `viewerBattleSide`, `sideOfUnit`, `frontLineEligibleCount`, `skirmishCount`, `supportersBySide` (docs 01 §4, 06 §2) | `combatModel.test.ts` passes doc 01 §4's five-row skirmish-count table verbatim, plus the spectator case (`viewerBattleSide → null`, attacker rendered right). |
| **A.2** | `state/combatStore.ts` — `CombatState` + `open`/`close`/`assignSupport`/`unassignSupport` + `selectStaging`/`selectHand` (doc 06 §1) | Assigning a unit already in another row produces **one** store update, not a remove-then-add (asserted by counting subscriber calls). `close()` preserves state. |
| **A.3** | `hud/combat/combatSceneLayout.ts` — camera constants, `combatCameraPosition/Target/Distance`, `rowZ`, `cardColumnX`, `combatSlots`, `nearestSlot`, `visibleHalfWidth`, `combatPanLimit` (doc 03) | **The round-trip test** (doc 03 §4): a grid of normalized points × 3 aspects × 3 pan offsets survives `combatGroundPoint` → independent forward projection → NDC within 1e-6. Plus doc 03 §3.4's three degenerate inputs. |
| **A.4** | `hud/combat/combatLayout.ts` — band tokens, `COMBAT_PLACEMENT`, the header title/area-label helpers (doc 02) | Band heights sum to ≤ 100vh with band 3 ≥ its floor at the shipped tokens. `areaLabel(0) === 'Area 1'`. An unresolvable planet yields `'Combat'`, never `'Combat — undefined'`. |

**A is done when the whole geometry of the feature is provable with no browser.** If a stream-B
question ("does this card overlap that row?") can only be answered by looking at a screenshot,
something belonged in A and didn't land there.

### Stream B — Scene & shell

| # | Milestone | Acceptance |
|---|---|---|
| **B.1** | `CombatViewport.tsx` + `CombatChrome.tsx` + CSS — the full-screen `Modal`, the five bands, `renders null` when closed; mounted in `HudOverlay` (doc 02) | With `combatStore.open === false`, `HudOverlay` renders byte-identically to today (snapshot). Opening covers the viewport; Escape and `×` both close; a click on the battlefield does not. |
| **B.2** | `CombatHeader.tsx` — back button, names, title, `[PLACEHOLDER]` badge (doc 02 §4) | Title centred regardless of name length; every absent-data fallback in doc 02 §4's table has a test. |
| **B.3** | `CombatScene.tsx` + `CombatCameraRig.tsx` — the `<Canvas>`, `PieceLights`, the imperative camera | No `setState` in `useFrame` (guarded the way the repo already guards it — grep test or review checklist, see §5). Camera position matches `combatCameraPosition` exactly for a given pan/distance. |
| **B.4** | `CombatBackdrop.tsx` — ground + wall, `textureUrl` seam (doc 03 §6.1, README D5) | `textureUrl={null}` renders flat colour and no `<img>`/texture load. The wall's base sits behind row 0 at every row count ≤ `MAX_RENDERED_ROWS`. |
| **B.5** | `CombatSkirmishRows.tsx` — units at slot positions, per-owner colour, `COMBAT_UNIT_SCALE` (doc 03 §6.2) | Every rendered unit's position equals its slot-table entry (asserted against `combatSlots`, not a literal). Two races render two different models. |
| **B.6** | `CombatStagingArea.tsx` × 2 — band 2, tiles through `hud/common/staging/StagingTile.tsx` (doc 02 §2.2) | Tiles are `StagingTile`s, **not** a third hand-authored tile (asserted structurally). The left panel attaches **no** pointer handlers and is **not** dimmed. Both panels keep their height when empty, and scroll internally rather than growing band 2. |

### Stream C — Cards, hands, modules

| # | Milestone | Acceptance |
|---|---|---|
| **C.1** | **`CardMarker` extraction** — move verbatim from `hud/build/buildModels.tsx` to `hud/common/CardMarker.tsx`, add `rotationY` (default 0) (doc 05 §2) | **Its own commit, zero behaviour change.** Every pre-existing `hud/build/**` test passes untouched. |
| **C.2** | `combatCardFace.ts` + `CombatCardSlots.tsx` — the three card states (doc 05 §3) | Every row of doc 05 §3's table, both sides, `faceUp` both ways. **An opponent slot with `standard === null` renders a BACK, never an empty outline** — the honesty rule, its own named test. |
| **C.3** | `CombatHands.tsx` + `combatHandConfig.ts` (doc 05 §4) | Viewer hand uses `<Card>` (not a reimplementation) and `computeHandLayout` (not new maths). Opponent hand is N `<CardBack>`s with the opponent's leader art, mirrored. Enlarging grows upward into band 3. |
| **C.4** | `CombatModulesStrip.tsx` (doc 05 §5) | Icons resolve through `moduleMarkerIcons.ts`. A side with no modules renders the label and nothing else, and band 4 keeps its height. |

> **CORRECTION (Iteration 8, defect fix — "attacker combat cards are already placed for some
> reason").** C.2's acceptance line — *"An opponent slot with `standard === null` renders a BACK,
> never an empty outline"* — held unconditionally only for a REDACTABLE state (one that could have
> arrived over the wire, opponent ids stripped). It does not hold for this prototype's complete,
> client-local `CombatState`. `combatCardFace()` gained an explicit `redactable` parameter;
> `CombatCardSlots.tsx` derives it as `!COMBAT_HOTSEAT` (`false` today), so an unplaced opponent slot
> now renders the same empty outline the viewer side does. The quoted acceptance line is still
> exactly right for `redactable === true` (a real frame — part two) and is pinned that way in
> `combatCardFace.test.ts`. See `combatCardFace.ts`'s own header for the full argument.
>
> > **CORRECTION (this task, maintainer clarification).** The line above — *"exactly right for
> > `redactable === true`"* — is itself superseded. The maintainer: *"the player IS able to see if
> > the opposite player has placed cards or not — they just cannot see the card's face."* A
> > redactable opponent slot with `standard === null` now renders a BACK only when the event log
> > (`live/combatCardPlacementLog.ts`) confirms a card is genuinely there (`combatCardFace()`'s new
> > fifth parameter, `placed`); otherwise it is the same empty outline as an unplaced own-side slot,
> > regardless of `redactable`. See doc 05 §3's own CORRECTION chain and `combatCardFace.ts`'s header
> > for the full wire evidence and the corrected table.

### Stream D — Drag & drop

| # | Milestone | Acceptance |
|---|---|---|
| **D.1** | `combatDragApi.ts` + `CombatDragContext.tsx` + `combatDragStore.ts` + `combatDragPointer.ts` (doc 04 §3) | Listeners are torn down on every exit path including `pointercancel`. `hoveredSlotId`'s setter is a no-op when unchanged (asserted by referential equality). |
| **D.2** | `combatDrop.ts` — `candidateSlotsFor` + the release decision table (doc 04 §4, §6) | Every row of doc 04 §6's table. Opponent-side release is a miss. `rowCount === 0` is a miss and does not throw. Re-drop onto the same row is referentially a no-op. |
| **D.3** | `CombatDragGhost.tsx` + the two highlights (doc 04 §5) | Candidate outlines appear on pickup, not on hover. The hover ghost previews the unit at the slot-table position it would take. |
| **D.4** | The `halfExtentX` interaction (doc 04 §8) | Assigning a third supporter to the widest row moves `cardColumnX`, moves the card slots with it, and grows `combatPanLimit`. **This is the cross-module test; it is not optional.** |

### Stream E — Fixture & debug entry

| # | Milestone | Acceptance |
|---|---|---|
| **E.1** | `fixtures/exampleBattle.ts` + `EXAMPLE_BATTLE_WIDE` (doc 06 §3) | `exampleBattle.test.ts`: `skirmishes.length === skirmishCount(...)`; every unit appears **exactly once** across staging + front line + supporters (`CBT-BG-070`); every `CardId` resolves in the mock catalog; viewer units land at **positive x** (the viewer is the *defender* in this fixture — README D3's real test). `combatPanLimit > 0` for the wide fixture and `=== 0` for the default. |
| **E.2** | TopBar debug menu (doc 06 §4) | Both items open the viewport in mock mode with **no seat connected**. The popover's remaining "not implemented" note survives (§6 of doc 06). |

---

## 4. The x-axis pan

Folded into B.3 (the rig reads `combatPan.ts`) and D-adjacent (`CombatPanRail.tsx`). Its own
acceptance, because it is the ask's one explicit camera behaviour:

- With `EXAMPLE_BATTLE` (`combatPanLimit === 0`) the rail **does not render at all**.
- With `EXAMPLE_BATTLE_WIDE` it renders, drags, and clamps at both ends.
- `←`/`→` keys pan while the viewport has focus.
- `panX` never enters React state; the camera is written imperatively in `useFrame`.

---

## 5. The test bar

Follows hookup guide §4.4 and the repo's existing shape.

**Every new pure module gets its own colocated `*.test.ts`.** That is nine files:
`combatModel`, `combatStore`, `combatSceneLayout`, `combatLayout`, `combatPan`, `combatDrop`,
`combatDragStore`, `combatCardFace`, `exampleBattle`. Plus `CardMarker.test.tsx` for C.1.

**Component tests** (`*.test.tsx`, jsdom) for: `CombatViewport` (open/close/escape), `CombatHeader`
(the fallback table), `CombatHands` (both clusters), `CombatModulesStrip` (the empty case).

**Not tested, deliberately** — and stated so no reviewer looks for it:

- The visual output of the `<Canvas>`. There is no WebGL in the test environment; this repo has
  never asserted rendered pixels and does not start now. What *is* asserted is that every rendered
  element's **position comes from the slot table**, which is the thing that can actually be wrong.
- Real drag pointer sequences against a live canvas. `combatDrop.ts` is pure and takes a ground
  point; the pointer→ground step is `combatGroundPoint`, tested by the A.3 round trip. The seam
  between them is one function call.

**Expected growth:** roughly **+13 test files / +200–260 tests**, taking the suite from
170 / 3433 to about **183 files / ~3660 tests**. Re-measure and record the real number in the
as-built docs rather than quoting this estimate.

---

## 6. Green gates

Unchanged from every prior iteration (hookup guide §4.5). Every commit:

```bash
npm run build     # tsc -b && vite build — exit 0, no type errors
npm run lint      # oxlint — prints nothing
npm test          # vitest run — all passing
```

**Before reporting any build failure**, run `git -C ../ui-console status` and confirm it is clean and
on `main`. This repo rebuilds the sibling `sc-console` in a `prebuild` step, and a stray branch there
breaks every agent's build with misleading `TS2741` errors — doc 08 §0 **H1**, which cost Iteration 6
two rounds of phantom failures. Iteration 8 part one changes nothing in `ui-console`.

Plus, specific to this iteration:

- **`src/live/importBoundary.test.ts` must stay green untouched.** Nothing in `src/live/**` changes.
  If a milestone finds itself editing a `live/**` file, stop — that is part two's work leaking in.
- **`HudOverlay` renders byte-identically with the viewport closed** (B.1). This is the guarantee
  that a prototype overlay cannot regress the shipped HUD.
- **C.1 is behaviour-neutral**, verified by the pre-existing `hud/build/**` suite passing without
  edits.

---

## 7. Live-verification script

The prototype has no server, so "live verification" here means **driving the real app in a real
browser**, which this repo has repeatedly found to be the only thing that catches a whole class of
defect. `docs/design/summarization.md` records the pattern bluntly: Iteration 4's live run *"surfaced
two real defects invisible to every unit test and screenshot"*, and Iteration 7's found *"2
crash-class defects unit tests couldn't"*.

Run `npm run dev`, then, **in mock mode with no seat connected**:

1. Open the TopBar menu → **Open combat view**. The viewport covers the screen.
2. Read the header: opponent name left, title centred with **"Area 1"** (the fixture's `areaIndex`
   is 0), your name right, `[PLACEHOLDER]` badge present.
3. Count **3** skirmish rows. Confirm both front lines are populated.
   > **CORRECTION (E.1, as-built).** This step originally also asked to confirm "the opponent's
   > pre-placed supporter... on the left". That is mathematically impossible to combine with the
   > viewer having leftover units to drag in step 5 below — `skirmishCount = min(eligible(attacker),
   > eligible(defender))` forces whichever side's eligible count equals `rowCount` (always the
   > smaller side) to have exactly **zero** leftover units, full stop (see doc 06 §3.1's own
   > CORRECTION for the derivation). `exampleBattle.ts` keeps the viewer's leftover — step 5 needs
   > it — and pre-places its one supporter on the **viewer's** side (row 1) instead. Expect a
   > supporter behind the viewer's row-1 front-line unit, on the **right**; the opponent's side has
   > none.
4. Confirm the two card columns align across rows, and that row 2 shows a face-up viewer standard
   card, an **empty outline** for the viewer's missing reinforcement, and **card backs** on the
   opponent's side.
5. Drag a unit out of the right staging area. Candidate outlines appear on **pickup**. Drop it into
   row 1. It leaves staging, appears behind the front line, and the card columns shift outward.
6. Drag that same unit from row 1 into row 2. It moves — it does not duplicate.
7. Drag it onto the opponent's half. It returns to staging.
8. Confirm the **left** staging area is inert: a press does nothing.
9. Hover a hand card; it enlarges **upward** into the battlefield band, not off the bottom edge.
10. Press Escape. The map is exactly as it was — same camera position, same zoom, nothing re-seeded.
11. Reopen via the menu. The unit is still where you dropped it (`close()` preserves state).

    > **CORRECTION (E.2, as-built).** Step 10/11 as written is ambiguous about *which* menu item
    > "reopen" means, and doc 06 §4's own snippet calls `openCombat(EXAMPLE_BATTLE)` — a full
    > reseed by contract — on every click, which would silently discard the step-5/6 drag before
    > step 11 could observe it. A.2 flagged this tension in `combatStore.ts`'s own header and left
    > the resolution to E.2's debug-menu callsite. Resolved in `hud/top/TopBar.tsx`: the callsite
    > remembers which fixture *object* it last opened (a `ref`, scoped to the one `<TopBar>`
    > instance). Clicking the **same** menu item again ("Open combat view" → "Open combat view")
    > reopens via `useCombatStore.setState({ open: true })` — no reseed — so this step's "still
    > where you dropped it" holds. Clicking the **other** item is a deliberate fixture switch and
    > does reseed for real (see step 12's own CORRECTION below). Pinned in
    > `hud/top/TopBar.test.tsx`'s "reseed-vs-preserve" block, both directions.

12. **Open combat view (wide row)**. The pan rail appears; drag it both ways; it clamps.

    > **CORRECTION (E.2, as-built).** Per step 11's CORRECTION: clicking the *other* menu item here
    > is a genuine reseed, not a reopen — `EXAMPLE_BATTLE_WIDE` loads byte-for-byte (fresh
    > `staging`, fresh `skirmishes`), and any drag made against the narrow fixture in steps 5/6 does
    > not carry over. This is intentional: the two fixtures have different unit ids and row shapes,
    > so "preserving" a narrow-fixture drag onto the wide fixture has no coherent meaning. Switching
    > back to "Open combat view" afterwards reseeds `EXAMPLE_BATTLE` fresh in turn — it does not
    > restore the step-5/6 drag either, since the wide click already discarded it. Only reopening
    > the *same* item you most recently opened preserves state.
13. Resize the window narrow, then wide. Nothing overflows; a drag started after the resize still
    lands where released (this is the aspect-dependence check — the exact defect
    `stagingLayout.ts`'s header was written to record).
14. Connect a seat (live mode) and reopen. Confirm the console panel and any toast still render
    **above** the viewport (doc 02 §5), and that the map behind it is unaffected.

Record the result in `docs/agents/tasks/iteration8/live-verification.md`, following Iteration 5's
and 7's format — including anything that *didn't* work.

---

## 8. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| **The seven layout constants (doc 03 §3.1) don't reproduce the Figma's proportions on first try.** | **High — expect it.** | They are seven named exports in one pure module with a colocated test, precisely so a retune is one edit. Budget an explicit retune pass after B.5, against a real screenshot. `STAGING_MODEL_SCALE` needed exactly this after Iteration 6. |
| A second `<Canvas>` costs measurable frame time with the map still rendering underneath. | Medium | Measure before optimising. If real, the fix is `frameloop="demand"` on the *combat* canvas (it is a static scene except during a drag), **not** unmounting `<MapViewport>` (doc 02 §4.1 explains why that is worse). |
| Someone "helpfully" registers the combat camera in `cameraRegistry` or the slots in `uiStore.dropTargets`. | Medium | README D2 and doc 04 §1 argue it twice. Add a one-line comment at the top of `CombatScene.tsx` saying so, where the temptation actually occurs. |
| The store gets reshaped around the screen instead of the wire, quietly costing part two a rewrite. | Medium | README D1, doc 06 §1. `combatStore.ts`'s header states the mirror explicitly and names the fields it deliberately omits. |
| `combatGroundPoint` drifts from the camera it inverts. | Low, but catastrophic when it happens | They live in one module (doc 03's stated principle) and the A.3 round-trip test fails the moment they disagree. This is the one defect class the repo has already shipped once. |
| Scope creep into real commands. | Medium | README's out-of-scope list; doc 01 §3 records all 25 commands *as future work* so nobody has to go looking and be tempted. |
| The `<CardMarker>` extraction breaks the build overlay. | Low | C.1 is a verbatim move in its own commit; the pre-existing suite is the check. |

---

## 9. What "done" means

Part one is done when a reviewer can, from a clean checkout with no server running:

1. `npm install && npm run dev`
2. Open the TopBar menu and click **Open combat view**
3. See the Figma's layout, in 3D, with real unit models and real card art
4. Drag units from the right staging area into skirmish rows and watch the board reflow
5. Press Escape and be back on an untouched map

…and `npm run build` / `npm run lint` / `npm test` are all green, with the as-built detail folded
into `docs/design/ui-design/` (a new `15-combat-viewport.md`, plus the summarization paragraph) and
the deviations from this plan recorded in `08-deviations.md`.

**Part two** — projecting a real `BattleFrame`, the step-5/6 gestures, and the twenty-five commands
of doc 01 §3 — is a separate plan, and this one is deliberately built so that plan starts by writing
`live/projection/projectBattle.ts` and changing nothing under `src/hud/combat/**`.
