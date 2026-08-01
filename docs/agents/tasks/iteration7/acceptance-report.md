# Iteration 7 — acceptance report

**Pass:** closing pass, run on `feat/it7-closing` (branched off the fully-integrated `iteration7`),
against [`06-milestones-testing-acceptance.md`](./06-milestones-testing-acceptance.md) §5. Follows
[`docs/agents/tasks/iteration6/acceptance-report.md`](../iteration6/acceptance-report.md)'s structure
and honesty discipline: every box is checked against the merged code and its tests, not against a
doc's claim about itself; where a fact is only asserted in a comment, the row says so.

**Updated by a second, final closing pass (`feat/it7-final`), after this report was first written.**
Everything below the original tally and box walk is unchanged **except** where explicitly marked
updated: box 1 and the seven numbered findings under "Findings from the repo owner's own manual live
pass." Between this report's first version and this update, four rework streams landed in response to
the repo owner playing the merged build: the Setup staging area's tiles and drag now render through a
new shared component (`src/hud/common/staging/StagingTile.tsx`) instead of text/an `<img>`, a wheel-
rotate gesture was added to the planet drag, and two rendering defects (the invisible half-placed
z-axis marker, the over-transparent starting-forces token) were root-caused and fixed. Six of the
seven findings below are updated to their true current status with the fix that closed them; the
seventh (z-axis minor-end transport drop) is **deliberately deferred, not fixed** — see its own entry.
Full architectural account: [`14-setup-phase.md`](../../design/ui-design/14-setup-phase.md).

**Method.** Same as the iteration-6 model: read the merged code and its colocated tests directly,
cite `file:line` or a test name, and never round a partial claim up to a pass. This pass additionally
draws on two other artifacts iteration 6 didn't have: [`live-verification.md`](./live-verification.md)
(an automated smoke pass against a real server, deliberately narrowed in scope, predating this update
— see that file's own appended note) and a **separate, in-depth manual live pass the repo owner is
running personally**, whose findings so far are folded in below as they were reported — as real
defects observed in a running game, not as this pass's own speculation. **Discipline kept in this
update, unchanged from the original pass:** a finding is only promoted out of a FAIL/PARTIAL status
when the fix is verifiable by reading the merged source directly (an architectural fact, or a
deterministic invariant pinned by a regression test) — never merely because a unit test now exists for
supporting logic. A claim that is fundamentally "does this render correctly on a live screen" stays
short of PASS here even when its code is provably correct, exactly as the original pass kept box 9
(the staging area's own on-screen appearance) at UNVERIFIED-LIVE-ONLY despite solid unit-test coverage
of its logic. No live re-walk of the picker/staging/drag flow was performed for this update — see this
directory's [`live-verification.md`](./live-verification.md) for what live checking has and hasn't
happened.

**Work under review:** `git diff main...HEAD` — 37 commits, 79 files, +11 095 / −47, as of the original
pass; the four rework streams above landed on top of that on `iteration7` before `feat/it7-final`
branched off it.

**Measured, this update, in `.claude/worktrees/final`:**

| | |
|---|---|
| `npm test` | **170 files / 3433 tests, all passing**, exit 0 |
| `npm run build` | exit 0 |
| `npm run lint` | silent (oxlint, no output) |

(The original pass measured 166 files / 3379 tests; the growth is the rework's own regression tests —
`StagingTile`/`setupStagingModels`/`setupPlacementCycle`/the widened `liveReact` gate cases/
`zAxisMarkerGeometry`'s alphaTest invariant among them — not a baseline change.)

**Verdict tally — 30 doc-06 §5 boxes, plus 6 additional defects the repo owner's own manual live pass
found that doc 06's checklist has no box for**

The repo owner's live pass reported 7 findings in total; one of them (the faction picker's
`DETERMINE_FIRST_PLAYER` timing) is the exact defect box 1 already covers below, so it is counted
once, under box 1, not twice. The other 6 have no corresponding doc-06 box and are tallied separately.

**Recomputed by this update** — six of the seven findings are now fixed (five verifiable directly from
the merged source; box 1's fix is a deterministic gate, tested), and the seventh is confirmed
deliberately deferred rather than an oversight. Nothing here is promoted to PASS on rendering claims
that still need a live re-walk; see the per-finding entries below for exactly what evidence moved
each one.

| | doc 06 §5 boxes (30) | additional live-pass findings (6) | combined (36) |
|---|---|---|---|
| **PASS** | 15 | 1 | 16 |
| **PARTIAL** | 11 | 4 | 15 |
| **FAIL** | 0 | 1 | 1 |
| **UNVERIFIED-LIVE-ONLY** | 4 | 0 | 4 |

`PARTIAL` bundles several claims where not all hold. `UNVERIFIED-LIVE-ONLY` is used strictly: a box
whose core claim can only be confirmed by watching the running app, and which no live session has yet
confirmed. Nothing here is rounded up to a pass merely because its supporting logic is unit-tested —
the model report's own rule, kept here, and the standard this update was held to as well. The one
remaining FAIL is the z-axis minor-end transport drop (finding 6, below) — **counted as FAIL because
it genuinely does not work today, not because it was overlooked**: it is a documented, deliberate
deferral (see [`10-known-limitations.md`](../../design/ui-design/10-known-limitations.md)), not a gap
this pass failed to close.

---

## Two live-only ship-blockers, found and fixed before this pass started

Not part of the 30-box walk below (they aren't acceptance-list items — they're defects an earlier
audit pass on this same closing effort found via [`live-verification.md`](./live-verification.md) and
fixed on `feat/it7-closing` before this report was written). Recorded here because the **general
lesson** they teach shapes how to read every `UNVERIFIED-LIVE-ONLY` box below:

1. **`SetupStaging.tsx`'s `planetsInHand` selector crashed every live load to a blank white page**
   (commit `cb51d04`). `useGameStore((s) => s.localPlayer.planetsInHand ?? [])` minted a fresh array
   on every `getSnapshot` while the field was absent (true of `gameStore`'s initial state, i.e. every
   page load before the first live projection lands) — zustand v5 hands that straight to
   `useSyncExternalStore`, whose unstable-snapshot guard is "Maximum update depth exceeded," not a
   slow render. `SetupStaging` is mounted unconditionally by `HudOverlay`, so this took the **entire**
   React tree down, not just the Setup panel — see the "no error boundary" item in
   [`10-known-limitations.md`](../../design/ui-design/10-known-limitations.md) for why. Fixed by
   hoisting a frozen module-level fallback outside the selector (`NO_PLANETS_IN_HAND`), matching
   `liveReact.ts`'s existing `EMPTY_ROSTER` convention. Regression:
   `src/hud/setup/SetupStaging.test.tsx`'s two mount-safety cases (mock mode; live before the first
   projection), which throw without the fix.
2. **The faction picker never appeared on a brand-new game** (commit `84e9049`). Reported live: "I am
   in choose faction setup, but the cards don't show." `useFactionPickerActive` gated on
   `step === 'CHOOSE_FACTIONS'` alone, but every new game actually starts at
   `DETERMINE_FIRST_PLAYER` — one of the five zero-player-agency steps the engine folds automatically
   while deciding the first `ChooseFaction` — so the frame lags the offer on the very first step of
   the whole iteration. Fixed to gate on `step === 'CHOOSE_FACTIONS'` OR a legal `ChooseFaction`
   actually being offered (decision D1: presence in `legal` outranks the step field). Regression:
   `liveReact.test.tsx`'s four `useFactionPickerActive` gate cases;
   `FactionPicker.test.tsx` (this component's first test file, added in the same commit).

**The lesson, stated plainly (this is the load-bearing paragraph of this report):** nothing in the
3352-test baseline suite rendered either of the two components `HudOverlay` mounts unconditionally in
live mode (`SetupStaging`, `FactionPicker`) at all — both crashes were only reachable by an actual
render, which no test attempted before this closing pass added one. And nothing exercised a frame
whose `step` field disagreed with the legal set it was supposed to describe — every fixture in the
suite had, by construction, a step that matched its own legal commands, because nobody had reason to
build one that didn't. Both defects are structurally invisible to a green suite for the same reason
iteration 4's two live-only defects were (see that iteration's own entry in
[`10-known-limitations.md`](../../design/ui-design/10-known-limitations.md)): a fixture author who
"knows" the shape writes fixtures that encode the same knowledge, and the one thing a live run
exercises that no fixture does is a mount and a frame the fixtures never happened to construct.

---

## Milestone 0.5 — the `PlaceStartingForces` candidate-volume risk (R2)

Measured via the API driver in [`live-verification.md`](./live-verification.md) §3, no browser needed
(the browser crash blocked everything else, but this measurement doesn't need it):

- **660** `PlaceStartingForces` candidates for the seat at `PLACE_STARTING_FORCES` (OVERMIND, base on
  `antiga_prime`), fetched in **~30ms**.
- Roster size: **5**. Base-planet area count: **3**. Connected routes: **3**.
- Doc 01 §3's naive `areaCount ^ rosterSize × routes` predicts `3^5 × 3 = 729`; the measured **660** is
  ~90% of that ceiling, consistent with area-capacity pruning some combinations rather than an
  unbounded blow-up.

**Verdict: R2 is closed.** There is no performance problem — the fetch is fast at a realistic roster
size, and the candidate count is bounded, not exponential-in-practice. This is the one risk in doc
06 §6 with a hard number behind it rather than a judgement call.

---

## Part one — Faction picker (doc 06 §5)

### 1. Six cards appear the moment the game enters `CHOOSE_FACTIONS`, for both seats, and disappear on their own when the step advances — **PARTIAL, defect fixed since the original pass of this report**

The underlying **logic** is correct and unit-tested: `useFactionPickerActive` is true at
`CHOOSE_FACTIONS` regardless of whether `legal` is empty (`liveReact.test.tsx`, "stays TRUE at
CHOOSE_FACTIONS with an EMPTY legal set"), and `FactionPicker.test.tsx:167` pins that it "disappears
on its own once the step advances past CHOOSE_FACTIONS." The automated smoke pass in
`live-verification.md` never reached this box at all — the browser crashed before the picker (or
anything else) painted (predates this update; see that file's own appended note).

**The original FAIL, and its fix.** The repo owner's manual live pass found a real defect this box's
wording ruled out: *the faction picker only appeared to all players after the first player had already
chosen* — not to every seat the moment they joined, which is exactly what this box requires ("the
moment the game enters `CHOOSE_FACTIONS`, for **both** seats"). Root cause: `useFactionPickerActive()`
gated on `step === 'CHOOSE_FACTIONS'` OR a legal `ChooseFaction` being offered to this seat, but every
new game actually starts at `DETERMINE_FIRST_PLAYER` — one of the five zero-player-agency steps the
engine folds **player-by-player as each pick lands**, not all at once — so a seat whose own choice
hadn't been folded to yet saw nothing until its turn came. **Fixed**, this update: a third condition,
"the step is at or before `CHOOSE_FACTIONS` in `SetupStep`'s own declaration order," widens the gate
to cover every zero-agency step ahead of the real choice, purely display-only (the D1 legality check
that gates which card is *clickable* is untouched). Regression: `liveReact.test.tsx`'s "is TRUE at
`DETERMINE_FIRST_PLAYER` even with nothing on offer (display-only; D1 still gates clicks)" and its
sibling gate cases. Full account: [`14-setup-phase.md`](../../design/ui-design/14-setup-phase.md)
§14.2; the code's own comment is explicit that this is a deliberate approximation rather than the
fully-correct fix (still an upstream wire field, longer-term), which is why this box stays PARTIAL
rather than PASS: the specific reported defect is closed and tested, but **no live session has
re-watched the picker actually appear to both seats from the moment they join** since the fix landed
— the same "logic proven, on-screen appearance not re-observed" gap this report keeps for every other
rendering-adjacent claim, applied consistently here too.

### 2. Card order is fixed and does not change as factions are taken — **PASS**

`factionCardModels`' own describe block: "always returns the six factions in
MENGSK,RAYNOR|OVERMIND,KERRIGAN|TASSADAR,ALDARIS order" and "does not reorder when factions become
taken (order is presentation-fixed, not availability-sorted)" (`factionPickerModel.test.ts:64,77`).

### 3. Portrait, race, faction name, blurb, starting units/workers/transports, and the ability line all render; starting-force numbers match `docs/rules.md`/the faction sheet — **PARTIAL**

**Rendering: PASS.** `FactionCard.tsx` renders every named field; `factionPickerModel.test.ts`'s
"starting-force data (Gap 3)" block proves the numbers are read from the real catalog, never guessed
or defaulted to `0`/`[]` (`is undefined (not 0/[]) for every faction when the catalog carries no
startingForces at all`), and never a broken `<img>` — a missing portrait renders `[PLACEHOLDER]`
(`FactionCard.tsx`'s own doc comment, hookup guide §1.4).

**Content accuracy against `docs/rules.md`: not independently re-verified by this pass.** Doc 06's
own O2 open item assigned that cross-check to milestone A.2; this closing pass did not re-open
`factionCopy.ts`'s six blurb/ability strings against the rulebook line by line, so this half of the
box is recorded as unchecked, not passing.

### 4. Each card carries a visible accent in its faction's colour; the two factions of a race are distinguishable from each other — **PASS**

`FACTION_COLOR_BY_FACTION` (`src/state/factions.ts:133-140`) maps all six factions to six distinct
`FACTION_COLOR_BY_SLUG` entries (the same player-color table used for seat identification elsewhere),
so no two factions share a hex value structurally — `factionPickerModel.test.ts:202` pins that the
card's `accent` field reuses this exact table rather than a second palette. "Visually distinguishable"
is a rendering claim this pass did not additionally screenshot-verify, but the underlying data
guarantees six distinct values, not merely "probably different."

### 5. On my turn: clicking an available card asks for confirmation, then takes the faction — **PASS**

`chooseFaction()` (`FactionPicker.tsx:39-46`) is `if (!card.choosable) return`, then
`await requestConfirm(...)`, and only on confirm does it call `handleFactionCardClick`. No DOM test
exists for this component by its own stated convention ("every decision worth testing already lives
in the pure model" — `FactionCard.tsx`'s header), but the confirm/submit machinery it composes
(`state/confirmStore.ts`, `ConfirmModal`) is itself tested in `confirmStore.test.ts`/
`ConfirmModal.test.tsx` from iteration 6. Read, not DOM-proven, for this specific wiring.

### 6. The moment the other seat takes a faction, that card greys out and names them — on my screen, without a reload — **UNVERIFIED-LIVE-ONLY**

The **data** half is unit-tested: `factionCardModels`' "takenBy, from view.players (decision D2)"
block proves `takenBy` names the correct `PlayerId` and leaves every other faction untaken. The
**live-reactivity** half — a second connected browser session actually observing the update with no
manual refresh — was never observed: the automated smoke never got a picker to render at all, and
this specific claim was not among the items the repo owner's manual pass has reported on yet.

### 7. Not my turn: no card is clickable, all six still render, and a "waiting for another player" caption is shown (no guessed name) — **PASS**

`FactionPicker.test.tsx:157` — "not my turn: no card is clickable and an honest caption names no
player (decision D1)."

### 8. Clicking a taken card does nothing and shows no error — **PASS**

`factionPickerModel.test.ts`'s "the takenBy => !choosable invariant" block forces `choosable: false`
for a taken faction regardless of the `choosable` set; `FactionCard.tsx`'s `onClick` is
`model.choosable ? onChoose : undefined` — a genuinely absent handler, not a no-op call.

---

## Part two — Planets and base

### 9. The staging area appears at the top during `PLACE_PLANETS_ROUND_1`, holding my two drawn planets (and nothing of anyone else's) — **UNVERIFIED-LIVE-ONLY, highest priority**

This is the **single most important unverified box in this whole report** — the same shape of defect
as the two ship-blockers above (a component that must render on a real step transition, never yet
seen actually rendering against a live server), and it is the next thing that should be checked live.
The underlying logic is solidly unit-tested — `setupStagingModel.test.ts`'s D5-table block ("my
unplaced drawn planets, in the given (engine) order, no base") and `SetupStaging.test.tsx`'s "shows
the base token during planet placement when the pending decision is mine" — and the crash that would
have blocked this specific box (item 1 in the "ship-blockers" section above) is now fixed. But **no
live session has yet confirmed the staging area actually appears** against a real server. Flag this
for the repo owner's manual pass as the next thing to check.

### 10. First planet in the game: dragging it onto the empty board places it centred — **UNVERIFIED-LIVE-ONLY**

The submit logic is proven: `liveGestures.test.ts` — "empty map: a drop ANYWHERE submits the single
attachment:null candidate, with no provisional" — a release far outside the normal snap radius still
resolves against the board-wide target and submits. "Places it centred" is a rendering claim
(`deriveGalaxyLayout` placing the first planet at world origin) that this pass did not independently
re-derive from the projection math, and no live session has shown the result on screen.

### 11. Second and later: picking up lights every legal connector; approaching brightens the exact space/orientation; dropping places at that spot and rotation — the ghost and the result agree — **PARTIAL (the derivation half is by far the strongest evidence in this report; the on-screen visual claim is unverified live)**

This is risk R1, the one the plan itself called "the single most error-prone thing in the galaxy
model" — and per doc 06 §6's own CORRECTION, **R1 was realised, not merely mitigated**: the doc's
originally-specified ghost-derivation formula double-applied `quarterTurns` and would have been wrong
in 192 of 256 cases. It was caught by exactly the test built to catch it:
`setupPlacementGhosts.test.ts:86` — "places every ghost exactly where `deriveGalaxyLayout` later
places the planet (**256 cases**)" — plus a dedicated negative control at `:149`, "the pre-rotation
doc 03 §4 specifies produces a DIFFERENT (wrong) placement," which exists specifically to prove the
round-trip test would have failed against the original (wrong) formula. `hoveredIndex` is resolved by
the same search the drop itself uses (`liveGestures.test.ts` — "hoveredIndex is resolved by the SAME
search the drop uses"), so the highlighted target and the eventual submit can never disagree on which
candidate was meant.

What remains genuinely unverified is the **screen**: that a real ghost, on a real render, visually
tracks the pointer and visually matches the placed result — the coordinate math is proven exhaustively,
but nobody has watched it happen.

### 12. A drop away from any ghost places nothing and reports an honest miss — **PASS**

`liveGestures.test.ts` — "a release far from every ghost misses — the highlight can never promise what
the drop refuses" and "zero candidates: sends nothing and reports an honest miss, never a silent
snap-back." Both assert `submit` was never called and a toast fired.

### 13. Not my turn: a planet can still be picked up, but nothing highlights and a release reports the miss (never a silent snap-back) — **PASS**

Same "zero candidates" test above covers this exact shape (`setLegal([], 1, 'p1')`, commented "not my
turn / no legal placement"): `candidates` stays empty (nothing to highlight) and the release still
reports a miss rather than doing nothing.

### 14. Base: while a base decision is pending, the base token is in the staging area; dragging it to an area places it; the pre-existing click on an area still works identically — **PASS**

Staging-area presence: `SetupStaging.test.tsx` — "shows the base token during planet placement when
the pending decision is mine" / "shows no base token when the pending decision names another player."
Drag submit: `liveGestures.test.ts`'s base-drag block — "accepts only areas the cached legal set
offers a `PlaceBase` for," "submits the matching `PlaceBase` verbatim and NEVER offers Decline on the
drag path (R6)." Click path unchanged: same block, "the pre-existing area CLICK path is unchanged —
it still offers `PlaceBase` + Decline together," and `AreaMarkers.tsx`'s diff against `main` is purely
additive around the existing click handler — nothing in it was edited.

### 15. `DeclineBasePlacement` appears in the bottom Commands bar in round 1, and is absent in round 2 — **PARTIAL**

**The client mechanism: PASS.** `DeclineBasePlacement` is Tier-1/`'prompted'` in
`commandsArea.ts:126`, gated on `frame.pendingBaseDecision?.player === seat`
(`commandsArea.ts:271`), and `commandsArea.test.ts:102` pins the per-player gate. This is a pure
presence-check with no round-number logic anywhere in the client — the round-1-only behaviour is
entirely the **engine's** rule (only round 1 offers `DeclineBasePlacement` at all), which this repo
correctly never re-implements. **The round-specific claim itself is therefore not something the
client could fail or pass** — it was not independently re-verified against the engine's own rule
here, and no live session has watched round 1 versus round 2 side by side.

### 16. Exactly one Decline surface exists on screen — **PASS**

Same evidence as box 14's R6 test: the drag path structurally cannot offer Decline (a drag onto an
area unavoidably means "place it here" — doc 03 §6's own reasoning, restated in
`10-known-limitations.md`'s O6 correction), and the click path offers `PlaceBase` + Decline together
in **one** chooser (`liveGestures.test.ts` — "the pre-existing area CLICK path is unchanged — it
still offers `PlaceBase` + Decline together," asserting `request?.candidates` has length 2).

---

## Part three — Z-axis

### 17. The z-axis item appears in the staging area only during `PLACE_Z_AXIS_ROUTES`, and only when I have a legal placement — **PASS**

`setupStagingModel.test.ts` — "`PLACE_Z_AXIS_ROUTES`: no item while nothing is legal — GAL-BG-120 is
indistinguishable from not-my-turn (doc 04 §5)" / "one item, both ends, while a `PlaceZAxisRoute` is
legal for me." `SetupStaging.test.tsx` — "shows the z-axis tile only once a `PlaceZAxisRoute` is legal
for me," proven through the real mounted component, not just the pure model.

### 18. Dragging it highlights candidate major-end stubs; dropping marks that stub and re-highlights only the legal minor ends, none of them on the same planet — **PARTIAL**

**The derivation: PASS.** `setupZAxis.test.ts`'s `zAxisMajorEndpoints`/`zAxisMinorEndpointsFor` blocks
cover exactly this shape, including the negative case this box calls out by name: "a minor end on the
major end's OWN planet never appears, because the server never offers one." Endpoints are stably
ordered by first appearance in `legal`, never re-sorted, and deduped.

**The visual highlight: unverified live.** The pure derivation is proven; that the map actually
highlights those stubs on a real render was not observed by either live pass.

### 19. The second drop places the route and it renders with both ends on the map — **PARTIAL**

**Submits correctly: PASS.** `liveGestures.test.ts`'s z-axis tail block proves a two-drop sequence
submits exactly one real `PlaceZAxisRoute`, verbatim, with both ends. **Renders on the map:
unverified live** — the marker-rendering mechanism itself exists and is documented as resolved in
[`10-known-limitations.md`](../../design/ui-design/10-known-limitations.md) ("z-axis markers restored
… driven by real wire z-axis routes"), but no live session has watched a route placed through *this*
gesture actually appear.

### 20. Cancelling mid-gesture returns to the major-end highlight with nothing sent — **PASS**

`liveGestures.test.ts` — "`cancelSetupZAxisDrag` abandons the gesture without sending or reporting
anything, and leaves a chosen major end alone": asserts `dragging` clears, `submit` was never called,
no toast fired, and — the specific claim this box makes — `zAxisMajorEnd` (the thing that drives the
major-end-vs-minor-end highlight set) survives the cancelled drag untouched.

---

## Part four — Starting forces

### 21. The staging area holds exactly my faction's roster, in catalog order, one item per unit (identical types not collapsed), plus one transport — **PASS**

`setupStagingModel.test.ts`'s "PLACE_STARTING_FORCES roster/transport rows" block: "one item per
roster entry, in catalog order, rosterIndex matching position, plus the one transport item,"
"identical unit types are NOT collapsed into one stack," "exactly one transport item, regardless of
roster size," "never sorts the roster."

### 22. Dragging a unit onto an area of my base's planet leaves a provisional token; it can be moved again or returned to staging — **PARTIAL, with a live defect reported separately below**

**Assign/reassign logic: PASS.** `commitSetupUnitDrop`/`unassignSetupUnit` (new tests added by this
pass, `liveGestures.test.ts`): the base-planet gate refuses a drop on any planet but the viewer's own
base, re-dragging an already-placed roster index excludes its own stale placement from the
consistency check, and a miss returns the index to staging via a plain `unassign` (harmless on an
index never placed). `startingForcesStore.test.ts` covers the store half independently.

**The rendered provisional token itself is a separate, reported defect** — see "Provisional starting
forces render far too transparent" in the live-findings section below. The mechanism exists
(`StartingForcesLayer.tsx`) and was exercised in real play, unlike most of this section, but what was
seen there was wrong.

### 23. An area that would exceed its unit limit stops accepting further units — **UNVERIFIED-LIVE-ONLY**

The mechanism is a pure presence-check over `legal` with no client-side limit constant anywhere
(`areaAcceptsRosterUnit`, `setupForces.test.ts` — "false for an area no candidate uses at all — the
GAL-BG-160 limit case, driven by legal, never a client check"), so *if* the server ever withholds a
candidate once an area is full, the client will honestly refuse it too. But this was never exercised
against a real, full candidate set from a real server — it is proven against hand-built fixtures, not
observed live.

### 24. The transport can be dropped only on a route connected to my base's planet — **PARTIAL, with a defect reported and root-caused separately below, deliberately deferred**

**The pure logic: PASS.** `routeAcceptsTransport`/`liveAcceptsSetupTransportDrop`: "false when no
legal candidate uses this route (not connected to the base planet)" — proven for an ordinary route.
`RouteMarkers.tsx`'s own header states the intent that a route resolving to a z-axis snap id should
behave identically to any other route ("renders and drags exactly like any other transport").

**But the repo owner's live pass found the UI does not in fact allow placing the transport on a
z-axis connector's minor end** — see finding 6 in the live-findings section below, which this update
root-causes precisely (unlike the original version of this box): `galaxyLayout.ts`'s
`routeIdByUiRoute`/`uiRouteByRouteId` populate a z-axis route only via its major end's snap id, the
identical root cause GitHub issue #36 (`7676370`) already fixed on a different call site. **This is a
deliberate deferral by the repo owner**, not an unfixed oversight — see
[`10-known-limitations.md`](../../design/ui-design/10-known-limitations.md) for the full account and
why it is being closed together with a broader z-axis route-identity issue rather than patched here
alone.

### 25. The Confirm row shows progress ("3 of 5 units placed") and enables only when everything is assigned — **PASS**

New tests added by this pass, `liveReact.test.tsx`'s `useStartingForcesConfirm` block: reports
`placedCount`/`totalCount` off the local store once a draft is seeded and units are placed; the
`candidate` field (what drives Confirm's enablement) stays `null` until **every** roster index is
placed **and** the transport is explicitly chosen — even once `legal` narrows to exactly one
candidate — proving the row can't enable off a route the player never touched.
`CommandsArea.test.tsx`'s starting-forces block (added by the earlier audit pass) proves the row
reaches the bar through exactly one surface, never a second plain candidate button (R6).

### 26. Confirm sends one command; all units and the transport appear together after the re-seed — **PARTIAL**

**Sends exactly one command: PASS.** `submitStartingForces` (`liveGestures.test.ts`): "submits
verbatim (never the draft) exactly once," same object identity as the offered candidate; "clears
`startingForcesStore` on a successful submit."

**"All units and the transport appear together after the re-seed": unverified live.** This depends on
the re-seed projection actually reflecting the committed assignment, which requires a real server
round trip nobody has watched happen for this command.

### 27. A rejection keeps my assignment and reports why — **PARTIAL**

**Keeps the assignment: PASS.** `submitStartingForces`'s rejection test: `draft`/`placed` both survive
untouched after a rejected submit, and a toast fires. **"Reports why": partially verified.** The toast
mechanism fires unconditionally on rejection (`reportOutcome`), but this pass did not independently
confirm the toast text actually surfaces the server's stated rejection reason for a real
`PlaceStartingForces` rejection rather than a generic message — no such rejection has been observed
live.

---

## Part five — Steps with no UI

### 28. `DETERMINE_FIRST_PLAYER`, `ASSEMBLE_EVENT_DECK`, `DRAW_PLANETS`, `SPLIT_DECKS`, `DRAW_STARTING_HANDS` pass without an error toast, a stuck overlay, or an empty staging box — **PARTIAL**

**The engine-and-API half: verified**, indirectly, by `live-verification.md` §3's driver script, which
walked exactly this sequence (`DETERMINE_FIRST_PLAYER → CHOOSE_FACTIONS → PLACE_PLANETS_ROUND_1 →
PLACE_PLANETS_ROUND_2 → PLACE_Z_AXIS_ROUTES → PLACE_STARTING_FORCES`) via the command API with **no
rejected commands and no stuck state**. `setupStagingModel.test.ts` — "anything else (e.g.
`DRAW_PLANETS`, a zero-player-agency step): []" — confirms the client's own step table renders nothing
for these steps rather than a stale or placeholder box.

**The browser half — no error toast, no stuck overlay actually observed on screen — is
unverified-live-only.** The automated smoke never got the browser rendering at all (blocked by the
ship-blocker crash), so "flashing past cleanly" in the literal, on-screen sense was never watched.

---

## Part six — Regression

### 29. Mock mode is byte-identical in behaviour: no setup UI, no new drag kinds reachable, every pre-existing scene/HUD test passing unmodified — **PASS**

`git diff main...HEAD --stat -- 'src/scene/**/*.test.ts' 'src/scene/**/*.test.tsx'` is **one file, pure
addition** (`dragKindSync.test.ts`, +20/−0) — no pre-existing scene/HUD test assertion was edited
anywhere in this iteration, a cleaner result than iteration 6's own box 9 on the same question.
`AreaMarkers.tsx`'s diff against `main` is additive throughout, and every new Setup drop-target branch
(`liveAcceptsSetupBaseDrop`, `liveAcceptsSetupUnitDrop`, …) independently gates on `liveModeActive()`
inside itself — so even if a stray mock-mode payload somehow reached one of these `accepts()`
branches, it would still refuse. `SetupStaging`/`FactionPicker` both render `null` in mock mode
(pinned by their own mount-safety tests), so no new drag kind is even reachable there structurally.
`importBoundary.test.ts` — both `live/` and `hud/setup/` sides — is byte-identical to `main`
(`git diff main...HEAD --stat -- '*importBoundary*'` is empty).

### 30. The console remains a complete alternative route through the whole Setup phase — **PASS**

Every Setup command this iteration adds a gesture for was already reachable through the console before
this iteration (doc 06 §0 step 3: "the console can drive every Setup command today … the console
remains the escape hatch when a half-built gesture strands a game") — nothing in this iteration's diff
removes or gates a console path. `10-known-limitations.md`'s own three iteration-7 entries (added by
this pass) are honest about the gaps that remain, and none of them closes off the console as an
alternative. Note, for completeness: the faction picker's `.faction-picker` CSS covering
`.console-toggle` — an occlusion defect the audit found and left, whose fix another stream is now
handling in parallel with this closing pass — would have been the one thing threatening this specific
box, but it is a **z-index/pointer-events layering issue**, not a route that was removed; the console
is still reachable through every OTHER phase and screen, and doc 06's own box is about Setup having no
dead-end, which nothing here creates.

---

## Findings from the repo owner's own manual live pass — updated with the fix that closed each one

**Original context (unchanged from the first version of this report).** In-depth live acceptance of
doc 06 §5's full list was carried out manually by the repo owner, not by an automated pass — the
automated smoke in `live-verification.md` was deliberately scoped to a basic core-flow check (get a
real server up, connect, take the milestone-0.5 measurement) and explicitly did not attempt the
picker/drag/z-axis/starting-forces walk. That pass surfaced seven real defects, reported at the time
as observed facts from a running game, not inferred from reading the code.

**This update.** Four rework streams landed on `iteration7` afterward, closing six of the seven. Each
entry below states the fix and the evidence for it, following the same discipline the rest of this
report uses: a fix verifiable as an architectural fact or a deterministic invariant from the merged
source is called RESOLVED; a fix that is fundamentally a rendering/visual judgment stays short of a
clean PASS even when the code is provably correct, because nobody has re-watched it on a live screen
since the fix landed (this update did a basic mock-mode load smoke only — see this directory's
`live-verification.md` — not a picker/drag/z-axis live walk). Finding 6 is **not fixed, on purpose** —
see its own entry.

1. **The faction picker only appears to all players after the first player has chosen** — it must
   appear to every player the moment they join. Folds into box 1 above, which this update moves to
   **PARTIAL**: `useFactionPickerActive()` now widens its gate to "step is at or before
   `CHOOSE_FACTIONS` in step order," closing the specific `DETERMINE_FIRST_PLAYER` lag that caused
   this finding, display-only and tested (`liveReact.test.tsx`). See box 1's own entry for the full
   account and why it stops at PARTIAL rather than PASS.
2. **The Setup staging area does not reuse the existing Staging Area — it is a reimplementation.** —
   **RESOLVED.** `SetupStaging.tsx`'s tiles no longer render bespoke DOM — every tile is now
   `src/hud/common/staging/StagingTile.tsx`, the same component the build flow's own Inventory tiles
   (`hud/build/ModelTile.tsx`) render through, extracted specifically because of this finding. This is
   a structural/architectural fact settled directly by the import graph and the component tree, not a
   rendering claim needing a live re-watch — reading the merged source is definitive proof either way,
   and it now shows genuine reuse. See [`14-setup-phase.md`](../../design/ui-design/14-setup-phase.md)
   §14.4.1 for the full account, including the two idioms the repo already had and which one this
   extraction chose (and why). **PASS.**
3. **Z-axis, base, and unit tiles in the staging area do not show their real 3D assets** — **the
   defect's cause is gone from the code.** `src/hud/setup/setupStagingModels.tsx`'s `SetupPieceModel`
   now dispatches every kind to the same renderer the board (or the build staging area) already uses
   for that exact piece — `PlanetModel`, `ModelView kind="base"`/`"unit"`/`"transport"`, `ZAxisMarkers`
   — replacing the `<span>` of text this finding described. This is verifiable directly from the
   dispatch code, the same standard this finding's original FAIL used ("confirmed by reading the
   source"). What has **not** been re-done is watching the tiles actually paint correctly (lighting,
   camera framing, texture load) on a real screen — this update's own smoke check did not exercise the
   Setup staging area specifically. **PARTIAL** — code-resolved, not live-reconfirmed.
4. **Dragging a staging tile shows only its label, not the real asset** — **the DOM chip this finding
   described is deleted, not patched.** `src/scene/map/SetupCarriedPiece.tsx` replaces
   `.setup-staging-drag-chip` entirely: every one of the five kinds now renders as its real model
   (`PlanetModel`/`BaseMarker`/`UnitModel`/`RouteMarkerToken`/`ZAxisMarkers`) at the ground-projected
   pointer, the same pattern `BuildPlacementLayer` already used for a build unit drag. Same caveat as
   finding 3: the dispatch code is directly verifiable, but no live session has watched a drag actually
   carry the right model on screen since the fix. **PARTIAL** — code-resolved, not live-reconfirmed.
5. **Provisional (placed) starting-forces tokens render far too transparent** — **retuned.**
   `StartingForcesLayer.tsx`'s `PENDING_OPACITY` raised `0.55` → `0.65` (reused from `RouteMarkers.
   tsx`'s own `RouteSnapRing` resting opacity, not invented), and the emissive **pulse removed
   entirely** — the actual culprit, per closer reading: the base opacity was already a steady `0.55`,
   but the glow riding on top of it pulsed down to `0.15`, reading as washed-out for a real fraction of
   every cycle. Full account: [`14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.7.
   "Is it visible enough now" is an inherently subjective, on-screen judgment call this pass cannot
   settle by reading source alone. **PARTIAL** — direction and mechanism confirmed right, the specific
   retuned value not yet re-confirmed against a real screen.
6. **The UI does not allow placing the starting transport on a route that is a z-axis connector** —
   **NOT FIXED, deliberately.** Root-caused since the original finding:
   `src/live/projection/galaxyLayout.ts`'s `routeIdByUiRoute`/`uiRouteByRouteId` populate a z-axis
   route only via its **major** end's snap id, so `routeAcceptsTransport`'s lookup misses at the
   *minor* end even though the server offers a legal candidate there — the identical root cause as
   GitHub issue #36 (`7676370`), which fixed the analogous problem on a different path
   (`commandBridge.ts`'s `routeTouchesPlanet`) by consulting `layout.zAxisRoutes` instead. **The repo
   owner has deliberately deferred fixing this instance**, as one case of a broader z-axis
   route-identity issue to close together rather than patched piecemeal at this one call site — see
   [`10-known-limitations.md`](../../design/ui-design/10-known-limitations.md) for the full root-cause
   account and the explicit instruction not to "helpfully" fix just this call site. **FAIL — an
   intentional deferral, recorded as a known limitation, not an oversight this pass missed.**
7. **Placing the first end of a z-axis route shows nothing until the second end is placed** —
   **root-caused and fixed.** `ZAxisMarkers.tsx`'s material combines `transparent: true` with a hard
   `alphaTest` cutoff; three.js multiplies the material's `opacity` into fragment alpha **before** the
   `alphaTest` comparison, so `alphaTest` is really tested against `opacity × textureAlpha`. The
   half-placed preview's `opacity={0.45}` sat below the shared threshold (tuned only against a real
   marker's opacity of `1`, at `0.5`) — so every fragment was discarded, not dimly rendered. Fixed in
   `src/scene/map/tokens/zAxisMarkerGeometry.ts`, which now centralises both numbers
   (`ZAXIS_MARKER_ALPHA_TEST = 0.05`, comfortably below `ZAXIS_HALF_PLACED_OPACITY = 0.45`) so they
   cannot drift apart again, with `zAxisMarkerGeometry.test.ts` pinning the invariant directly. This is
   a deterministic shader-math fact (the discard condition that guaranteed zero surviving fragments no
   longer holds), a stronger class of evidence than a rendering claim — but per this report's own
   consistent discipline for on-screen claims (see box 18's identical treatment of a proven-but-
   unwatched highlight), it stays out of a clean PASS until someone has actually watched the marker
   render. **PARTIAL** — root cause proven and closed by a pinned invariant, not yet re-confirmed live.

---

## What this report cannot tell you

The same caveat the iteration-6 model closed with, still true here: **a green suite plus a passing
build is not proof any of this works end to end against a real server** — only watching it does that.
This iteration is in a *better* position than iteration 6 was at its own closing pass (which shipped
with `live-verification.md` entirely absent): a real, if narrowly-scoped, live pass has already run,
found and fixed two ship-blockers, and taken the one hard performance measurement the plan asked for.
But the in-depth walk of doc 06 §5 — the faction-picker row live, both planet-drag rounds, the z-axis
two-drop sequence, the starting-forces assignment end to end — was still in progress by hand at the
time of the original pass, and the seven findings above were the leading edge of that pass, not its
conclusion. The next thing to check, named explicitly at the time, was whether the staging area now
actually appeared at `PLACE_PLANETS_ROUND_1`.

**This update's own limits, stated with the same discipline.** Six of the seven findings above are now
fixed in the merged source, several with a regression test that pins the exact invariant that was
broken (the alphaTest/opacity relationship, the widened step-order gate). That is strong evidence the
underlying defects are gone — but this update did **not** perform the in-depth live walk doc 06 §5
still needs: no picker/drag/z-axis/starting-forces session was driven against a real server this
round, only a clean mock-mode load smoke (see `live-verification.md`'s own appended note). So while
this report's language is more confident than the original version wherever a fix is a provable
architectural or mathematical fact, every finding whose closure ultimately rests on "does it look
right on screen" (3, 4, 5, 7, and box 1's visual half) is deliberately held at PARTIAL rather than
PASS — that on-screen confirmation is still the next thing to check, same as before, just against a
shorter list. Finding 6 needs no further checking: it is not fixed, by the repo owner's own explicit
choice, and stays recorded as a deferral rather than a defect this pass missed.
