# Issue #9 Merge Guide: Special Order Discount and Resource Depletion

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
