# 05 — Milestones, test bar, live verification, acceptance

## 0. If you are starting today

Three things can begin immediately, in parallel, by different people, and none of them depends on
any decision still open:

| Do now | Why first |
|---|---|
| **U0** — the `UnitId.owner` mirror fix ([doc 13](./13-upstream-and-mirror-work.md) §1) | A latent correctness regression already merged upstream. It is not Iteration-6 work; it just happens to also block M21 |
| **U1** — raise the `technologyDeck` un-redaction PR (doc 13 §2) | It is another repo's review cycle. Raising it on day one costs nothing and it blocks M23 |
| **M1** (part one) and **M6/M7** (part two) | Small, self-contained, independently verifiable on screen, and file-disjoint from each other |

Everything else keys off the dependency tables below. **Read [the README](./README.md) first** —
it carries the scope boundaries and the decisions that were taken during review, several of which
reverse earlier ones.

## 1. Milestone sequence

| M | Contents | Depends on | Landable alone? |
|---|---|---|---|
| **M1** | **A1** per-unit drag identity + **A4** the §12.4.1 doc correction | — | Yes — on its own it already removes the N-row chooser, the loudest defect |
| **M2** | **A2** illegal-drop toast | — (file-disjoint from M1) | Yes |
| **M3** | **A3** legal-destination highlight | M1 (reads `memberIndex`) | Yes |
| **M4** | **Stream B** Retreat drag + the §3 shared resolver | M1 | Yes |
| **M5** | **Stream C** `UseRecall`, then `LiftBase` | M4 (the resolver) | `UseRecall` yes; `LiftBase` is the designated drop-if-long item (doc 04 §3.4) |

**Land M1 first and alone.** It changes `DragState`/`DragPayload`/`matchUnitDrop`'s shapes, which
M3, M4 and M5 all build on; doing it later means touching the same four files twice and resolving
conflicts that never needed to exist.

M2 can run in parallel with M1 by a second implementer — it touches `hitTest.ts`,
`useDragToken.ts`'s `else` branch and one new `liveGestures` function, none of which M1 edits.

### Part two (Streams D–G)

| M | Contents | Depends on | Landable alone? |
|---|---|---|---|
| **M6** | **D2** modal heights stop overlapping the bottom bar | — | Yes — two constants + a CSS var; the cheapest item in the iteration |
| **M7** | **D1** build/resource modals auto-open on a Build order | — | Yes — one line in an existing effect |
| **M8** | **G** the reusable confirm modal | — | Yes, but it has no consumer until M10 |
| **M9** | **E** the Commands area (pass / draw / decline prompts; Tier 2 is effectively empty — doc 07 §4) | — | **Yes, and this is the milestone that delivers most of part two's value** |
| **M10** | **F** entity-click destroy (chooser row → confirm → submit) | M8, **M1** | No — needs M1's per-unit identity *and* its pointer-up split |
| **M11** | **E**'s inline Strategy menu (doc 07 §4(b)) | M9 | Yes — the one genuinely new widget in Stream E; drop it first if the iteration runs long |

**M6 and M7 are good first commits** for anyone joining the iteration: small, self-contained,
independently verifiable on screen, and they touch nothing part one touches.

**M9 and M10 are now independent** (the review decision that moved destroy out of the bar removed
the dependency). M9 removes real friction — "pass mobilize step" is currently a console trip — and
is a complete increment on its own; M10 is a convenience for a purely voluntary action. If only one
lands, land M9.

**Stream B's picker (doc 03 §1.1) is the schedule risk in part one**, for the same reason M11 is in
part two: both are new in-HUD editors created by the no-console-redirect decision, and both have a
documented fallback that must be *recorded* if taken.

### Part three (Streams H–J)

| M | Contents | Depends on | Landable alone? |
|---|---|---|---|
| **M12** | **H1** the page-cursor generalization (`BuildPage` → `OverlayPage`, doc 10 §2) | — | Yes — and it should be, it is the regression risk for the shipped Build pages |
| **M13** | **H2** Technology page + cart kind + cost + `PurchaseTechnology` submit + `PassResearchStep` | M12 | Yes — ships with placeholder card faces |
| **M14** | **H3** play-area technologies (doc 10 §9) — contract field, projection, catalog, render | M12 | Yes; touches the frozen contract, so fixtures move in the same commit |
| **M15** | **H4** the technology art manifest + `prep-assets` copy step (doc 10 §8) | M13 | Yes — and deferrable; **budget more for this than for M13** |
| **M16** | **I-a** Industrial Strategy payment through the overlay (doc 11 §2–§4) | M12 | Yes — small; unblocks a hard stop in Regrouping |
| **M17** | **I-b** card-funded *discounted* technology purchase (doc 11 §5) | M13, M16 | Yes, but it is the largest single item in part three — see below |
| **M18** | **J1** the Parking Space → **Staging** rename — mechanical, zero behaviour change | — | Yes, and it must be its own commit (doc 12 §2.2) |
| **M19** | **J2** re-tile the three panels: Resources narrower, Staging shorter/left, Inventory wider | M6, M18 | Yes — verify the map drop band survives (doc 12 §2.2) |
| **M20** | **J3** Inventory page 1 (Units): drop the track tabs, full roster grouped by building, locked-vs-unlocked (doc 12 §3.3) | M12, M19, **U2** | Yes — the largest single UI piece of Stream J. U2 is needed for the Guardian/Archon unlock path |
| **M21** | **J4** the shared `<inPlay>/<total>` + cost readout across all pages | M19, **U0**, **U2** | No — U0 (`UnitId.owner`) and U2 (projected `componentCount`s) are both hard prerequisites |
| **M22** | **J5** Inventory page 2 (Buildings/Modules/Base) rostered from the catalog, "Max Level", module caps | M20, M21 | Yes |
| **M23** | **J6** Inventory page 3 (Technology) | M13, M21, **U1** | No — blocked on the `technologyDeck` engine PR |

### Upstream / mirror (doc 13) — sequence these against part three

| M | Contents | Blocks | Urgency |
|---|---|---|---|
| **U0** | **`UnitId.owner` mirror fix** (doc 13 §1) — `ui-console` `ids.ts`/`view.ts`, then our `projectView.ts` | M21's `<inPlay>` counts | **Do this first, regardless of Iteration 6.** It is a latent correctness regression that fires on the next `server/.engine-ref` bump |
| **U1** | **`rulesEngine` PR: un-redact `Player.technologyDeck`** (doc 13 §2) | M23 | Start it early — it is someone else's review cycle, not ours |
| **U2** | **Projection gaps** (doc 13 §4): `componentCount` ×4, `moduleSpaceLimit`, real `moduleCounts`, tech-unlocked units | M21, M22, and M20's Guardian/Archon correctness | With M21 |
| **U3** | `ui-console` mirror gaps (doc 13 §3): 5 missing rejections, `factionCardPool` accessor, schemaVersion 31→33 | Quality only | Any time |

**U0 and U1 are the two that involve other repos and other people's review time.** Both should be
raised on day one of the iteration even though nothing in part one or two touches them.

**M12 first and alone**, for the same reason M1 goes first in part one: everything downstream reads
its type, and doing it later means touching the same three files twice.

**M15 is the one to cut if the iteration runs long.** The purchase flow is complete and demoable
without it — a technology with no verified art renders `<Card>`'s placeholder face, which is the
repo's standing honest-absence policy, not a broken state. Cutting it is a *scope* decision to
record, not a quality failure.

**M17 is the second one to cut**, and for a better reason: the console's `ResolutionEditor` already
handles the card-funded purchase today (imperfectly, but it works), whereas Industrial Strategy's
payment (M16) has **no map/HUD surface at all** and blocks Regrouping Steps 1–7 until answered. So
if only one of the two lands, land M16 — even though M17 is the one the brief described.

## 1.1 Collision map — read this before splitting work across implementers

The dependency tables say what must land *before* what. This says what must not be edited *at the
same time*. Four files are touched by streams that are otherwise independent:

| File | Touched by | How to avoid a collision |
|---|---|---|
| `src/live/commandBridge.ts` | A (`matchUnitDrop`), B (retreat), C (recall/lift), F (destroy), H (technology), I (strategy) | **Additive only** — every stream appends its own matcher. The single shared edit is A1's `memberIndex` on `matchUnitDrop`'s gesture; land M1 first and the rest never conflict |
| `src/live/liveGestures.ts` | the same six | Same shape: each adds its own `submit*`. The one shared edit is B's `submitUnitDrop` becoming the multi-matcher resolver (doc 03 §3) — **M4 owns that function**; C and F extend it afterwards |
| `src/live/liveReact.ts` | A3 (highlight), E (commands), H (technologies on offer), J (roster/counts) | Additive hooks only. No shared function |
| `src/live/buildStepFlow.ts` | H1 (`OverlayPage`), I (strategy page), J (navigation policy) | **H1 owns the type widening.** I and J must land after M12, never beside it |
| `src/scene/controls/useDragToken.ts` | A2 (drop-miss toast), F (click-vs-drag) | The **only genuine two-writer file.** Both edit the same pointer-up branch, which becomes a three-way split (doc 08 §4.1). Assign both to one implementer, or land A2 first and have F extend it |

Everything else is stream-local. In particular part one touches `src/scene/**` heavily and part
three touches `src/hud/build/**` heavily, with almost no overlap — those two parts are the safest
split between two implementers.

## 2. Test bar

Aggregate of docs 02 §7, 03 §6, 04 §5. The bar is the repo's standing one
(hookup guide §4.4), restated for the two places this iteration is most likely to regress:

- **Every new matcher gets colocated pure tests in `commandBridge.test.ts`** against a hand-built
  legal set + `ProjectionIndex` fixture. Not optional: these tests are the proof that a matcher
  only ever *selects* a command, never constructs one.
- **Every deferral in doc 04 §4 gets a row in `10-known-limitations.md`** in the same commit that
  decides it.
- **No pre-existing test may be edited to accommodate a change.** If one fails, the mock-mode
  gating is wrong (hookup guide §4.5). Fix the gate.

Three specific tests are load-bearing and must not be dropped as "obvious":

1. **The out-of-range `memberIndex` fallback** (doc 02 §7). A stale index must degrade to the
   pre-iteration chooser, never to a map where nothing can be dragged anywhere.
2. **The retreat collapse** (doc 03 §2.3). Without it the chooser can reach tens of rows; a test
   with ~30 hand-built candidates over 3 destinations is the only thing that will catch a
   regression here, because it never fires in a small fixture.
3. **Both `DragKind` unions agreeing** (doc 04 §5). They are hand-synced across a deliberate
   boundary; a test is cheaper than the next drift.

### Measured baseline

`main` @ `493716d`, run for this plan, not recalled: **118 files / 2151 tests, all passing**;
`npm run build` exit 0; `npm run lint` silent. **Re-measure at the end and write the real numbers
into `summarization.md`** — several prior iterations shipped with a stale count there, and the
file's own `npm test` note now carries a long correction trail because of it.

## 3. Documentation to update (not optional, and not at the end)

| File | What changes |
|---|---|
| `design/ui-design/12-live-map.md` | §12.4.1 rewritten (doc 02 §5) — state plainly that the previous text was inaccurate, per the file's own correction convention. New subsections for the retreat / recall / lift-base gestures |
| `design/ui-design/10-known-limitations.md` | The "Multi-unit drag batching" bullet **narrowed** (doc 02 §6 — the reason changed); four new deferral rows (doc 04 §4); the retreat-overflow upstream ask (doc 03 §5) |
| `design/summarization.md` | Folder-map entries for anything new; a short Iteration-6 paragraph; the re-measured test count |
| `ui-element-hookup-guide.md` | §5's worked checklist currently uses the `BuildUnit` tile drag as the one end-to-end example — that is a *DOM→scene* drop. Add the unit drag as the **scene-native** counterpart, since it is now the better reference for a gesture that resolves to several possible commands. Also: §1.6 tells implementers to reuse `Modal.tsx` — add a pointer to `ConfirmModal` (doc 09) as the reference for "a `Modal` consumer that must be openable from `live/**`", since the store-in-`state/`, component-in-`hud/` split is the answer to a boundary problem the guide currently only shows being *worked around* (`CommandChooser`) |
| `design/ui-design/13-build-modal.md` | The overlay's new auto-open lifecycle (doc 06 §1) and the shortened placements (§2) — this file owns the build overlay's as-built account |
| `design/ui-design/07-design-tokens.md` | The two new tokens: `--hud-safe-bottom` (doc 06 §2.2) and `--confirm-danger` (doc 09 §4) — this file owns the token table |

## 4. Live verification — the acceptance that actually matters

Unit tests cannot tell you a drag feels usable, and this repo has a documented history of shipping
"finished" work never seen in the running app (Iterations 3, 3.1 and 4 each did; Iteration 5 fixed
the practice by driving a real two-seat game). Repeat that here.

**Setup:** a real Java server + `npm run dev` + two seats (the manager's join link into a second
browser tab, or hotseat). Drive to a Mobilize order actually executing.

**Script — with the console panel CLOSED throughout.** That is the whole point: if the panel has to
be opened, the iteration failed its brief.

1. Reveal and execute a Mobilize order. **Expect:** the moment a unit is picked up, every legal
   destination area highlights (A3).
2. Drag one marine from a 3-marine stack into a legal area. **Expect:** no chooser; the other two
   marines stay visible on the board during the drag (A1); the unit appears in the new area after
   the re-seed.
3. Drag a second marine from the same stack. **Expect:** the same, no chooser.
4. Drag the *same* marine again. **Expect:** no highlight anywhere for it, and a toast on release —
   `movedThisOrder` in action (doc 01 §4.4). **This step is the best single check that the
   highlight is legality-driven and not cosmetic.**
5. Drag a unit onto an illegal area. **Expect:** an honest toast, no silent snap-back (A2), and a
   matching entry in the console's notices.
5b. Pick a unit up and drop it **back where it started**. **Expect:** nothing at all — no toast, no
   command (doc 02 §3.2.1). This is the regression most likely to be introduced by A2 and the
   easiest to miss, because it looks like a no-op either way until you read the toast area.
6. Drag a unit from another planet onto the active planet across an owned transport route.
   **Expect:** a `TransportUnit`; if two routes qualify, a two-row chooser whose rows are
   distinguishable by route.
7. Reach a battle Step 9 retreat. Drag a unit from the contested area to a destination area.
   **Expect:** the `RetreatEditor` opens pre-loaded (doc 03 §1) — *not* a direct submit, *not* a
   30-row chooser (doc 03 §2.3).
8. Confirm the retreat. **Expect:** the units move; the overflow caution copy is visible (doc 03 §5).
9. If M5 landed: a Recall from a distant planet, and a Terran `LiftBase`.

**Part two, same run:**

10. Reveal and execute a **Build** order. **Expect:** the build + resource modals open by
    themselves (D1); neither covers the hand, the draw/discard piles or the compact resource
    summary (D2).
11. Close them with `×` while the Build order is still open. **Expect:** they stay closed — no
    spring-back (doc 06 §1.2). This is the regression an auto-open most invites.
12. Watch the Commands area across a whole round. **Expect:** it is *absent* for stretches, and
    appears with a prompted command when the engine is waiting on you (pass mobilize step, draw
    research cards). **Capture the empty case** — a bar that never disappears is the most likely
    way this ships wrong. Best single demo: `ResearchStep.COMBAT_CARDS`, where the legal set is
    exactly "draw 3 combat cards" + "pass", mutually exclusive and both auto-advancing.
13. Click one of your own units, then an opponent's. **Expect:** yours offers a Destroy row, theirs
    offers nothing at all (silently). Then reach a battle and re-check yours: **no Destroy row**
    (`CannotDestroyDuringBattle`) — the negative case is the one worth capturing.
14. Pick Destroy → confirm modal → Deny, then repeat → Confirm. **Expect:** nothing sent on Deny;
    exactly one command on Confirm.
15. **Click a unit and drag a unit in the same minute.** **Expect:** the click opens the chooser and
    the drag moves it — and a click never produces the "no legal move" toast (doc 08 §4.1). This is
    the interaction most likely to be subtly wrong once A2 and F have both landed.
16. Reach a Retreat and a Strategy choice. **Expect:** both resolve without the console panel ever
    opening (README §5, decision 5).

**Part three, same run:**

17. Execute a **Build** order first and run the whole existing flow (park a unit, pay, place it).
    **Expect:** indistinguishable from before M12. Do this *before* touching research — it is the
    regression check, and doing it after you've seen the new page biases the eye.
18. Execute a **Research** order. **Expect:** at `COMBAT_CARDS` the overlay stays shut and the
    Commands area offers "draw 3 combat cards" / "pass"; on advancing to `TECHNOLOGY` the overlay
    opens **by itself** with the technology tiles and the resource modal beside it.
19. Drag a technology to the Staging area, stage workers onto resource cards, drag it out.
    **Expect:** one `PurchaseTechnology`; the card leaves the cart; the purchase lands on re-seed.
    Then repeat with **too few** workers staged. **Expect:** an honest toast and the item back in
    the cart, not a server round-trip.
20. Buy a technology with a permanent play-area effect. **Expect:** it appears in the play-area
    region next to the event cards after the re-seed.
21. Watch an **opponent's** Research order. **Expect:** your overlay does not open. This is the
    `order.owner` guard, and it is the single easiest thing to get wrong in M12.

**Capture screenshots** into `docs/agents/tasks/iteration6/screenshots/` for at least steps 1, 2, 4,
5 and 7 — the highlight and the toast are exactly the kind of thing that looks right in code and
wrong on screen. Write the run up as `live-verification.md` in this folder, following
[`../iteration5/live-verification.md`](../iteration5/live-verification.md)'s shape.

## 5. Acceptance checklist

- [ ] `npm run build` exit 0; `npm run lint` silent; `npm test` all pass, count recorded
- [ ] Dragging one unit out of a stack of N submits one `MoveUnit` with **no chooser**
- [ ] The other N−1 units stay rendered on the board mid-drag
- [ ] Legal destinations highlight on pick-up and stop highlighting once the unit has moved
- [ ] An illegal drop toasts, and the message asserts no cause the server didn't give
- [ ] Dropping a unit back on its own starting area does **nothing** — no toast, no command
- [ ] **Correction (post-acceptance-audit):** this box previously read *"A retreat drag opens
      `RetreatEditor` through the confirm mailbox — no new editor exists."* That was written before
      the review decisions below it in this same plan, and README §5 **decision 5** — *"No console
      redirects anywhere. This retroactively affects Retreat (doc 03), whose cheapest path was
      `openConfirmFor` → the console's `RetreatEditor`"* — reversed it, requiring `live/hud/RetreatPicker`
      instead. The shipped code follows decision 5, not the stale box: a retreat drag opens the new
      `live/hud/RetreatPicker` (backed by `retreatPickerStore.ts`, mounted at `LiveHud.tsx`), and
      `submitAndReport` intercepts `@type === 'Retreat'` *before* the `commandTypeNeedsConfirm` /
      `openConfirmFor` branch specifically so it never reaches the console's `RetreatEditor`. As-built:
      **a retreat drag opens `live/hud/RetreatPicker` directly — never the console mailbox, and never
      the console's `RetreatEditor`** — and the picker drives core's pure `retreatUnitChoices` /
      `withRetreatUnits`, the same functions the console editor drives, so it is not a second rules
      implementation.
- [ ] The retreat chooser never shows more than one row per (route, destination area)
- [ ] Mock mode: every pre-existing scene/DnD test passes **unmodified**
- [ ] `importBoundary.test.ts` (both `live/` and `console/`) pass unmodified
- [ ] **Correction (post-acceptance-audit):** this box previously read *"No boolean expression
      anywhere restates a rule from `rulesEngine/` (grep the diff for `capacity`, `limit`, `turn`,
      `owner ===` before calling it done)"*, unqualified. The audit ran that grep over the added
      lines of the whole diff (29 hits) and found every hit is a **readout** — displayed, never
      consulted — or a legitimate ownership presentation check, with **one genuine exception**:
      `src/hud/build/buildAvailability.ts`'s `rosteredTrackUnit` —
      `` `const unlocked = unit.level <= builtLevel || techUnlocked.has(unit.unitDefId)` `` — plus its
      supporting read in `src/live/projection/projectView.ts`
      (`outcome.kind === 'PermanentPlayAreaEffect' && outcome.unlock`). Together these restate the
      engine's `ConstructionQuery.unitTypeUnlocked`, and `inventoryUnitDraggability` returns
      `{ draggable: args.unlocked }`, so the comparison **withholds an affordance** (a locked
      Inventory tile is not draggable) — but it decides nothing about whether a command may be
      *sent*: `placementDrag.ts`'s submit path still resolves straight against `liveStore.legal`.
      This exception is deliberate, not smuggled in: doc 12 §3.2 specifies the comparison verbatim
      and §3.3 mandates the locked non-draggable state, and the implementer correctly built **both**
      unlock paths (building level *and* the technology-unlock projection field) so that Zerg
      Guardian and Protoss Archon are not permanently greyed — the single-path version would have
      looked plausible while being wrong in every Zerg/Protoss game. It is recorded as a named
      exception in `10-known-limitations.md` rather than left implicit. **As-built, the box is:** no
      boolean expression anywhere decides whether a command may be **sent** (grep the diff for
      `capacity`, `limit`, `turn`, `owner ===` before calling it done) — **except** the
      `buildAvailability.ts` / `projectView.ts` unlock check above, which gates a build affordance's
      *draggability*, not submission, and is recorded in `10-known-limitations.md`.

      Near-miss worth naming so it isn't mistaken for another instance: `buildingsModulesRoster.ts`'s
      `buildBuildingRoster` computes `maxed = next === undefined` (`next = levels.find(b => b.level
      === builtLevel + 1)`) — an **existence** check (the catalog has no entry for the next level),
      not a hard-coded cap comparison, so a two-level building maxes at 2 without a literal `3`. It
      stays on the readout side of the line. `b.level === builtLevel + 1` does encode "one level at a
      time," which is a rule about catalog shape rather than about what the player may do; it sits one
      step from the line but does not cross it.
- [ ] All four doc 04 §4 deferrals recorded in `10-known-limitations.md`
- [ ] The retreat-overflow upstream ask recorded, with the reason a client-side count was rejected
### Part two

- [ ] Executing a Build order opens the build + resource modals **by itself**; closing them with
      `×` does **not** make them spring back while the order is still open
- [ ] Neither modal overlaps the bottom bar at 16:9 **or** on a short window; the hand, draw/discard
      piles, faction logo and compact resource summary are all fully visible and clickable
- [ ] **D2 only**: the Staging (ex-Parking (now Staging)) modal's height is **unchanged** and the drag band is no
      smaller. Stream J (doc 12 §2.2) changes both deliberately later — check this against D2's commit
- [ ] The Commands area is **absent** when it has nothing to show — verified at a moment when it is
      genuinely empty, not merely assumed
- [ ] A prompted command (e.g. pass mobilize step) appears **without** clicking "Commands"
- [ ] The "Commands ▲" toggle is itself absent while Tier 2 is empty (doc 07 §4)
- [ ] **No destroy buttons exist in the Commands area** (review decision 1)
- [ ] Clicking a unit / base / transport opens the **same chooser popover** planets and order stacks
      use, with a Destroy row; clicking one with no legal action does nothing and shows nothing
- [ ] **Nothing offers a destroy during a battle** (`CannotDestroyDuringBattle`) — the negative check
- [ ] The three-way pointer-up split is right: a drag onto a legal area moves; a click opens the
      chooser; a drag that missed toasts (doc 08 §4.1). **Clicking a unit must never toast**
- [ ] Picking Destroy opens the confirm modal; Deny sends nothing; Confirm sends exactly once
- [ ] No `ownerId ===` / `localPlayerId` ownership comparison anywhere in the destroy diff (doc 08 §2)
- [ ] **No gesture opens the console panel** — retreat, Strategy refinement and destroy all resolve
      in the map/HUD (README §5, decision 5). Any remaining console dependency is *recorded* as a
      known limitation, not left implicit

### Part three

- [ ] The **Build** pages (`UNITS`/`UPGRADES`/`BASE`) render and behave **byte-identically** after
      the page-cursor widening — the whole regression surface of M12
- [ ] Executing a **Research** order opens the overlay by itself at the `TECHNOLOGY` step, and
      **does not** open at `COMBAT_CARDS` or `SPECIAL_CAPABILITY`
- [ ] The overlay does **not** open on another player's Research order (the `order.owner` guard)
- [ ] Technology tiles come from `legal` only — an already-purchased technology never appears, and
      no code filters the catalog to achieve that
- [ ] A technology dragged to the staging area and paid for with staged workers submits one real
      `PurchaseTechnology`; an underpaid one toasts honestly and the item returns to the cart
- [ ] The Next-step button submits `PassResearchStep` on the Technology page, `PassBuildStep` on the
      Build pages
- [ ] A purchased play-area technology appears in the play-area region after the re-seed — with **no
      client-side reading of `TechnologyOutcome`** to decide that (doc 10 §9.1)
- [ ] Technologies with no verified art render `<Card>`'s placeholder face, never a broken `<img>`
- [ ] The technology art manifest's on-disk test **self-skips** without `../assets` (commit `5faa30f`)
- [ ] A technology's cost comes from its **offered command's payment**, not a name→cost lookup
      (doc 10 §5) — verified against the two same-named `Cloaking Field` designs if they are reachable
- [ ] Staging a second technology **replaces** the first; buying one **ends** the Research order
- [ ] **No discount affordance** anywhere on the Technology page (doc 10 §5.0)
- [ ] Reaching Regrouping with an Industrial Strategy card opens the overlay automatically, shows the
      cost read from the card's own effect (not a literal), and offers **Pay** and **Decline**
- [ ] Regrouping Steps 1–7 stay blocked until that choice is answered, and unblock after it

- [ ] A live two-seat run completed **with the console panel closed**, screenshots captured,
      `live-verification.md` written

## 6. Risks, and what to do about each

| Risk | Likelihood | Mitigation |
|---|---|---|
| **The retreat candidate list is larger than expected in a real battle** and the collapse is subtly wrong (e.g. `route` compared as object rather than scalar) | Medium | `RouteId` is a **bare integer** on the wire (doc 01 §6), so `${c.route ?? 'same'}` is a safe key — but assert it in the collapse test with a real numeric route, not a string stand-in |
| **`MobilizeFrame`'s `@kind`/`planet` field names differ** from what doc 04 §2 sketches | Medium | Read them from `sc-console/core`'s frame types before writing the guard; the doc says explicitly not to copy the string |
| **`UseRecall` is unreachable in testing** (needs a Protoss Arbiter + the Recall technology) | High | Accept it: land the matcher with pure tests and mark it *unit-tested only, not live-verified* in the write-up, exactly as `ConnectBar`'s cross-server reconnect path was handled. Do not fake a live claim |
| **The A3 highlight is visually indistinguishable** from the build highlight (both `DROP_HIGHLIGHT_COLOR`) | Medium | They cannot both be active at once (one is a DOM build drag, the other a scene unit drag), so sharing the color is fine — but confirm it on screen in step 1 rather than reasoning about it |
| **Scope creep into the battle UI** via the retreat gesture | Medium | The scope guard in README §4 is explicit: Retreat gets a gesture because its destination is an *area*. Skirmish pairing/support/target are not movement and stay console-only |
