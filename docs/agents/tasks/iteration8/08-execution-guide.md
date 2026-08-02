# 08 — Execution guide: how an agent team runs this plan

**Read this before doc 07's milestone table, and before touching a file.** Docs 01–07 say *what* to
build. This one says *how the team operates*, and it is written from what actually worked (and what
actually broke) in Iterations 3, 6 and 7 — all of which were built by orchestrated agent teams from
plan directories exactly like this one.

---

## 0. Six things that will cost you a day each if you skip them

Every one of these is a *measured* failure from a previous iteration of this repo, not a
precaution.

| # | Hazard | The rule |
|---|---|---|
| **H1** | **The sibling `ui-console` checkout.** `package.json` resolves `sc-console` as `file:../ui-console` and rebuilds it in a `prebuild` step. **Any** agent leaving that shared checkout on a feature branch breaks **every other agent's build** with confusing `TS2741` errors. This cost Iteration 6 two rounds of phantom build failures. | Before reporting a build failure, run `git -C ../ui-console status` and confirm it is on `main` and clean. Never leave it otherwise. Iteration 8 part one changes **nothing** in `ui-console` — if you are on a branch there, you are lost. |
| **H2** | **Worktree symlinks.** A fresh `ui-browser` worktree has no `node_modules` (gitignored) and `scripts/prep-assets.mjs` resolves its source via a *fixed relative path* that points at the wrong place from a worktree. | In each worktree: `ln -s ../../../node_modules node_modules`, plus the shared `.claude/worktrees/{assets,ui-console}` symlinks. `public/assets/` **is** committed, so existing art is present — this iteration needs **no** `prep-assets` run at all (doc 01 §7: every asset already exists). |
| **H3** | **A zustand selector that allocates.** Iteration 7 shipped a store selector returning a fresh array per `getSnapshot` and it produced a **blank page on every load** — a crash-class defect the entire unit suite could not see. | Doc 06's `selectStaging`/`selectHand` return arrays. **They must not allocate per call.** See §5 — this plan's single most likely crash. |
| **H4** | **"Reuse X" is read as "reuse the outermost shell".** Iteration 7's staging area was *reimplemented* — text labels where real 3D renderers already existed — and the repo owner found it in live play, not the team. | Every reuse in this plan names the **specific component and its rendering path** (doc 02 §2.2, doc 05 §4.1). A milestone that renders a placeholder where a named component was specified is **not done**, however green the tests are. §6 makes this a review gate. |
| **H5** | **Plan-doc geometry is itself wrong sometimes.** Iteration 7's doc specified a ghost pre-rotation that double-applied `quarterTurns`; a negative control measured **192 of 256** cases disagreeing with reality. The 64 that agreed were exactly the identity case — *a single-rotation fixture would have passed while shipping it.* | Doc 03's geometry is **unverified arithmetic written against a rough PNG**. Treat it as a hypothesis. §4 mandates negative controls. |
| **H6** | **Plan docs drift against live sibling checkouts.** Iteration 7 folded back **nine** `CORRECTION` blocks. | §7's verify-first list. When a doc and the code disagree, **the code wins** — then write the `CORRECTION` block into the doc, in the same commit, as Iteration 7 did. |

---

## 1. Branch topology

The process that worked in Iterations 6 and 7, unchanged:

```
main
 └── iteration8                     ← the ONE integration branch; nothing merges to main until the end
      ├── feat/it8-w0-skeleton      ← one worktree + one descriptive branch PER MILESTONE
      ├── feat/it8-a1-combat-model
      ├── feat/it8-a3-scene-layout
      ├── …
      └── feat/it8-e2-debug-menu
```

- **One worktree per milestone**, created with `EnterWorktree` (or `git worktree add` under
  `.claude/worktrees/`), symlinked per **H2**.
- **The orchestrator merges each branch into `iteration8` and re-runs the full green bar after
  every merge.** Not at the end. Iteration 6's 82 commits and Iteration 7's 56 both did this, and
  it is what kept integration defects to a handful.
- **No milestone branches off another milestone's branch.** Branch off `iteration8` after the
  previous wave has merged. (Iteration 5's stacked-PR experience is the counter-example; see the
  merge guide's stacked-PR warning.)
- One PR at the end, from `iteration8` to `main`.

### 1.1 Commit messages

Repo convention, `<type>(<scope>): <what>` — e.g. `feat(combat): slot table + inverse projection`,
`refactor(cards): extract CardMarker to hud/common`, `test(combat): negative controls for rowZ`.
The `CardMarker` extraction (C.1) is `refactor` and **must not** be squashed with anything else
(doc 05 §2: verbatim move, its own commit).

---

## 2. Wave 0 — the skeleton commit (blocks everything; do not parallelise it)

**This is the highest-leverage thing in this document.** Iteration 6's merge conflicts were
*"nearly every conflict was two streams appending to the same file… not a disagreement."* Wave 0
eliminates that class outright.

One agent, one branch, one commit. It lands:

1. **`src/hud/combat/combatTypes.ts`** — every shared type, no implementations:
   `CombatSide`, `CombatBattleSide`, `CombatUnit`, `CombatSkirmish`, `CombatCardPlacement`,
   `CombatState`, `CombatSlot`, `CombatSlotKind`, `CombatSlotTable`, `CombatLayoutInput`,
   `CombatDragPayload`, `ModuleRef`.
2. **Every file in the manifest (§3) as a stub** — each real component exported with its **real
   props signature** and a `return null` body; each pure module exporting real signatures that
   `throw new Error('not implemented: <milestone>')`.
3. **`HudOverlay.tsx`'s mount** of `<CombatViewport/>` (which renders `null`).

Green bar must pass on the skeleton alone.

**The payoff: after Wave 0, every later milestone FILLS IN exactly one file and CREATES none.** Two
agents can never collide, because no two milestones own the same file (§3). Merge conflicts drop to
near zero without any "append-only" etiquette.

**The cost, stated honestly:** the skeleton encodes the plan's type decisions before any of them has
been exercised. Expect one or two to be wrong. When that happens, the milestone that finds it
changes the type **in `combatTypes.ts`** and says so in its commit message, and the orchestrator
re-runs the green bar for everyone. That is cheaper than the collisions it prevents.

### 2.1 Wave 0 as actually landed — four deviations from the recipe above

Recorded so a later milestone does not "fix" one of them back.

1. **`hud/common/CardMarker.tsx` is deliberately NOT in the skeleton.** C.1 is a *verbatim move* out
   of `hud/build/buildModels.tsx` in its own `refactor` commit (doc 05 §2); a stub at that path
   would have to be deleted before the move, turning a pure move into a rewrite. C.1 creates it.
   Every other file in §3's manifest exists as a stub, except `hud/top/TopBar.tsx`/`.css`, which
   already exist and are E.2's.
2. **Constants are seeded, not stubbed.** A `const` has no body to throw from, and B.1/B.3/B.4/B.5
   need importable values from day one. So `combatLayout.ts`, `combatSceneLayout.ts` and
   `combatHandConfig.ts` carry the docs' literal values (plus four numbers the docs named without
   valuing — see doc 03 §6.1's CORRECTION), each marked *"seeded by W0 — \<milestone\> owns the
   number"*. **Functions** in those files throw as specified. `fixtures/exampleBattle.ts` likewise
   exports two empty-battle placeholders rather than nothing, so the debug menu can't throw before
   E.1 lands.
3. **Two React stubs do not `return null`, on purpose.** `CombatDragProvider` renders `{children}`
   (a null-rendering provider would blank the whole viewport for the two waves between B.1 and D.1
   — §8's "component that never appears" class), and `combatDragApi.ts`'s `useCombatDrag()` has its
   real one-line body with `buildDragApi.ts`'s no-op-safe default (a throwing hook would break B.6's
   staging tiles at *render* time, three waves before D.1 exists).
4. **Unused-parameter convention:** stub parameters are `_`-prefixed (`tsconfig.app.json` sets
   `noUnusedParameters`/`noUnusedLocals`; TS exempts `_`-prefixed params). Strip the underscore when
   you implement the body — the names are the doc.

**Test-count note.** The skeleton adds **no test files** yet moves the suite from 3433 to **3460**
tests: `src/live/importBoundary.test.ts` generates one case per `src/hud/**` and `src/scene/**`
source file, and Wave 0 adds 27 files under `src/hud/combat/**`. That is the guard working, not a
regression — expect the same arithmetic from every later milestone that adds a source file.

---

## 3. File ownership — the collision map

**Every file has exactly one owning milestone.** No file appears twice.

| File | Owner | Notes |
|---|---|---|
| `hud/combat/combatTypes.ts` | **W0** | Amendable later by whoever finds a type wrong (§2) |
| `state/combatModel.ts` (+test) | A.1 | |
| `state/combatStore.ts` (+test) | A.2 | |
| `hud/combat/combatSceneLayout.ts` (+test) | A.3 | Owns `nearestSlot` + `COMBAT_SNAP_RADIUS` too |
| `hud/combat/combatLayout.ts` (+test) | A.4 | |
| `hud/common/CardMarker.tsx` (+test) | C.1 | Also edits `hud/build/buildModels.tsx` — **the only file C.1 touches outside its own** |
| `hud/combat/CombatViewport.tsx` | B.1 | |
| `hud/combat/CombatChrome.tsx` | B.1 | Composes four children; **B.1 never edits them** |
| `hud/combat/CombatViewport.css` | B.1 | |
| `hud/combat/CombatHeader.tsx` | B.2 | |
| `hud/combat/CombatScene.tsx` | B.3 | Composes five children; **B.3 never edits them** |
| `hud/combat/CombatCameraRig.tsx` | B.3 | |
| `hud/combat/combatPan.ts` (+test) | B.3 | |
| `hud/combat/CombatPanRail.tsx` | B.3 | |
| `hud/combat/CombatBackdrop.tsx` | B.4 | |
| `hud/combat/CombatSkirmishRows.tsx` | B.5 | Renders **three** children; **B.5 never edits them** |
| `hud/combat/CombatUnitSlots.tsx` | B.5 | |
| `hud/combat/CombatStagingArea.tsx` (+css) | B.6 | |
| `hud/combat/CombatCardSlots.tsx` | C.2 | |
| `hud/combat/combatCardFace.ts` (+test) | C.2 | |
| `hud/combat/CombatHands.tsx` (+css) | C.3 | |
| `hud/combat/combatHandConfig.ts` | C.3 | |
| `hud/combat/CombatModulesStrip.tsx` (+css) | C.4 | |
| `hud/combat/combatDragApi.ts` | D.1 | |
| `hud/combat/CombatDragContext.tsx` | D.1 | |
| `hud/combat/combatDragStore.ts` (+test) | D.1 | |
| `hud/combat/combatDragPointer.ts` | D.1 | |
| `hud/combat/combatDrop.ts` (+test) | D.2 | |
| `hud/combat/CombatDragGhost.tsx` | D.3 | |
| `hud/combat/CombatSlotHighlights.tsx` | D.3 | |
| `hud/combat/fixtures/exampleBattle.ts` (+test) | E.1 | |
| `hud/top/TopBar.tsx` + `.css` | E.2 | |
| `hud/HudOverlay.tsx` | **W0** | Touched once, in the skeleton. Nobody else edits it. |

**The three composition points** (`CombatChrome`, `CombatScene`, `CombatSkirmishRows`) are why this
works: each is landed once, by one milestone, already importing children that exist as stubs. Later
milestones fill the children. **A milestone that finds itself editing a composition point is doing
someone else's job.**

Note what is *not* on this list: nothing under `src/live/**`, `src/scene/**`, `src/console/**`, or
`src/engine/**`. If a milestone wants to edit one of those, stop — that is part two leaking in
(doc 07 §6).

---

## 4. Waves and parallelism

```
W0  skeleton  ────────────────────────────────────────────────►  (1 agent, blocks all)
      │
      ├─► A.1  combatModel        ┐
      ├─► A.2  combatStore        │  Wave 1 — pure modules, no React, no THREE
      ├─► A.3  combatSceneLayout  │  5 agents fully parallel
      ├─► A.4  combatLayout       │
      └─► C.1  CardMarker extract ┘
              │
              ├─► B.1 shell ─► B.2 header ─► B.6 staging   ┐
              ├─► B.3 canvas+camera ─► B.4 backdrop        │  Wave 2 — 4 agents
              ├─► C.3 hands ─► C.4 modules                 │
              └─► E.1 fixtures                             ┘
                      │
                      ├─► B.5 unit slots  ─┐
                      └─► C.2 card slots  ─┘   Wave 3 — 2 agents (both need B.3+B.4+E.1)
                              │
                              ├─► D.1 controller ─► D.3 ghost+highlights  ┐
                              └─► D.2 hit test + release rules            ┘  Wave 4 — 2 agents
                                      │
                                      └─► D.4 halfExtentX interaction test
                                              │
                                              └─► E.2 debug menu ─► §8 closing phase
```

**Practical sizing:** Wave 1 is five small, highly-testable, fully independent tasks — the ideal
opening for a team. Wave 2 is where the wall-clock goes. Wave 4 must be serial-ish: D.3 renders what
D.2 decides.

**E.1 (fixtures) is on the critical path for Wave 3**, not an afterthought. B.5 and C.2 have nothing
to render without it. Schedule it in Wave 2 even though it is trivially small.

---

## 5. The three defects this plan is most likely to ship

Not generic advice — these are specific to what docs 03/04/06 specify.

### 5.1 `selectStaging` allocating per call (**H3** — crash-class)

Doc 06 §1 specifies `selectStaging(s, side): CombatUnit[]`. The obvious implementation —

```ts
// WRONG — a fresh array per getSnapshot; React 19 + zustand 5 will loop or blank the page
export const selectStaging = (s, side) => s.staging[side].map((id) => s.units[id])
```

— is the exact shape of Iteration 7's blank-page defect. **Store `staging` as ids and derive the
`CombatUnit[]` with a memo keyed on the id array's identity**, or have components subscribe to the
raw `string[]` (a stable reference, since the store only replaces it on a real change) and resolve
units in a `useMemo`. A.2 must land a test that calls the selector twice with an unchanged store and
asserts **referential equality** of the result.

Same rule for `supportersBySide` (doc 06 §2) if it is ever called from a selector.

### 5.2 The geometry being plausibly wrong (**H5**)

Doc 03's seven constants, `rowZ`, `cardColumnX` and `combatGroundPoint` were written against a rough
PNG and have never been rendered. The Iteration 7 lesson is precise: **a fixture that only exercises
the identity case passes while shipping the bug.** So A.3's tests must include:

- **A negative control.** Assert that a *deliberately wrong* formula (e.g. `rowZ` without the
  `(rowCount - 1) / 2` centring, or `cardColumnX` using a per-row max instead of a battle-wide one)
  **disagrees** with the real one on a stated number of cases. If the negative control *agrees*, the
  test is not discriminating and neither is the real test.
- **Non-identity cases everywhere.** `rowCount` ∈ {1, 2, 3, 5}; supporters ∈ {0, 1, 4} per side;
  asymmetric sides; aspect ∈ {0.6, 1.0, 2.4}; `panX` ≠ 0. A test suite that only ever uses
  `rowCount = 3, panX = 0, aspect = 16/9` proves almost nothing.
- **The round-trip** (doc 03 §4) with an **independently written** forward projection — not the
  inverse of the inverse.

And then: **expect the retune** (doc 07 §8, R1). The constants are named exports in one file
precisely so the retune is one edit and the tests, which assert *relationships* rather than
literals, survive it.

> **OUTCOME (A.3): H5 fired — five of doc 03's numbers were wrong, and the negative controls are
> what found them.** A.3 inverted `combatGroundPoint` over the rough mock (which is the measurement
> doc 03 never performed, because it needs doc 03 §4's own projection) and against doc 02 §2's band
> table. `ROW_PITCH` 0.95→1.05, `CARD_PITCH` 0.62→**0.96** (1.5× off; two independent samples in the
> mock agree to 4 d.p.), `CARD_W` 0.45→0.60, `COMBAT_DESIGN_ROWS` 4→**3**, and the camera's per-row
> backoff `ROW_PITCH * 0.8`→**`* 2.2`** (the true fit slope is 2.03, so every battle past the design
> size would have overflowed band 3 into the module strip). Full derivations: doc 03 §2.3 / §3.1 /
> §3.4 / §6.1 `CORRECTION` blocks.
>
> The mutation results are the part worth copying. Reverting **all five** numbers to doc 03's
> originals leaves 65 of 67 tests green — only the band-3 fit test and the backdrop test catch it.
> Conversely, retuning `CARD_PITCH` back to 0.62 *on its own* leaves all 67 green, which is the
> point: the suite pins **relationships**, not values. Every deliberately-wrong formula named in
> §5.2 above was also mutated in and confirmed to fail (`rowZ` uncentred: 4 tests; per-row
> `cardColumnX`: 2; aspect-blind projection: 3; pan-blind projection: 5; flipped `sideSign`: 5;
> flipped `nearestSlot` tie-break: 1). **Do this mutation pass for your own milestone** — it is ~10
> minutes and it is the only thing that tells you whether a green suite means anything.

### 5.3 A three.js material that renders nothing (Iteration 7, measured)

`transparent` combined with a hard `alphaTest` **discards every fragment** once `opacity` drops below
the threshold — opacity is multiplied into alpha before the comparison. This made a preview marker
*fully invisible*, not faint. Relevant to doc 04 §5's dashed candidate outlines and the hover ghost,
both of which are low-opacity. Also: a pulsing provisional token whose floor sits below the
established provisional band reads as "barely visible" even when its base value looks fine.

---

## 6. Definition of done, per milestone

A milestone is done when **all** of these hold. The reuse check is not optional — **H4** is the one
failure mode that survives a fully green suite and gets caught by the repo owner instead.

- [ ] `npm run build` exits 0, `npm run lint` prints nothing, `npm test` all passing
- [ ] `git -C ../ui-console status` is clean and on `main` (**H1**)
- [ ] Only files this milestone **owns** (§3) are modified
- [ ] Every new pure module has a colocated test (doc 07 §5)
- [ ] **Reuse check (H4):** every component doc 02/05 named by path is actually imported and
      rendering — `StagingTile`, `PieceLights`, `Card`, `CardBack`, `CardMarker`, `UnitModel`,
      `unitModelFor`, `computeHandLayout`, `moduleMarkerFile`, `playerColor`. **A placeholder,
      a text label, or a hand-rolled equivalent where one of these was specified is a failed
      milestone.** State in the commit message which of them this milestone renders through.
- [ ] `src/live/importBoundary.test.ts` passes unmodified
- [ ] Any disagreement found between this plan and the code is written back into the plan doc as a
      `CORRECTION` block **in the same commit** (**H6**, Iteration 7's convention)

---

## 7. Verify before trusting (**H6**)

Iteration 7 folded back nine `CORRECTION` blocks because plan docs drift. These specific claims are
worth re-checking in the first ten minutes, because a whole milestone rests on each. Each was true
at plan time — `git log` moves.

| Claim | Check |
|---|---|
| `hud/build/buildModels.tsx` has a private `CardMarker` (doc 05 §2) | `grep -n 'function CardMarker' src/hud/build/buildModels.tsx` |
| `hud/common/staging/StagingTile.tsx` exists and takes a model (doc 02 §2.2) | read its props |
| `moduleMarkerFile(race, type)` and `MODULE_TYPES` (doc 05 §5) | `grep -n 'export' src/hud/build/moduleMarkerIcons.ts` |
| `Card` takes `enlargeAnchor` (doc 05 §4.1) | `grep -n enlargeAnchor src/hud/common/Card.tsx` |
| `CardBack` takes `artOverride`; `state/cardBackArt.ts` exists (doc 05 §3) | both |
| `Modal` takes `placement`/`dismissOnClickAway`/`dismissOnEscape`/`transform` (doc 02 §3) | `ModalPlacement` in `src/hud/common/Modal.tsx` |
| `TopBar`'s menu popover is still the "Not implemented" placeholder (doc 06 §4) | read `src/hud/top/TopBar.tsx` |
| `--z-pop-raised` / `--z-pop-blocking` exist (doc 02 §5) | `grep -n 'z-pop' src/index.css` |
| **`UnitDef.assist` is NOT in this repo's projection** (doc 01 §4) | `grep -rn assist src/` — expected: **no hits**. If there are hits, the gap closed upstream; update doc 01. |
| The wire `BattleFrame`/`Skirmish` shape (doc 01 §2) | `../ui-console/src/core/model/view.ts` — **on `main`** (H1) |
| Baseline 170 files / 3433 tests (doc 07 §1) | `npm test` |

---

## 8. The closing phase — do not skip it, and do the smoke run EARLY

Iterations 6 and 7 both ran a closing phase against the **integrated** branch, because until then
every milestone had only ever seen its own slice. Iteration 7 added one change that *"paid for
itself repeatedly"*: **the live smoke run moved to the front.**

**Run the smoke check as soon as Wave 3 lands** — the moment anything renders — not at the end.
Iteration 7's early run caught two crash-class defects the whole unit suite could not see (a store
selector allocating per snapshot → **blank page on every load**, and a component gated on a
condition that was never true → **never appeared at all**). Both classes are live in this plan:
§5.1 is the first, and `<CombatViewport/>`'s "mounted unconditionally, renders null itself"
(doc 02 §5) is the second.

Then, against `iteration8`, three passes — each its own agent, each its own commit:

1. **Test audit** — is every doc-07 §3 acceptance line actually asserted somewhere, or merely
   claimed? Iteration 6's audit found milestones whose tests tested a neighbouring thing.
2. **Acceptance checklist** — doc 07 §7's 14-step browser script, run for real, written up in
   `live-verification.md` **including what didn't work**. Iteration 6's honesty here (`"the live
   two-seat run never happened"`) is the standard.
3. **Docs sync** — as-built detail into a new `docs/design/ui-design/15-combat-viewport.md`,
   deviations into `08-deviations.md`, a paragraph into `docs/design/summarization.md` with the
   **re-measured** test count (doc 07 §5 estimates ~183 files / ~3660 tests — measure, don't quote).

---

## 9. If you are the first agent on this

1. Read this doc, then [`README`](./README.md), then [`01`](./01-combat-model-inventory.md). Skim
   02–06. Read [`07`](./07-milestones-testing-acceptance.md) §3 for your milestone.
2. Run §7's verify list. Ten minutes; it is how you find out whether the plan still describes the
   repo.
3. Re-measure the baseline (`npm test`) and record it. Doc 07 §1's number is from `d425d23`.
4. Create `iteration8` off `main`. Do Wave 0 (§2) yourself, alone, in one commit.
5. Only then fan out.

**Open the `combat-design-figma-ROUGH.png` and look at it** before building any layout. It is rough,
it is the only visual spec, and doc 02 §2's band proportions and doc 03 §3's columns were both
measured off it. If your render doesn't look like it, your render is wrong — not the PNG.
