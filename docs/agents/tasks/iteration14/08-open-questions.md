# 08 — Open questions

**None of these blocks.** Each states a default to build today. If nobody answers, build the
default and record in the acceptance report that it was taken unanswered — this repo's own
convention (iteration 11 §"Of the plan's eight open questions").

---

## Q1 — Left-cluster order

*"Move the entire resource overview section further to the left"* is unambiguous about direction and
silent about how far. Item 2's deletions alone move it ~330px left. Putting it ahead of the faction
panel moves it a further ~220px, to flush against the LeftRail.

**Default: resource overview first, then faction panel, then Inventory button.** Reasons: it is the
only element the ask asks to move, so it should end up somewhere visibly different; the faction
panel is a static identity badge with no reason to own the leftmost slot; and the Inventory button
is the one *action* in the cluster, so it reads better beside the faction identity than sandwiched
between two data displays.

**If the answer is "keep faction first"**, the change is one line in `BottomHud.tsx` — the cluster's
child order — and nothing else in this plan moves.

---

## Q2 — How the centre cluster learns its bounds

The left and right clusters are anchored to their own screen edges. The centre one has to end where
they begin.

**Default: compute both insets in TypeScript from the same pure size table
(`bottomCardSizes.ts` + `handHoverOvershootPx` + the resource panel's own width), and write them as
inline `left`/`right` styles.** Everything needed is already pure and viewport-derived, so this adds
no measurement and no `ResizeObserver`, and the numbers are testable
([`04`](./04-cards-piles-hand.md) §2.3 is that test).

**Alternative considered and rejected: `ResizeObserver` on the two outer clusters.** It is more
robust to a component growing unexpectedly, but it introduces a layout read on every resize, a
render loop hazard, and — the real objection — it makes the centre cluster's width *unpredictable*
by a test, which is precisely the property [`07`](./07-testing.md) §3.1 needs.

**A third option if the arithmetic proves brittle:** a CSS grid on `.hud-bottom-hud` with
`grid-template-columns: auto 1fr auto`, which gets the same result from the browser for free, at the
cost of the clusters no longer being independently bottom-anchored (they would share a row
baseline). Take this only if the arithmetic option produces a visible mismatch on device; note that
it changes [`02`](./02-architecture.md) §1.2's reasoning, so update that section if so.

---

## Q3 — The exact rest fraction for the hand

**Closed by measurement, not by ruling.** The ask fixes `clusterHover = 0.8` and `cardHover = 1.0`
verbatim but only says *"you don't see the entire cards"* at rest.

`0.55` was derived, not picked: it was the largest fraction for which the hand's resting visible
height (94.7px at 1280×720) cleared `--bottom-h` (120px) with real margin while still showing the
card's art region. The full derivation is [`04`](./04-cards-piles-hand.md) §2.2 and §4.2.

**It was called out here as the number most likely to be retuned after M11 — and it was.** Live
feedback on the shipped hand (*"Also make the overflow of the hand outside of the screen a bit
more"*) moved it to **`0.48`**, alongside a 10% smaller card and a tighter `restOverlap`; the
resting visible face is now 75px of a 156px card at 1280×720. It really was the predicted one-line
change in `bottomOverflow.ts` plus its ported test tables. The band below still holds: anything
between `0.45` and `0.65` keeps the fit invariant true at all four reference viewports; below
`0.45` the hand stops being identifiable, above `0.65` it starts crowding `--bottom-h` at 852×393.
`0.48` sits deliberately in the lower half of that band and not at its edge.

---

## Q4 — The orphaned `workerpool.png`

Item 3 makes `public/assets/resources/workerpool.png` unreferenced.

**Default: leave the file and its `scripts/prep-assets.mjs` entry in place**, and add a row to
`ui-design/10-known-limitations.md`. `scripts/assetDimensions.test.ts` asserts its dimensions, the
"only-permitted-assets policy" table in `ui-design/07-design-tokens.md` lists it, and removing an
asset from the pipeline is a separate, independently-testable change from removing a renderer —
bundling the two makes a failing asset test look like a UI regression.

**If the answer is "delete it"**, it is three edits (the asset, the prep-assets copy list, the
dimensions test) plus the design-tokens table row, and it should be its own commit.

---

## Q5 — A count badge on the non-empty discard pile

Today the discard shows a count **only when it is empty** (`DiscardEmptySlot`); a non-empty discard
renders a bare `<Card>` with no number. So *"move the numbers up on the cards"* strictly has one
subject, the draw pile.

**Default: yes, add one** — a `.hud-draw-discard__count` overlay on the non-empty discard,
positioned identically to `.hud-cardback__count`, reading `localPlayer.discardCount`. With 2/3 of
the card off screen, a pile with no number is markedly less useful than one with, and the two piles
reading differently is a wart the ask's own framing ("the numbers on the cards") implies should go.

**Do not implement it by giving `<Card>` a `count` prop.** That pushes pile-specific chrome into the
one shared card component every surface in this app reuses. The overlay belongs in
`DrawDiscardPiles.tsx`.

---

## Q6 — Hover-enlarge on the in-play strips

Item 5 replaces the strips' current hover-enlarge with hover-lift + click-to-open. That is two
gestures where there was one, on the surfaces most likely to be read *while doing something else*.

**Default: build the ask as written.** Consistency with the hand is worth more than one saved
gesture, and it is what makes the three clusters one mechanism
([`README`](./README.md) commitment 3).

**The recorded fallback, if M11 §5 finds it reads badly:** keep a hover-enlarge on the strips *in
addition to* the lift, gated on `(hover: hover)` so touch is unaffected, at the existing
`ENLARGE_DELAY_MS` of 130 ms or a longer 400 ms. That is `enlargeOnHover={useHoverCapable()}` on
those two call sites and nothing else — a one-line reversal, which is why it is worth writing down
rather than re-deriving.

---

## Q7 — `SELECT_PRESS_MS`

The ask says *"1sec or so"*. `LONG_PRESS_MS` (the existing hover substitute) is 400 ms.

**Default: 700 ms.** It must be clearly longer than 400 — a hand card carries both gates, and two
thresholds within ~150 ms of each other are indistinguishable to a user — and a full second reads as
unresponsive on a surface the player touches repeatedly. 700 is the midpoint that keeps both
properties.

**If the answer is 1000**, it is one constant in `scene/dnd/longPressHover.ts` and one number in
`CardHand.touch.test.tsx`.

---

## Two things this plan deliberately does NOT ask

Recorded so they are not re-opened as questions:

- **Whether to keep `--bottom-h`.** [`02`](./02-architecture.md) §2 decides it: keep the token, keep
  its value, change its documented meaning. Five subsystems depend on the number and only one
  depended on the chrome.
- **Whether to retire the buildable-tile → map drag.** [`01`](./01-current-state.md) §3.2 decides
  it: yes, it dies with the component the ask deletes, and the Build overlay's Staging→map drag is
  the superseding path. What M2 must *verify* rather than assume is which shared symbols survive
  — that is a done-when, not a question.
