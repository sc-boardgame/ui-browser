*Part of [UI Design — As-Built](../ui-design.md).*


## 15. The combat viewport — the live battle screen

`src/hud/combat/**` is a full-screen modal, mounted unconditionally by `HudOverlay.tsx`, that
renders one battle: a fixed-camera 3D board with a deterministic unit/card slot table, both
players' hands, staging areas for unplaced units, an active-modules strip, and a floating
confirm/status bar. It opened this iteration as a **client-local prototype** — seeded from a
hand-authored fixture, nothing enforced beyond layout — on exactly the pattern `src/hud/build/**`
was originally built on. The rest of the iteration hooked it to the live game: a pure projection
turns the server's real `BattleFrame` into the same store shape the prototype already rendered
(§15.6), gestures submit real battle commands gated purely by the server's own `legal` list
(§15.5), a spinning marker on the map opens and reopens it for whichever battle is actually current
(§15.8), and two small read-only modules reconstruct what the wire view itself cannot show — which
cards are face-down-but-placed, and what a resolved skirmish's cards were — from the event stream,
because the engine never puts either fact on a `PlayerView` (§15.7).

The viewport now runs in **two modes side by side**, selected once at the gesture entry point and
never mixed within one code path (§15.5): a **mock hot seat**, in which one local user drives both
sides through `combatStore`'s own mutating actions and `state/combatModel.ts`'s gate predicates,
reachable only from `TopBar.tsx`'s debug menu (§15.8, mock-only); and **live mode**, in which the
store is reseeded wholesale from the server's own frame on every accepted view and is otherwise
read-only — every gesture submits a command and waits for the next reseed to show the result. Both
modes render through the identical component tree, because both ultimately produce the same
wire-shaped `CombatState` (`state/combatTypes.ts`); this is the payoff of building the prototype
wire-shaped in the first place (that file's own header, "why wire-shaped").

**The one concept that matters most in this file tree: two side vocabularies that must never be
confused.** The engine's battle axis is `CombatBattleSide = 'ATTACKER' | 'DEFENDER'`
(`state/combatTypes.ts:113`) — it has nothing to do with left and right, and a spectator watching
someone else's battle has no seat on it at all. The viewport's screen axis is
`CombatSide = 'viewer' | 'opponent'` (`state/combatTypes.ts:109`) — `+X` is always the viewer,
screen-right, for the whole life of a battle, whether the viewer is attacking or defending, so "the
current player is always on the right" holds no matter which side of the actual battle they're on.
**`state/combatModel.ts` is the only module where the two meet** — `viewerBattleSide` and its
generalization `playerIdForSide` (`state/combatModel.ts:88`, `:156`) are the one bridge; every
other file in `hud/combat/**` speaks `CombatSide` exclusively, and every file that names a wire
`BattleSide` (the live projection, the command bridge) speaks `CombatBattleSide` exclusively. A
spectator — `viewerBattleSide(s) === null` — is not an edge case bolted on afterward: it is folded
into the bridge itself, arbitrarily but consistently seating the attacker on the right
(`combatModel.ts:138-139`), so rendering never has to special-case "nobody is watching from a
seat."

---

### 15.1 Shell, bands, and mount

`CombatViewport.tsx` renders `null` whenever `combatStore.open` is `false`; when open it renders a
full-screen `<Modal>` containing one `<CombatScene>` (the one `<Canvas>`) and one `<CombatChrome>`
(a `pointer-events: none` DOM overlay), both wrapped in `<CombatDragProvider>` so scene and chrome
share one drag controller (§15.4).

⚠ Band 2's two staging panels are **not** always present: each disappears once its own side has
nothing left staged (§15.14). The band keeps its full height either way — only the panels leave — and
the band container is `pointer-events: none` with `auto` re-enabled on each panel, so its empty area
click-throughs to the canvas like bands 1/4/5.

The layout is **five stacked bands** — header, staging, battlefield, active-modules strip, hands —
defined as CSS custom properties in `combatLayout.ts` and written onto `.hud-combat`. The
battlefield band is the flex remainder, not a fixed token, and its own module's header records that
its measured height genuinely varies with viewport height (the hands band's content can exceed its
flex-basis and the battlefield absorbs the difference) — the camera fit (§15.2) is solved against
the tightest such window, never against a design-time assumption. The modules/hands bands float
directly over the 3D scene with no background panel, so the pointer-events chain matters: the
chrome layer is `none`, each band container is `auto`, the battlefield band is `none` again (a hole
the canvas shows through), and only the individual content wrappers inside the non-battlefield
bands re-enable clicks. Z-layering places the combat modal above the ordinary HUD pop layer but
below the console panel and blocking/toast layers, so the console panel and toasts stay reachable
while the viewport is open.

Exact pixel/vh values and z-index numbers live in `combatLayout.ts`/`CombatViewport.css` — read
them there rather than here; this file changed hands mid-iteration and specific measurements are
not durable documentation.

---

### 15.2 The camera and the deterministic slot table

`src/hud/combat/combatSceneLayout.ts` owns both the camera constants and the screen↔world mapping
in one module — deliberately, "so the two can never disagree," the same principle
`hud/build/stagingLayout.ts` states for the map's Staging canvas. It imports nothing but its own
types and `cardGeometry.ts`'s `CARD_ASPECT`: no THREE, no React, no store, which is what makes the
slot table and the drag hit-test testable with no canvas at all.

**Coordinate system**: `+X` is always the viewer's side, `−X` the opponent's, for the life of a
battle (`sideSign(side)` is the one place `CombatSide` becomes a sign); `Z` is row depth, row 0
farthest from the camera, matching `Skirmish[]` array order; `Y` is up, ground at `y = 0`. The
camera's elevation and azimuth are both fixed — there is no orbit gesture, deliberately: rotating a
left/right battlefield would break the one-concept-that-matters rule above. Camera **position and
target are always derived, never hand-written**, from a `panX` (pure lateral dolly) and a
`distance` computed once at battle open and held constant for that battle's lifetime; a wide row is
handled by the x-axis pan, never by zooming out.

**The slot table** — `combatSlots(layout: CombatLayoutInput): CombatSlotTable` — is the single
source every unit, card, drag hit-test, highlight, and click target is positioned from; nothing
downstream re-derives it. Card columns are computed per side across the whole battle (not per row),
so a side's card columns align across every row. The module's own comment calls its handful of
geometry constants "the tuning surface" — their *relationships*, not their specific values, are
pinned by a geometry-invariants test, so a retune that makes two elements overlap fails the suite
rather than reaching a screenshot. `combatSlots` is total: a zero-row battle, a battle with more
rows than the module's rendered-row cap, and a side with zero supporters are all named, tested
cases, not crashes.

**The inverse projection**, `combatGroundPoint(x, y, aspect, panX, distance)`, is a **closed-form**
inverse of the fixed, known camera projection onto `y = 0` — not a raycast against a live camera,
and not a `useFrame` hit-test either. Being closed-form is what lets the drag controller (§15.4)
avoid registering anywhere with the map's own camera/drop-target registries and be unit-tested with
no canvas. `combatPanLimit` derives how far the camera may dolly before the whole battlefield no
longer fits; when the limit is zero (the common case) `<CombatPanRail>` renders nothing at all, the
same "vanish entirely when nothing is legal" convention `CommandsArea.tsx` follows elsewhere in the
live HUD.

**As of this writing, `combatSceneLayout.ts` has an in-flight retune of its per-axis unit/support
footprint constants** (a live-defect fix distinguishing a unit's world-X and world-Z half-extents,
since the render-time facing rotation swaps a model's local axes). Read the constants and their
justifying comments directly in the module rather than trusting a copied table here.

---

### 15.3 The nine-step battle flow, and the two questions it answers

The engine's `BattleStep` enum names exactly nine steps, visited in fixed order and never revisited
(`BattleStep.java:8-26`); `CombatState.step` mirrors it verbatim
(`state/combatTypes.ts`). `state/combatModel.ts`'s `actingBattleSide` is the ported answer to
**"whose turn is it to advance the flow"** — a scalar, `CombatBattleSide | null` — for every one of
the nine, each row cited to `rulesEngine` HEAD:

| # | `BattleStep` | Who the engine lets act | `actingBattleSide` |
|---|---|---|---|
| 1 | `PLACE_ORDER_TOKEN` | nobody — transient, advanced out of in the same event list it's entered in (`BattleApplier.java:45-47`, `BattleDecider.java:109`) | `null` |
| 2 | `START_OF_BATTLE_ABILITIES` | one side at a time, attacker then defender, via `awaiting` — every step-2 decider routes through `currentAwaitedStep` (`BattleDecider.java:127,179,238,262,307`) | `s.awaiting` |
| 3 | `DRAW_COMBAT_CARDS` | nobody — transient, drawn and advanced in one event list (`BattleDecider.java:454-472`) | `null` |
| 4 | `ESTABLISH_SKIRMISHES` | **attacker only**, compared against `frame.attacker()` directly (`BattleDecider.java:611,674,702`) — `awaiting` is **stale** here (below) | `'ATTACKER'` |
| 5 | `ASSIGN_SUPPORT` | attacker, then defender, via `awaiting` (`BattleDecider.java:711,722-723,757-758,782-783,796,802-805`) | `s.awaiting` |
| 6 | `PLACE_COMBAT_CARDS` | first placer (`frame.mustPlayCardsFirstFaceUp().orElse(ATTACKER)`), then the other, via `awaiting` (`BattleDecider.java:802,1150-1154`) | `s.awaiting` |
| 7 | `RESOLVE_SKIRMISHES` | **attacker to open a row — only while no row is open** (`BattleDecider.java:1184`, refused outright at `:1190` while `frame.resolvingSkirmish().isPresent()`); while a row *is* open, per-command decisions can be owed by **both** sides at once | `'ATTACKER'`, or `null` while a decision is pending |
| 8 | `RESOLVE_SPLASH_DAMAGE` | whichever player `BattleQuery.affectedPlayer` names for the next queued splash entry — a per-command question with no turn behind it (`BattleDecider.java:580-581`) | `null`, deliberately not ported (below) |
| 9 | `RESOLVE_RETREATS` | the side named by `pending.side()` (`BattleDecider.java:2366-2367`) | `pending.side`, or `null` before the obligation exists |

**`BattleFrame.awaiting` is stale at steps 4 and 7, by the engine's own design.**
`applyBattleStepAdvanced` (`BattleApplier.java:53-59`) advances `step` but never clears `awaiting`,
and `Event.BattleSideAwaited` — the only event that ever writes it — is never emitted entering
either step (its complete emission list is `BattleDecider.java:110,398,711,796,805,1154`; none of
those sites is on the `ESTABLISH_SKIRMISHES` or `RESOLVE_SKIRMISHES` path). The stored field
therefore names whichever side a *previous* step last awaited, throughout both. The engine gets
away with this because those two steps' own commands never read `awaiting` — they compare
`frame.attacker()` directly — which is exactly why `actingBattleSide` hard-codes `'ATTACKER'` for
both instead of reading `s.awaiting`. **No consumer anywhere may read `CombatState.awaiting`
directly to answer "whose turn is it" — only `actingBattleSide`/`actingSide` may.** Step 2, by
contrast, is fresh: both emissions that can set `awaiting` during step 2 are on step 2's own path,
so `actingBattleSide` reads it there without correction.

**Step 8 stays `null` on purpose, not as an oversight.** The actor is a per-command query with no
turn semantics to fold into a scalar, and its one consumer (the step-7/8 chooser, §15.9) already
asks the server's `legal` list, which is the authoritative answer in the only mode where step 8 is
reachable. Porting it would be a derived quantity with nothing to cite a citation *for* — the same
rule `combatModel.ts`'s own header states: "a port without a citation is a rulebook."

**Why this is two questions, not one, and why that matters to anyone adding a new affordance.**
`actingBattleSide`/`actingSide`/`canAct` answer *"whose turn is it to advance the flow"* — the mock
hot seat runs on this (there is no server to ask), and so does every turn-scoped drag/drop gate and
the status line. They do **not** answer *"may I issue this particular command right now"* — that is
a **set**, per command, answered by the server's `legal` list, and it is routinely non-empty for
**both** sides at once during step 7 (a Cancel replacement, a cloak withdrawal, an
end-of-destroy choice can all be owed concurrently — `PendingBattleDecision.java:14-22`). A surface
answering a *pending* decision (the step-7/8 choosers, a Cancel replacement, a splash casualty)
must gate on `legal`/`isSpectator`, never on `actingSide`; a surface answering *whose turn it is*
(the front-line/support drag, the confirm button, the status line) gates on `actingSide`/`canAct`.
Conflating the two is a real, previously-shipped defect class — three independent consumers had
each quietly routed around `actingBattleSide` for exactly this reason before the split was made
explicit, and the fix was recognizing the split, not adding a fourth workaround.

**`canAct(s, side)`** (`combatModel.ts:457`) folds in the hot-seat seam and the spectator refusal:
`side` may act iff it is the currently acting screen side, the viewer is a participant
(`!isSpectator(s)`), and — in mock mode only — `COMBAT_HOTSEAT` is set (live mode gates identically
through `canAct`, but nothing in live mode ever reads `COMBAT_HOTSEAT`; see §15.5).
`isSpectator(s)` (`combatModel.ts:111`) is the one predicate every interaction surface must route
through to ask "is this viewer a participant" — a spectator may watch (rendering is unaffected) but
never act.

**The terminal latch.** `Decider.runAutoTransitions` (`rulesEngine/.../Decider.java:116-130`) folds
auto-transition arms to a fixed point **inside one command's response**, and `BattleDecider` has
auto-transition arms spanning steps 7 through 9 — so resolving the *last* skirmish of a battle can
cascade `RESOLVE_SKIRMISHES → RESOLVE_SPLASH_DAMAGE → RESOLVE_RETREATS → concludeBattle` with **no
intermediate view ever emitted**. The very next reseed the client sees for that battle already has
no `BattleFrame` at all. `useCombatLifecycle` (`live/liveReact.ts:902`) therefore treats "no battle,
but the viewport was just open" as a distinct case from "no battle, and none ever was": in the
first case it does **not** close the viewport — `combatStore.open` and every field the last real
reseed wrote stay exactly as they were — it only flips a local `concluded` flag, which
`CombatViewport`/`CombatChrome`/`CombatCommands` read to show an honest "this is the final
position" indication. A fresh `BattleFrame` landing always clears the flag; dismissing the viewport
(Escape/close button) still just sets `open: false` and stays dismissed until a genuinely new frame
arrives. See §15.7 for why nothing more than "it's over" can honestly be shown this way — the
outcome and the resolved cards live only on the event stream.

---

### 15.4 The slot table's other consumer: `combatLayoutInput`, and the H3 allocation rule

`combatModel.ts`'s `combatLayoutInput`/`supportersBySide` derive the per-row, per-side supporter
counts the slot table needs from a `CombatState`. Both allocate (`supportersBySide` builds a fresh
object per call), so both must be called from a `useMemo` or a discrete event handler — **never**
from a zustand selector, which would return a new reference on every `getSnapshot` and produce a
blank render (`combatStore.ts`'s own header calls this the H3 contract, after a real regression:
"a zustand selector that returned a fresh array per `getSnapshot`... the entire unit suite could
not see it because nothing... called the selector twice... and compared references"). Any new
derived-from-`CombatState` quantity that allocates inherits this rule.

---

### 15.5 Two writers, never both: the mock hot seat and live mode

**Mock mode** (reachable only from `TopBar.tsx`'s debug menu, §15.8) writes `combatStore` directly.
Every gesture resolves to one of `combatStore.ts`'s eight mutating actions (`pairSkirmish`,
`unpairSkirmish`, `assignSupport`, `unassignSupport`, `placeCombatCard`, `unplaceCombatCard`,
`confirmPhase`, `resolveSkirmish`), and legality is `state/combatModel.ts`'s gate table
(`canDragUnit`/`canDropUnitOn`, consumed only by `combatDrop.ts`'s `candidateSlotsFor` — no
component re-derives it). Nothing here enforces a rule beyond that layout gate; there is no server
to ask, so the client asks nothing further (`combatStore.ts`'s own "D4" note).

**Live mode is architecturally the opposite: the store is read-only, and gestures never write it.**
`live/liveGestures.ts`'s combat section states the rule outright in its own header: *"no
`combatStore` action runs, no optimistic placement is written, no snapshot is taken... the §E
reseed is the only writer of `combatStore` in live mode"* (`liveGestures.ts:2255-2264`). Every
gesture instead calls one of the `submitCombat*` functions there, which:

1. **Selects, never constructs.** Every matcher in `commandBridge.ts`'s battle section filters the
   server-offered `legal: Command[]` array structurally and returns the matching entries verbatim —
   it never builds a `Command` object itself. This is asserted in the test suite by `toBe` (referential
   identity), never `toEqual` (deep equality) — `commandBridge.test.ts:1921,1930,1964,1968,1987,1991`
   and dozens more, one per matcher — because a deep-equality assertion would pass equally well for a
   matcher that *reconstructed* a lookalike command, and reconstructing is exactly the client-side
   rulebook this architecture forbids. **This is the legality rule for the whole viewport: "can I do
   this here" is answered solely by "does a matching command exist in `legal` right now."**
2. **Never rolls back**, because it never wrote anything to roll back. A rejected command surfaces
   through the shared toast path (same as every other live gesture, [§12.4.4](./12-live-map.md));
   the next reseed is the only thing that ever changes what's on screen.
3. **Is gated on live mode at the entry point**, not inside the store — the same rule the whole
   `live/**` gesture layer follows. Mock mode's path through `combatStore`'s actions is untouched and
   cannot fire in live mode, and vice versa.

The eight battle matchers (`matchPairSkirmish`, `matchUnpairSkirmish`, `matchAssignSupport`,
`matchUnassignSupport`, `matchPlaceCombatCard`, `matchUnplaceCombatCard`, `matchBattleConfirm`,
`matchResolveSkirmish`) resolve the viewport's own opaque `CombatUnit.id` strings
(`bu-${owner}|${type}|${index}`, never parsed — always resolved through
`ProjectionIndex.battle.unitIdByCombatUnitId`, §15.6) back to the wire `UnitId` records a real
`Command` names, then filter `legal` on those. `matchPlaceCombatCard` is keyed on `(skirmishIndex,
card)` alone, never on `step` — the same command type is legal both from the ordinary step-6 path
and, later, from a step-7 Cancel-replacement, and keying on step would go blind the moment the
second context opened.

**Which mode is "live"** is decided once, centrally: `useIsLiveMode()` (the same predicate that
gates every other live-mode HUD surface). Nothing under `hud/combat/**` imports `sc-console/core`
to make this decision — the `live → hud` import edge that carries it is deliberate and permitted
(below); `hud → sc-console/core` is not.

**The import boundary** (`src/live/importBoundary.test.ts`), which every module named in this
section is scanned against:

- `live/**` may never import `hud/**` or `scene/**` — enforced by scanning every non-test source
  file under `src/live/` for a resolved import into either area (`importBoundary.test.ts:92-94`).
  This is why the wire-shaped `CombatState`/`CombatSkirmish`/etc. types live in `state/combatTypes.ts`
  and not `hud/combat/combatTypes.ts` (§15.6) — `live/projection/projectBattle.ts` has to *name*
  `CombatState` as its own return type, which it structurally cannot do while that type lives
  somewhere `live/**` may not reach.
- `scene/**`/`hud/**` may never import `sc-console/core` directly — enforced the same way, scanning
  the other direction (`importBoundary.test.ts:113-128`). `hud/combat/**` reaches the wire only
  through the projected, already-adapted shapes `state/**` and `live/**` hand it.
- `scene/**`/`hud/**` → `live/**` **is** permitted, and is how the map and the combat viewport reach
  the gesture bridge without ever touching `sc-console/core` themselves
  (`importBoundary.test.ts:108-112`). `BattleAreaMarker.tsx` importing `live/liveReact.ts`'s
  `useBattleAreaMarker` (§15.8) is exactly this edge.
- `live/**` may reach `src/console/**` only via `consoleStore`/`connectionConfig` — never
  `sessionWiring`/`ConsoleProvider`/etc. (`importBoundary.test.ts:5-9,66-69`).
- `state/**` is unscanned by either boundary test and already imports `sc-console/core` where it
  needs to, so `live/** → state/**` is an allowed, already-used edge — which is the other half of
  why the wire-shaped types moved to `state/`.

---

### 15.6 The live projection (`live/projection/projectBattle.ts`)

`projectBattle(wire: WirePlayerView, catalog: Catalog): BattleProjection | null` is pure and total,
exactly like its siblings `projectView`/`projectCatalog`: no React, no I/O, no store access, same
input ⇒ same output. It returns `null` when there is no open frame at all, or the frame at stack
position **0** (`topFrame`, never a deeper `findFrame` — a `BattleFrame` sitting below the top of
the stack is not the battle currently being resolved) is not a `BattleFrame`
(`projectBattle.ts:255-259`).

| `CombatState` field | Source |
|---|---|
| `step` / `awaiting` / `areaIndex` / `attacker` / `defender` | verbatim from the frame |
| `planetId` | `engineToUiPlanetId(frame.planet)` — a mapping, **not** a straight copy (below) |
| `viewer` | `wire.player` (`BattleFrame` itself does not carry it) |
| `skirmishes` | `frame.skirmishes` mapped, then **padded** to `skirmishCount(...)`, dangling ids dropped |
| `units` | units in the contested area belonging to either battle owner, **plus a `destroyed: true` tombstone** per unit the frame still names that the engine has since destroyed |
| `staging` | a port of `BattleQuery.unassignedSupportCandidates` — a set difference, not a rule |
| `hands` | the viewer's own hand verbatim; the opponent's **count only** (`hands.opponent`, the hot-seat-only card-identity field, was deleted — a real server never sends the opponent's card identities) |
| `modules` | each side's `Player.moduleCounts` expanded to one `ModuleRef` per counted module — battle-scoped module relevance does not exist anywhere in `BattleFrame`, so this honestly means "modules this player owns," not "active in this battle" |
| `resolvedRows` | derived, step-gated (below) |
| `pending` | mapped, all facets, including all four `SkirmishResolution` sub-decisions |
| `battleWideDetector` / `triggeredSplash` / `pendingAdaptiveDraw` | mapped verbatim |
| `mustPlayCardsFirstFaceUp` | verbatim — replaces the prototype's hard-coded `COMBAT_STEP6_FIRST_PLACER` seam |
| `open` | **not** projected — `openCombat`/the lifecycle hook force it |

**`planetId` is a mapping, not a copy.** `BattleFrame.planet` is in the engine's id space
(`bhekar_ro`); the catalog `CombatHeader` looks the battle's title up in is keyed by the ui/manifest
id space (`bhekarro`). A straight copy compiles, passes every hand-authored test, and silently
degrades the live app's title to a bare `"Combat"`; `engineToUiPlanetId` is the one bridge, falling
back to the raw engine id (an honest, visible failure) for a genuinely unmapped planet.

**`skirmishes` is padded, and that is why `skirmishCount` survives from the prototype unchanged.**
A wire `Skirmish` exists only once `PairSkirmish` has created it, so during `ESTABLISH_SKIRMISHES`
`frame.skirmishes` grows from zero. The projection pads to `skirmishCount(attacker, defender)` with
fully-empty rows — the presentational drop targets turn 1 needs before any pairing exists. A padded
row's index is meaningless to the server (`PairSkirmish` names two units, never a row index — the
command *creates* the row), so no gesture may ever send a padded row's index as if it were real.
Real rows are never truncated, even once resolution shrinks `skirmishCount` below the frame's own
row count.

**The dangling-unit rule — a closed crash class, not a nicety.** Resolution *destroys* units, and a
destroyed unit leaves `wire.state.units` entirely while the wire `Skirmish` keeps naming it.
`state/combatModel.ts`'s `sideOfUnit`/`supportersBySide` throw on an id absent from `state.units`,
and `combatLayoutInput` calls into that chain from inside `CombatViewport`'s own render — so one
destroyed supporter used to be able to blank the whole viewport. **This projection never emits a
dangling id.** A unit the frame names but the engine has destroyed becomes a **tombstone** —
`destroyed: true`, with every other field (`unitDefId`, `race`, `assist`) built from the exact same
expression a live unit's would use, since `UnitId` already carries `(owner, type, index)` and
nothing about a destroyed unit's identity needs to be fabricated. `CombatUnitSlots.tsx` renders a
tombstoned unit lying on its side rather than standing, matching a live-play requirement that a
destroyed unit's wreck stays visible on the battlefield. A unit that merely **left** the contested
area alive — a step-9 retreat, a cloak withdrawal — is looked up against the *unfiltered* board
(`wire.state.units`, not this projection's own area-filtered `units`) and is dropped exactly as
before, never tombstoned; tombstoning a unit that is alive elsewhere on the board would be the exact
lie the projection exists to avoid. Destruction is detected by a unit's **total absence** from
`wire.state.units` (which the engine's `Applier.applyUnitDestroyed` guarantees — units are public
board state, copied verbatim into every `PlayerView`), never from the event stream — the event tail
is capped and windowed for a different purpose (§15.7) and would silently lose a long battle's own
destructions.

**`resolvedRows` is a step-gated port of `BattleQuery.isSkirmishResolved`.** Resolution *empties*
both sides' `standard` card rather than revealing it, so "both standard slots are empty" is a valid
resolved-row signal — but **only from `RESOLVE_SKIRMISHES` onward**: before cards are placed at all
(steps 4–5), every row's standard slots are trivially empty, and an ungated port would report the
whole board resolved before it has even started. A spectator gets `[]` unconditionally — both
sides' cards are redacted for a non-participant, so "my own standard is empty" has no honest
reading. `standardFromDeck === true` with `standard === null` (a blind draw shown to nobody yet)
is excluded from the resolved set, which is the conservative direction: it just leaves that row
clickable, and a rejected `ResolveSkirmish` produces an honest toast rather than a wrongly-dimmed
row.

**The `BattleProjectionIndex`** (`unitIdByCombatUnitId: ReadonlyMap<string, UnitId>`) is the reverse
lookup `commandBridge.ts`'s battle matchers depend on (§15.5); a sibling export,
`projectBattleIndex`, computes just that half for `projectView.ts`'s own `ProjectionIndex.battle`
field, so the command bridge's id space and the render store's id space are guaranteed to agree —
both are built from the identical `contestedAreaUnitIds` walk.

---

### 15.7 The event stream: read-only, and the only honest source for two facts

Two small modules, `live/skirmishRevealLog.ts` and `live/combatCardPlacementLog.ts`, derive facts
about the current battle that **no `PlayerView` can ever carry**, by folding
`consoleStore.eventTail`. Both are pure (`(events) → Map`), have no store of their own, and are
each consumed by exactly one renderer (`hud/combat/CombatCardSlots.tsx`) purely to choose a texture
— never fed into a gesture, a gate, a projection, or any store write. Each file's own test suite
enforces this with a guard `describe` block that scans `src/**` at test time for any other
importer, rather than trusting a comment.

**Why battle results live only on the event stream — verified, not assumed.** In the engine's own
source, the appliers for the two events that would otherwise carry a battle's outcome are literally
no-ops:

```java
// BattleApplier.java:203-207
private static GameState applySkirmishCardsRevealed(GameState state, Event.SkirmishCardsRevealed e) {
    return state;
}
// BattleApplier.java:78-80
private static GameState applyBattleOutcomeDetermined(...) {
    return state;
}
```

Resolution itself *empties* both sides' `CardPlacement`s (`BattleApplier.java:221-238`) — the cards
genuinely leave `GameState`, and nothing puts them back. `Event.SkirmishCardsRevealed`'s
`SideResult` (standard/reinforcement ids, whether reinforcement was eligible, whether a Major was
used, final attack/health) is *unredacted for every viewer*
(`EventRedactor.java:239-241,267-273`) — the engine already intends a resolved skirmish's cards to
be public to everyone, and the event stream is the only place that intent is expressed, because the
`PlayerView`/`BattleFrame` snapshot the store renders from was never designed to carry it. Similarly,
`combatCardPlacementLog.ts` exists because *whether* a side has placed a card is public
(`StandardCardPlaced`/`ReinforcementCardPlaced`/`CombatCardUnplaced` carry `player`/`side`/
`skirmishIndex` unredacted, only the card id itself is `Optional`, `RedactedEvent.java:643-670`) even
though `PlayerView.blanked()` (`PlayerView.java:243-248`) nulls a hidden, non-face-up placement's id
*and* clears the general-purpose slot, leaving no trace on the projected frame that anything is
there at all. Reconstructing "occupied, face unknown" therefore also requires the event stream.

Both modules share one windowing rule: redaction drops the battle-identifying `OrderId` from every
battle event, so a reveal/placement cannot be keyed to a specific battle directly — instead, the
window is *everything at or after the most recent* `OrderTokenPlacedInBattle` (which does carry
`planet`/`areaIndex`/`attacker`/`defender`), since at most one `BattleFrame` is ever open at a time.
**The window is deliberately not closed at `BattleConcluded`** — closing it there would blank every
card in the exact view the terminal latch (§15.3) exists to give the player time to read, and it is
unnecessary besides: the next battle's own `OrderTokenPlacedInBattle` is strictly newer, so scanning
backwards for the most recent boundary already excludes the previous battle the instant a new one
opens. If the event tail (a capped ring buffer, shared unfiltered across every seat) has evicted its
own boundary, both modules **fail closed** — showing nothing, never a previous battle's cards.

`combatCardFace.ts` is the pure three-state decision (`empty` / `back` / `face-up-art`) both
modules ultimately feed: **a non-owner's placed-but-hidden card renders a card back, not an empty
slot** — the maintainer's own correction to an earlier, more conservative reading: *"the player IS
able to see if the opposite player has placed cards or not — they just cannot see the card's
face."* Getting this right requires exactly the fact `combatCardPlacementLog.ts` reconstructs; the
projected `CombatState` alone cannot distinguish "nothing placed" from "something placed, hidden."

---

### 15.8 The map's battle marker, and how the viewport opens

A spinning crossed-swords marker (`scene/map/BattleAreaMarker.tsx`, composing
`scene/map/tokens/BattleMarkerToken.tsx` for the visual and
`scene/map/tokens/battleMarkerGeometry.ts` for its placement/orientation math) renders over any area
that currently has a battle in it, mounted as one extra line inside `Planet.tsx` beside the existing
area markers. Presence is decided per area by `live/liveReact.ts`'s `useBattleAreaMarker(uiPlanetId,
areaIndex)`: in mock mode it compares against `combatStore`'s own `planetId`/`areaIndex`; in live
mode it asks `live/projection/battlePresence.ts` — a deliberately minimal sibling of
`projectBattle.ts` that reads only the two fields (`planet`, `areaIndex`) a marker needs off the
same `topFrame(wireView)`, so the marker does not have to wait on the other dozen fields the full
projection maps. Clicking the marker sets `combatStore.open = true` and nothing else, in both modes
— it never constructs a `CombatState` and never seeds one itself.

**The marker's click and `useCombatLifecycle`'s reseed are two different jobs that happen to look
similar.** `useCombatLifecycle` (`live/liveReact.ts:902`, mounted unconditionally inside
`CombatViewport`, so it runs on every accepted frame whether or not the viewport is open) is the
**sole writer of battle content** in live mode: it reseeds `combatStore` from
`projectBattle(wireView, catalog)` every time `wireView`'s identity changes, i.e. once per accepted
frame — so by the time a marker's own presence check goes true, `combatStore` already holds that
battle's real, truthful contents. What the lifecycle hook does **not** do is reopen a
manually-dismissed viewport for a battle that is still current but hasn't produced a new frame since
it was dismissed (its effect only re-runs on a new `wireView`). That is the one genuine job left for
the marker's click: reopening, never re-seeding.

**Purpose and interaction contract of the marker itself** (its exact geometry is being actively
retuned as this is written — read `battleMarkerGeometry.ts`/`BattleMarkerToken.tsx` directly for
current numeric constants): a per-area, animated (spin + pulse), always-clickable token that exists
if and only if a battle currently occupies that area; clicking it opens or reopens the combat
viewport for that battle; hovering it gives an emissive-only feedback cue; both `pointerdown` and
`click` unconditionally stop propagation, because the marker shares its raycast column with the
area's own order-placement click target and `Planet.tsx`'s own click-to-focus gesture. Rendering
contributes **zero DOM/scene nodes** when no battle is present in a given area (a bare `null`
return, not an empty wrapping group), so the marker is invisible in every other respect — no route,
snappoint, or camera behavior changes because of it.

**`TopBar.tsx`'s combat-viewport debug menu is mock-only, unconditional on live/mock mode, and
opens three fixtures**: "Open combat view," "Open combat view (wide row)," and "Open combat view (as
attacker)" — the last opening the identical fixture from the other seat's perspective, so both
perspectives of the same scripted battle are reachable from one client without a second seat. A
click on the *same* fixture that's already open just flips `open` back to `true` (state preserved,
no reseed, so an in-progress drag survives reopening); a click on a *different* fixture calls
`combatStore.openCombat`, a genuine full reseed. This menu is never gated on live/mock mode
deliberately — it is a debug entry point, and opening it in live mode over a real game is intended,
not a bug.

---

### 15.9 Steps 7–9: the in-scene choosers, and the retreat handoff

> ⚠⚠ **SUPERSEDED IN PART (see §15.15).** Everything below about the step-7/8 choosers is current.
> Everything about the **retreat handoff** — the `[Choose where to retreat]` button, the destination
> chooser, and the map-pick that replaced it — describes surfaces that have since been **deleted**:
> *"Retreating should only be happening via the map (drag and drop)."* The viewport now steps aside on
> the obligation itself and shows a non-interactive notice; the retreat is answered by the Iteration-6
> map drag alone. Read §15.15 first, then this section as history.

**Three of the four decisions a battle stalls on at steps 7–8 ask the identical question — "pick
one of your own units, out of a set the server has already enumerated" — and every candidate unit is
already rendered in 3D.** `CombatChoiceOverlay.tsx` answers all three as **in-scene highlight +
click**, reusing the same drag-layer highlight/click-target conventions the unit drag already
established, deliberately never a popover list of unit names — a text list standing in for units
the player is already looking at was a previously-shipped, named-and-avoided defect class.

| Decision | Rule | Command |
|---|---|---|
| Your front line can't be hit, but a supporter can — pick which of your units dies | `GVF-BG-040` | `ChooseSkirmishTarget` |
| The opponent's Spawn Broodling triggered — pick one of your own units | `BTL-BG-210` | `ChooseEndOfDestroyUnitsCasualty` |
| Pick a splash casualty | `BTL-BG-240`/`KEY-BG-190` | `ChooseSplashCasualty` |

Like every other live surface in this file tree, the overlay reads no `CombatState.pending` field
and takes no side/step parameter — its candidate set is a pure `legal`-filter
(`commandBridge.ts`'s `combatChoiceCandidateIds`), and a click **selects** the matching command,
never constructs one.

**The fourth pending-decision shape, cloak withdrawal (`WithdrawCloakedUnit`/
`DeclineCloakWithdrawal`, `KEY-BG-020`), is deliberately not folded into that overlay.** The unit is
already named by the server (`pending.awaitingCloakWithdrawal`); what the player supplies is a
**destination area index**, not a unit — a genuinely different gesture shape, and no surface in the
viewport picks an area of the battle's own planet today (the map that could is occluded by the
modal). It stays console-only, alongside a handful of other commands that carry a payment or a card
choice the console's editor already owns (`PlaceCombatCardFromDeck`, Adaptive Strategy's
enter/exit pair). **The four step-2 ability commands used to be in that list and no longer are —
see [§15.16](#1516-step-2s-ability-cards).** `CombatCommands.tsx`'s status bar names
exactly this set: it computes the *set difference* between what `legal` currently offers and what
the viewport itself has a button for, and — when that difference is non-empty — shows an honest
stall message naming the command and pointing at the console, rather than either fabricating an
affordance or silently doing nothing. `ChooseSplashCasualty` is driven by the in-scene overlay
*and* still listed in that stall table on purpose: it is battle-scoped rather than row-scoped, so
its candidates can include a unit sitting in no skirmish at all, which the overlay cannot reach yet
— keeping the console route means the choice always has an honest way out.

**Step 9's retreat is answered from the map, not from a chooser.** A retreat destination is a place,
and the viewport is a full-screen modal sitting on top of the map that would show it — so
`CombatRetreatPrompt.tsx`'s one button hides the viewport (visibility/pointer-events only;
`combatStore.open` stays `true` throughout, which is what lets the terminal latch and the "return to
the viewport" step both work) and arms `scene/map/RetreatDestinationMarkers.tsx`, which lights up
every legal destination area as a clickable marker. **Clicking a destination is, by itself, enough
to submit the retreat** whenever the server's own legal set names exactly one unit combination for
that destination — a full mandatory retreat has exactly one legal grouping per destination, so
naming the place *is* naming the units; only a genuine multi-way ambiguity falls through to the
existing `RetreatPicker` the map's own unit-drag retreat gesture already uses ([§12](./12-live-map.md)).
Both paths funnel through the identical, previously-shipped `Retreat` submission — the viewport adds
only the "where" step, never a second implementation of "how many, which ones."

---

### 15.10 The card preview

Two independent per-side slots (`hud/combat/combatCardPreviewStore.ts`): hover shows a card, a
click locks it (released by clicking the same card again or another face-up card on the same side),
and **clicking the enlarged card itself closes that side** — `dismiss(side)`, wired from
`CombatCardPreview.tsx` through `CardEnlargedOverlay`'s optional `onClick`. The display is opened by
a tap on a card in the row and covers most of a phone screen, so the card that would otherwise close
it is underneath the thing covering it (issue #66). `dismiss` clears `locked` **and** `hovered` for
the side, which is what separates it from `toggleLocked`: falling back to `hovered` is right for
un-locking a card in the row (the pointer is still on it) and wrong for closing the display — and on
touch it is the difference between working and not working, since the tap that opens the display
sets `hovered` on the way in and no `pointerout` ever follows. The other side is never touched, by
any of the three actions.

The store lives beside the viewport rather than on `combatStore` — a hover isn't a battle fact — and
is plain zustand rather than React context, since the trigger sits inside `<Canvas>` while the
overlay renders in the DOM. `combatCardPreviewLayout.ts` (pure, DOM-free) pins each side's preview
rect below the staging band and hard against that side's own outer screen edge, so the two never
cross the midline. Rendering reuses `hud/common/CardEnlargedOverlay.tsx` rather than a second
implementation, via one additive `rect?` prop. The trigger (`CombatCardSlots.tsx`) attaches only
when a card's face is actually visible — a card back (an opponent's hidden card) gets no handler at
all, because it has no identity to preview; this is the same honesty rule §15.7 exists to make
possible. Since §15.14 that "no handler at all" treatment also covers the **viewer's own** committed
cards, which turn face-down after they confirm placement and stay that way until the row resolves.

---

### 15.11 Module and file map

| File | Role |
|---|---|
| `state/combatTypes.ts` | The wire-shaped contract (`CombatState`, `CombatSkirmish`, `CombatCardPlacement`, `CombatUnit`, `CombatSide`, `CombatBattleSide`, `CombatBattleStep`, `ModuleRef`, `CombatPendingDecision`, `CombatTriggeredSplash`, `CombatAdaptiveDraw`) — lives here, not in `hud/`, so `live/**` can name it without crossing the import boundary |
| `hud/combat/combatTypes.ts` | Re-exports everything above from the old path (zero-consumer-edit move), plus the genuinely presentational types (`CombatSlot*`, `CombatDragPayload`, `CombatCardPreviewState`) that stay local to the viewport |
| `state/combatModel.ts` | Pure — the engine-axis↔screen-axis bridge (`viewerBattleSide`, `sideOfUnit`, `playerIdForSide`, `isSpectator`), the phase model (`actingBattleSide`, `actingSide`, `canAct`, `canDragUnit`, `canDropUnitOn`), the three completeness predicates, `skirmishCount`/`combatLayoutInput` |
| `state/combatStore.ts` | Zustand — the wire-shaped `CombatState` plus mock mode's eight mutating actions; the sole writer in mock mode, read-only (reseeded wholesale) in live mode |
| `live/projection/projectBattle.ts` | Pure — wire `BattleFrame` → `CombatState`, tombstones, padding, `resolvedRows` (§15.6) |
| `live/projection/battlePresence.ts` | Pure — the minimal "is a battle happening, and where" read for the map marker |
| `live/liveReact.ts` (combat section) | `useCombatLifecycle` (the reseed + terminal latch), `useBattleAreaMarker`, the drag-source gate hooks |
| `live/liveGestures.ts` (combat section) | The `submitCombat*` entry points the viewport calls in live mode; owns the "store is read-only in live mode" rule |
| `live/commandBridge.ts` (battle section) | The eight-plus matchers selecting from `legal`; `VIEWPORT_DRIVEN_BATTLE_COMMANDS`/`CONSOLE_ONLY_BATTLE_COMMANDS`/`undrivenBattleCommands` (the stall banner's data) |
| `live/skirmishRevealLog.ts` / `live/combatCardPlacementLog.ts` | Pure, read-only event-stream derivations — resolved-row card identities and placed-but-hidden state (§15.7) |
| `live/importBoundary.test.ts` | Enforces the layering this whole section depends on (§15.5) |
| `scene/map/BattleAreaMarker.tsx` | Composition — per-area marker mount + click-to-open/reopen |
| `scene/map/tokens/BattleMarkerToken.tsx` / `battleMarkerGeometry.ts` | The spinning-swords visual and its placement/orientation math (in flux — §15.8) |
| `combatSceneLayout.ts` | Pure — camera constants, the slot table, the inverse projection, the pan bound (§15.2) |
| `combatLayout.ts` | Pure — DOM/CSS band tokens, modal placement, title formatting |
| `combatDrop.ts` | Pure — candidate slots + release decision (mock-mode gesture resolution; consumed by `CombatDragContext.tsx`, with a live-mode branch that submits instead of mutating, §15.5) |
| `combatCardFace.ts` | Pure — the empty/back/face-up decision (§15.7) |
| `CombatViewport.tsx` / `CombatChrome.tsx` / `CombatScene.tsx` | The modal shell and its two composition roots (DOM chrome, `<Canvas>`) |
| `CombatSkirmishRows.tsx` / `CombatUnitSlots.tsx` / `CombatCardSlots.tsx` / `CombatSkirmishClickTargets.tsx` | The board itself: units, placed cards, and the invisible per-row resolve/pending-decision hit targets |
| `CombatChoiceOverlay.tsx` | The step-7/8 in-scene unit choosers (§15.9) |
| `CombatRetreatPrompt.tsx` / `scene/map/RetreatDestinationMarkers.tsx` | The step-9 retreat handoff to the map (§15.9) |
| `CombatCommands.tsx` | The floating status/Confirm bar; the stall banner; step 2's Pass and its Confirm/Cancel pair (§15.16) |
| `CombatStartOfBattleAbilities.tsx` / `combatAbilityCardLayout.ts` | Step 2's card surface and its pure tile-width formula (§15.16) |
| `live/startOfBattleAbilities.ts` / `live/hud/startOfBattleAbilityStore.ts` | Pure — one tile per legal step-2 ability command — and the selection/hide cursor both surfaces share (§15.16) |
| `CombatDragContext.tsx` / `CombatDragGhost.tsx` / `CombatSlotHighlights.tsx` | The one drag controller, its in-scene ghost, and candidate/hover highlighting |
| `CombatCardPreview.tsx` / `combatCardPreviewStore.ts` / `combatCardPreviewLayout.ts` | The two per-side card previews (§15.10) |
| `CombatStagingArea.tsx` / `CombatHands.tsx` / `CombatModulesStrip.tsx` / `CombatHeader.tsx` | The remaining bands |
| `CombatBackdrop.tsx` / `combatBackdropPlane.ts` / `combatBackdropArt.ts` | The per-(planet, area) background art |
| `fixtures/exampleBattle.ts` | Mock-mode data — the debug menu's three fixtures (§15.8) |

Beyond `src/hud/combat/**`: `src/hud/HudOverlay.tsx` mounts the viewport; `src/hud/top/TopBar.tsx`
is the mock debug entry point; `src/live/commandsArea.ts` documents which battle commands stay
console-only alongside every other live command family.

---

### 15.12 Where to look for X

| I want to... | Look at |
|---|---|
| Understand or extend the engine-axis↔screen-axis bridge | `state/combatModel.ts` — `viewerBattleSide`/`sideOfUnit`/`playerIdForSide`/`isSpectator`; nothing else may re-derive this |
| Add or fix a "whose turn is it" affordance | `state/combatModel.ts`'s `actingBattleSide`/`actingSide`/`canAct` — cite the `rulesEngine` file+line for the step you're touching; never read `CombatState.awaiting` directly |
| Add or fix a "may I issue this command right now" affordance (steps 7–8) | the server's `legal` list, via `commandBridge.ts` + `CombatChoiceOverlay.tsx`/`CombatCommands.tsx`'s stall table — never `actingSide` |
| Change what the live projection maps, pads, or tombstones | `live/projection/projectBattle.ts` — read its header's field table and the dangling-unit-rule section before touching `units`/`skirmishes` |
| Add a new live battle gesture | `live/commandBridge.ts` (a new matcher, selecting from `legal`, never constructing) + `live/liveGestures.ts`'s `submitCombat*` family — both files' battle sections are append-only per their own headers |
| Change the camera or the slot table's geometry | `src/hud/combat/combatSceneLayout.ts` — read the constants' own justifying comments; an in-flight retune is happening as of this writing (§15.2) |
| Change what a mock-mode drag can pick up or drop on | `state/combatModel.ts`'s `canDragUnit`/`canDropUnitOn`, consumed only by `combatDrop.ts` |
| Change the card preview's trigger or layout | `CombatCardSlots.tsx` (trigger, face-up cards only) + `combatCardPreviewLayout.ts`/`combatCardPreviewStore.ts` |
| Change which battle commands are console-only vs. viewport-driven | `live/commandBridge.ts`'s `VIEWPORT_DRIVEN_BATTLE_COMMANDS`/`CONSOLE_ONLY_BATTLE_COMMANDS` tables |
| Change the map's battle marker | `scene/map/BattleAreaMarker.tsx` (composition/click contract) + `scene/map/tokens/BattleMarkerToken.tsx`/`battleMarkerGeometry.ts` (visual/geometry, in flux) |
| Change what's shown for a resolved skirmish's cards, or a hidden placement | `live/skirmishRevealLog.ts` / `live/combatCardPlacementLog.ts` — read the "hazard" section of whichever file first; both are load-bearing read-only |
| Add the mock debug menu's third/fourth fixture | `fixtures/exampleBattle.ts` + `src/hud/top/TopBar.tsx`'s menu popover |

---

### 15.13 What is real, what is mock-only, and what stays console-only

**Real, in live mode:** the whole nine-step flow renders from a real `BattleFrame`; every turn-1
through turn-6 arrangement gesture, step 2's Pass, `ResolveSkirmish`, three of the four step-7/8
pending decisions, and the step-9 retreat submit real commands selected from the server's own
`legal` list; a resolved skirmish's cards and a hidden-but-placed card's presence are reconstructed
honestly from the event stream; a destroyed unit renders as a wreck rather than vanishing; the
viewport opens and reopens itself from a real map marker and stays open, showing the final position,
through the terminal-latch cascade that would otherwise close it on the player's own resolve click.

**Mock-only:** the hot seat itself (`COMBAT_HOTSEAT`, one local user driving both sides — there is
still no second live client), `TopBar.tsx`'s three debug fixtures, and `combatStore`'s eight
mutating actions (never called in live mode).

**Deliberately console-only, and why:** every command that carries a payment or a card-set choice
the console's own editor owns — `PlaceCombatCardFromDeck` and Adaptive Strategy's two commands. All
of these are named, live, in `CombatCommands.tsx`'s stall banner whenever `legal` actually offers
one — the viewport never pretends they don't exist, it points at where they can be answered.

⚠ **Two groups have left this list since it was written, and the paragraph above is the corrected
one.** `WithdrawCloakedUnit`/`DeclineCloakWithdrawal` moved to the viewport when the cloak
withdrawal grew its own map-pick surface (the same shape `Retreat` already had). The four step-2
ability commands — `UseStartOfBattleAbility`, `UseConsume`, `UseEventCardStartOfBattleAbility`,
`UseRetreatEventCard` — moved when the card surface in [§15.16](#1516-step-2s-ability-cards) was
built. What genuinely remains console-only is a **payment**, not a card: see §15.16's own recorded
limitation.

---

### 15.14 Two surfaces that vanish once they have nothing left to say

*(Numbered after §15.13 rather than inserted beside §15.10, where it belongs by subject, because
`12-live-map.md` and `10-known-limitations.md` both cite §15.13 by number and renumbering would
silently break them.)*

Both landed together, from one maintainer pass over the running battle screen, and both replace a
*"keep it on screen, empty"* rule with a *"take it away"* one. They are worth reading as a pair: each
is gated on a fact the codebase already owned, and neither introduced a new step enumeration to get
there.

#### The staging panels disappear when a side has placed everything

> ⚠ **§15.15 corrects one detail below**: the panel is no longer a fixed fraction of the band, and a
> lone remaining panel needed `margin-left: auto` to stay screen-right once the other side's could
> unmount. The disappear-when-empty rule itself is unchanged.

The ask was *"the staging areas should disappear when all units are placed (skirmishes are built and
confirmed)"*, and its two clauses turn out to name one fact the engine already has: `state/
combatModel.ts`'s `supportAssignmentComplete` is a verbatim port of
`BattleQuery.supportAssignmentComplete:206-208` (`unassignedSupportCandidates(...).isEmpty()`), whose
whole body reduces here to **`s.staging[side].length === 0`**. So `CombatStagingArea.tsx` returns
`null` for a side with nothing staged, and the panel leaves at exactly the moment the engine calls
that side's placement complete — no step test, and **per side**, not per band, so the side that
confirms first loses its panel while the other keeps dragging (`ASSIGN_SUPPORT` runs
attacker-then-defender, §15.3).

Three consequences to know before touching it:

- **The band keeps its height; only the panels leave.** `--combat-staging-h` is frozen (H7) because
  `combatSceneLayout.ts`'s camera fit is solved against the band column and its `distance` is computed
  once at battle open and held constant. Nothing in the 3D scene moves — band 2's area simply becomes
  transparent, and the full-bleed canvas that already spanned it (§15.1) shows through.
- **Band 2 therefore joins item 7's click-through chain**, which it had originally skipped precisely
  because it used to be full of opaque panels: `pointer-events: none` on
  `.hud-combat__band--staging`, `auto` on `.hud-combat-staging` itself — exactly the pairing bands 4
  and 5 already carry. Without it, an emptied band 2 would go on swallowing clicks aimed at the
  farthest skirmish row, which renders highest on screen, squarely underneath it.
- **A splash wreck keeps its panel alive by construction, not by exception.** An unassigned unit
  killed by splash is drawn *only* in the staging panel — it never entered a slot, which is why
  `projectBattle.ts`'s `stagingFor` stopped filtering wrecks out (§15.6) — and a wreck is a member of
  `staging[side]` like any other unit. The same count that hides a finished panel is the count that
  keeps a wreck's panel mounted through `RESOLVE_SPLASH_DAMAGE`. The two requirements never collide.

Mid-drag, the count read is the **raw** `staging[side]` array, before the mid-drag and pair-draft
render-time skips — otherwise dragging a side's last unit out would delete the panel underneath its
own gesture and restore it on a miss. The `No units staged` empty-state hint an earlier
visual-alignment pass added is gone along with the element it captioned, CSS rule and all.

#### The viewer's own placed cards flip face-down once confirmed

The ask was *"after confirming card placement, the own cards should flip on the backside (show
backside of cards only) until the skirmish is resolved"*. This is the first change ever made to
`combatCardFace.ts`'s **own** branch, and it matters to read it as what it is: **not a redaction
change**. The id is in hand and stays in hand; `PlayerView` never redacted a player's own card and
still doesn't. It is a presentation rule — a committed card lying face-up reads as still-mine-to-move
when it is in fact spent and waiting for the reveal.

`combatCardFace()` gains a sixth parameter, `concealOwn` (*"is the viewer's own card-placement window
closed"*), consulted in exactly one branch: `own && cardId !== null && !faceUp`.
`CombatCardSlots.tsx` derives it as **`combatCardPlacementSide(state) !== 'viewer'`** —
`combatDrop.ts`'s already-ported answer to *"may the viewer drop a card on a slot right now"*
(`BattleDecider.currentCardPlacementContext`, `BattleDecider.java:2661-2697`), which covers both
windows the engine has. That one predicate lands the whole ask:

| Moment | `combatCardPlacementSide` | The viewer's own placed card renders |
|---|---|---|
| Their own `PLACE_COMBAT_CARDS` turn | `'viewer'` | face-up — and simultaneously draggable back out, since `combatCardUnplaceOpen`/`combatCardUnplaceLegal` turn on the same window. *Visible* and *retractable* are never out of step. |
| After they confirm (the turn hands over) | not `'viewer'` | **back** — the flip |
| Before their turn, and every step before 6 | not `'viewer'` | `'empty'` — nothing is placed, so `concealOwn` is never reached |
| Steps 7–9, row not yet resolved | not `'viewer'` | back |
| A step-7 Cancel-replacement they personally owe | `'viewer'` | face-up while they choose — this falls out of the shared predicate rather than being special-cased |

**"Until the skirmish is resolved" needed no code at all**, and that is a property of the branch order
`CombatCardSlots.tsx` already had: the `SkirmishCardsRevealed` reveal branch and the `resolvedRows`
gate both `return` *before* `combatCardFace()` is consulted, so a resolved row goes face-up for every
viewer (§15.7's Iteration-10 correction, unchanged) without `concealOwn` ever being asked. The flip is
therefore **per row**, ending exactly when that row resolves — not a whole-battle mode.

⚠ **A card the engine forced face-up at placement is exempt.** `placement.faceUp` means "forced
face-up at placement time" — Advanced Reconnaissance's `frame.mustPlayCardsFirstFaceUp`, or Parasite
per-skirmish; see §15.7 for what that flag does and does not mean — and such a card is **public**: the
opponent is already looking at it. Concealing it would hide from the owner something their opponent
can see, a lie in the one direction this file's honesty rule has never had to guard, since every other
rule in it worries about claiming to know *too much*.

⚠ A concealed own card takes the `'back'` branch, which by long-standing rule attaches no hover, no
click and no drag source — *"no handler at all, not a disabled one"*. That is consistent rather than a
new restriction: the same closed window makes `UnplaceCombatCard` illegal, so there was no affordance
left to remove; and the back wears the viewer's **own** leader art (resolved through
`playerIdForSide`, §15.7's spectator correction), so it still reads as theirs.

⚠ **Test-writing note, learned the hard way here.** A card back is a *filled* card in the DOM, so
counting rendered card meshes cannot tell a flip from a no-op — the flip must be asserted by TEXTURE
(`cardBackArtFromHeroArt` vs. `catalog.cards[id].art`). One pre-existing sanity line in
`CombatCardSlots.test.tsx` had been counting meshes while claiming to assert *"still renders
face-up"*; it went on passing after the behaviour beneath it changed. It is corrected in place, and
the new coverage asserts textures from both directions.

---

### 15.15 The staging panels size themselves; the retreat leaves the viewport entirely

Two more maintainer reports on the same screen, landed together. The first corrects §15.14's own
first half; the second removes a surface §15.9 documents.

#### The staging panel is shrink-to-fit, capped at half the band

> *"In a recent change we made the combat ui staging areas to only be as large as necessary — however
> the agent made them very small, fixed and introduced a scrollbar — this is wrong — a scrollbar
> should only appear when there are so many units that the staging area is larger than half the screen
> width (/ it would collide with the other staging area)."*

An earlier pass had answered *"too big horizontally"* by narrowing `.hud-combat-staging` from
`width: 42%` / `max-width: 560px` to `width: 26%` / `max-width: 260px`. It inherited the real defect
rather than fixing it: **the defect was having a `width` at all.** Any fraction of the band sizes the
panel identically whether it holds one unit or nine, so *"as large as necessary"* — a property of the
CONTENTS — cannot be expressed by one. And the smaller fraction made the common case worse: 260px caps
at four tiles, so a fifth unit scrolled while most of the band sat empty beside it. The scrollbar
became the normal state instead of the exception.

The rule is now the maintainer's own, stated rather than approximated:

```css
/* no width at all — an ordinary flex item, so its base size is its own max-content */
max-width: calc(50% - var(--space-1, 4px));
```

Half the band, less half the band's `gap`. The `- 4px` is not a fudge: a percentage on a flex item
resolves against the flex container's **content box**, so the band's `padding` is already excluded and
only its 8px `gap` has to be paid for — two panels at a flat `50%` would sum to the whole content box
and then overflow it by exactly that gap. Each conceding half is what makes *"as wide as possible
without colliding"* literally true.

**Measured in real headless Chromium** against the shipped CSS, because jsdom performs no layout and
every claim here is a layout claim. At 1280px:

| tiles on a side | panel width | scrollbar |
|---|---|---|
| 1 | 104px (8.2%) | no |
| 3 | 232px (18.4%) | no |
| 6 | 454px (35.9%) | no |
| 20 | 628px (**49.7%** — the cap) | yes |

Two capped panels stop 8px apart (right edge 636, left edge 644) — touching the gap, never each other.
About **8 tiles per side** now fit before anything scrolls, against 4 under the retired cap.

⚠ **One fact the whole thing rests on, worth knowing before touching the tile chrome:** this repo
declares **no global `box-sizing` reset** (`.hud-combat-staging` sets `border-box` on *itself*
precisely because there is none). So `.hud-combat-staging__tile`'s `width` is its CONTENT width, and
the equally-wide `-tile-canvas` nests inside it exactly. Add a `* { box-sizing: border-box }` reset and
the canvas becomes wider than its own tile's content box, the last tile overhangs the row by 3px, and
a phantom scrollbar returns at *every* tile count. The first version of the measuring harness made
exactly that mistake and reported the phantom overflow as real; `combatStagingScaling.test.ts` pins
the nesting so the next change cannot.

⚠ **A regression §15.14 introduced, found and fixed here.** `.hud-combat__band--staging` is
`justify-content: space-between`, which aligns a **single** flex item to flex-*start*. Once §15.14 let
an emptied side's panel unmount outright, a lone viewer panel jumped from the right edge to the left —
straight across README D3's one fixed rule, that the viewer is always screen-right for the life of a
battle. `.hud-combat-staging--viewer` now carries `margin-left: auto`, so handedness no longer depends
on how many panels happen to exist.

#### The retreat destination pick is gone; retreating is the map drag, and only that

> **Changed by #179:** the battle view stays open and shows a Retreat button, which opens the map. There
> the player drags the units that leave to one lit area, one by one, and the retreat is sent with the
> last one (`live/retreatDraft.ts`). `RetreatPicker` and `CombatRetreatNotice` are gone.

> *"When retreating units there still is the option IN the combat ui to select where to retreat to —
> remove that! Retreating should only be happening via the map (drag and drop)."*

§15.9's retreat handoff described two generations of the same affordance: **R.1**, a
`[Choose where to retreat]` button opening a chooser of destination rows, and **R.2**, the maintainer's
own correction of it, the same button rewired to arm a pick and light up clickable areas on the board.
Both are deleted, along with everything that existed only to serve them:

| Deleted | Was |
|---|---|
| `hud/combat/CombatRetreatPrompt.tsx` / `.css` | the button and the pick bar's Cancel |
| `scene/map/RetreatDestinationMarkers.tsx` | the clickable destination decals |
| `liveGestures`' two retreat-pick sections | the armed flag, `beginRetreatDestinationPick`, `submitRetreatDestination`, `submitRetreatClick`, `submitCombatRetreat` |
| `commandBridge.retreatDestinationCandidates` | the uncollapsed per-destination survivor count |

R.2's own header had described its goal as putting the destination question back on the board
*"WITHOUT reintroducing the drag"* — the drag is precisely what is wanted, so the reason that section
existed is the reason it went. What survives is the gesture that has shipped since Iteration 6 and was
never part of either: **drag a unit onto an area** (`matchRetreatDrop` → `submitAndReport`'s `Retreat`
interception → the shipped `RetreatPicker` for the WHICH-UNITS half).

**Deleting the prompt outright would have re-opened the defect R.1 was built to close**, and this is
the part worth reading twice: the viewport is a full-screen modal *over* the map, so a player owed a
retreat, with no affordance and no other change, would be looking at a battle screen that cannot answer
it, over a map they cannot reach. So the viewport now **steps aside by itself** while a retreat is
owed. The mechanism is R.2's own `hud-combat-modal--picking` hide, unchanged; only its trigger moved,
from "the player armed a pick" to "the server owes this seat a `Retreat`" (`combatRetreatOwed`, shared
with the notice so the two can never disagree).

⚠ **It HIDES and never CLOSES**, for exactly the reason §15.9 already gives: `decideRetreat` ends in
`concludeBattle` in the same call, so answering a retreat is what makes the frame vanish, and
`useCombatLifecycle`'s terminal latch fires only if `combatStore.open` was `true` at that instant. A
closed viewport would show the player nothing whatsoever about how the battle ended. `open` is `true`
on the way in, `true` throughout, and `true` when the retreat concludes the battle.

What replaces the prompt is `CombatRetreatNotice` — one `role="status"` card, mounted **outside**
`.hud-combat` (the subtree the hide makes invisible), with no button, nothing focusable, and no
destination named. It is deliberately `pointer-events: none`, unlike the pick bar it is modelled on:
it has nothing to click, a retreat is mandatory so there is nothing to cancel, and staying transparent
is what stops it intercepting the map drag aimed underneath it.

⚠ The Step-7 **cloak withdrawal** flow is untouched — a different decision, its own flag, its own
markers, its own commands. That independence was verified rather than assumed, and one hidden coupling
turned up: `battlePresence` reached the cloak section through the *retreat* section's import block in
`liveGestures.ts`. It is now imported by the cloak section itself. Nothing else moved.

---

### 15.16 Step 2's ability cards

*(Numbered after §15.15 rather than beside §15.9, where it belongs by subject, for the same
cross-reference reason that section records.)*

Every battle passes through step 2 twice — `battleInitEvents` (`BattleDecider.java:99-112`) opens it
awaiting the ATTACKER, `closeStartOfBattleTurn` (`:394-405`) hands over to the DEFENDER, and there is
no auto-skip — so it is the first thing a player ever sees of a live battle.

**What was wrong.** A maintainer report: *"in the combat ui [start-of-battle abilities] should be
shown in the buttonarea (which doesn't work, there are never options)."* It was not a predicate slip.
All four card-bearing step-2 commands were classified `CONSOLE_ONLY_BATTLE_COMMANDS`, so no gesture in
the viewport could issue one and `CombatCommands.tsx` had exactly one step-2 control (Pass). The stall
banner that would at least have *named* the feature was suppressed too: that bar drops console-only
rows whenever `combatHasDrivableAction()` is true, and at step 2 it always is, because Pass is always
legal for the awaited seat. The player saw neither a tile nor a pointer.

**What replaces it.** `CombatStartOfBattleAbilities.tsx` — a floating card surface (a sixth *floating*
child of `CombatChrome`, never a sixth band: absolutely positioned, no flex flow space, H7 intact),
with a show/hide toggle pinned under the header band modelled directly on `EventCardTray`'s.

**One tile is one legal COMMAND, not one card.** That single decision is what keeps the button area to
Cancel/Confirm with no sub-chooser anywhere: a Consume technology offering *"destroy a worker"* and
*"destroy Zergling a3"* is two tiles of the same card, each captioned with the console's own
`labelCommand` text; a Retreat card with three destinations is three tiles. Clicking selects; nothing
submits until Confirm, because three of the four commands are irreversible battle decisions a stray
tap must not commit.

| Command | Card | Tiles |
|---|---|---|
| `UseStartOfBattleAbility` | play-area Technology (`CardId`) | one (see the limitation below) |
| `UseConsume` | play-area Technology (`CardId`) | one per destroyable unit, plus the worker |
| `UseEventCardStartOfBattleAbility` | Event card in play area (`EventCardId`) | one |
| `UseRetreatEventCard` | Event card in play area (`EventCardId`) | one per destination area |

⚠ **The two id spaces.** A Technology `CardId` is already the key `Catalog.cards` uses; an
`EventCardId` shares that map only under `projectCatalog.ts`'s namespacing offset. Getting this
backwards renders a confidently *wrong* card face, so the mapping lives in exactly one function
(`live/startOfBattleAbilities.ts`) and is asserted per command type.

⚠ **Recorded limitation: the payment stays a console action — and it is exactly one card.** Only one
start-of-battle ability in the whole catalogue is priced: **Observers** (Protoss play-area
technology, *"You may pay 1 gas"* — `TechCardFixtures.java`, the sole
`Ability.GrantsBattleWideDetectorForCost`, at `Cost(0, 1)`). Every other step-2 ability is free —
Scanner Sweep pays by returning its own card, and Consume, the forced-destroy pair, Restoration and
both Event-card abilities carry an empty payment. So the duplicate this surface collapses arises for
one card, under Brood War only, and only while that player holds a gas resource token:
`LegalCommandGenerator.paymentOptions` then offers Observers twice — canonical worker payment, then
token-assisted (`RES-BW-105`) — and `labelCommand` renders both identically. Two tiles a player
cannot tell apart is worse than one, so the first (the worker payment) is kept and **paying that one
gas with a token remains a console-panel action**.

**Not covered, and not silently.** `UseGuardToken`, `UseHeroStartOfBattleAbility` and
`ChooseStartOfBattleForcedDestroyTarget` are absent from `ui-console`'s wire model entirely — no
`Command` variant, no `COMMAND_SPECS` entry, no `commandsArea.ts` exclusion — so they cannot be
matched or labelled from this repo at all, and neither of the first two is card-shaped (a token; a
unit). They keep surfacing through `undrivenBattleCommands`' arm 4, as an unrecognised type.

**The button area, per the maintainer's own division.** Nothing selected ⇒ **Pass** plus a one-line
hint; a tile selected ⇒ **Confirm** + **Cancel**, with Pass stepping aside. Pass is kept because it is
the engine's own decline and the only way step 2 ever closes; Cancel is what gets back to it, which is
why Cancel is not optional (the same contract `EventCardOptionsRow` states for its own). The bar
validates the selected key against the *current* offer list rather than trusting the store, so it can
never paint a Confirm whose click could only degrade silently in the one frame after a reseed
withdraws the offer.

**Mobile and desktop.** `<Card>`'s width is a px number, so the tile size is arithmetic, not a media
query: `combatAbilityCardLayout.ts` clamps `min(0.34·vw, 0.28·vh)` between 96 and 240. The `vh` term
is what stops a phone in landscape deriving a card taller than the strip this surface actually gets
(between the header band and the hands band plus the button area's allowance) — both the phone and
desktop cases are asserted against the same insets the stylesheet uses.

⚠ **Overflow: centring a scroll container is how you lose content, and this surface did.** The stack
scrolls (`overflow-y: auto`, `touch-action: pan-y`), and its first cut also centred with
`justify-content: center` plus a `margin: auto 0` on the row. Centring OVERFLOWING content spills it
out of *both* ends of the scroll box and only the bottom end is reachable, because `scrollTop` cannot
go negative. Measured in real Chromium: with 5 offers on a 393×852 phone the first row sat at
y = −38.7px at `scrollTop: 0` — permanently unselectable. **18 of 32 viewport/count combinations lost
content, and it was not phone-only** (8 offers at 1280×720: −107px). The fix is
`justify-content: safe center` with a bare `flex-start` declaration *before* it as the fallback for a
browser that doesn't know the `safe` keyword — order is load-bearing, and both halves are pinned by
`CombatStartOfBattleAbilities.test.tsx`.

**jsdom cannot catch this class of defect at all** — it implements no layout, so `scrollHeight` and
every rect are zeroes. The in-suite guards are therefore CSS *text* assertions (they stop this
specific mistake recurring silently), and the real measurement is
`docs/agents/tasks/start-of-battle-abilities/verify-overflow.mjs`, which drives the shipped
stylesheet in real Chromium across four viewports × four offer counts × captions-or-not and prints
the whole table. It is the layout-engine sibling of the two shipped `verify-geometry.mjs` scripts and
runs by hand the same way. **Re-run it after touching either that stylesheet or
`combatAbilityCardLayout.ts`.**

⚠ **No portal-enlarge**, deliberately: the shared pop layer is `--z-hud-pop` (40) and the combat modal
is `--z-pop-raised` (45), so an enlarged card would render *behind* the viewport it was clicked in.
The tiles are big in place instead, which is the ask rather than a workaround for it.
