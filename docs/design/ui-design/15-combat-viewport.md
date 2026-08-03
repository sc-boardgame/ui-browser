*Part of [UI Design — As-Built](../ui-design.md).*


## 15. The combat viewport — a full-screen prototype

Iteration 8 built a full-screen **combat viewport** (`src/hud/combat/**`, all new) exactly the way
`src/hud/build/**` was originally built: a client-local prototype with no server behind it at all,
seeded from a hand-authored fixture, reachable from a debug menu. Two waves landed on top of
Iteration 7's 170-files/3433-tests baseline, following
[`../agents/tasks/iteration8/`](../../agents/tasks/iteration8/README.md):

- **Part one** ("the board", docs 01–08) — a modal over the map with its own `<Canvas>` and fixed
  angled camera, real 3D unit models on a deterministic slot table, placed combat/reinforcement
  cards, both players' hands, staging areas, an active-modules strip, staging→skirmish
  drag-and-drop, a `TopBar` debug menu, and an x-axis pan rail. Closed at **198 files / 3881
  tests**, after a live smoke run found and fixed three defects (§15.9).
- **Part two** ("the flow rework", docs 09–10) — nine maintainer-requested changes after seeing
  part one rendered: nothing placed by default, a phase-gated **six-turn** flow with confirmation
  gates, units facing each other, cards lying flat and driving a hover/click preview, a full-bleed
  background, cards lifted off the ground, the grey bottom bar removed so hands/modules float, only
  `AIR_SUPPORT` modules shown, and a confirm button bar.

Measured on `iteration8` at this writing: **205 test files / 4184 tests**, `npm run build` exit 0,
`npm run lint` silent (re-measured for this document — see
[`summarization.md`](../summarization.md)). Nothing under `src/live/**` or `src/scene/**` changed
for this feature except two extractions named in the plan's doc 07 §2; the combat viewport shares
no store, no registry, and no drag controller with the map.

**What is real and what is not.** No `BattleFrame` is ever projected and no battle command is ever
submitted — `state/combatStore.ts` is a client-local, wire-*shaped* store seeded from a hand-authored
fixture (`fixtures/exampleBattle.ts`), on the model `src/hud/build/**` used before Iteration 4 wired
it to `BuildUnit`. The store mirrors `sc-console/core`'s `BattleFrame`/`Skirmish` field-for-field, so
the later hookup is meant to be a projection swap, not a rewrite of the render tree — see
`state/combatStore.ts`'s own header. Nothing here enforces a game rule beyond a **layout**
constraint (a drag can only land on a slot that exists); see §15.4 and §15.3 for exactly which
derived quantities the client *does* compute, each carrying an engine citation.

---

### 15.1 Shell, bands, and mount

`src/hud/HudOverlay.tsx` mounts `<CombatViewport/>` unconditionally, last among its siblings (a
`<Modal>` portal needs the shared pop-layer node to already exist). `CombatViewport.tsx` renders
`null` whenever `combatStore.open` is `false`.

When open, it renders a `<Modal placement={COMBAT_PLACEMENT} dismissOnClickAway={false}
dismissOnEscape={true}>` (full-screen: `top/left/right/bottom: 0`) containing one
`<div className="hud-combat">`, which holds two stacked children — `<CombatScene>` (the one
full-bleed `<Canvas>`) and `<CombatChrome>` (a `pointer-events: none` DOM overlay) — both wrapped in
`<CombatDragProvider>` so both the 3D scene and the DOM chrome can reach the one drag controller
(§15.4).

**Five horizontal bands**, defined in `combatLayout.ts` as CSS custom properties written onto
`.hud-combat` (`combatBandVars()`) — **seven tokens** in total, not the six an earlier plan-doc draft
counted:

| Token | Value | Band |
|---|---|---|
| `--combat-header-h` | `clamp(44px, 7vh, 64px)` | 1 — header |
| `--combat-staging-h` | `21vh` | 2 — staging areas |
| *(flex remainder)* | — | 3 — battlefield (the `<Canvas>`) |
| `--combat-modules-h` | `10vh` | 4 — active-modules strip |
| `--combat-hands-h` | `15vh` | 5 — both hands |
| `--combat-panel-bg`, `--combat-ground`, `--combat-backdrop` | (colors) | placeholder tint source (README D5) |

Band 3 is **not** a token — it is whatever `flex: 1 1 auto` leaves after the other four, floored at
`COMBAT_BATTLEFIELD_MIN_H_PX = 120` (mirrored by hand into `CombatViewport.css`'s
`.hud-combat__band--battlefield { min-height: 120px }`, since a CSS custom property can't feed a
`useFrame` camera calculation the way a plain constant can).

**Band 3's height genuinely varies with viewport height — this is measured, not assumed.**
`combatSceneLayout.ts`'s own header records a live smoke-run finding: a plan doc had assumed band
3 spans screen y 0.312…0.750 (the *mock's* proportions), but the shipped CSS's real window is
**0.271…0.651 at its tightest**, and even that is not a constant — band 4's top sits at 0.651 (800px
viewport), 0.681 (900px), or 0.703 (1000px), because band 5 (hands) exceeds its `15vh` flex-basis
(`min-height: auto` on a flex item resolves to its content's min-content height) and band 3, the
flex remainder, absorbs the difference. **The shorter the viewport, the less battlefield there is.**
The camera fit (§15.2) is solved against the tightest measured window, not the mock's.

**Z-layering**: `Modal` portals into the shared pop layer; `.hud-modal.hud-combat-modal` sits at
`z-index: var(--z-pop-raised)`. A live smoke run found this needed a fourth tier: `ConsolePanel.css`
was not portaled and set its own tabs/toggle to the ordinary `--z-hud-pop` (40), which the combat
modal's `--z-pop-raised` (45) then rendered on top of. Fixed by moving the console panel to
`calc(var(--z-pop-raised) + 1)` = 46 — a sanctioned, single-property exception to the
`src/console/**` scope boundary. Full ordering: `--z-hud-pop` (40) < `--z-pop-raised` (45, combat) <
console panel (46) < `--z-pop-blocking` (50, e.g. `<ConfirmModal>`) < toasts (60).

**Pointer-events chain**, so clicks reach the canvas underneath a `pointer-events: none` chrome
layer: `.hud-combat__chrome` (none) → `.hud-combat__band` (auto) → `.hud-combat__band--battlefield`
(none, so the battlefield band itself is a hole the canvas shows through) → individual content
wrappers inside each non-battlefield band (`auto`, re-enabling clicks on staging tiles, hand cards,
etc.). **This chain is asserted only by dispatching `PointerEvent`s directly on DOM nodes in tests
— no test reads the actual CSS declarations** (`test-audit.md`'s WEAK finding; jsdom has no CSS
engine and `vite.config.ts` sets `test.css: false`). A change that silently dropped one of these
`pointer-events` rules would break every drag/pan gesture in a real browser while the suite stayed
green. Worth a CSS-text regex test in the style of the z-index-tier pin above, if this file is
touched again.

Part two (item 7) removed `background: var(--combat-panel-bg)` from bands 4/5 and moved
`pointer-events: none` to the band containers themselves, re-enabling `auto` only on the inner
content wrappers — so the modules strip and both hands now float directly over the 3D scene instead
of sitting on an opaque bar.

---

### 15.2 The camera and the deterministic slot table

Everything in this section lives in **one module**, `src/hud/combat/combatSceneLayout.ts` — camera
constants and the screen↔world mapping together, "so the two can never disagree" (its own header,
quoting the same principle `hud/build/stagingLayout.ts` states for the map's Staging canvas). The
module imports nothing but its own types and `cardGeometry.ts`'s `CARD_ASPECT` — no THREE, no React,
no store — which is what makes it testable in milliseconds and lets the drag hit-test run with no
canvas at all.

**Coordinate system** (README D3): `+X` is always the viewer's side (screen right), `−X` the
opponent's (screen left) — fixed for the life of a battle. `sideSign(side)` is the one place the
`CombatSide` vocabulary becomes a sign. `Z` is row depth, row 0 farthest from the camera (most
negative Z, top of screen), matching both the mock's top-to-bottom row order and `Skirmish[]` array
order. `Y` is up; the ground plane is `y = 0`.

**Camera**: elevation is fixed at `COMBAT_CAMERA_ELEVATION_DEG = 34°` — shallower than the map's
60° or Staging's 75°, chosen so a unit model's silhouette reads and a card lying flat on the ground
stays legible. Azimuth is fixed at 0 — there is no orbit gesture, deliberately: rotating a
left/right battlefield would break "the current player is always on the right." `COMBAT_CAMERA_FOV
= 38`. Position and target are always *derived*, never hand-written:

```ts
combatCameraPosition(panX, distance) = [panX, distance·sin(elev), COMBAT_AIM_Z + distance·cos(elev)]
combatCameraTarget(panX)             = [panX, COMBAT_CAMERA_TARGET_Y, COMBAT_AIM_Z]
```

`panX` moves the camera **and** its target by the same amount — a pure lateral dolly, never an
orbit — which is what makes the inverse projection below depend on `panX` by one additive term.
`combatCameraDistance(rowCount)` is computed **once, at battle open**, and never changes during that
battle: constant at `COMBAT_CAMERA_DISTANCE_BASE` up to `COMBAT_DESIGN_ROWS` rows, then backs off
linearly by `ROW_PITCH * COMBAT_DISTANCE_ROW_BACKOFF` per extra row, clamped at
`COMBAT_CAMERA_DISTANCE_MAX`. A wide *row* is handled by the x-axis pan, never by zooming out — the
maintainer's ask is explicit that the camera "may only be moved on the x-axis."

Final camera constants, after two correction passes (§15.9 explains why both were needed):

| Constant | Value |
|---|---|
| `COMBAT_CAMERA_ELEVATION_DEG` | 34 |
| `COMBAT_CAMERA_FOV` | 38 |
| `COMBAT_CAMERA_DISTANCE_BASE` | 9.6 |
| `COMBAT_AIM_Z` | +0.46 |
| `COMBAT_DESIGN_ROWS` | 3 |
| `COMBAT_DISTANCE_ROW_BACKOFF` | 5.0 |
| `COMBAT_CAMERA_DISTANCE_MAX` | 21 (binds at 6 rows) |
| `BACKDROP_SETBACK` | 1.5 |

**The slot table** — `combatSlots(layout: CombatLayoutInput): CombatSlotTable` — is the single
source every unit, card, and highlight is positioned from; the renderer, the drag hit test, and the
tests all read the same table.

```ts
type CombatSlotKind = 'frontline' | 'support' | 'standardCard' | 'reinforcementCard'
interface CombatSlot { id, row, side, kind, index, position: [x, y, z], half: [x, z] }
interface CombatSlotTable { slots: CombatSlot[], rowCount, halfExtentX }
```

Rows are centred about `z = 0`: `rowZ(row, rowCount) = (row − (rowCount−1)/2) * ROW_PITCH`. Card
columns are computed **per side, battle-wide** (not per row), so a side's standard/reinforcement
columns align across every row — scannable at the cost of one long row pushing every row's cards
outward, a trade the ask calls rare and answers with the pan rail:

```ts
cardColumnX(maxSupportOnSide) = FRONTLINE_X + SUPPORT_PITCH * (maxSupportOnSide + 1) + CARD_GAP
```

Final slot-geometry constants (the module's own comment calls these seven numbers "the tuning
surface" — their *relationships*, not their values, are pinned by a geometry-invariants test, so a
future retune that makes cards overlap a neighbouring row fails the suite rather than reaching a
screenshot):

| Constant | Value | Meaning |
|---|---|---|
| `ROW_PITCH` | 1.05 | world Z between adjacent rows |
| `FRONTLINE_X` | 0.55 | \|x\| of a front-line unit |
| `SUPPORT_PITCH` | 0.50 | \|x\| step per support unit |
| `CARD_GAP` | 0.45 | outermost support column → standard card |
| `CARD_PITCH` | 0.96 | standard → reinforcement card column |
| `CARD_W` | 0.60 | card footprint across X (depth = `CARD_W * CARD_ASPECT`) |
| `UNIT_SLOT_HALF` | 0.22 | unit footprint half-extent |
| `MAX_RENDERED_ROWS` | 8 | rows beyond this are dropped **and logged**, never silently truncated |
| `COMBAT_UNIT_HEIGHT_ALLOWANCE` | 0.748 | tallest standing model the far row's framing must clear |
| `MIN_HALF_EXTENT` | `sideHalfExtentX(0)` (derived, ≈2.76) | half-extent of a zero-row battle |
| `COMBAT_SNAP_RADIUS` | `ROW_PITCH * 0.55` | drag-drop snap radius |

`combatSlots` is **total** — three degenerate cases, each with its own test: `rowCount === 0`
returns `{ slots: [], rowCount: 0, halfExtentX: MIN_HALF_EXTENT }` (reachable — a battle where one
side has no units skirmishes at all, `skirmishCount === 0`); `rowCount > MAX_RENDERED_ROWS` drops
the extra rows with a `console.warn`; a side with zero supporters still gets one `SUPPORT_PITCH` of
clearance so an empty support band still reads as a band.

**The inverse projection**, `combatGroundPoint(x, y, aspect, panX, distance)`, is a **closed-form**
inverse of the (fixed, known) camera projection onto `y = 0` — not a raycast against a live camera.
It is ported, not re-derived, from `hud/build/stagingLayout.ts`'s `stagingGroundPoint`: same basis
construction (forward / right = forward×up / up = right×forward), same NDC ray, same `y=0`
intersection, same degenerate guard. Being closed-form is exactly what lets the combat viewport
avoid `live/cameraRegistry.ts` entirely (§15.4) and be unit-tested with no canvas. Its round-trip
test — a grid of points × 3 aspects × 3 pan offsets, projected forward independently and back,
asserted within `1e-6` — is called, in the plan, "the single most valuable test in the iteration";
`stagingLayout.ts` has no equivalent test today, and the drop-offset defect that module was written
to fix would have been caught by one. `nearestSlot(point, slots, radius)` mirrors
`hud/common/dnd/snapRegistry.ts`'s `nearestSnap` for world space: nearest slot within `radius`,
ties broken toward the earlier slot in the array.

**The x-axis pan**: `visibleHalfWidth(aspect, distance)` is the half-width visible at the ground
plane; `combatPanLimit(halfExtentX, aspect, distance) = max(0, halfExtentX + COMBAT_PAN_MARGIN −
visibleHalfWidth(...))`. When the limit is `0` — the common case, the whole battlefield already fits
— `<CombatPanRail>` is **not rendered at all**, the same "vanish entirely when nothing is legal"
rule `live/hud/CommandsArea.tsx` follows. With the shipped constants at 16:9 the crossover is 6
supporters on the widest row (moved from 3 when the camera backed off after the smoke run — see
§15.9). `panX` lives in a module-level ref (`combatPan.ts`), written imperatively in `useFrame` —
no `setState` in `useFrame`, the repo's standing rule; the rail itself is a DOM element in band 3's
bottom gutter, not a ground-plane drag, avoiding the two-conflicting-drags-on-one-surface problem
`usePanZoom.ts` had to solve on the map.

---

### 15.3 The phase machine and the six-turn flow

`combatTypes.ts`'s `CombatBattleStep` mirrors the engine's `BattleStep` (9 values); the viewport
builds four of them: `ESTABLISH_SKIRMISHES`, `ASSIGN_SUPPORT`, `PLACE_COMBAT_CARDS`,
`RESOLVE_SKIRMISHES`. `CombatState.step` plus `CombatState.awaiting` (mirroring
`BattleFrame.awaiting: BattleSide | null`) **are** the phase — no second, parallel `phase` enum was
introduced (README D1's "store is wire-shaped" is preserved deliberately). Two side vocabularies
coexist and never mix: `CombatBattleSide = 'ATTACKER' | 'DEFENDER'` (the engine's axis) and
`CombatSide = 'viewer' | 'opponent'` (the screen axis, README D3). `state/combatModel.ts`'s
`viewerBattleSide`/`sideOfUnit`/`playerIdForSide` are the only functions that bridge the two.

**The flow is six acting turns, not the five a first reading of the ask suggests.** The maintainer's
description implies "attacker places all → confirm → *defender rearranges his own supporters* →
confirm → …", i.e. the attacker touches the defender's supporters and the defender only adjusts
them. The engine disagrees: `BattleDecider.java:729`'s `decideAssignSupport` refuses whenever
`!entity.id().owner().equals(assign.player())` — **a player may only assign units he owns.** There
is no propose/adjust mechanic anywhere in the battle code and no `Rejection` type suggesting one
ever existed. So the attacker never touches the defender's supporters at all; the defender assigns
his own from scratch, and the attacker ends up confirming *twice* (`ConfirmArrangement` closes turn
1, `ConfirmSupport` closes his own half of support assignment) rather than once.

| # | `BattleStep` | Actor | Gesture | Closes with |
|---|---|---|---|---|
| 1 | `ESTABLISH_SKIRMISHES` | attacker | drag **either player's** unit into an empty front-line slot on that unit's own side | `ConfirmArrangement` |
| 2 | `ASSIGN_SUPPORT` (attacker half) | attacker | drag **his own** leftover units into support slots on his own side | `ConfirmSupport` |
| 3 | `ASSIGN_SUPPORT` (defender half) | defender | drag **his own** leftover units into support slots on his own side | `ConfirmSupport` |
| 4 | `PLACE_COMBAT_CARDS` (first placer, `COMBAT_STEP6_FIRST_PLACER`, default ATTACKER) | first placer | drag hand cards onto his own card slots | `ConfirmCardPlacement` |
| 5 | `PLACE_COMBAT_CARDS` (second placer) | second placer | same, his own slots | `ConfirmCardPlacement` |
| 6 | `RESOLVE_SKIRMISHES` | attacker | click an unresolved row, any order | — auto-advances when none remain |

**`actingBattleSide(s)`** (`state/combatModel.ts`) is the single function that decides who acts:

```ts
export function actingBattleSide(s: CombatState): CombatBattleSide | null {
  switch (s.step) {
    case 'ESTABLISH_SKIRMISHES': return 'ATTACKER'   // BattleDecider.java:611/674/702 — frame.attacker(), not awaiting
    case 'ASSIGN_SUPPORT':
    case 'PLACE_COMBAT_CARDS':   return s.awaiting   // BattleDecider.java:2623-2641 — currentAwaitedStep reads awaiting
    case 'RESOLVE_SKIRMISHES':   return 'ATTACKER'   // BattleDecider.java:1186 — frame.attacker(), not awaiting
    default:                     return null
  }
}
```

**`BattleFrame.awaiting` is stale during `ESTABLISH_SKIRMISHES` and `RESOLVE_SKIRMISHES`, by the
engine's own design.** `applyBattleStepAdvanced` (`BattleApplier.java:53-59`) advances `step` but
never clears `awaiting`, and `Event.BattleSideAwaited` — the only event that ever writes it — is
never emitted entering either of those two steps (its complete emission-site list is
`BattleDecider.java:110, 398, 711, 796, 805, 1154`; none is on those two paths). So `awaiting` reads
whatever the *previous* awaited step left behind throughout both — the wrong player, in general. The
engine gets away with this because those two steps' own commands compare `frame.attacker()`
directly rather than reading `awaiting` — which is exactly why `actingBattleSide` hard-codes
`'ATTACKER'` for both instead of reading `s.awaiting`. **`canAct` and every consumer must never read
`state.awaiting` directly** — only `actingSide`/`actingBattleSide`.

The fixture ships the stale value **as a live negative control, not an oversight**:
`EXAMPLE_BATTLE.step === 'ESTABLISH_SKIRMISHES'` with `awaiting: 'DEFENDER'`, and
`exampleBattle.test.ts` asserts `actingBattleSide(EXAMPLE_BATTLE) === 'ATTACKER'` (and
`actingSide === 'opponent'`) despite that stale `awaiting`.

**Confirmation gates** — `combatStore.ts`'s `confirmPhase()` mirrors the four engine commands that
close a turn:

| From | Closes | To |
|---|---|---|
| step 1, ATTACKER | `ConfirmArrangement` | `step = ASSIGN_SUPPORT`, `awaiting = ATTACKER` |
| step 2, ATTACKER | `ConfirmSupport` | `awaiting = DEFENDER` (step unchanged) |
| step 3, DEFENDER | `ConfirmSupport` | `step = PLACE_COMBAT_CARDS`, `awaiting = COMBAT_STEP6_FIRST_PLACER` |
| step 4/5, each placer | `ConfirmCardPlacement` | `awaiting = other side`, then `step = RESOLVE_SKIRMISHES` with `awaiting` **left stale** |

Confirm is one-way — there is no un-confirm among the engine's 25 battle commands; the only reset
is a full reseed from the debug menu (§15.6).

**Three completeness predicates** gate the Confirm button's enabled state, each a cited port of the
matching `BattleQuery` method — `arrangementComplete` (every row paired, `BattleQuery.java:~130-140`),
`supportAssignmentComplete(battleSide)` (that side's staging area empty, `:206-208`),
`cardPlacementComplete(battleSide)` (every row has that side's `standard` card;
the reinforcement slot is never required — `CBT-BG-130` is real and server-owned, `:237-244`). Per
README D4 (amended), these gate the button's *disabled-with-reason* state only — `confirmPhase()`
itself permits confirming an incomplete phase unconditionally; the client never adjudicates
legality.

**Hot seat, and the one hookup seam.** No server exists, so one local user drives both sides.
`CombatState.viewer` is immutable for the life of a battle (never flips per phase); what changes is
*which screen side is interactive*, derived — never stored — by `actingSide(state)`:

```ts
export function canAct(s: CombatState, side: CombatSide): boolean {
  if (actingSide(s) !== side) return false
  return COMBAT_HOTSEAT || side === 'viewer'   // part two: flip COMBAT_HOTSEAT to false
}
```

`COMBAT_HOTSEAT` and `COMBAT_STEP6_FIRST_PLACER` (`combatTypes.ts`) are the file's only two
constants — a deliberate exception to "no constants in a types file." `hands.opponent?: CardId[]`
exists solely so the hot-seat local player has something to drag during the opponent's own
`PLACE_COMBAT_CARDS` turn (part-one's `hands` shape gave the opponent no card identities at all,
which stranded turn 4 whenever the fixture's opponent was the attacker). It is consumed **only** by
`CombatHands.tsx`'s drag-payload construction — the render path is untouched, the opponent cluster
always renders exactly `hands.opponentCount` `<CardBack>`s regardless (a regression test pins this).
It is a hot-seat-only, prototype-only field, marked for deletion once a real second client sits
behind the opponent seat and `COMBAT_HOTSEAT` flips to `false`.

**Turn 6's scope, precisely.** Clicking an unresolved row (attacker only) marks it resolved via
client-local `resolvedRows: number[]` (a prototype-only field, same category as `assist`/`faceUp`
below); the row's cards flip `faceUp = true` on both placements and the row dims. When no unresolved
row remains, the status bar reads "All skirmishes resolved" — **it does not advance to
`RESOLVE_SPLASH_DAMAGE`.** No dice, no reveal animation, no card-value comparison, no winner, no
unit destruction, no splash, no retreat, no outcome banner, and no `ResolveSkirmish` command is ever
actually submitted. Steps 8–9 of the engine's battle flow remain wholly out of scope.

---

### 15.4 The drag stream

The combat viewport runs **its own drag controller**, joining neither of the map's two drag systems.
It does not register with `src/live/cameraRegistry.ts` (a second canvas registering there would
silently redirect every map drop's raycast to the combat camera) and it does not put slots in
`uiStore.dropTargets` (combat slots would enter the map's nearest-target search, and vice versa —
both silent wrong-answer failures). Neither is needed: the camera is fixed (§15.2's closed-form
inverse projection) and the slots are deterministic, so there is nothing to register.

**Two payload kinds**, a discriminated union on `kind` (`combatTypes.ts`):

```ts
type CombatDragPayload = CombatUnitDragPayload | CombatCardDragPayload

interface CombatUnitDragPayload {
  kind: 'combatUnit'; unitId: string
  from: { kind: 'staging' } | { kind: 'support'; row: number }
  unitDefId: string; color: string
}
interface CombatCardDragPayload {
  kind: 'combatCard'; cardId: string
  from: { kind: 'hand' } | { kind: 'slot'; row: number; slot: 'standard' | 'reinforcement' }
  art: string; color: string
}
```

`combatUnit` (part one) carries `from` so the gesture is bidirectional — a placed supporter can move
rows or return to staging. `combatCard` (part two, added for the card-placement turns) is the
extension point part one's plan explicitly pre-named: "the drag sources are heterogeneous… do not
add a third controller."

**State split** (continuous vs. discrete, the repo's standing rule): `combatDragPointer.ts` is a
module-level ref, written every `pointermove`, never React/zustand state.
`combatDragStore.ts` (zustand, deliberately in `hud/combat/` not `state/` — transient, single-
subtree state) holds `dragging`/`payload`/`hoveredSlotId`, and every setter no-ops on an unchanged
value.

**Gesture flow** (`CombatDragContext.tsx`'s `CombatDragProvider`): `pointerdown` on a source calls
`startDrag`, attaching window-level `pointermove`/`pointerup`/`pointercancel` listeners.
`pointermove` only writes the pointer ref — the per-frame hover/hit-test is deliberately **not**
done here; it's `CombatDragGhost.tsx`'s `useFrame` job, since that already computes
`combatGroundPoint` every frame to move the ghost model, and doing the hit test twice would be a
second source of truth. `pointerup` reads fresh state, computes the ground point, filters the slot
table to a **candidate set** (`candidateSlotsFor`, doc/table below), runs `nearestSlot` within
`COMBAT_SNAP_RADIUS`, and resolves a `CombatRelease`. `pointercancel` resolves as an unconditional
miss (`slot = null`), skipping the ground/candidate computation entirely.

**`candidateSlotsFor(payload, table, state)`** *is* the prototype's entire legality model — a layout
constraint, never a rules one (README D4 amended: "the phase decides which gesture is offered, not
whether a particular drop is legal"). It consumes `combatModel.ts`'s `canDragUnit`/`canDropUnitOn`/
`actingSide`/`canAct` rather than re-deriving the gate table:

| Phase | Candidates |
|---|---|
| `ESTABLISH_SKIRMISHES`, unit payload | empty `frontline` slots on the unit's own side |
| `ASSIGN_SUPPORT`, unit payload, owned by the acting side | a prospective support slot per row, on that unit's own side only |
| `PLACE_COMBAT_CARDS`, card payload | the acting side's `standardCard` **and** `reinforcementCard` slots, all rows |
| anything else | `[]` |

**Release rules**: a hit resolves to `pair` / `assign` / `placeCard`. A miss resolves to `unpair`
(unconditionally, during `ESTABLISH_SKIRMISHES` — a documented type gap, since a front-line-origin
drag is indistinguishable at the type level from a staging-origin one and both use `from: {kind:
'staging'}`) / `unassign` (support-origin miss elsewhere) / `returnCard` (slot-origin card miss) /
`none` (silent no-op — no toast, unlike the map's honest-illegal-drop-toast convention, because
"you released over empty ground" isn't information the candidate outlines didn't already convey).

**Ghost & highlights.** There is no floating DOM ghost — "the real model in the scene is the ghost,"
the repo's standing convention for a drag heading into a 3D scene. `CombatDragGhost.tsx` renders the
actual `<UnitModel>` or a `<CardMarker>` (wrapped for in-plane spin, §15.6) at the live ground point.
`CombatSlotHighlights.tsx` draws dashed candidate outlines for **every** candidate the instant a drag
begins (on pickup, not on hover), a solid hover ring at the currently-hovered slot, and — for unit
payloads only — a translucent preview model at the hovered slot.

**A gap the closing test audit found and part two fixed**: `CombatStagingArea.tsx` never filtered
the in-flight dragged unit out of its own render list, despite `CombatDragContext.tsx`'s own code
comment promising exactly that filter. `CombatUnitSlots.tsx` (the 3D-scene renderer) implemented and
tested the equivalent filter correctly; the DOM staging panel never imported `combatDragStore` at
all, so during a drag the unit rendered twice — once in its staging tile, once as the ghost. Fixed
in the same pass that added item 1's phase-gated staging eligibility.

---

### 15.5 The card preview

Two independent slots, one per `CombatSide`. Hover shows; a click **locks** it (released only by
clicking the same card again, or by clicking another card of the same side).

```ts
interface CombatCardPreviewState {
  hovered: Record<CombatSide, CardId | null>
  locked: Record<CombatSide, CardId | null>
  setHovered(side, id): void
  toggleLocked(side, id): void
}
function selectPreview(s, side): CardId | null   // locked wins over hovered, per side
```

The store lives in `hud/combat/` (`combatCardPreviewStore.ts`), not on `combatStore` — a hover isn't
a battle fact — and not React context, since the trigger lives inside `<Canvas>` while the overlay
renders in the DOM. Every setter no-ops on an unchanged value, the same discipline
`combatDragStore.setHoveredSlotId` follows.

**Layout** (`combatCardPreviewLayout.ts`, pure, DOM-free): `combatCardPreviewRect(side,
viewportWidth, viewportHeight)` pins the rect below the staging band (deriving that band's bottom
from `combatLayout.ts`'s own exported `COMBAT_HEADER_H`/`COMBAT_STAGING_H` — never a re-declared
number) and hard against that side's outer screen edge — the viewer's preview hugs the right edge,
the opponent's hugs the left, neither ever crosses the midline. Width is clamped to `[200, 420]` px.

**Rendering** reuses `hud/common/CardEnlargedOverlay.tsx` rather than reimplementing it — the same
component `StagingModal` already drives from an R3F hover. It gained one additive prop, `rect?:
EnlargedRect`, which wins over `anchor`/`previewRect` when supplied; `undefined` (every existing call
site's default) is byte-identical to before. `CombatCardPreview.tsx`, mounted once by
`CombatChrome`, renders two independent `<CardEnlargedOverlay>`s so a change on one side never
re-renders the other.

**Trigger** (`CombatCardSlots.tsx`): a placed card's wrapper group gets `onPointerOver`/
`onPointerOut` → `setHovered` and `onClick` → `toggleLocked` — but **only when the card's face is
actually visible**. A card back (the opponent's hidden card, the honesty rule) gets no handler at
all, not a disabled one — it has no identity to preview.

---

### 15.6 Fixtures and the debug entry point

`fixtures/exampleBattle.ts` exports two `CombatState` literals, both rebuilt in part two to
represent the **opening of turn 1** — item 1's "nothing placed by default":

- **`EXAMPLE_BATTLE`** — viewer = Arcturus Mengsk (terran, DEFENDER, 5 units: marine×2, firebat,
  siege tank, wraith); opponent = Aldaris (protoss, ATTACKER, 3 units: zealot×2, dragoon).
  `skirmishCount(...) = min(5, 3) = 3` — computed, not hard-coded. All three rows start fully empty
  (`attackerUnit: null, defenderUnit: null, supportingUnits: [], both card placements {standard:
  null, reinforcement: null, standardFromDeck: false, faceUp: false}`). `step:
  'ESTABLISH_SKIRMISHES'`, `awaiting: 'DEFENDER'` — deliberately the stale value (§15.3). `staging`
  holds every unit of the battle on its owner's side. `hands`: 5 real `CardId`s for the viewer, 4 for
  the opponent (both real ids, per `hands.opponent`'s hot-seat purpose above). `modules`: one
  `AIR_SUPPORT` module per side (part two narrowed the fixture to `AIR_SUPPORT` only, item 8).
  `resolvedRows: []`. Planet `tarsonis`, area 0.
- **`EXAMPLE_BATTLE_WIDE`** — spreads `EXAMPLE_BATTLE`, widens the viewer's roster to 11 units so
  that once arranged (by a test-only helper reconstructing the old at-rest shape, not shipped
  pre-placed) the battle is wide enough to exceed `combatPanLimit`'s crossover. At rest, both
  fixtures' pan limit is `0` — "wide" is now a property of the roster, not the resting state.

**Debug entry point**: `src/hud/top/TopBar.tsx`'s menu popover — previously a placeholder reading
"Menu / Not implemented in this prototype" — now offers two `role="menuitem"` buttons, "Open combat
view" and "Open combat view (wide row)". Neither is gated on mock-vs-live mode; opening in live mode
over the real map is deliberate, so a reviewer can check z-layering against the console panel and
toasts (§15.1).

**Reseed vs. reopen.** Reseeding on every click would silently discard any in-progress drag when a
reviewer reopens the same fixture to check a specific state. `TopBar.tsx` keeps a component-scoped
`ref` tracking which fixture object was last opened: clicking the *same* fixture again just flips
`open` back to `true` (no reseed, state preserved); clicking the *other* fixture calls
`combatStore.openCombat(fixture)`, a genuine full reseed.

---

### 15.7 Module and file map

| File | Role |
|---|---|
| `combatTypes.ts` | Pure types — the entire wire-shaped contract, both drag payload kinds, `COMBAT_HOTSEAT`/`COMBAT_STEP6_FIRST_PLACER` |
| `state/combatModel.ts` | Pure — engine-axis↔screen-axis bridge (`viewerBattleSide`, `sideOfUnit`, `playerIdForSide`), `skirmishCount`/`frontLineEligibleCount`, the phase model (`actingBattleSide`, `actingSide`, `canAct`, `canDragUnit`, `canDropUnitOn`), the three completeness predicates |
| `state/combatStore.ts` | Zustand — the wire-shaped `CombatState` + every mutating action (pairing, support, card placement, `confirmPhase`, resolve, `openCombat`/`close`) |
| `combatSceneLayout.ts` | Pure, frozen — camera constants, the slot table, the inverse projection, the pan bound (§15.2) |
| `combatLayout.ts` | Pure — DOM/CSS band tokens, modal placement, title formatting |
| `combatPan.ts` | Pure + module-level ref — pan gesture arithmetic |
| `combatCardFace.ts` | Pure — the three-state (empty / face-up / back) card-face decision |
| `combatCardGeometry.ts` | Pure — `cardSpin(side)`, `CARD_PLANE_LIFT` |
| `combatCardPreviewLayout.ts` / `combatCardPreviewStore.ts` | Pure / zustand — the card preview's rect geometry and hover/lock state |
| `combatDragApi.ts` / `combatDragStore.ts` / `combatDragPointer.ts` | Context type + zustand + module ref — the drag controller's state |
| `combatDrop.ts` | Pure — candidate slots + release decision |
| `combatHandConfig.ts` | Pure — combat's own `HandLayoutConfig` |
| `CombatViewport.tsx` / `.css` | Component — the modal shell; derives the slot table, camera distance, and pan limit |
| `CombatChrome.tsx` | Component — composition point, mounts header/staging/pan-rail/modules/hands/commands/preview into bands |
| `CombatScene.tsx` | Component — the one `<Canvas>`, composition point for scene children |
| `CombatCameraRig.tsx` | Component — imperative per-frame camera writer |
| `CombatBackdrop.tsx` | Component — **one** camera-facing image plane carrying the per-(planet, area) backdrop art (**CORRECTION, Iteration 8 single-plane-backdrop task**: was "ground + backdrop wall placeholder meshes"; the two-mesh model was rejected outright — see doc 03 §6.1's correction and the file's own header) |
| `combatBackdropPlane.ts` | Pure — where that plane goes (position/rotation/size/depth) and the `background-size: cover` UV crop |
| `CombatHeader.tsx` | Component — band 1: title, both player names, back button |
| `CombatStagingArea.tsx` / `.css` | Component — band 2: per-side staging panel, drag source |
| `CombatPanRail.tsx` / `.css` | Component — DOM x-axis pan rail |
| `CombatSkirmishRows.tsx` | Component — composition point, slot table → 4 scene-content children |
| `CombatUnitSlots.tsx` | Component — front-line/support unit models, facing rotation, phase-gated drag source |
| `CombatCardSlots.tsx` | Component — placed cards as flat quads; owns the in-plane rotation fix and the preview trigger |
| `CombatSkirmishClickTargets.tsx` | Component — invisible per-row hit meshes for the turn-6 resolve gesture |
| `CombatModulesStrip.tsx` / `.css` | Component — band 4: active-modules icon strip |
| `CombatHands.tsx` / `.css` | Component — band 5: both hands, drag sources for card placement |
| `CombatCommands.tsx` / `.css` | Component — floating status/Confirm button bar |
| `CombatDragContext.tsx` | Component — the one drag controller, pointer listeners, release resolution/application |
| `CombatDragGhost.tsx` | Component — the in-flight dragged unit/card as a real model, per-frame hit test |
| `CombatSlotHighlights.tsx` | Component — candidate outlines, hover ring, translucent unit preview |
| `CombatCardPreview.tsx` | Component — the two per-side preview overlays |
| `fixtures/exampleBattle.ts` | Data — `EXAMPLE_BATTLE` / `EXAMPLE_BATTLE_WIDE` |

Beyond `src/hud/combat/**`: `src/hud/HudOverlay.tsx` mounts the viewport; `src/hud/top/TopBar.tsx`
is the debug entry point; `src/hud/common/CardMarker.tsx` gained no behavior change, only a
clarifying header comment (§15.9); `src/hud/common/CardEnlargedOverlay.tsx` gained one additive
`rect?` prop for the card preview.

---

### 15.8 Where to look for X

| I want to... | Look at |
|---|---|
| Change the combat camera (FOV, tilt, distance, framing trim) | `src/hud/combat/combatSceneLayout.ts` — **frozen this wave, no single owner**; re-derive against a live screenshot, not the mock, if retuning (§15.9) |
| Change a slot's geometry (row pitch, card spacing, unit footprint) | same file — the seven-constant "tuning surface"; a colocated geometry-invariants test pins their relationships |
| Add/change a turn in the six-turn flow | `state/combatModel.ts` (`actingBattleSide`, the three completeness predicates) + `state/combatStore.ts` (`confirmPhase`'s transition table) — cite the `rulesEngine` file+line for anything new; an uncited port is a rulebook (README D4) |
| Change what a drag can pick up or drop on | `src/hud/combat/combatDrop.ts` (`candidateSlotsFor`) — consumes `combatModel.ts`'s `canDragUnit`/`canDropUnitOn`, never re-derives them |
| Add a third drag payload kind | `combatTypes.ts`'s `CombatDragPayload` union, then `combatDrop.ts` + `CombatDragGhost.tsx` — the drag sources are heterogeneous by design, do not add a second controller |
| Change the card preview's trigger or layout | `CombatCardSlots.tsx` (trigger, face-up cards only) + `combatCardPreviewLayout.ts` (rect geometry) + `combatCardPreviewStore.ts` (hover/lock state) |
| Change the fixture (rosters, hands, modules) | `fixtures/exampleBattle.ts` — keep `skirmishCount(...)` derived, never hard-code the row count |
| Change the debug entry point | `src/hud/top/TopBar.tsx`'s menu popover |
| Retire the hot seat for a real second client | `combatTypes.ts`'s `COMBAT_HOTSEAT` (flip to `false`, drop `canAct`'s `\|\| side === 'viewer'` branch) — also delete `hands.opponent`, `COMBAT_STEP6_FIRST_PLACER` (replace by mirroring `mustPlayCardsFirstFaceUp`), and the three completeness predicates once real `legal` commands arrive |

---

### 15.9 Verification status — what has been checked live, and what has not

**One automated live smoke run happened, early, against part one only**, before the maintainer asked
for smoke runs to stop for this feature. It found and fixed three real defects: the nearest skirmish
row's unit models clipped at the feet against a camera fit solved against a plan-doc's *stated* band
proportions rather than the shipped CSS's *actual*, viewport-height-dependent ones (§15.1); a placed
card rendered as an 83×20px edge-on sliver because `CombatCardSlots.tsx` passed `<CardMarker>` only
a `position`, never the slot's own `CARD_W`-derived width — `CardMarker` sizes itself from an
unrelated private constant, so an empty slot outline and a filled slot were different sizes and the
drop hit-test matched neither; and the console panel's z-index tier let the combat modal render on
top of it (§15.1). **All three fixes were never visually re-confirmed against a fresh screenshot.**

**Automated smoke runs were stopped at that point, at the maintainer's request — but part two did
not ship unseen.** The maintainer looked at the running app and reported: *"The card slots for
friendly combat cards are still vertical!"* That is a live check, performed by the maintainer's own
eyes rather than an automated script, and it found a real defect the fully-green 4175-test suite had
missed outright. Fixed in `fce4189`:

- Item 3 (§1.6 of the deviations ledger) rotated the *filled* card via an outer `cardSpin` group, but
  `EmptyCardOutline` still rendered straight from `slot.half`, unrotated. Because the wave-2 fixture
  starts with nothing placed (item 1), a viewer slot with nothing in it renders an empty outline —
  which went through the unrotated path — while an opponent slot with nothing in it renders a card
  **back** instead (the honesty rule), which *was* already rotated correctly. That is precisely why
  the defect was visible on the friendly side only.
- `combatSceneLayout.ts`'s `cardHalf` was still `[CARD_W/2, CARD_W*CARD_ASPECT/2]` — portrait — so
  the drop hit-test footprint disagreed with the rendered (rotated) card.
- Found while fixing, not reported by the maintainer: `sideHalfExtentX` added `CARD_W/2` to reach a
  reinforcement card's outer edge — correct for a portrait card, wrong by 0.163 world units for a
  landscape one, understating the battlefield extent that feeds the pan limit and the backdrop width.

**Why the suite missed it**: the existing guard asserted the outline and the filled card share the
same *width*, never the same *orientation* — a test that pins one property of a pair while leaving
the property that actually broke unasserted stays green right through exactly this kind of defect.

**The fix**: both the outline and the filled card now build their local rectangle from one shared
`CARD_LOCAL_HALF` (`combatCardGeometry.ts`) and wrap it in an identical `cardSpin` group, with a
cross-check test proving the swapped `cardHalf` constant equals a real slot table's `half` exactly,
so the two cannot drift apart again. `CARD_PITCH` was checked and deliberately not grown (a landscape
card is 0.9256 world units wide against a 0.96 pitch, leaving 0.034 — thin but genuinely positive).
H7's freeze on the camera/geometry constants was lifted narrowly for the X-axis card footprint only;
the five camera constants and `ROW_PITCH` are untouched. The same commit closed three test-audit
gaps, the most significant being that `COMBAT_UNIT_FACING` was asserted **against itself** — a sign
flip would have passed every assertion, and that sign is the entire content of item 2.

**What remains unverified by eye.** The maintainer's check was a spot report on one visible symptom,
not a walkthrough of the feature — it confirms the reported defect is fixed, nothing more. Still
never seen rendered together in a browser: the six-turn flow itself (all four phases, both
confirm-twice attacker turns, the hot-seat handoff), the confirm/status bar, the card preview, units
actually facing each other, the full-bleed background, the floating (no-background) hands/modules
bands, and — still — the three part-one fixes above, none of which has ever been re-confirmed against
a fresh screenshot either.

**Two known, accepted, cosmetic defects, both deliberately shipped rather than silently patched
over:**

- **`wraith` and `sciencevessel` face backwards.** `CombatUnitSlots.tsx`'s
  `COMBAT_UNIT_FACING = -Math.PI / 2` is one uniform per-side rotation, tuned to the **majority**
  reading of a raw-geometry forward-axis measurement across 12 fixture-relevant `.obj` files (parsed
  `v x y z` lines directly, no renderer). Most humanoid/ground units (`marine`, `goliath`, `vulture`,
  `medic`, `valkyrie`, `dragoon`) skew `+Z`; `wraith` and `sciencevessel` — both vessel-shaped hulls
  rather than held-weapon silhouettes — measured the opposite way and so face *away* from the
  opponent instead of toward them once placed. `firebat`/`ghost`/`zealot` were inconclusive and are
  simply unverified, not confirmed correct. A per-model facing-offset table
  (`scene/map/tokens/unitModelFor.ts`) is the named follow-up, explicitly out of scope for this
  iteration.
- ~~**The full-bleed backdrop covers aspect ratios up to `BACKDROP_MAX_ASPECT = 3.0`** — fine through
  21:9, not guaranteed past it (e.g. 32:9 super-ultrawide).~~
  **CORRECTED (single-plane-backdrop task): no longer a limitation, and replaced by a different one.**
  The backdrop is now one camera-facing plane fitted to the **live** canvas aspect, so it covers any
  aspect, 32:9 included. What is bounded instead is how much of the *picture* is visible: the art is
  2.01 : 1 and is cover-fitted, so at aspects at or below 2.01 the full image height shows and the
  sides are cropped; past it the fit flips and the top/bottom are cropped instead, which raises the
  painted ground line slightly (~0.02 of canvas height at 21:9).
- **The backdrop has not been seen rendered.** Its placement is derived from `combatSceneLayout.ts`'s
  own camera functions and swept by tests, but "does the painted ground line actually meet the far
  row" is a claim about the *art*, checkable only in the running app. This surface has been got wrong
  twice; it is the first thing a live acceptance pass should look at.

**Outstanding, and the highest-value next step for this feature**: a live acceptance pass — the
existing part-one live-verification script (`docs/agents/tasks/iteration8/07-milestones-testing-
acceptance.md` §7), extended to walk all six turns of part two — has not been run. The maintainer's
spot check already demonstrates the value of doing this properly: one untargeted look at the running
app found a defect a 4175-test green suite had missed outright. Everything above that is "verified by
tests and arithmetic only" is a candidate for the same kind of finding.

**The pattern, stated once more.** This is the third iteration in this repo where a live check —
here, the maintainer's own eyes on the running app, not an automated script — caught a defect the
entire green test suite could not; Iteration 4's live end-to-end run and Iteration 7's post-playtest
rework are the other two (see [`summarization.md`](../summarization.md)). The specific mechanism here
is worth generalizing beyond this one bug: a test that pins one property of a pair (the outline and
the filled card share a *width*) while leaving the property that actually broke (they share an
*orientation*) unasserted will pass every run right up until someone looks at the screen.
