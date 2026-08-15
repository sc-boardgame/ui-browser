# Iteration 14 — the bottom bar becomes a floating HUD

**STATUS: plan only, and CLEARED FOR HANDOVER.** No production code has been written for it.
Nothing in this folder has landed; every file path described as "new" does not exist yet.

Baseline: `main` at `5e16dcb` (*"fix(combat): colour units by faction, not by seat index"*).

---

## ▶ If you are an implementing agent, start here

1. **Get a working checkout first.** `npm install` **and** a sibling `../ui-console` checkout —
   `predev`/`prebuild` run `npm --prefix ../ui-console run build`, and nothing here builds or tests
   without it. Then `npx tsc -b --force` (**not** `tsc --noEmit`, which type-checks nothing in this
   repo, and **not** bare `tsc -b`, which reuses a stale cache).
2. **Measure the baseline before you touch anything.** `npm test`, and write the number into
   [`07`](./07-testing.md) §1. Do not quote a figure carried in this folder or in
   `docs/design/summarization.md`; `main` has moved since both were written.
3. **Run `node docs/agents/tasks/iteration14/verify-geometry.mjs`.** No install needed. It prints
   every layout number this plan asserts, and it is the seed for three of the test files
   [`07`](./07-testing.md) §4 asks for. **Port its assertions; do not re-derive them by hand** — a
   hand-computed draft of those tables contained four errors, which is why the script exists.
4. **Read [`01`](./01-current-state.md) §4 before anything else.** It is the list of everything
   OUTSIDE `hud/bottom/**` that reads the bottom bar's geometry — six consumers, four of them with
   tests that assert exact pixel numbers. That list, not the visual redesign, is where this
   iteration's risk lives.
5. **Take one milestone.** [`06`](./06-milestones.md) §2 gives each one its owned files and a
   falsifiable *done when*; §4's collision map says who you may run beside. **M1 runs alone** — it
   owns the shared layout tokens and the container every other milestone renders into, and this
   repo's history (iteration 11's M3×M7, iteration 12's M2×M4) is what that rule is made of.
6. **Do not wait on an open question.** [`08`](./08-open-questions.md) has no blockers: every one of
   Q1–Q7 states a default to build today, and Q3 is closed by measurement rather than by ruling.
7. **One thing no test can close.** Whether a hand of large, overflowing cards is actually usable
   with a finger on a real phone. That is M11, and [`07`](./07-testing.md) §5 is the script. Run
   `npm run dev -- --host` and open the LAN URL on the device.

---

## The ask

Quoted verbatim, because four of the six items contain a constraint that is easy to lose in
paraphrase.

> 1. Remove the bottom bar entirely (the background). The map viewport should be extended to the
>    bottom of the screen. The ui elements currently in the bottom bar "float" over the map
>    viewport.
> 2. Remove the "Buildable units" section completely (only keep the inventory button). Remove the
>    module slots completely.
> 3. Refactor the resource overview: Remove the workerpool bg entirely. Make the gas field appear
>    BELOW the crystal field. Above the crystal field (relatively small): left: partly greyed out
>    worker icon with a number over it (not available worker pool), right: worker icon with number
>    over it (worker pool). Show "Available workers" and "Unavailable workers" when hovering over
>    the respective area. Move the entire resource overview section further to the left.
> 4. Cards: Make ALL cards that appear in the "bottom bar" much larger.
>    **Piles:** Move the "Draw" and "Discard" Descriptions above the piles. Move the numbers up on
>    the cards aswell. The piles should not be fully in picture — the pile cards should "overflow"
>    the screen on the bottom by ~2/3.
>    **Hand:** This is a big refactor. The hand cards need to be bigger aswell. The goal is to
>    achieve a similar card hand as in magic the gathering arena (see
>    [`rp38ieqh1gca1.png`](./rp38ieqh1gca1.png)) though not quite as big. The card hand should still
>    be placed further right on the screen next to the piles (not centered) so we leave enough space
>    for play-area cards. By default, (similar to the piles) the card hand overflows out of the
>    screen — so you don't see the entire cards. When hovering over the general area of the hand,
>    all cards should be moved slightly up so they are *almost* fully visible (still a slight
>    overflow out of the screen, 4/5 visible). However, the individual card that is hovered over,
>    should appear even higher so it is fully visible (no overflow). Clicking the card opens it in a
>    prominent display (already implemented, however this prominent display position should be
>    fixed, currently it is slightly relative to the cards position in the hand).
>    **On mobile:** tapping the general card hand area once: same effect as hovering over the
>    general card area with the mouse. Pressing and holding on a specific card (1sec or so) opens
>    the prominent display. On mobile, the "hover over specific card" effect is not needed.

A fifth item was added after the first reading of this plan, and it is treated as a first-class
requirement, not an appendix — it is what turns "the hand overflows" into a **general mechanism**
rather than a one-off:

> 5. In-play cards (like event cards or specific technology cards) should have an overflow out of
>    the screen by default aswell. When hovering over them they are slightly moved up, when clicking
>    them (press+hold on mobile) they have the same prominent display as the hand cards (fixed
>    position).

And one piece of context, supplied as a screenshot of the bar as it stands today:

> [`bottombar_current.png`](./bottombar_current.png)

### What the screenshot shows, and why it matters

Left to right at ~1900px wide: the faction badge + `player1`, the **Inventory** button, an 11-tile
**buildable units** grid (item 2 deletes it), three red **module slots** (item 2 deletes them), the
**resource overview** (worker-pool strip on top, crystal + gas side by side below — item 3 rebuilds
it), then **a screen-wide empty gap**, then the **hand** as a stack of near-invisible slivers, the
**draw** pile with its `10` badge, and an **empty dashed discard slot**.

Three things are worth reading off it directly, because each one is a design input:

- The empty gap is `EventCardsInPlay`, the bar's only `flex-grow: 1` element, with nothing in it.
  Once item 5 lands it is a real content strip, not a spacer — see [`02`](./02-architecture.md) §3.
- The hand is unreadable at rest, by design (`restOverlap: 0.85` — a 15% sliver each). Item 4 is not
  a tweak to that; it is its reversal.
- The whole bar is one `display: flex` row `--bottom-h` tall with a gradient background. Item 1
  deletes the background and the height; [`02`](./02-architecture.md) §2 explains why the *token*
  survives anyway.

---

## Four commitments read out of the ask

Every decision in this plan is resolved against these, rather than against precedent.

1. **The map goes to the bottom edge.** No chrome, no background, no border between the map and the
   bottom of the screen. HUD elements sit *on* the map.
2. **Overflow is the design, not a failure.** Three card clusters (piles, hand, in-play) deliberately
   hang off the bottom edge and are pulled up by interaction. This is the opposite of iteration 13's
   *"we generally want to avoid overflow"* — and knowingly so; see the box below.
3. **One mechanism, three surfaces.** The piles, the hand, and the in-play strips are the same
   thing at three settings, and the prominent display is one component with one position. If this
   iteration ships three implementations of "a bottom-anchored card cluster that lifts on hover",
   it has failed, whatever it looks like.
4. **Desktop ≥1280×720 is the design target; the phone must still work.** Iteration 13's `--ui-scale`
   machinery is load-bearing and is not to be bypassed. Every new pixel constant is authored at
   `--ui-scale: 1` and scaled at the point of use, exactly as
   [`03-scaling-and-fit.md`](../iteration13/03-scaling-and-fit.md) §2.5 prescribes.

> ### ⚠ This iteration deliberately contradicts iteration 13
>
> Iteration 13's ask was *"we generally want to avoid overflow and rather have things be smaller"*,
> and it built `--ui-scale`, `overflow-x: auto` on the bar, and a fit test
> (`bottomBarScaling.test.ts`) whose central assertion is **"every segment fits inside
> `--bottom-h`"**.
>
> Item 4 makes that assertion false on purpose. Do not "fix" the failing tests by shrinking the
> cards back. [`07`](./07-testing.md) §3.1 specifies the *replacement* invariant — **every cluster's
> RESTING VISIBLE height fits inside `--bottom-h`** — which is falsifiable in the same way, holds at
> all four reference viewports with the size table in [`04`](./04-cards-piles-hand.md) §2, and is
> the reason that table has the numbers it has.
>
> What iteration 13 built that this iteration keeps, unchanged and unbypassed: `--ui-scale` and
> `scaledPx`, safe-area insets, `beginPointerSession`, `useLongPressHover`, the
> `@media (hover: hover)` guard on every `:hover` rule, and `phoneViewport.ts`'s single definition of
> "phone-sized".

---

## Scope

**In scope** — the six items above, and nothing else in the bottom band.

**Explicit non-goals**, listed because each is a plausible thing to reach for while in these files:

- ❌ Card→map drag (playing a card from the hand). It is a long-standing documented TODO seam
  (`CardHand.tsx`'s header, `DragKind = 'card'` in `uiStore.ts`). Making the hand usable makes it
  *tempting*; it is still out of scope, and the seam comment stays.
- ❌ Any change to what the piles or the in-play strips MEAN. `discardTopId`'s
  "deterministic representative, not a true top card" semantics (`projectView.ts`) is untouched.
- ❌ Any change to the Build/Inventory overlay's own three-panel layout. Item 2 keeps the Inventory
  *button*; the overlay it opens is not in scope. (One exception, forced and named:
  `mapDropBandPx`'s bottom edge — [`02`](./02-architecture.md) §2.3.)
- ❌ Re-tuning `--bottom-h`, `--topbar-h`, `--rail-w` or `--ui-scale`'s formula. Their *values* stay
  byte-identical; only `--bottom-h`'s documented *meaning* changes ([`02`](./02-architecture.md) §2).
- ❌ A mobile-only layout. The phone gets one compaction rule ([`02`](./02-architecture.md) §5), for
  the same reason iteration 13 admitted four: at that width there is nothing left to compose around.
- ❌ Resurrecting the arc/droop/reachability math iteration 2.1 deleted from `handLayout.ts`. The
  MTG-Arena reference is about SIZE and OVERFLOW, not about a curved fan — see
  [`04`](./04-cards-piles-hand.md) §4.4.

---

## The documents

| | |
|---|---|
| [`01-current-state.md`](./01-current-state.md) | What exists today: every file in the bottom band, and — §4 — the six out-of-area consumers of its geometry. Read §4 first. |
| [`02-architecture.md`](./02-architecture.md) | The floating-HUD container, the `--bottom-h` reserve-band contract, and the one shared overflow primitive all three card clusters are built from. |
| [`03-resource-overview.md`](./03-resource-overview.md) | Item 3, in full: what is deleted, the new two-row composition, the height arithmetic that makes it fit. |
| [`04-cards-piles-hand.md`](./04-cards-piles-hand.md) | Items 4 and 5: the card-size table, the piles, the hand, the in-play strips. |
| [`05-prominent-display-and-touch.md`](./05-prominent-display-and-touch.md) | The fixed prominent display, the shared selection model, and every touch behaviour the ask names. |
| [`06-milestones.md`](./06-milestones.md) | Twelve milestones, owned files, done-when, dependency graph, collision map, hazards. |
| [`07-testing.md`](./07-testing.md) | The replacement fit invariant, which existing suites break and how, the device script. |
| [`08-open-questions.md`](./08-open-questions.md) | Q1–Q7. None blocks; each states a default. |
| [`verify-geometry.mjs`](./verify-geometry.mjs) | **Runnable.** Prints every layout number this plan asserts, at all four reference viewports. Port it into tests; do not re-derive. |
| [`bottombar_current.png`](./bottombar_current.png) · [`rp38ieqh1gca1.png`](./rp38ieqh1gca1.png) | The bar as it stands today; the MTG-Arena reference the ask cites. |

---

## The six items, mapped to milestones

| Ask | Milestone(s) | Doc |
|---|---|---|
| 1 — remove the bar, map to the bottom edge | **M1** | [`02`](./02-architecture.md) §1–§2 |
| 2 — delete buildable units + module slots, keep Inventory | **M2** | [`01`](./01-current-state.md) §3, [`06`](./06-milestones.md) M2 |
| 3 — resource overview rework | **M3** | [`03`](./03-resource-overview.md) |
| 4 — bigger cards; piles overflow 2/3, labels above, numbers up | **M4**, **M5** | [`04`](./04-cards-piles-hand.md) §2–§3 |
| 4 — the hand (size, overflow, two hover tiers) | **M4**, **M6** | [`04`](./04-cards-piles-hand.md) §4 |
| 4 — prominent display becomes position-fixed | **M8** | [`05`](./05-prominent-display-and-touch.md) §2 |
| 4 — mobile: tap-to-lift, hold-to-open, no per-card hover | **M9** | [`05`](./05-prominent-display-and-touch.md) §4 |
| 5 — in-play cards overflow, lift, open | **M4**, **M7** | [`04`](./04-cards-piles-hand.md) §5 |
