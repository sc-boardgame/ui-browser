# Issue #9 Merge Guide: Special Order Discount and Resource Depletion

> **Status: executed and complete (2026-07-27).** All four PRs in §4 are merged in the order given.
> Outcome, and where reality differed from the plan, in [§6](#6-outcome) at the end.

User report: "The special build order does not allow to build something with one less resources. Also resource depletion is not yet implemented / doesn't work on console / ui side - it doesn't give the option to build things."

Both root causes were engine bugs, now fixed. This guide explains what is already merged, what is held, and the exact merge order for the rest.

## 1. What was wrong

### 1.1 Special discount unreachable

`LegalCommandGenerator` hardcoded `useSpecialDiscount=false` on all five construction commands, so rule `SPO-BG-060`'s one-resource discount — correctly implemented in `BuildDecider` — was unreachable by any client.

### 1.2 Force-mining payments not offered

`canonicalPayment` never offered a force-mining payment. In the reported game, player2 had only a fully-worked permanent mineral card, so nothing was affordable and the build menu was empty. A Marine (1 mineral) discounted to 0 should have been offered.

## 2. Already merged

| Repo | PR | Title | State |
|---|---|---|---|
| manager | #7 | Join button opens the game client in a new tab | MERGED to `master` |
| manager | #9 | Seat picker + owner-only "reveal join link" + copyable CLI command | MERGED to `master` |
| ui-console | #3 | shared `core`: `optionLine`/`tallyLine` stop clamping overdraft, label force-mine consequence, export `classifyPayment`/`PaymentOutcome`/`PaymentOption.depletion` | MERGED to `main` |
| ui-browser | #17 | Docs backfill: unnarrated history between Iteration 5 and `main` | MERGED |
| ui-browser | #11 | ConnectBar accepts manager's full join link, not just bare token | MERGED |

## 3. Open and held

| Repo | PR | Title | State | Reason held |
|---|---|---|---|---|
| rulesEngine | #5 | `LegalCommandGenerator` enumerates `useSpecialDiscount`, offering both full-price and discounted candidate | OPEN | Unblocks everything else |
| rulesEngine | #6 | Force-mining payments offered when nothing else is affordable; stacked on #5 | OPEN | Pairs with #5; base branch required |
| ui-browser | #10 | Client path for discount (`selectConstructionPayment`, payment-editor hint, special-order wording) | OPEN | Inert without rulesEngine #5 (short-circuits at one candidate); fixes `placementDrag.ts` corruption only reachable once discounted payments exist |
| ui-browser | #13 | Depletion visibility in HUD + stale `buildStaging.ts` capacity premise; stacked on #10 | OPEN | Pairs with #10; depends on ui-console #3 (already merged) |

## 4. Merge order

The order is load-bearing. Do not skip or reorder steps.

1. **rulesEngine #5 → `main`**
   - Unblocks all UI work.
   - Afterwards: immediately merge rulesEngine #6 (stacked; its base is #5's branch).

2. **rulesEngine #6 → `main`**
   - Base branch now exists.
   - Note: do not delete the branch when merging #5 (see §5 warning below).

3. **ui-browser #10 → `main`**
   - Only meaningful once rulesEngine #5 is live.
   - Fixes `placementDrag.ts` `consume()` corruption (two bugs found while verifying empty-payment case).
   - 2183 tests added/updated (total 2183 across 118 files).

4. **ui-browser #13 → `main`**
   - Base branch now exists (#10 merged).
   - Depends on ui-console #3 (already satisfied).
   - Adds resource depletion badges to modal and compact panel, and `classifyStaging` visibility in build staging.
   - 2220 tests total (119 files).

## 5. Warnings

### 5.1 Stacked PR retention

**Do not use `--delete-branch` when merging a PR that is the base of another PR.** GitHub closes the stacked PR instead of retargeting it. A closed PR whose base branch is gone cannot be reopened or retargeted; it must be recreated. This happened once here (manager #8 → #9); do not repeat it.

### 5.2 Conflict resolution

ui-browser #10 and #13 both touch:
- `docs/design/summarization.md`
- `docs/design/ui-design/09-testing.md`

These files were changed by #17 and #11 on `main`. Expect textual conflicts. Resolve by hand and verify test counts:
- `main` is currently at 118 files / 2151 tests.
- #10 brings it to 118 files / 2183 tests.
- #13 brings it to 119 files / 2220 tests.
- Verify with `npm test` rather than trusting any number in a doc.

### 5.3 Untested end-to-end flow

The manager↔browser seat flow has **never been driven end-to-end against a real deployment**:
- Manager's reveal is tested at service/DB layer (no Nitro route-test harness in that repo by design).
- ConnectBar fix (#11) was verified live with a hand-built link, not one produced by the manager's own UI.

Worth one manual pass before declaring the fix complete.

## 6. Outcome

All four PRs merged in the §4 order on 2026-07-27. rulesEngine #5 and #6 had already landed;
ui-browser #10 merged at 17:30 UTC (branch retained, per §5.1, because #13 was stacked on it), then
#13 was retargeted to `main` and merged at 17:36. Both branches are now deleted; no issue-#9 PR
remains open. `main` is green: `npm run build` clean, `npm run lint` silent, `npm test` all passing.

Two things differed from the plan:

- **Test counts are higher than §5.2 predicted, and the predictions were not wrong — they were
  measured on branches that forked before PR #11.** #10 and #13 both predate #11's seat-join work
  (one file, `seatInputParse.test.ts`, 21 tests), so every count in this guide is 21 tests / 1 file
  low once merged. As landed on `main`: #10 → **119 files / 2204 tests**, #13 → **120 files / 2241
  tests** (the guide predicted 118/2183 and 119/2220, which is exactly what each branch measured in
  isolation). The design docs now carry both numbers, branch and merged, so neither reads as an
  error later.
- **#10 needed no conflict resolution; #13 carried all the docs.** §5.2 expected textual conflicts
  in both PRs, but #10 turned out to be code-only (17 files, none under `docs/`). All three
  conflicts — `summarization.md`, `09-testing.md`, `11-console-panel.md` — were in #13 and were
  resolved by hand: `main`'s history kept ahead of the issue-#9 narrative, and #13's `§11.14`
  renumbered to `§11.17` because `main` had meanwhile claimed 11.14–11.16.

Docs corrected while resolving, since the sibling PRs merged after #13's docs were written: every
"open and unmerged as of this writing" claim about rulesEngine #5/#6, ui-console #3, and manager
#7/#9 (`06-data-contracts.md`, `08-deviations.md`, `10-known-limitations.md`,
`11-console-panel.md`, `13-build-modal.md`, `summarization.md`) now reads as merged.

§5.3 still stands: the manager↔browser seat flow has **not** been driven end-to-end against a real
deployment, and issue #9's own fix has not been exercised live against a server built from released
sibling artifacts rather than local checkouts. That manual pass is still outstanding.
