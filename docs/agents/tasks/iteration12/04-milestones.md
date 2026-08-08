# 04 — Milestones, waves, file ownership, hazards

**Baseline, re-measured on `main` for this plan rather than quoted from iteration 11's own close:**
`npm test` → **230 test files / 5476 tests, all passing**; `npm run lint` silent; `npx tsc -b`
clean; `npm run build` exit 0.

> **CORRECTION (M6, iteration 12).** Every `npx tsc --noEmit` reference in this document (here and
> at §2.6/§7 below) is **wrong and vacuous** — the root `tsconfig.json` declares `files: []` and
> only project references, so `tsc --noEmit` type-checks nothing at all and reports clean no
> matter what is broken. Use **`npx tsc -b`** instead, which actually builds the referenced
> projects. Code wins over doc per this repo's own standing rule; corrected in the same commit
> that found it.

---

## 1. The sequencing device that makes every milestone independently shippable

The obvious decomposition — "add the targeting layer, then wire each target kind" — has a hole in
the middle: the moment `eventCardPlay.ts` starts returning `{kind:'target'}` for bucket B, those six
designs stop rendering buttons, and until the matching map wiring lands the player can do **nothing
at all** with them. A half-wired board is worse than the button list it replaces.

**Fix it with one exported constant, and treat it as this iteration's load-bearing piece of
process:**

```ts
// src/live/eventCardTargets.ts
/** Target kinds whose board wiring is actually SHIPPED. A plan only becomes `{kind:'target'}` for
 *  a kind in here; every other kind falls through to the pre-iteration-12 behaviour (`pick`, or
 *  `unsupported` with its existing reason string). Each milestone below adds exactly ONE entry, in
 *  the same commit as the wiring it names — never earlier, never in a batch. */
export const WIRED_TARGET_KINDS: ReadonlySet<EventCardTarget['kind']> = new Set([
  // M2: 'area'   M3: 'route'   M5: 'inPlayCard'   M7: 'unitsToArea'   M9/M10: 'transportMoves'
  // M11: 'routeEnd'
])
```

Consequences, all of them good:

- **M1 is a pure no-op on screen.** It adds the module, the plan shapes, the store and the hook, and
  ships with an empty set — so every existing `eventCardPlay.test.ts` case passes **unmodified**.
  That is this repo's own proof-of-faithful-extraction idiom (M6a used it in iteration 11) and it is
  the acceptance criterion for M1.
- **Each wiring milestone is a one-line behaviour switch plus its own tests**, and can be reverted
  in isolation if it turns out wrong in live play.
- **A kind can never be "classified but unreachable"** — the set is the single fact that decides
  both, so the two cannot drift.

---

## 2. The waves

### Wave 0 — lands first, alone, touches nothing else

| M | Title | Serves | Files owned |
|---|---|---|---|
| **M0** | **Depletion marker on the board** (R-C) | the whole board; prerequisite for M2/M4 being *legible* | `scripts/prep-assets.mjs`, `src/engine/types.ts` (`PlanetArea.depletion`), `src/live/projection/projectView.ts` (areas loop), `src/scene/map/Planet.tsx`, **new** `src/scene/map/tokens/{DepletionMarker.tsx, depletionMarkerGeometry.ts, useDepletionMarkerModel.ts}` |

M0 has **zero** dependency on anything else in this iteration and no event-card code in it at all.
Ship it first; it is the only milestone whose value does not depend on the rest landing. Full detail:
[`03-new-surfaces.md`](./03-new-surfaces.md) §3, **including §3.5's mandatory look-at-it
verification step for which face is red.**

### Wave 1 — the spine. **One milestone, alone, no parallel agent.**

| M | Title | Files owned |
|---|---|---|
| **M1** | **The targeting layer** — `eventCardTargets.ts` (the 13-case projection + `WIRED_TARGET_KINDS`), the `branch`/`target` plan shapes on `eventCardPlay.ts`, `eventCardTargeting.ts`'s synchronous read layer, `eventCardComposeStore.ts`, `eventCardBranchLabels.ts`, the core-free `useSelectedEventCardWantsTheBoard` hook, and `EventCardOptionsRow.tsx`'s two new branches | **new** `src/live/{eventCardTargets.ts, eventCardTargeting.ts, eventCardBranchLabels.ts}`, **new** `src/live/hud/eventCardComposeStore.ts`, `src/live/eventCardPlay.ts`, `src/live/liveReact.ts`, `src/live/hud/EventCardOptionsRow.tsx`, `src/hud/event/EventCardTray.tsx` (the auto-hide effect + compose clear-down) |

> **This is the shared-file milestone and it must land first and alone.** Iteration 11's one real
> defect came from M3 and M7 shipping in parallel, each correct, contradicting each other once
> merged — both rendered a surface off the same `legal` fact and neither knew about the other. M1
> owns every file that a later milestone will want to touch (`eventCardPlay.ts`, `liveReact.ts`,
> `EventCardOptionsRow.tsx`, `EventCardTray.tsx`). **Do not run a wave-2 agent until M1 is merged.**

**M1 — AS BUILT.** `npm test` **236 files / 5607 tests** (from 230/5476), lint silent, `tsc --noEmit`
clean, `npm run build` exit 0. Every pre-existing `eventCardPlay.test.ts` case passes **unmodified**
(the new cases are an append-only section with its own import block and fixtures). The row's file
list is complete except for one addition it did not name: **`src/live/eventCardBranchLabels.ts`**,
which [`07-implementation-seams.md`](./07-implementation-seams.md) §4 specifies and M1 ships (with
its own test) so that M8 has no string to invent. Three plan-doc corrections were folded back in the
same commit — [`02-architecture.md`](./02-architecture.md) §4 (setting `trayHidden` alone does not
hide a selected card's row), §6 row 3 (`eventCardComposeStore.ts` **must** import `sc-console/core`),
and [`07-implementation-seams.md`](./07-implementation-seams.md) §1 (`ResolutionModel` has 13
members, not 12) — each marked inline where it applies.

**What M1 deliberately did NOT do**, so a wave-2/3 agent does not assume it: the `branch`
**derivation** (the shape, the label function and the renderer exist; deciding *when* a card branches
is M8's), the `compose` **derivation** (M4's — `compose` is `null` for every plan M1 produces), and
the bucket-C target path (routing a form card through `targetPlan` with `compose: null` would let one
click submit a partial answer, so bucket C keeps its shipped `handoff`/`unsupported` behaviour until
M4 derives real bounds off the `ResolutionModel`). M1 routes **bucket B only**.

### Wave 2 — the cheap wiring. Sequential within the wave; see the collision map.

| M | Title | Adds to `WIRED_TARGET_KINDS` | Designs unlocked | Files owned |
|---|---|---|---|---|
| **M2** | **Area targeting** | `'area'` | Refinery Bombardement, Rich Vein | `src/scene/map/AreaMarkers.tsx`, `src/live/liveGestures.ts` (one handler), `src/live/liveReact.ts` (one highlight hook) |
| **M3** | **Route targeting** | `'route'` | **Stellar Maelstrom** ← the reported card | `src/scene/map/RouteMarkers.tsx`, `src/scene/sceneConstants.ts` (`ROUTE_PICK_RADIUS`), `src/live/liveGestures.ts`, `src/live/liveReact.ts` |

M2 and M3 both edit `liveGestures.ts` and `liveReact.ts`. Both files have an established
**append-only, headed-section** convention (`// ── <milestone> ──` blocks, "never edit a neighbour's
matcher"). Two agents *can* work them in parallel under that convention, but given wave 2 is two
small milestones, **running them sequentially is cheaper than the merge**.

### Wave 3 — the composers and the new card surfaces. Parallelisable, with one collision.

| M | Title | Adds | Designs unlocked | Files owned |
|---|---|---|---|---|
| **M4** | **Multi-area composer** — click ≤N areas, Confirm in the button area | — (uses `'area'`) | Refinery Sabotage, Materials Shortage | `src/live/hud/eventCardComposeStore.ts`, `src/live/eventCardPlay.ts` (`compose` derivation), `src/live/hud/EventCardOptionsRow.tsx` (Confirm/Cancel rows) |
| **M5** | **Opponents' play-area picker** (R-A) | `'inPlayCard'` | Saboteur, Informant, The End Draws Near | `src/engine/types.ts` (`PlayerSummary.eventCardsInPlay`), `src/live/projection/projectView.ts`, `src/live/liveReact.ts`, **new** `src/hud/event/OpponentPlayAreaPicker.{tsx,css}`, `src/hud/HudOverlay.tsx` |
| **M6** | **Common play area, top-left** (R-B) | — | (display only) | `src/engine/types.ts` (`eventCardsInCommonPlay`), `src/live/projection/projectView.ts`, **new** `src/hud/event/CommonPlayArea.{tsx,css}`, `src/hud/common/cardSizes.ts`, `src/hud/HudOverlay.tsx` |
| **M7** | **Surprise Assault** — drag ≤2 units to an area | `'unitsToArea'` | Surprise Assault | `src/live/commandBridge.ts` (new matcher), `src/live/liveGestures.ts` (`UNIT_DROP_MATCHERS` entry) |

> **⚠ M5 and M6 collide on two files** (`src/engine/types.ts`, `src/live/projection/projectView.ts`)
> **and on `HudOverlay.tsx`.** Both are small projection additions to the same event-card filter
> block — the `InCommonPlayArea` split in M6 is literally an edit to the allowlist M5 also reads.
> **Do not run them in parallel.** Land M6 first (it is smaller and its split is what makes M5's
> per-player list unambiguous), then M5.

### Wave 4 — the branch flow

| M | Title | Adds | Designs unlocked | Files owned |
|---|---|---|---|---|
| **M8** | **The branch step** (R-D) — button row for the *kind* of action, board for the target | — | (enables M9/M10) | `src/live/eventCardPlay.ts` (`branch` derivation), `src/live/hud/EventCardOptionsRow.tsx`, `src/live/hud/eventCardComposeStore.ts` |
| **M9** | **Gain a transport onto a route** — the staging area opens with a transport tile, drag it to a route | `'transportMoves'` (gain half) | Invasion Preparation (transports), Emergency Rerouting (gain branch) | `src/hud/event/EventCardStaging.tsx` (generalise beyond units), `src/live/grantedUnits.ts`, `src/live/liveGestures.ts`, `src/scene/map/RouteMarkers.tsx` |
| **M10** | **Relocate existing transports** — drag a transport route→route, ≤2, Confirm | `'transportMoves'` (move half) | Emergency Rerouting (move branch) | `src/scene/map/RouteMarkers.tsx` (`routeMarkerDraggable`), `src/live/liveGestures.ts`, `src/live/hud/eventCardComposeStore.ts` |

M9 and M10 both edit `RouteMarkers.tsx` and both add to `liveGestures.ts`. **Sequential.** M9 first:
it establishes the accept predicate M10's drag then targets.

> **CORRECTION to an earlier draft of this row.** It said M9 "reuses the shipped Setup
> transport→route drop almost verbatim." **It does not, and the difference is the milestone.** Setup
> is compose-locally/submit-once — `commitSetupTransportDrop` writes a *draft* into
> `startingForcesStore` and submits nothing — whereas a one-route gain submits on drop. M9 reuses the
> **shape** (the `RouteDropTarget` registration, the `routeIdByUiRoute` resolution, the
> accept/highlight pairing) and writes its own accept/submit pair. **Do not widen the Setup
> functions** — hazard H12. See [`07-implementation-seams.md`](./07-implementation-seams.md) §5.

### Wave 5 — the cut candidates

| M | Title | Why it is last |
|---|---|---|
| **M11** | **Navigation Error** — pick one z-axis route end, then another (`'routeEnd'`) | The most genuinely new interaction in the plan: a two-step ordered pick with a major/minor-end distinction that has no existing UI vocabulary. 2 copies of 1 design. **Cut this before cutting anything else.** |
| **M12** | **Purchase handoff auto-open** (matrix §4.5) — drop the *"Buy a technology…"* button and let the overlay open itself, matching the granted-unit staging area | Small and independent, but it is a behaviour change to a shipped path and needs the maintainer's yes ([`06-open-questions.md`](./06-open-questions.md) Q2) |

---

## 2.6 Acceptance criteria — "done when"

One row per milestone. **A milestone is not done because its code exists; it is done when its row is
true.** Sizing is relative effort against M2 = 1 unit, for planning only.

| M | Size | Done when |
|---|---|---|
| **M0** | 2.5 | A partially-depleted area shows a **yellow** marker beside the base in that area, a fully-depleted one shows **red**, an undepleted one shows nothing, and an area with no base still places its marker correctly. `depletionMarkerRotationX` differs per state and is tested. Both new asset paths resolve. An all-`NONE` planet renders **zero** extra nodes |
| **M1** | 3 | **Every pre-existing `eventCardPlay.test.ts` case passes unmodified**, `WIRED_TARGET_KINDS` is empty, and the app is byte-identical on screen. All 13 wire `@kind`s have a projection test; an unknown `@kind` returns `null`; `importBoundary.test.ts` passes with its three new rows |
| **M2** | 1 | Selecting Refinery Bombardement hides the tray and highlights exactly the areas `legal` offers; clicking one submits that offered command by `toBe` identity; clicking a non-target area submits nothing **and does not clear the selection**. Rich Vein additionally shows its *"don't un-deplete"* abstention as a button. The highlight set and the acceptance set are compared **to each other** |
| **M3** | 1.5 | Same for Stellar Maelstrom on routes, plus: the route pick target is comfortably clickable at default zoom (live check), and `stopPropagation` fires on both `onPointerDown` and `onClick` |
| **M4** | 2 | Refinery Sabotage: pick ≤2 areas, Confirm submits a command whose **every field but `resolutions`** is `toBe`-identical to the carrier from `legal`. `compose.max` comes from `model.max` and is proven independent of `candidates.length`. Picking zero and confirming works for the optional case. A selection change clears `picked` |
| **M5** | 2.5 | The six-location two-seat redaction fixture passes. Saboteur shows every opponent's in-play cards grouped under that player's name; non-target cards render dimmed and `aria-disabled`; a **real `pointerdown` + `click`** on a target submits and the picker survives the `pointerdown` |
| **M6** | 1 | A common-play-area card appears top-left and **not** in the bottom-bar strip; zero common cards ⇒ the component renders `null` |
| **M7** | 2 | Surprise Assault: drag ≤2 units to a destination area, Confirm submits. `matchRelocateUnitsDrop` is disjoint — seeding a `RelocateUnitsChoice` into `legal` leaves the **three** existing matchers' candidates unchanged (`matchUnitDrop`, `matchRetreatDrop`, `matchRecallDrop` — CORRECTED, as-built: an earlier draft of this row said "four", double-counting the `'base'`/`LiftBase` drag, which `liveGestures.ts` says explicitly is a SEPARATE `DragKind` and never a `UNIT_DROP_MATCHERS` entry) |
| **M8** | 1.5 | Emergency Rerouting shows exactly two branch rows, labelled by `branchLabel` (no hand-written string anywhere in the diff); pressing one sets `branch` **and submits nothing**; a single-model card (Stellar Maelstrom) never produces `{kind:'branch'}` |
| **M9** | 2 | After choosing *gain*, the staging area opens with a transport tile; dragging it to a highlighted route submits. Invasion Preparation's two-route case composes then confirms. The Setup transport gesture is **unchanged** — its own tests pass untouched |
| **M10** | 2 | After choosing *move*, an existing transport can be dragged route→route, up to `model.max`, then Confirm. `routeMarkerDraggable()` is `true` only during an active session and `false` the instant the selection clears |
| **M11** | 3.5 | *(cut candidate — Q3)* Navigation Error: pick one z-axis end, then another, Confirm |
| **M12** | 0.5 | *(blocked — Q2)* The purchase handoff button is gone and the overlay opens itself |

**Every milestone also inherits the standing bar**: `npm test` / `lint` / `tsc -b` / `build`
clean, no new `.click()`-only gesture test, and any new selection-driven surface root carries
`data-event-card-surface` (H1).

---

## 3. Dependency graph

```
M0 (depletion marker) ─────────────────────────────── independent, ship first
                                                          │
M1 (targeting layer, ALONE) ──┬── M2 (area) ──┬── M4 (multi-area composer)
                              │               └── (M0 makes M2/M4 legible)
                              ├── M3 (route) ───── M9 ── M10
                              ├── M7 (units→area)
                              ├── M8 (branch) ──── M9 ── M10
                              └── M11 (z-axis)  [cut candidate]

M6 (common play area) ── M5 (opponents' picker)   [same two files — strictly sequential]
```

**Suggested PR boundaries (six):** `M0` · `M1` · `M2+M3` · `M6+M5` · `M4+M7` · `M8+M9+M10`.
M11/M12 only if the maintainer asks.

---

## 4. The collision map

One row per file that more than one milestone touches. **The rule this table enforces: a milestone
edits only files it owns, and a file with two owners means those milestones are sequential, not
parallel.**

| File | Owners | Rule |
|---|---|---|
| `src/live/eventCardPlay.ts` | M1, M4, M8 | M1 first and alone. M4/M8 append their derivation in their own headed section; neither edits the other's |
| `src/live/liveReact.ts` | M1, M2, M3, M5 | **Append-only, headed sections** — the file's own existing convention (`// ── Event card options row (Iteration 11, M3…) ── APPEND-ONLY`). Never reorder an existing import to make room |
| `src/live/liveGestures.ts` | M2, M3, M7, M9, M10 | Same append-only convention. `UNIT_DROP_MATCHERS` is an ordered, **disjoint-by-`@type`** list: append, never insert, never assume an earlier matcher found nothing |
| `src/live/hud/EventCardOptionsRow.tsx` | M1, M4, M8 | M1 establishes the `branch`/`target` branches; M4 and M8 add rows inside them |
| `src/live/hud/eventCardComposeStore.ts` | M1, M4, M8, M10 | M1 creates it with all fields; the rest only *use* them |
| `src/scene/map/RouteMarkers.tsx` | M3, M9, M10 | Strictly sequential — M3 → M9 → M10 |
| `src/engine/types.ts` | M0, M5, M6 | M0's `PlanetArea.depletion` and M5/M6's player fields are in different interfaces; M5/M6 still sequential with each other |
| `src/live/projection/projectView.ts` | M0, M5, M6 | M0 edits the **areas** loop; M5/M6 edit the **event-card location filter**. M5/M6 sequential |
| `src/hud/HudOverlay.tsx` | M5, M6 | Two mount lines. Sequential |
| `src/hud/event/EventCardTray.tsx` | M1 | **M1 only.** No other milestone touches it |

---

## 5. Hazards

| # | Hazard | Why it bites | Mitigation |
|---|---|---|---|
| H1 | **A selection-driven surface without `data-event-card-surface`** | This is the defect that made the whole iteration-11 feature inert: the tray's click-away clears the selection on `pointerdown`, the surface unmounts, and `click` never lands. It is invisible to any test that uses `.click()` | Every new surface (M5's picker, M4/M8's new rows) marks its root. **Add a test that dispatches a real `pointerdown`** — `src/hud/event/EventCardTray.execute.test.tsx` is the template |
| H2 | **Two surfaces for one `legal` fact** | Iteration 11's M3×M7 defect, exactly. M5's picker and any button list for the same card would repeat it | The `WIRED_TARGET_KINDS` set is the single switch: a kind is either board-wired **or** button-listed, never both. Pin with a test asserting `plan.kind === 'target'` ⇒ `plan.abstentions` contains no board-referent option |
| H3 | **`hud/**` importing `sc-console/core`** | `OpponentPlayAreaPicker` (M5) and the tray's auto-hide (M1) both want facts that live behind a `Command` | Core-free hooks in `liveReact.ts`. `src/live/importBoundary.test.ts` already enforces it — **run it, don't trust review** |
| H4 | **A new click handler swallowing an existing one** | The area ring's `PlaceOrder` submit and `Planet.tsx`'s click-to-focus both sit under the new targets | H-N1: `stopPropagation` on **both** `onPointerDown` and `onClick`, `onClick` first statement. Three existing files carry this comment; copy one |
| H5 | **The depletion marker's faces reversed** | Not determinable from the asset without looking; a "does a marker render" test stays green through a fully-inverted asset | [`03-new-surfaces.md`](./03-new-surfaces.md) §3.5 — look at both states in the running app, and pin the **rotation constant per state**, not the presence |
| H6 | **Composing against a non-exhaustive candidate list** | `depleteAreasChoices` offers 14 of 79 possible ≤2-subsets. Deriving `max` by counting candidates would silently cap the player at what the server happened to list | **CORRECTED by [`07-implementation-seams.md`](./07-implementation-seams.md) §3 step 2** — do *not* re-read `maxAreas` from the def by hand as this row originally said. `resolutionModelsFor` already did that: read `model.max` / `model.optional` / `model.count`. Never `candidates.length`. Named test |
| H10 | **`toResolution` throws at runtime, not at compile time** | Both its arguments are wide unions, so a composer that picks the wrong `ResolutionModel` off a split-effect card's two-element array crashes inside a submit handler with no type error to warn it | [`07-implementation-seams.md`](./07-implementation-seams.md) §3 — carry the model used for the bounds through to the submit; store it in `eventCardComposeStore`. Test all 12 model kinds for kind-match |
| H11 | **`OptionList.items` is capped at `RESOLUTION_LIST_CAP`** while `total` is the real count | Driving a board highlight off `model.<list>.items` silently drops targets on a card offering more than the cap | Highlight from the **candidates**, never from `items` |
| H12 | **Widening a Setup gesture to share it** | `liveAcceptsSetupTransportDrop`'s `startingForcesStore.draft` check is what stops it firing outside Setup; removing it to reuse the function arms the Setup drop during Regrouping | M9 writes its own accept/submit pair in its own headed section. [`07-implementation-seams.md`](./07-implementation-seams.md) §5 |
| H7 | **A stale targeting session surviving a re-seed** | A withdrawn offer must remove its highlight in the same frame the click stops being accepted | Everything reads `legal` synchronously through one function (§2 of 02). `picked` is cleared by `EventCardTray`'s effects on any selection change. **Never cache a target list in React state** |
| H8 | **M6 double-rendering common cards** | If `InCommonPlayArea` is added to the new field without being removed from `eventCardsInPlay`, every common card draws twice | Explicit in [`03-new-surfaces.md`](./03-new-surfaces.md) §2.1; assert the bottom-bar strip **excludes** them |
| H9 | **A sibling `sc-console/dist` that is stale** | *"A stale sibling `dist` silences every cross-repo alarm this repo has"* — recorded in this repo's own summarization after the engine-catch-up pass | `npm run prebuild` (rebuilds `sc-console/core` from `../ui-console`) **before** starting M1, and again before the final green bar. Also `git -C ../rulesEngine pull --ff-only` if the drift alarm fires |

---

## 6. Documentation to update at the close

Per this repo's standing rule that a deferral gets its row **in the deciding commit**, not later:

| Doc | What |
|---|---|
| `docs/design/ui-design/12-live-map.md` | A new section for the targeting layer — the 13-case projection, `WIRED_TARGET_KINDS`, the map wiring points, the one-function highlight/hit-test property |
| `docs/design/ui-design/10-known-limitations.md` | R-B's "display only, the common play area is not modelled"; any target kind left unwired (M11 if cut); the upstream nested-resolution gap, **re-dated, not deleted** |
| `docs/design/summarization.md` | One paragraph, in the running history style, stating plainly what landed, what was cut, and **whether a live smoke run happened** |
| `docs/agents/tasks/iteration12/01-event-card-action-matrix.md` | Mark each row's "Now" column as it actually ships — the matrix is the acceptance checklist |
| `docs/ui-element-hookup-guide.md` | §5.2's one-function rule gains the event-card targeting layer as its fourth instance |

---

## 7. The green bar

At the close, **re-measured, never quoted from this file's own baseline**:

- `npm run prebuild` (fresh `sc-console/core`), then `npm test` — all passing, count recorded
- `npm run lint` silent
- `npx tsc -b` clean
- `npm run build` exit 0
- `src/live/importBoundary.test.ts` passing **with its new rows** (§6 of 02)
- **A live run against a real server** — see [`05-testing.md`](./05-testing.md) §5. This repo has a
  documented history (iterations 4, 7, 8) of live checks catching what a fully-green suite could
  not, and iteration 11 shipped without one by instruction. **M0's face orientation and M3's route
  pick radius cannot be verified any other way.**
