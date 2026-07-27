# Iteration 6 — acceptance report

**Auditor:** independent acceptance pass, run on `feat/i6-audit-acceptance` (branched off the
fully-integrated `feat/iteration6`), against
[`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md) §5.

**Method.** Every box was checked by reading the merged code, not by reading the milestone reports.
Where the checklist named a technique — grep the diff for `capacity`/`limit`/`turn`/`owner ===`;
diff the pre-existing tests against `main` rather than trusting a green suite — that technique was
used. Nothing here is inferred from a commit message or a doc claim; where a fact is only asserted
in a comment and not implemented or tested, the row says so.

**Work under review:** `git diff main...HEAD` — 66 commits, 179 files, +22 672 / −740.

**Measured, this pass, in this worktree:**

| | |
|---|---|
| `npm test` | **144 files / 2897 tests, all passing**, exit 0 |
| `npm run build` | exit 0 |
| `npm run lint` | silent (oxlint, no output) |

**Verdict tally — 41 boxes**

| | |
|---|---|
| **PASS** | 30 |
| **PARTIAL** | 7 |
| **FAIL** | 2 |
| **UNVERIFIABLE-WITHOUT-A-RUNNING-GAME** | 2 |

`PARTIAL` is used where a box bundles several claims and they do not all hold. Every one is spelled
out; none is a rounded-up pass.

---

## Part one

### 1. `npm run build` exit 0; `npm run lint` silent; `npm test` all pass, count recorded — **PARTIAL**

Build, lint and tests are green as measured above. **The count is not recorded.**
`docs/design/summarization.md`'s own `npm test` note (line 253) still reads *"120 files, 2241
tests"*; line 139 still reads *"2130 tests / 117 files"*. The real end-of-iteration number — 144
files / 2897 tests — appears **nowhere** in `docs/`.

This is verbatim the failure doc 05 §2 warned about: *"Re-measure at the end and write the real
numbers into `summarization.md` — several prior iterations shipped with a stale count there, and the
file's own `npm test` note now carries a long correction trail because of it."*

### 2. Dragging one unit out of a stack of N submits one `MoveUnit` with no chooser — **PASS**

`matchUnitDrop` (`src/live/commandBridge.ts:151-160`) narrows `memberKeys` to
`members[gesture.memberIndex]` when set; `submitUnitDrop` (`src/live/liveGestures.ts:388`) sends a
single candidate straight to `submitAndReport` and opens the chooser only at `>1`.
Test: `src/live/commandBridge.test.ts:117` — *"with a valid memberIndex, selects exactly the ONE
dragged unit's MoveUnit — no chooser"*.

Minor: the fixture stack is **2** units, not the 3 the checklist's wording implies. The property is
identical and the test is sound; noted only so nobody re-reads it later expecting a 3-row case.

### 3. The other N−1 units stay rendered on the board mid-drag — **PASS**

`src/scene/map/tokens/UnitGroupTokens.tsx:141-145` — the hide predicate is
`drag.memberIndex === undefined || drag.memberIndex === inst.indexInGroup`, so in live mode only the
dragged instance is withheld. Line 159 sets `memberIndex` only when `live`, so mock still hides the
whole group, byte-identical to before. Code-read; there is no rendering test for this (the repo has
no scene-render harness).

### 4. Legal destinations highlight on pick-up and stop highlighting once the unit has moved — **PASS**

A presence-check over `legal`, never a computation: `useUnitDropHighlight`
(`src/live/liveReact.ts:146`) → `liveAcceptsUnitDrop` → `unitDropCandidates(...).length > 0`
(`liveGestures.ts:352`), consumed at `src/scene/map/AreaMarkers.tsx:60`. `movedThisOrder` is never
read client-side — `liveReact.ts:139-142` records, correctly, that the field is not readable at all.

Pinned by `src/live/liveGestures.test.ts:388` — *"once `legal` stops offering a `MoveUnit` for the
dragged member, EVERY area stops highlighting for it."* What the tests cannot reach is the hook's
own re-subscription (`useLiveLegalSeq()`) actually re-rendering mid-session; the derivation is
proven, the reactivity is not.

### 5. An illegal drop toasts, and the message asserts no cause the server didn't give — **PASS**

`reportUnitDropMiss` (`src/live/liveGestures.ts:430-433`) emits exactly:

```
no legal move for this unit into <planet> area <N>
```

Live-mode gated on line 431, so mock is untouched. `liveGestures.test.ts:132` asserts the
destination is named and that the string does `not.toMatch(/turn|order|full|capacity/)` — i.e. the
absence of a cause is tested, not just intended.

Nit: it says *"move"* even when the drop could have meant a retreat or a recall.

### 6. Dropping a unit back on its own starting area does nothing — no toast, no command — **PASS**

`resolveUnitDropMiss` (`src/scene/controls/useDragToken.ts`) returns `null` when the accepts-blind
nearest target equals the drag's own `(planetId, areaIndex)` origin, and the caller only toasts
`if (miss)`. Extracted as a pure, store-free function specifically so this regression could be
pinned without a hook harness — and it is.

Worth naming because it is the trap the plan called out: `nearestValidTarget`'s built-in origin-skip
**cannot** fire for a unit drag (a bare planet id never equals a compound `planet#areaN` target id),
so the explicit re-check is load-bearing, not belt-and-braces.

### 7. A retreat drag opens `RetreatEditor` through the confirm mailbox — no new editor exists — **FAIL, by the plan's own later decision**

**What is actually true:** a new editor exists. `src/live/hud/RetreatPicker.tsx` (+
`src/live/hud/retreatPickerStore.ts`), mounted at `LiveHud.tsx:38`. `submitAndReport`
(`src/live/liveGestures.ts:158-171`) intercepts `@type === 'Retreat'` *before* the
`commandTypeNeedsConfirm` / `openConfirmFor` branch specifically so it never reaches the console's
`RetreatEditor`.

This box contradicts the same plan's README §5 decision 5 — *"No console redirects anywhere. This
retroactively affects Retreat, whose cheapest path was `openConfirmFor` → the console's
`RetreatEditor`"* — which explicitly required building `live/hud/RetreatPicker` instead. **The
implementation followed decision 5; the §5 checklist was never updated to match.** The code is
right and the checkbox is stale, but the box as written does not pass and recording it as a pass
would be false.

Checked, because "no new editor" was also a *quality* guard and not only a routing one: the picker
is not a second rules implementation. It drives core's pure `retreatUnitChoices` and
`withRetreatUnits` — the same functions the console's `RetreatEditor` drives.
`retreatPickerStore.test.ts:53` pins its output byte-equal to `withRetreatUnits`, and `:59` pins
`order` / `route` / `destAreaIndex` carried through verbatim.

### 8. The retreat chooser never shows more than one row per (route, destination area) — **PASS**

Collapse at `src/live/commandBridge.ts:258-263`, keyed `` `${c.route ?? 'same'}|${c.destAreaIndex}` ``.
The test builds C(5,2) × 3 = **30 hand-built candidates** over 3 destinations and asserts
`toHaveLength(3)` with routes `[null, 10, 11]` — **plus `expect(typeof routes[1]).toBe('number')`**.
That last assertion is the one doc 05 §6 specifically asked for (*"assert it with a real numeric
route, not a string stand-in"*), and it is there.

### 9. Mock mode: every pre-existing scene/DnD test passes unmodified — **PARTIAL**

Two `src/scene/**` test files were touched. Diffed against `main`, per the checklist's instruction:

- `src/scene/dnd/hitTest.test.ts` — **pure addition.** The only edited line is the `import`
  gaining `nearestTarget`; all four pre-existing cases are byte-identical and a new
  `describe('nearestTarget')` block is appended. Fine.
- `src/scene/map/tokens/unitInstances.test.ts` — **an existing assertion was edited.** The
  pre-existing exact-shape check `expect(inst).toEqual({ groupId, ownerId, unitDefId })` gained
  `indexInGroup: inst.indexInGroup`. That is a pre-existing test edited to accommodate a change,
  which doc 05 §2 forbids outright.

  Two things soften it, one does not. Softening: an exact-match `toEqual` **must** change when a
  field is added, and a new case immediately below independently pins the field's real semantics
  (`indexInGroup` restarts at 0 per group). Not softening: the edited assertion is now **vacuous
  for that field** — `indexInGroup: inst.indexInGroup` compares a value to itself and can never
  fail.

The substantive guarantee behind this box **does** hold: `memberIndex` is set only when `live`
(`UnitGroupTokens.tsx:159`), so mock keeps its whole-group hide/move path unchanged. No scene/DnD
test was weakened to make a live behaviour pass.

### 10. `importBoundary.test.ts` (both `live/` and `console/`) pass unmodified — **PASS**

`git diff main...HEAD -- '*importBoundary*'` is **empty**. Both files are byte-identical to `main`
and both pass in the full run. Verified against `main` rather than inferred from a green suite.

In passing: `useDragToken.ts` now imports `../../live/liveGestures`, i.e. `scene → live`. That is
allowed — the rule is directional (`live/**` must never import `scene/**` or `hud/**`) — and the
unmodified test still enforces it.

### 11. No boolean expression anywhere restates a rule from `rulesEngine/` — **PARTIAL**

**The row I spent the most time on. Full working in
[§ The client-side-rulebook grep](#the-client-side-rulebook-grep-in-full) below.** Summary: the diff
is clean apart from **one** genuine restatement, in `src/hud/build/buildAvailability.ts`, plus its
supporting projection read in `projectView.ts` — and the plan itself designed and mandated both.

### 12. All four doc 04 §4 deferrals recorded in `10-known-limitations.md` — **PASS**

All four present, each with its reason and file pointers:

| Deferral | Recorded |
|---|---|
| `WithdrawCloakedUnit` (§4.1) | yes — skirmish structure is console-only; would need battle UI first |
| `UseRetreatEventCard` (§4.2) | yes — tied to the open "Card → map drag" limitation |
| `PlaceStartingForces` (§4.3) | yes — a different interaction model (bulk `areaList`), not a difficulty |
| `PlayEventCard`/`RelocateUnitsChoice` (§4.4) | yes — needs a second entry point into `ResolutionEditor` |

### 13. The retreat-overflow upstream ask recorded, with the reason a client-side count was rejected — **PASS**

A dedicated row in `docs/design/ui-design/10-known-limitations.md`, **carrying the reason** — the
part most likely to have been dropped:

> *"A client-side overflow COUNT was considered and deliberately rejected … deciding what counts
> against a destination's limit is not reading a static number — `MOB-BG-090`'s `+2` enemy-area
> allowance is order-scoped and derived from board state (doc 01 §4.4), so any client computation
> would be a re-implementation of the rulebook, and a wrong one would be worse than silence — a
> confident wrong number attached to an irreversible action."*

The ask itself (a server-provided "this many will be destroyed" field, handled as `discardTopId`
was) is stated, and the shipped honest-absence copy lives in `src/live/hud/RetreatPicker.tsx`.

---

## Part two

### 14. Build order opens the modals by itself; `×` does not spring back — **PARTIAL**

**Auto-open: PASS.** `BuildOverlay.tsx:183` calls `buildOverlayLifecycleAction(prev, page, changed)`
→ `openOverlay()`; the resource modal rides along via the effect at `BuildOverlay.tsx:152`.

**No spring-back: proven for the overlay, unproven for the resource modal.** The latch is not a
dismissed/seen flag but the transition-only rule at `src/live/buildStepFlow.ts:288`
(`if (!changed) return 'none'`) plus `prevPageRef` seeding, pinned by `buildStepFlow.test.ts:310`
(`'UNITS','UNITS',false → 'none'`) and `:352` (mount-onto-an-already-open step).

The gap: **no test asserts that closing the *resource* modal with its `×` while the order is still
open doesn't reopen it.** That relies on the effect being keyed on `[open]` alone — true on reading,
but unasserted. `uiStore.resourceModalOpenedByBuild` exists but is ownership bookkeeping, not a
dismissal latch. Doc 06 §1.2 calls this *"the regression an auto-open most invites"*, and it is the
half of this box with no test behind it.

### 15. Neither modal overlaps the bottom bar at 16:9 or on a short window — **UNVERIFIABLE-WITHOUT-A-RUNNING-GAME**

The construction is right and the reasoning is sound: `--hud-safe-bottom: calc(var(--bottom-h) +
8px)` and `--modal-h: calc(100vh - var(--modal-inset) - var(--hud-safe-bottom))`
(`src/index.css:25,76`), with both placements setting `bottom: 'var(--hud-safe-bottom)'` and
`height: 'auto'` (`buildLayout.ts:115,177`) — the `height: 'auto'` being required because
`.hud-modal` hard-codes `height: var(--modal-h)` in CSS.

But `buildLayout.test.ts:19-33` asserts only the **constant strings**. Nothing resolves the CSS
variables or measures a rendered rect, so *"the hand, draw/discard piles, faction logo and compact
resource summary are all fully visible and clickable"* is not proven by any test — only by
construction. This box was always going to need eyes on a screen, and it did not get them.

(The `mapDropBandPx` tests at `buildLayout.test.ts:109` *do* compute real pixels — but for the map
band, not for bar clearance.)

### 16. D2 only: the Staging modal's height is unchanged and the drag band is no smaller — **PASS**

Checked at D2's own commit as the box requires, not at `HEAD`. At `539d49a`
(*"fix(hud/build): stop the build and resource modals overlapping the bottom bar"*),
`PARKING_PLACEMENT` is **byte-identical to `main`**:

```
top: '2.5vh', left: '30vw', right: 'auto', width: '38vw', height: '42vh'
```

That commit touches only `RESOURCE_BUILD_PLACEMENT` and `BUILDING_PLACEMENT`, changes no
Staging/Parking CSS, and carries its own negative test — *"`PARKING_PLACEMENT` is untouched: no
bottom field, its original fixed 42vh height"*. Shortening only the two side panels can only widen
the centre-bottom band.

At `HEAD` the height is `30vh` (`buildLayout.ts:146`) — Stream J's deliberate change, re-pinned by a
before/after band comparison at `buildLayout.test.ts:62`. That is exactly the split this box was
written to force, and it holds.

### 17. The Commands area is absent when it has nothing to show — **PASS**

`commandsAreaVisibility` (`src/live/commandsArea.ts:360`) →
`visible: prompted.length > 0 || common.length > 0`; `src/live/hud/CommandsArea.tsx` does
`if (!visible) return null` — literally nothing rendered, not an empty bar. Both halves tested:
`commandsArea.test.ts:399` (pure) and the DOM-level `CommandsArea.test.tsx:95`
(`expect(container.querySelector('.live-commands')).toBeNull()`).

This is the one doc 05 §4 step 12 flagged as *"the most likely way this ships wrong"*, and it is
the better-tested end of part two.

### 18. A prompted command appears without clicking "Commands" — **PASS**

`CommandsArea.tsx` renders `prompted.map(...)` unconditionally; only `common` sits behind
`expanded`. `PassMobilizeStep` is Tier-1 (`commandsArea.ts:105`), owner-gated
(`commandsArea.test.ts:162`) and kept by `commandsAreaEntries` (`:282`). The DOM proof is indirect —
`CommandsArea.test.tsx:125` renders a Tier-1 row with no toggle click, but for
`UseSpecializedStrategy`; no DOM test names `PassMobilizeStep`.

### 19. The "Commands ▲" toggle is itself absent while Tier 2 is empty — **PASS**

`CommandsArea.tsx` wraps the button in `{tier2Available && ...}`, plus an effect collapsing
`expanded` when `tier2Available` goes false. Tested at `commandsArea.test.ts:406` — *"prompted
non-empty, common empty ⇒ visible, but the toggle is absent"*. Pure-function level only; there is
**no** DOM assertion anywhere on `.live-commands__toggle`.

### 20. No destroy buttons exist in the Commands area — **PASS**

`COMMANDS_AREA_TIERS` (`src/live/commandsArea.ts:98-130`) contains no `Destroy*` type; all three
are in `EXCLUDED_COMMAND_TYPES` (`:201-203`) under *"Moved to entity clicks (review decision 1,
doc 08) — no destroy buttons anywhere in this bar."*

Belt-and-braces, and tested as such: `commandsAreaEntries` drops any type absent from
`COMMANDS_AREA_TIERS` **regardless of `promptedTypes`**, and `commandsArea.test.ts:340` proves it by
feeding 30 legal `DestroyUnit`s with a maximal `promptedTypes` and asserting
`{prompted: [], common: []}`. A drift alarm (`:24`) asserts every `ALL_COMMAND_TYPES` entry lives in
exactly one of the two tables, so a new engine command fails a test rather than silently appearing.

### 21. Clicking a unit / base / transport opens the same chooser popover, with a Destroy row; one with no legal action does nothing and shows nothing — **PASS**

`openDestroyChooser` (`src/live/liveGestures.ts:502`) returns early on zero candidates, and
otherwise calls the shared `openChooser` (`useChooserStore` / `CommandChooser` — the same popover
planets and order stacks already use) with `candidates: []` and destroy `extraRows`. No second
popover, no targeting mode.

Wiring: unit → `handleUnitEntityClick` from `useDragToken.ts:193` (the pointer-up click fork);
transport → `RouteMarkers.tsx:163`; base → **`Planet.tsx:175`** (not `BaseMarker.tsx`, which only
gained the `'base'` LiftBase drag).

The silent path is tested, not assumed: `liveGestures.test.ts:191` (no legal destroy → the chooser
request stays `null`), `:200` (missing `memberIndex`), plus the false-returning base/transport cases.

### 22. Nothing offers a destroy during a battle — **PASS (client half); the server half is not provable from this repo)**

There is a real negative test, not merely a comment: `src/live/commandBridge.test.ts:706` — *"offers
nothing for a unit mid-battle — `legal` simply omits its `DestroyUnit` (`CannotDestroyDuringBattle`)"*
— which feeds a `legal` set containing a `MoveUnit` **for the same unit** and asserts
`matchDestroyUnit` returns zero. That is the right shape: it proves the matcher invents nothing from
the mere existence of a unit on the board. `liveGestures.test.ts:195` covers the same case at click
level.

What it does not prove is that the **engine** actually withholds the command during a battle; that
is asserted only in prose (`commandBridge.ts:470`, doc 08 §6). Since the client restates no rule,
that is the only thing the client *could* prove, so I record this as a pass — but the live-run step
13 that would have closed it (*"reach a battle and re-check yours: no Destroy row — the negative
case is the one worth capturing"*) never ran.

### 23. The three-way pointer-up split is right; clicking a unit must never toast — **PASS**

`src/scene/controls/useDragToken.ts`'s `'unitGroup'` else-branch. A release that *lands* on a valid
target commits before either fork is reached; the click fork is then evaluated **first** and
unconditionally (`classifyUnitDragRelease(...) === 'click'` → `handleUnitEntityClick`, no
fall-through), so a click can never reach `reportUnitDropMiss`. The three cases are genuinely
exclusive.

`classifyUnitDragRelease` is pure screen-pixel arithmetic with no store reads — extracted precisely
so the highest-risk assertion in this stream is pinned directly — and it degrades a missing
`pressScreen` to `'miss'`, never to a spurious click. This is the file doc 05 §1.1 called *"the only
genuine two-writer file"*, and the merge of A2 and F in it is clean.

### 24. Picking Destroy opens the confirm modal; Deny sends nothing; Confirm sends exactly once — **PASS**

`destroyRow.onPick` (`src/live/liveGestures.ts:481-494`) is
`if (!(await requestConfirm({...}))) return` followed by a single `await submitAndReport(cmd)`.

`confirmStore` guarantees both halves structurally: `confirm`/`deny`/`clear` each clear `pending`
**inside the same `set`** before resolving, so a second click before React re-renders finds
`pending === null` and no-ops; `requestConfirm` resolves a promise rather than storing a callback,
and a second overlapping request resolves `false` immediately without touching the pending one.

Tested end to end in `liveGestures.test.ts` — *"Deny: sends nothing"* (`submit` not called),
*"Confirm: submits the destroy command exactly once"* (`toHaveBeenCalledTimes(1)` with the exact
command), and a third case pinning that merely picking the row submits nothing before the modal is
answered. `confirmStore.test.ts` + `ConfirmModal.test.tsx` (54 tests, run separately for this audit)
all pass.

### 25. No `ownerId ===` / `localPlayerId` ownership comparison anywhere in the destroy diff — **PASS**

Verified by reading every file in the destroy diff, not by grep alone.

The three matchers (`matchDestroyUnit` / `matchDestroyBase` / `matchDestroyTransport`,
`src/live/commandBridge.ts:477-494`) each filter `legal` on `idKey(c.<field>) === key` — **entity
identity, never ownership**. The three handlers (`handleUnitEntityClick`, `handleBaseClick`,
`handleTransportClick`, `liveGestures.ts:518-551`) read only `legal` and the `ProjectionIndex`.
Neither `localPlayerId` nor `ownerId` appears in any of them, nor in `state/confirmStore.ts`,
`hud/common/ConfirmModal.tsx`, or `scene/dnd/clickVsDrag.ts`.

**The specific trap named in the brief is clear: U0 gave `UnitId` a real `owner` field, and the
destroy path does not touch it.** `idKey` serialises the whole composite id, so `owner` participates
as part of *which unit this is*, never as *whose unit this is*. The "your unit offers a row, theirs
offers nothing" behaviour is entirely emergent from `legal`, which is the design.

### 26. No gesture opens the console panel — **PASS**

Traced every path into `openConfirmFor` (`src/live/confirmHandoff.ts` — the only writer of
`consoleStore.pendingConfirm`, which is the only thing that flips `ConsolePanel`'s tab):

- **Retreat** — intercepted in `submitAndReport` **before** the `commandTypeNeedsConfirm` branch
  (`liveGestures.ts:158-171`) and routed to `useRetreatPickerStore.open()`. Deliberately placed in
  `submitAndReport` rather than `submitUnitDrop` so a Retreat picked out of a Move-vs-Retreat
  chooser takes the same hop — one interception point, not two.
- **Strategy refinement** — `submitStrategyChoice` bypasses `submitAndReport` entirely
  (`liveGestures.ts:191-205`). `UseIndustrialStrategy` and `DeclineStrategyChoice` moved out of the
  bar onto the overlay's Strategy page; `UseSpecializedStrategy` submits verbatim from the in-bar
  card-set menu.
- **Destroy** — no `Destroy*` type has an `editable` aspect, so `commandTypeNeedsConfirm` is `false`
  and `submitAndReport` direct-submits after *our own* `ConfirmModal`.

The one command still routed to a console editor is `DiscardCombatCards` — but it sits in
`EXCLUDED_COMMAND_TYPES`, so no gesture surfaces it; reaching it requires the chooser's explicit,
pre-existing *"open in console"* row, a deliberate escape hatch rather than a gesture.

The box's own caveat — *"Any remaining console dependency is recorded as a known limitation, not
left implicit"* — is satisfied. `10-known-limitations.md` carries a three-item Stream I-b section
naming the two that remain, in the plainest terms: *"A player who wants the card in hand still uses
the console's `ResolutionEditor` — the one thing about this flow that genuinely still routes through
the panel"*, and *"A player who wants the discount on an affordable purchase uses the console's
`ResolutionEditor`."*

---

## Part three

### 27. The Build pages render and behave byte-identically after the page-cursor widening — **PASS for M12, with a change at branch tip that the box's wording does not survive**

**For M12 — the scope the box names ("the whole regression surface of M12") — this passes cleanly.**

- `git diff main...HEAD -- src/live/buildStepFlow.test.ts` is 272 insertions / **2** deletions, and
  both deletions are `import` lines. **Zero pre-existing `it(...)` cases edited or deleted** — the
  standard doc 05 §1 set for M12 (*"its own reviewable commit with the existing
  `buildStepFlow.test.ts` cases untouched"*).
- `buildStepFlow.ts:197` — `export const buildPageForStep = overlayPageForFrame` is a real alias, not
  a reimplementation, and `overlayPageForFrame` keeps the BuildFrame path verbatim. `legal` defaults
  to `[]` and is read only in the `RegroupingFrame` branch.
- The widening commit `28a2298`, read line by line excluding comments, is a pure
  `useBuildPage → useOverlayPage` rename plus an additive branch.

**At branch tip the Build pages are not byte-identical** — but from Streams J1–J6, not from the
widening: `BuildOverlay.tsx` now passes **unfiltered** `catalogTracks` to `BuildingModal` (the
deliberate doc 12 §1.1 roster reversal), the staging modal's `ariaLabel` changed
`'Build — parking space'` → `'Build — staging'`, the placement constants were renamed
`BUILDING_`/`PARKING_` → `INVENTORY_`/`STAGING_PLACEMENT`, and `BuildingModal.tsx:939-996` now
routes on a local `inventoryContentPage` in which `UPGRADES` renders Buildings + Modules + Base
together, so the engine's `BASE` step no longer has a page of its own.

All of that is designed and documented in doc 12 §2–§4. But it means the box cannot be ticked
against `HEAD` as literally worded, and — because the live run never happened — **nobody has looked
at the reworked Build pages in a browser.** Live-verification step 17 existed for exactly this
(*"run the whole existing flow … indistinguishable from before M12. Do this before touching
research — it is the regression check"*).

### 28. Research overlay opens at `TECHNOLOGY`; not at `COMBAT_CARDS` or `SPECIAL_CAPABILITY` — **PASS**

`buildStepFlow.ts:174-176` (`return top.step === 'TECHNOLOGY' ? 'TECHNOLOGY' : null`) plus
`buildOverlayLifecycleAction`'s `if (prevPage === null) return 'open'` (`:286`), wired at
`BuildOverlay.tsx:170-184`. Tested at `buildStepFlow.test.ts:396/400/404` and, at component level,
`BuildingModal.technology.test.tsx:262`.

Gap worth recording: `buildOverlayLifecycleAction` is never exercised with `'TECHNOLOGY'` (only
`UNITS`/`UPGRADES`/`BASE`), and there is **no `BuildOverlay.test.tsx` at all** — the auto-*open*
wiring is covered only through the two pure functions, never end to end.

### 29. The overlay does not open on another player's Research order (the `order.owner` guard) — **PASS**

`overlayPageForFrame` (`src/live/buildStepFlow.ts:174-176`) applies `top.order.owner === view.player`
to **both** `BuildFrame` and `ResearchFrame`. The guard is not new — it shipped for `BuildFrame` in
Iteration 5 (`main`'s own lines 78 and 100); M12 extended it to the new frame, which is exactly what
this box asks. Tested at `buildStepFlow.test.ts:408` and `BuildingModal.technology.test.tsx:271`.

`RegroupingFrame`, which carries no `order` at all, uses roster membership plus a presence-check
over `legal` instead — see box 39.

### 30. Technology tiles come from `legal` only; no code filters the catalog to achieve it — **PASS**

`purchasableTechnologiesFromLegal` (`src/live/commandBridge.ts:703`) scans `legal` for
`@type === 'PurchaseTechnology'`; `technologyOffersFromLegal` (`src/live/technologyCost.ts:137`)
maps over it; `useTechnologiesOnOffer` (`liveReact.ts:282`); `TechnologyPage`
(`BuildingModal.tsx:699`) renders `offers.map(...)`. **No catalog roster and no `.filter(...)`
anywhere on that path.** `Catalog.technologyCardIds` is consulted only in `TechnologyTile.tsx:100`,
for the card *face*.

Tested at `BuildingModal.technology.test.tsx:181` — *"renders NO tile for a technology the catalog
knows but `legal` does not offer"*, which is the exact shape this box wants.

Not a defect, but worth distinguishing: Inventory **page 3** (`TechnologyInventoryPage`,
`technologyInventory.ts`) *does* build from a catalog roster. That is a browse-only page, not the
purchase surface, and doc 12 §1.1 mandates the reversal for it.

### 31. A staged, paid technology submits one real `PurchaseTechnology`; an underpaid one toasts honestly and returns to the cart — **PASS**

`submitPurchaseTechnologyPlacement` (`src/live/liveGestures.ts:1099`): insufficient → `reportOutcome`
**before any network call**; success → `withPayment(chosen, composition.wire)` + `submitDirect`, one
command. Cart rollback at `placementDrag.ts:506-527` (`removeItem` → submit → `restoreItem(item)` on
non-ok).

All three claims tested: `liveGestures.test.ts:2364` (exact submit, `payment` the only substituted
field), `:2388` (under-staged → toast, `submit` never called), and `placementDrag.test.ts:1163` —
*"UNDER-staged → toast, item RESTORED to the cart verbatim, and no round trip"*. That last one is the
"not a server round-trip" half of the box, and it is genuinely asserted.

### 32. The Next-step button submits `PassResearchStep` on the Technology page, `PassBuildStep` on the Build pages — **PASS**

`BuildingModal.tsx:1064-1067` —
`onClick={() => (technologyPage ? submitPassResearchStep() : submitPassBuildStep())}`, with
`disabled={technologyPage ? !canPassResearch : !canPassBuild}` and distinct labels. Tested at
`BuildingModal.technology.test.tsx:292/310/328/335`, including the good negative — *"a legal
`PassBuildStep` does NOT enable the Technology page's button."*

### 33. A purchased play-area technology appears after the re-seed, with no client-side reading of `TechnologyOutcome` — **PARTIAL**

**The scoped claim holds.** `projectView.ts:745` maps `playAreaTechnologies` straight through — no
filter, no dedup — and `TechnologiesInPlay.tsx:25-31` reads only that field. Nothing about play-area
*membership* is decided client-side. Tested at `projectView.test.ts:443`.

**The blanket phrase does not.** `TechnologyOutcome` **is** read client-side, at
`src/live/projection/projectView.ts:687-691`:

```ts
outcome?.kind === 'PermanentPlayAreaEffect' && outcome.unlock
```

That read derives `technologyUnlockedUnits` — the Guardian/Archon build unlock — which is a
different question from play-area rendering, and one doc 12 §3.3 explicitly required. It is
mentioned here rather than buried because it is the *supporting* half of the one real rulebook
finding in box 11: this is the client re-deriving `technologyUnlockFor`. See the grep section.

### 34. Technologies with no verified art render `<Card>`'s placeholder face, never a broken `<img>` — **PASS**

`TechnologyTile.tsx:104-115` renders `<Card id={cardIdForTech}>` when resolvable and a
`.build-technology-tile__no-card` text box otherwise — **no `<img>` is constructed on any path**.
`Card.tsx:183-213` renders `hud-card__face-placeholder` and never enqueues a load when
`cardDef.art` is undefined.

Tested the right way — by absence, not by class name: `BuildingModal.technology.test.tsx:219` and
`:227` both assert `container.querySelectorAll('img')` has length 0. This is one of the negative
cases the brief flagged as easy to skip, and it was not skipped.

### 35. The technology art manifest's on-disk test self-skips without `../assets` — **PASS**

`technologyArtManifest.test.ts:39` sets `HAS_ASSETS_SRC = existsSync(ASSETS_SRC)`; `:153` is
`describe.skipIf(!HAS_ASSETS_SRC)(...)`. The mechanism is sound on reading: only `existsSync` runs at
module scope, and every `readdirSync` is deferred into a memoized `onDiskFiles()` called from
`it()` bodies (`:160-168`), so collection cannot throw when the assets tree is absent. The
`public/assets` block (`:192`) deliberately does *not* skip, which is correct — that tree is in the
repo.

Caveat on my own evidence: in this worktree `.claude/worktrees/assets/main` exists, so
`HAS_ASSETS_SRC` was **true** and the guarded block ran for real (and passed). The skip path is
verified by reading, not by execution.

### 36. A technology's cost comes from its offered command's payment, not a name→cost lookup — **PASS**

`costFromOfferedPayment` (`src/live/technologyCost.ts:117`) sums the offered `PaymentWire`;
`technologyOffersFromLegal` (`:137`) pulls it from `matchPurchaseTechnology(...).candidates[0].payment`;
the drag capture path is `placementDrag.ts:169 costOfTechnology` → `technologyCost.ts:181
offeredTechnologyCost`.

The distinction the box is really testing: the only `techName`-keyed maps in the purchase path
(`technologyCost.ts:158`, `cardFundedPurchase.ts:102`) are **built from the offers**, not from a
catalog — so they are caches of server-stated prices, not lookups. `TechnologyTile.tsx:100`'s
`technologyCardIds[techName]` is a card-face bridge, not a cost. `technologyInventory.ts:89
technologyCatalogCost` is `CardId`-exact and lives only on the Inventory browse page.

Tested in `technologyCost.test.ts`, plus `liveGestures.test.ts:2428` — *"never claims a discount"*.
The two same-named `Cloaking Field` designs the box mentions are not directly exercised, which is
acceptable: the payment is read off the individual offered command, so same-name collision is
structurally impossible rather than merely untested.

### 37. Staging a second technology replaces the first; buying one ends the Research order — **PARTIAL**

**Replace: PASS.** `addPlacedItemRespectingSingleSlot` (`buildComposition.ts:113`), reached from
`buildStore.ts:73 addItem`. Tested at `buildComposition.test.ts:319/327/332/339` and `:369`
(store level).

**"Buying one ends the Research order": UNVERIFIABLE-WITHOUT-A-RUNNING-GAME.** Nothing client-side
implements or asserts it, and correctly so — `placementDrag.ts:493-497` states plainly that the
overlay closes only when the next re-seed carries no `ResearchFrame`. The client half (page → `null`
→ `'close'`) is pinned at `buildStepFlow.test.ts:337`; that the *server* ends the order on purchase
is engine behaviour with no client test and no live run to observe it.

### 38. No discount affordance anywhere on the Technology page — **PASS**

The only discount UI in `hud/**` is the special-order banner (`BuildingModal.tsx:967-974`), gated on
`specialOrderInfo?.special`, and `buildSpecialOrderInfo` returns `null` for a `ResearchFrame`. No
discount arithmetic exists in `technologyCost.ts` or `submitPurchaseTechnologyPlacement`.

Tested well: `BuildingModal.technology.test.tsx:242` asserts the string *"discount"* appears nowhere
in the rendered page **and** that the banner class is absent — a text-level assertion, which is the
right one for an "affordance" claim. Card-funded sibling at
`BuildingModal.cardFundedTechnology.test.tsx:178`.

### 39. Regrouping with an Industrial Strategy card: overlay opens automatically, cost read from the card's own effect, Pay and Decline offered — **PARTIAL**

**Cost from the card's own effect: PASS, and this is the strong part.** `industrialStrategyCost`
(`src/live/strategyPayment.ts:44`) reads
`catalog.eventCardDef(card).effects.find(e => e.kind === 'OffersConquestPointForResourceCostAtRegroupingOpen')`
and converts `{mineral,gas}` → `{crystal,gas}`. **No hardcoded number anywhere**; every degraded
branch returns `null` rather than a fabricated cost. Tested at `strategyPayment.test.ts:33` — *"never
a literal 1,1"* — and `:41`, which renders a *different* printed cost correctly. That second test is
what makes the first meaningful.

**Auto-open: PASS.** `buildStepFlow.ts:178-184` — roster membership in `pendingStrategyChoices`
**plus** `matchUseIndustrialStrategy(legal).candidates.length > 0`, so the page never auto-opens
empty for a player whose only pending card is Specialized or Progressive. Tested at
`buildStepFlow.test.ts:464/475/481/486/491/508`.

**"Offers Pay and Decline": untested.** `StrategyPage` (`BuildingModal.tsx:632-670`) renders the
cost line and both buttons, but there is **no `BuildingModal.strategy.test.tsx`** and no test
anywhere asserting that "Pay" / "Decline" / `.build-modal__strategy-pay` render. The submit side is
tested (`liveGestures.test.ts:2190`, `:2273`); the surface the player actually sees is a
code-and-doc claim only. Given that M16 was the plan's designated must-land item (*"Industrial
Strategy's payment has no map/HUD surface at all and blocks Regrouping Steps 1–7"*), its one new
rendered surface having no rendering test is the weakest spot in part three.

### 40. Regrouping Steps 1–7 stay blocked until the choice is answered, and unblock after it — **UNVERIFIABLE-WITHOUT-A-RUNNING-GAME**

Pure server behaviour. The only trace in this repo is a prose citation
(`src/live/buildStepFlow.ts:83`, *"per `api-reference.md:373-374`, Regrouping Steps 1–7 themselves
wait on this choice"*) and doc 11 §4. No client code enforces or observes it, and no client test
could. It needs the live run.

### 41. A live two-seat run completed with the console panel closed, screenshots captured, `live-verification.md` written — **FAIL**

**Nothing was done.** There is no `docs/agents/tasks/iteration6/live-verification.md` and no
`docs/agents/tasks/iteration6/screenshots/` directory at all — the folder holds only the 13 planning
docs and the README.

This is the item doc 05 §4 titles *"the acceptance that actually matters"*, and its own stated
reason for existing was that **Iterations 3, 3.1 and 4 each shipped "finished" work that had never
been exercised in the running app**, a practice Iteration 5 deliberately fixed by driving a real
two-seat game. Iteration 6 has reverted to the pre-Iteration-5 practice.

Everything gated on it is unproven: that a drag *feels* usable; that the A3 highlight is visually
distinguishable from the build highlight (doc 05 §6's own listed risk, whose stated mitigation was
*"confirm it on screen in step 1 rather than reasoning about it"*); that neither modal clears the bar
on a real short window (box 15); the reworked Build pages (box 27); and the whole negative-case
script — steps 12, 13, 17, 19, 20 and 21 — which is precisely the half nobody writes by accident and
precisely the half unit tests cannot reach.

**To its credit, the diff does not fake it.** I grepped every added line for a live-verification
claim; there is none. The nearest thing runs the other way — `13-build-modal.md`'s D2 section is
scrupulous: *"reasoned, not yet screen-verified here … this pass changed only layout constants,
touched no content, and did not drive a real/dev server to confirm on screen"*, deferring to the
doc 05 §4 pass. That deferral is now a dangling reference to a pass that never ran. `UseRecall` is
likewise correctly marked *"unit-tested only, not live-verified"* (`12-live-map.md` §12.4.10),
exactly as doc 05 §6 required. **No false live claim was found anywhere in the diff.**

---

## The client-side-rulebook grep, in full

The checklist names the technique, so here is the working, not just the verdict.

**Method.** `git diff main...HEAD -U0` restricted to `src/**`, excluding `*.test.ts(x)` and
`__fixtures__`, filtered to **added lines only** (a pre-existing line surfacing in a context hunk is
not this diff's problem), then filtered for `capacity | limit | turn | owner === | ownerId |
localPlayerId`, with comment-only lines dropped. That yielded 22 hits. A second pass over the same
added lines for `afford | enough | canBuild | isLegal | allowed | permitted | myTurn | activePlayer |
>= cost | cost <= | .level <= | >= level` yielded 7 more. All 29 were read in context, plus the
`TechnologyOutcome` read surfaced separately in box 33.

### Readouts — fine, and correctly built (13 hits)

`Catalog.moduleSpaceLimit`, `unitComponentCounts`, `moduleComponentCounts`,
`raceBuildComponentCounts`, and `technologyArtManifest.ts`'s two *"Increased Carrier/Reaver
Capacity"* string literals (card names, not caps).

`src/hud/build/inPlayCount.ts` is the module that consumes them and it is exemplary: four small
functions each returning `{inPlay, total} | undefined`, and **not one comparison between the two
numbers**. I walked the call graph — no consumer compares them either. The honesty policy is
stricter than it needed to be: an absent `total` **or** a wholly absent source map renders nothing
rather than a fabricated `0`, and the module distinguishes a present-but-empty map (a real zero)
from an absent one (no data).

This is the distinction the brief asked me to draw, and the code draws it correctly: **a cap is
displayed, never consulted.**

### Ownership comparisons — all three legitimate (5 hits)

| Hit | Verdict |
|---|---|
| `buildStepFlow.ts:175-176` — `top.order.owner === view.player` | **Required by this very checklist** (box 29). Pre-existed on `main` for `BuildFrame`; M12 extended it to `ResearchFrame`. `OrderId.owner` is a public, never-redacted wire field. |
| `commandsArea.ts:274,283` — `frame.order.owner === seat` | **Explicitly sanctioned** by README §5 assumption 4 (*"a seat comparison that nothing in the repo currently does. Presentation, not legality"*). Verified structurally, not taken on trust: `promptedCommandTypes` returns a set of *types*, and `commandsAreaEntries` then walks **`legal`** and keeps only commands already in it. The seat comparison decides above-the-fold vs below-the-fold; it can never surface a command the server did not offer. |
| `projectView.ts:780-781` — `t.value.id.owner === wire.player` | A **projection-layer count** feeding `raceBuildCounts` for the `<inPlay>` readout. Reading the server's own ownership field to count your own transports and bases is not a rule; nothing branches on the result. |

### The one genuine restatement

**`src/hud/build/buildAvailability.ts`, in `rosteredTrackUnit`:**

```ts
const unlocked = unit.level <= builtLevel || techUnlocked.has(unit.unitDefId)
```

**with its supporting projection read, `src/live/projection/projectView.ts:687-691`:**

```ts
outcome?.kind === 'PermanentPlayAreaEffect' && outcome.unlock
```

Together these restate `rulesEngine`'s `ConstructionQuery.unitTypeUnlocked` term for term — the
building-level branch, then the fall-through to `technologyUnlockFor` over `playAreaTechnologies`.
The module's own header says as much out loud. And it is not merely descriptive:
`inventoryUnitDraggability` returns `{ draggable: args.unlocked }`, so this expression **withholds
an affordance**.

**My judgement: this is a real violation of the checklist line as written, and it was authored by
the plan, not smuggled in by an implementer.** Doc 12 §3.2 specifies the comparison verbatim (*"a
unit's unlocked state is `buildingLevels[track.track] >= unit.level` — the exact comparison
`availableBuildTracks` already performs"*), §3.3's table mandates the non-draggable locked state and
the *"requires Barracks 2"* hint, and §3.3's own call-out box mandates the second path. The
implementation followed its brief exactly and did the harder, more correct thing on top: it
implemented **both** paths, so Zerg Guardian and Protoss Archon are not permanently greyed. The
single-path version would have looked entirely plausible while being wrong in every Zerg and Protoss
game — the doc's own words, and the implementer heeded them.

Three things keep this from being alarming, and one keeps it from being nothing:

- **The comparison is not new.** `availableBuildTracks`' `unit.level <= builtLevel` shipped in a
  prior iteration and is untouched on `main`. J3 changed the *shape of the answer* (full roster +
  flag, instead of a filtered list), not the rule.
- **The submit boundary is genuinely untouched.** `placementDrag.ts`'s
  `matchPurchaseBuildingOrModule` still resolves straight against `liveStore.legal`. Nothing here
  can cause an illegal command to be sent, or a legal one to be refused at submit. The blast radius
  is a greyed tile, not a wrong command.
- **Both inputs are server-printed facts** (`Catalog.buildTracks[].units[].level`,
  `Player.buildingLevels`, `LocalPlayerState.technologyUnlockedUnits`), so it cannot drift from the
  server the way a hard-coded rule would.
- **But** it is still a client-side derivation of legality gating an affordance, and it sits in
  visible tension with the plan's own README §4 (*"No client-side rulebook, still. Every affordance
  is a presence-check over `liveStore.legal`"*) and with doc 12 §1.1.1's *"always allow the drag
  start **and** the staging."* Doc 12 §1.1's table resolves that tension by carving out *"everything
  except structurally locked ones"* — but "structurally locked" is doing a great deal of work in
  that phrase, and what it licenses is a rule comparison.

**Recommendation: reconcile the documents, do not change the code.** Either narrow the §5 line to
*"no boolean expression decides whether a command may be **sent**"* — which is true of this diff and
is the property that actually matters — or record the unlock comparison as a named, bounded
exception with its two inputs. Leaving a checklist line that the plan's own doc 12 contradicts
guarantees that the next reader either "fixes" working code or quietly ticks a box that is false.

### The near-miss worth naming, and why it lands on the other side

**`src/hud/build/buildingsModulesRoster.ts`, in `buildBuildingRoster`:**

```ts
const next  = levels.find((b) => b.level === builtLevel + 1)
const maxed = next === undefined
```

with `inventoryBuildingDraggability` → `{ draggable: !args.maxed }`.

I judge this **acceptable**, unlike the case above, and the difference is exactly the line the brief
asked me to draw. `maxed` is an **existence** fact — *"the catalog carries no entry for the next
level"* — not a cap comparison. The code deliberately does not write `builtLevel >= 3`, and the doc
calls that out (*"the max level is the highest `level` present for that building, not a hard-coded
3"*), so a two-level building (Robotics Bay, Queen's Nest, Spire) maxes at 2 correctly and for free.
Refusing to drag a tile that represents a `BuildingDefId` which does not exist is not a legality
judgement, and the "Max Level" text is a printed catalog fact.

The residue, stated so nobody cites this as precedent for more: `b.level === builtLevel + 1` does
encode *"buildings upgrade one level at a time."* That is a rule — but a rule about the shape of the
catalog rather than about what the player may do, and it decides which tile to draw. It stands, one
step from the line.

### Everything else: clean

`src/live/technologyCost.ts`, `strategyPayment.ts`, `cardFundedPurchase.ts`,
`hud/build/technologyInventory.ts` and `inventoryNav.ts` contain **no relational comparison of any
kind**; the only `<=` across the whole new-module set is `clickVsDrag.ts`'s pixel threshold. The
*"not enough staged workers"* toasts in `liveGestures.ts` compare staged workers against **the
offered command's own payment**, via `stagedToPaymentWire` — payment composition against a
server-stated cost, the pattern `BuildUnit` already shipped, not a rulebook restatement.

---

## What is genuinely not done

Four things, in descending order of how much they matter.

**1. The live two-seat run — not started.** No `live-verification.md`, no screenshots, no evidence
that any part of this iteration has been seen in a running app. The plan opened by naming this as
the acceptance that actually matters and named the three prior iterations that shipped unseen work.
Concretely unproven as a result: the feel of the drag; the highlight's visual distinguishability
from the build highlight; both modals clearing a real bottom bar (box 15); the reworked Build pages
after Stream J (box 27); the Strategy page's Pay/Decline surface (box 39); and the entire
negative-case script — steps 12, 13, 17, 19, 20, 21.

**2. `summarization.md` was not brought up to date, in all three ways doc 05 §3 required.**

- **The test count is stale** — 120 files / 2241 tests recorded against an actual 144 / 2897. The
  real number appears nowhere in `docs/`. This is verbatim the failure doc 05 §2 predicted.
- **There is no Iteration-6 paragraph.** Five scattered `[Iter. 6]` folder-map annotations exist,
  all of them for U2 and H4 only.
- **The folder map is missing 20 of the 21 new production source files.** Only
  `technologyArtManifest.ts` was added. Absent: `commandsArea.ts`, `CommandsArea.tsx`,
  `RetreatPicker.tsx`, `retreatPickerStore.ts`, `ConfirmModal.tsx`, `confirmStore.ts`,
  `clickVsDrag.ts`, `inPlayCount.ts`, `inventoryNav.ts`, `InventoryReadout.tsx`,
  `buildingsModulesRoster.ts`, `technologyInventory.ts`, `TechnologyTile.tsx`,
  `TechnologiesInPlay.tsx`, `technologyCost.ts`, `strategyPayment.ts`, `cardFundedPurchase.ts`,
  plus the `Parking*` → `Staging*` renames. The iteration's most-used index of its own code now
  omits the entire Commands area, the entire confirm-modal mechanism, the retreat picker and most
  of the Inventory.
- It is also, separately, **wrong**: it states that Technology cards *"still render placeholder
  faces here — the art … not yet wired into this file's `art` lookup"*, but `projectCatalog.ts:417`
  calls `technologyCardArtById`, and `projectCatalog.test.ts` asserts
  `c.cards[cardId(31)].art === '/assets/cards/technology/terran/bunker.jpg'`. The doc describes a
  state the code left behind in commit `900ed3d`.

**3. Half of doc 05 §3's `ui-element-hookup-guide.md` row.** The §1.6 `ConfirmModal` pointer landed
(9 lines, and a good explanation of the store-in-`state`/component-in-`hud` split). The other
required change — adding the unit drag to **§5's worked checklist** as the scene-native counterpart
to the `BuildUnit` DOM→scene example — did not. That was the more useful of the two: §5 still offers
only a DOM→scene drop as its one end-to-end example, when this iteration just built the better
reference for a gesture that resolves to several possible commands.

**4. Test-coverage gaps in surfaces that shipped.** Not failures of the boxes, but the places where
"it works" currently rests on reading rather than on a test — and which the live run would also have
caught:

- No test that closing the **resource modal** with `×` during an open Build order keeps it closed
  (box 14) — doc 06 §1.2's *"the regression an auto-open most invites"*.
- No rendering test anywhere for `StrategyPage`'s **Pay / Decline** buttons (box 39).
- No `BuildOverlay.test.tsx` at all; `buildOverlayLifecycleAction` is never exercised with
  `'TECHNOLOGY'` or `'STRATEGY'` (box 28).
- No DOM assertion on `.live-commands__toggle` (box 19).
- Bar-clearance geometry asserted only as constant strings, never resolved (box 15).

**5. Two process residues.**

- Commit `52b8269` — *"WIP checkpoint: interrupted by session limit, unverified"* — is still in the
  branch history, and its own message says it *"must resume, verify and amend/replace this commit
  before it is merged."* Its content was superseded by M19's `349ede5` and the tree is green, so
  there is no live defect; but an explicitly unverified commit was merged rather than amended.
- `unitInstances.test.ts`'s edited assertion leaves a self-referential
  `indexInGroup: inst.indexInGroup` that can never fail (box 9).

**Not in this list, deliberately.** M15 and M17 were the plan's two designated cut candidates and
both landed — M17 with three gaps recorded in `10-known-limitations.md` with reasons and upstream
asks, not left implicit. `UseRecall` is correctly marked unit-tested-only. U1's engine PR is merged
upstream and the degraded path is documented honestly against the un-repinned server. None of these
is a shortfall.

---

## What the checklist does not cover, and should have

**1. A box for `summarization.md`.** Doc 05 §3 makes the folder map, the Iteration-6 paragraph and
the re-measured count mandatory, and §2 explains *why*, citing the correction trail past iterations
left. But §5 has no box for any of it, so all three could be missed while every box was ticked —
and they were. The one adjacent box (*"count recorded"*) does not name the file, which is precisely
how the count went unrecorded while the box still looked satisfiable.

**2. A box requiring recorded limitations to still be true.** There are boxes for *recording*
deferrals (12, 13) but none for the recorded text remaining accurate as later milestones land. The
technology-art claim in `summarization.md` is exactly that failure: true at M13, false after M14's
`900ed3d`, never revisited. A checklist that only ever adds rows accumulates confidently-worded
stale ones.

**3. A box for "no unverified commit is merged."** The plan's §1 sequencing assumes each milestone
lands green and reviewed; nothing checks it, and `52b8269` merged with a message saying it should
not have.

**4. A box for "every new rendered surface has a rendering test."** The test bar in §2 is written
entirely around *matchers* (*"every new matcher gets colocated pure tests in
`commandBridge.test.ts`"*), which is why the matcher layer is the best-tested part of this iteration
and the component layer is the thinnest. `StrategyPage` — the one new surface for the item the plan
called the must-land of part three — shipped with no rendering test at all, and no box noticed.

**5. The checklist contradicts the plan in two places, and both are load-bearing.** Box 7 requires
the console mailbox that README §5 decision 5 forbids; box 11 forbids the comparison doc 12 §3.2
mandates. In both cases I had to go outside §5 to decide whether the code was right. **A checklist
that can only be applied by reading the documents it summarises cannot close an iteration — which is
the one thing it exists to do.** Both should be reconciled before Iteration 7 copies the format.
