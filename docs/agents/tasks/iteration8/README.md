# Iteration 8, part one — the combat viewport **prototype**

**The ask** (maintainer, verbatim in substance):

> Currently combat can only be done via the console. For combat we need a completely separate
> viewport — a modal that opens over the entire screen, supporting 3D and drag-and-drop the way the
> planet map does. Combat is always 1 player vs 1 player. Units are placed opposite each other, left
> and right. Each row is a **skirmish**. Each skirmish has one **front-line** unit and X
> reinforcement/support units per side, the support units placed *behind* the front-line unit.
> Behind the last front-line unit is one **combat card**, and behind that one **reinforcement card**.
> At the bottom of the screen sits the card hand of both players (left side hidden — backsides only;
> right side the normal hand). The current player (the player's own view) is always on the **right**.
> Above the player hands but below the skirmishes we may show 2D representations of active modules
> and similar. Above the skirmishes are **staging areas** for both players, one per side; when combat
> starts these contain the units currently in the area. Only the right staging area is actually
> controllable — the left just updates as the other player places units. The player drags units out
> of his staging area into the skirmish zones. The number of skirmish zones is derivable from the
> units in the combat (see `rulesEngine`). Above that, a small header bar with a title, both player
> names, and a back button that exits combat back to the normal map/play-area view.
>
> **3D scope:** main area, skirmishes, placed cards. The camera has an angle, so we see units from
> the side *and* from the top. It is fixed and may only move on the **x-axis**, in the rare event
> that a skirmish has so many support units that its row gets too long.
>
> **Background:** eventually a pre-generated image matching the colour of the area/planet the combat
> is on — **out of scope for now, use a placeholder**. What matters is that there is *ground* and a
> *backdrop* (a stone wall / hill / mountain) behind the units.
>
> A rough Figma layout: [`combat-design-figma-ROUGH.png`](./combat-design-figma-ROUGH.png).
>
> **Important:** this first part of iteration 8 is a **prototype**. Do **not** spend time now on
> which combat cards are correct, which units are actually in the area, and so on. The goal is a
> **debug button somewhere in the UI that opens the combat window**, containing some example units
> in both staging areas, working drag-and-drop, some example combat cards displayed, and so on. It
> does **not** need to be hooked up to the live game yet.

This directory is the implementation plan for that prototype.

> **STATUS.** ~~No code has been written for it yet.~~ **Part one shipped** (198 test files / 3881
> tests — [`test-audit.md`](./test-audit.md) §1). **Wave 2 is planned and not yet built**: the
> maintainer's post-prototype feedback turns the static board into a phased flow and reworks nine
> visual/interaction details. Its design is [`09-flow-and-interaction.md`](./09-flow-and-interaction.md)
> and its milestones are [`10-milestones-wave-2.md`](./10-milestones-wave-2.md). **Docs 01–08 below
> describe part one as built** — where one disagrees with the code, the code wins (**H6**); where
> wave 2 supersedes one, doc 09 or 10 says so explicitly.

---

## Documents

> ### ▶ Starting work? Read [`08-execution-guide.md`](./08-execution-guide.md) **first.**
> It has the branch topology, the file-ownership map that keeps parallel agents from colliding, the
> six environment/process hazards that each cost a previous iteration a day, and the three defects
> this specific plan is most likely to ship. Docs 01–07 say what to build; doc 08 says how the team
> runs. Then come back to this table.

| Doc | What it covers |
|---|---|
| [`08-execution-guide.md`](./08-execution-guide.md) | **Start here.** Waves and parallelism, one-owner-per-file collision map, the Wave-0 skeleton commit, definition-of-done checklist, verify-before-trusting list, the closing phase. |
| [`01-combat-model-inventory.md`](./01-combat-model-inventory.md) | The measured ground truth: how the engine models a battle (`BattleFrame`/`Skirmish`/`BattleStep`), the 25 battle commands, how the skirmish count is derived, what the wire already projects, and what the console already renders. **Read this first.** |
| [`02-viewport-shell-and-layout.md`](./02-viewport-shell-and-layout.md) | The full-screen modal shell, the five horizontal bands, the header bar, the exit path, mount point, z-layering, and the CSS token budget. |
| [`03-combat-scene-3d.md`](./03-combat-scene-3d.md) | The one combat `<Canvas>`: camera geometry, the ground + backdrop placeholder, the deterministic slot table (`combatLayout.ts`), unit/card rendering, and the x-axis pan. |
| [`04-drag-and-drop.md`](./04-drag-and-drop.md) | Staging → skirmish drag-and-drop: why combat gets its **own** registries, the inverse-projection hit test, slot snapping, highlights, and the release rules. |
| [`05-cards-modules-and-hands.md`](./05-cards-modules-and-hands.md) | Placed combat/reinforcement cards in 3D, the two player hands, and the 2D active-modules strip. |
| [`06-fixture-store-and-debug-entry.md`](./06-fixture-store-and-debug-entry.md) | `combatStore` (wire-shaped, client-local), the example battle fixture, and the debug button that opens the viewport. |
| [`07-milestones-testing-acceptance.md`](./07-milestones-testing-acceptance.md) | Streams, milestone ordering, per-milestone acceptance criteria, the test bar, green gates, and risks. |
| [`test-audit.md`](./test-audit.md) | Part one's closing test audit: 27 acceptance lines ASSERTED, 1 WEAK, 1 MISSING. Both gaps are folded into wave 2 ([`10`](./10-milestones-wave-2.md) §3). |
| **[`09-flow-and-interaction.md`](./09-flow-and-interaction.md)** | **Wave 2, the design.** The battle flow verified line-by-line against the Java engine (**and one real disagreement with the ask, surfaced in §1.3**), the hot-seat local-driver decision, and the phase state machine. Amends D3 and D4 above. |
| **[`10-milestones-wave-2.md`](./10-milestones-wave-2.md)** | **Wave 2, the execution plan.** The ten changes as milestones, the extended file-ownership map, acceptance criteria, waves and dependency graph, hazards **H7**/**H8**, and the two folded-in defects. |

---

## The shape of the work

**This is not a hookup iteration.** Every iteration since Hookup Phase 3 took a gesture that already
had a home on the board and gave it a real command. Iteration 8 part one deliberately does the
opposite: it builds a **whole new surface with no server behind it at all**, exactly as
`src/hud/build/**` was originally built (a client-only prototype cart) a full iteration before
Iteration 4 wired it to `BuildUnit`.

That has one large consequence, and it is the single most important decision in this plan:

> **D1 — the prototype's client-local store is shaped like the wire, not like the screen.**
> `state/combatStore.ts` mirrors `sc-console/core`'s `BattleFrame`/`Skirmish` field-for-field
> (`step`, `attacker`, `defender`, `skirmishes[]`, each with `attackerUnit`/`defenderUnit`/
> `supportingUnits[]`/`attackerCards`/`defenderCards`). The fixture that seeds it is a hand-authored
> value of that shape. So the later live hookup is a **projection swap** — write
> `live/projection/projectBattle.ts`, seed the same store from a real `BattleFrame` — not a rewrite
> of the render tree. See [`06`](./06-fixture-store-and-debug-entry.md) §1.

The rest is near-copies of shipped patterns, and the plan says so at every point rather than
inventing:

| What the combat viewport needs | The shipped thing it copies |
|---|---|
| A second `<Canvas>` inside a modal, with its own fixed camera | `src/hud/build/StagingCanvas.tsx` |
| A world-position mapping that cannot drift out of agreement with that camera | `src/hud/build/stagingLayout.ts`'s `stagingGroundPoint` (the exact inverse of the projection) |
| One drag controller with heterogeneous DOM + R3F sources and one ghost | `src/hud/build/BuildDragContext.tsx` + `buildDragApi.ts` |
| Nearest-target snapping | `src/hud/common/dnd/snapRegistry.ts`'s pure `nearestSnap` |
| Real 3D unit models resolved from a wire id | `scene/map/tokens/unitModelFor.ts` + `UnitModel.tsx` |
| A flat card face as a 3D quad | `hud/build/buildModels.tsx`'s private `CardMarker` (**to be extracted** — see [`05`](./05-cards-modules-and-hands.md) §2) |
| A staging panel of real assets in mini-canvases | `hud/common/staging/StagingTile.tsx` + `PieceLights.tsx` |
| A full-screen non-dismissable overlay | `hud/common/Modal.tsx` with `dismissOnClickAway={false}` (`BuildOverlay`/`SetupStaging` precedent) |
| Card faces / backs / placeholder faces | `hud/common/Card.tsx`, `CardBack.tsx`, `cardFace.ts` |

**Budget it as:** ~30% layout/geometry maths (all pure, all unit-tested with no canvas),
~30% the 3D scene, ~25% the drag gesture, ~15% shell/fixture/debug entry.

---

## Cross-cutting decisions

Argued once here; each doc refers back rather than re-arguing.

### D1 — Wire-shaped store (above)

### D2 — The combat viewport owns **its own** registries. It must not touch the map's.

Two module-level singletons in this repo would break if the combat canvas naïvely joined them:

- **`src/live/cameraRegistry.ts`** holds exactly one `LiveCameraController`. It is written by
  `CameraControlProvider` (inside `<MapViewport>`) and read by every DOM→scene drop in
  `live/buildDrop.ts` / `live/sceneDrop.ts`. A second canvas registering itself would silently
  redirect every build/setup drop's ground raycast to the combat camera.
- **`state/uiStore.ts`'s `dropTargets`** is one flat map. Registering combat slots there would put
  them in range of `resolveSceneDropTarget`'s nearest-target search for map drags, and vice versa.

**Decision: the combat viewport registers with neither.** It does not need to. Its camera is
*fixed* and its slots are *deterministic*, so it can do what `stagingLayout.ts` already does — own
the camera constants and the inverse projection in one pure module, and hit-test against a computed
slot table rather than a live registry. This is strictly less machinery than the map path, not more.
See [`04`](./04-drag-and-drop.md) §1.

A corollary: **the combat viewport does not use `useDragToken`, `scene/dnd/registry.ts`, or
`live/sceneDrop.ts`.** It has its own controller. Nothing in `src/scene/**` or `src/live/**` changes
in this prototype except the two extractions named in [`07`](./07-milestones-testing-acceptance.md) §2.

### D3 — Right is always the viewer; left is always the opponent

> **CORRECTION (wave 2 — the invariant survives; its corollary does not).** Full argument in
> [`09-flow-and-interaction.md`](./09-flow-and-interaction.md) §2 and §4.1.
>
> **Unchanged, and strengthened:** right is always the viewer, all layout maths speaks only
> `CombatSide`, and `viewerBattleSide()` is the one bridge. **`CombatState.viewer` is now explicitly
> immutable for the life of a battle** — nothing may flip the viewer per phase, which would swap the
> screen's handedness between two Confirm presses and make this decision meaningless.
>
> **Amended:** the practical corollary below — *"Only the right staging area is actually
> controllable"*, inherited from the ask — becomes **"only the *acting* side is controllable"**,
> where the acting side is `actingSide(state)`, derived per phase from `step` + `awaiting`. This had
> to change because the engine's real flow has the **attacker** arranging *both* sides' front-line
> units and acting in four of six turns (doc 09 §1.3), while the prototype's fixture deliberately
> makes the viewer the **defender** — so under the old corollary the very first turn would have had
> no legal gesture at all.
>
> **How one local user drives two sides: a hot seat.** Control follows the phase; handedness never
> moves. The seam to a real server is one constant, `COMBAT_HOTSEAT`, flipped to `false` in part two
> (doc 09 §2.4).

The engine's axis is `BattleSide` = `ATTACKER` | `DEFENDER`, which has nothing to do with left and
right. The viewport's axis is `CombatSide` = `'viewer'` | `'opponent'`, and **all layout maths speaks
only `CombatSide`**. The mapping between the two (`viewerSide(frame, viewerPlayerId)`) is one pure
function in `combatModel.ts` and is the *only* place the two vocabularies meet — so the viewer may be
attacker or defender and the screen never changes handedness. The prototype fixture exercises both
directions (see [`06`](./06-fixture-store-and-debug-entry.md) §3).

### D4 — Nothing in the prototype enforces a rule

> **CORRECTION (wave 2 — the legality rule holds; *"enforces nothing"* was too strong).** Full
> argument in [`09-flow-and-interaction.md`](./09-flow-and-interaction.md) §4.2.
>
> Wave 2's item 1 makes the flow **phased**: nothing is placed at the start and each of the six
> acting turns offers a different gesture. That is genuinely in tension with the sentence below, and
> amending it is better than pretending otherwise. The honest split:
>
> **Still true, and still non-negotiable — the client never adjudicates legality.** No client-side
> rulebook decides whether a *particular* drop is allowed. A third supporter into one row still
> works. Any attacker unit may pair against any defender unit. A reinforcement card may be placed
> with no standard card under it (`CBT-BG-130` is real, and the server owns it —
> `BattleDecider.java:884-887`). Assist, unit counts, area contents: none is checked. **There is
> still no rulebook for part two to delete.**
>
> **Newly true — the phase decides which gesture the UI offers.** During `PLACE_COMBAT_CARDS` there
> are no unit drags, because the step is not about units. This is the same category as the sentence
> below's own example — *"dropping a unit into the opponent's skirmish column does not [work]…
> that is a layout constraint, not a rules one"*. The test that separates the two: offering a
> gesture the server would reject is a client rulebook; not offering a gesture nobody is being asked
> for is a UI.
>
> **And: the "one derived quantity" clause becomes four.** Alongside `skirmishCount`, wave 2 ports
> `actingBattleSide` (the engine's own per-step actor checks) and three completeness predicates
> (`arrangementComplete`, `supportAssignmentComplete`, `cardPlacementComplete`). **Each carries the
> `rulesEngine` file+line it was ported from, beside it in the source.** A port without a citation is
> a rulebook. Doc 09 §4.3 is the explicit part-two delete list for all four.

Hookup guide §3.1 (*"the legality rule — the one non-negotiable"*) says the client never re-derives
legality. In the prototype there is no server to ask, so the rule becomes its degenerate form:
**the prototype permits every drag and enforces nothing.** Dropping a third support unit into a
skirmish works. Dropping a unit into the *opponent's* skirmish column does not (that is a *layout*
constraint, not a rules one — there is no slot there). No client-side rulebook is written, so the
hookup iteration has nothing to delete.

The one *derived* quantity the prototype does compute is the **skirmish count**, because the ask
asks for it explicitly. It is computed with the engine's own formula, in one pure function, with
the engine source cited beside it — see [`01`](./01-combat-model-inventory.md) §4.

### D5 — The background is a placeholder, and it says so

The ask defers the per-planet pre-generated backdrop. The prototype ships a solid-colour ground and
a solid-colour backdrop wall, both tinted from one exported constant, plus a `[PLACEHOLDER]` badge
in the header — the repo's standing honesty convention (hookup guide §1.4). **No stock image is
sourced, generated, or committed.** The seam that a later image drops into is one prop on one
component (`<CombatBackdrop textureUrl={null} />`), so replacing it is a one-line change.

### D6 — Mock mode is where this lives, this iteration

The debug button and the viewport work with **no seat connected**, driven entirely by the fixture.
Live mode is byte-identical to today: nothing reads `consoleStore`, `SessionEngineClient`, or any
`live/**` module. This is what makes the prototype demoable and testable without a running Java
server, and it matches how `src/hud/build/**` was originally built.

---

## Explicitly out of scope for part one

Listed so no milestone quietly grows one:

- Any real command. No `PairSkirmish`, `AssignSupport`, `ConfirmArrangement`, `PlaceStandardCard`,
  `ResolveSkirmish`, `Retreat` — none of the 25 battle commands in
  [`01`](./01-combat-model-inventory.md) §3 is submitted.
- Any projection of a real `BattleFrame`. `live/projection/projectBattle.ts` is *named* in this plan
  as the future seam and is **not written**.
- Card *correctness*: which combat cards a player actually holds, matching-unit icons, major/minor
  value selection, reinforcement eligibility. Cards are art + a face; nothing is evaluated.
- Which units are actually in the contested area. The staging areas are seeded from the fixture.
- Steps 7–9 (skirmish resolution, splash, retreats). The prototype renders a *board*, not a
  *resolution*: no dice, no reveal animation, no destruction, no outcome banner.
  > **CORRECTION (wave 2, narrow).** The ask's *"the attacking player clicks skirmish rows one by
  > one to resolve the respective skirmish"* brings the **step-7 gesture** in, and nothing behind it:
  > a click marks the row spent (its cards flip face up, the row dims) and that is all. Every word
  > above — no dice, no reveal animation, no comparison, no winner, no destruction, no splash, no
  > retreat, no outcome banner, no `ResolveSkirmish` command — **still holds**, and doc 09 §3.5
  > repeats it as the milestone's hard scope boundary. Steps 8 and 9 remain wholly out of scope.
- Opponent-side interactivity. The left staging area renders and never accepts a drag ("only the
  right staging area is actually controllable").
- The per-planet backdrop image (D5).
- Multi-player. Combat is 1v1 by rule (`CBT-BG-010`); the viewport hard-codes exactly two sides.
