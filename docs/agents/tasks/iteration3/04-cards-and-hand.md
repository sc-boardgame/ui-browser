# Stream D — Card display & hand polish

Two DOM/CSS fixes. No engine-contract change. Pure position math is unit-tested.

---

## D1 — Lift prominently-displayed cards higher

**Ask:** every prominently-displayed card — the hover-enlarge of any `<Card>` (event cards in play,
discard) **and** the click-enlarge of a hand card (`forceEnlarged`) — should appear **a little
higher** on screen, so the lower play-area UI (other cards, piles, panels) stays clickable underneath
the enlarged overlay.

**Cause:** `Card.tsx` positions the enlarged overlay via `computeEnlargedPosition` (in
`cardPosition.ts`), which centers the enlarged box on the **preview's center** and clamps on-screen.
For cards that live at the bottom of the screen (the hand, event cards, discard), that center is low,
so the enlarged card sits low and covers the lower play area.

**Fix — add an upward lift to the enlarged position:**
- Extend `computeEnlargedPosition(previewRect, viewport, enlargedSize, margin?, liftPx?)` with a new
  `liftPx` (or `liftFraction`) parameter: after computing `idealTop = centerY - height/2`, subtract
  the lift **before** clamping, so the box floats above the preview but is still clamped fully
  on-screen (never off the top). Default `liftPx = 0` keeps existing callers unchanged.
- `Card.tsx`: pass a lift when enlarging — enough to clear the bottom bar / lower play area (e.g.
  `liftPx ≈ enlargedHeight * 0.35`, or a fixed value tied to `--bottom-h`). Apply it to **both**
  triggers (hover-enlarge and `forceEnlarged`) since they share `computeEnlargedStyle`. Consider
  making the lift a module constant (`ENLARGED_LIFT_PX`) next to the existing `ENLARGE_DELAY_MS`
  group rather than a literal.
- The clamp already guarantees the box never leaves the viewport, so the lift just biases it upward
  within the on-screen range — a card near the top won't be pushed off-screen.

**Optional but recommended:** the enlarged overlay currently has `pointer-events: auto`. Lifting it
is the primary fix, but if the enlarged card of a *hovered* event/discard card still overlaps a
clickable element, consider `pointer-events: none` on the **hover** enlarge overlay (the preview
already owns the hover; the big image is decorative), while keeping `pointer-events: auto` on the
**click-selected** hand card overlay (which the click-away logic in `CardHand` relies on). Only do
this if a screenshot shows a real overlap after the lift — don't change event handling speculatively.

**Tests (`cardPosition.test.ts`):** add cases asserting `liftPx` moves `top` up by exactly `liftPx`
when unclamped, and that the clamp still prevents `top < margin` (a large lift on a top-of-screen card
does not push it off-screen). Keep the existing centering/clamp cases green.

**Acceptance:** hovering an event/discard card and clicking a hand card both show the big card
noticeably higher, with the lower play-area cards/piles still visible and clickable beside/below it.

---

## D2 — Isolate the hand's hover-expand from its neighbors

**Ask (verbatim intent):** hovering the hand currently drags the event-card section to the left,
which looks wrong. Instead:
1. the hand region may enlarge, but **not only to the left** — it should expand **both** directions;
2. move the **entire hand area a bit further left** so its expansion doesn't collide with the
   draw/discard piles;
3. **other elements (event cards, piles) must not move** when the hand expands.

**Cause:** `CardHand.tsx` recomputes `containerWidth` for each state (rest vs. hover) and the hand is
an **inline flex item** in `BottomBar`'s right cluster (`[divider][CardHand][divider][DrawDiscard]`).
On hover the container grows wider → the flex row reflows → the divider + `DrawDiscardPiles` shift and
the whole right cluster pushes left, dragging `EventCardsInPlay` with it. The growth is also
one-sided because the flex item grows to the right within its slot.

**Fix — take the hover-expansion out of layout flow (fixed slot + overflowing, centered fan):**
- **Fix the flex slot width.** Give the hand's outer container (`.hud-hand`) a **fixed** width equal
  to the *rest* fan width (its normal footprint) and `overflow: visible`. The container's flex
  footprint then never changes between rest and hover, so no sibling reflows (fixes #3).
- **Expand symmetrically.** Inside that fixed container, keep the `.hud-hand__fan` centered
  (`left: 50%; transform: translateX(-50%)` or the existing centered fan math) and let the *hover*
  step widen the fan **about its own center** so cards spread both left and right beyond the fixed
  container via `overflow: visible` (fixes #1). In `CardHand.tsx`, stop feeding the hover state into
  the flex-affecting `containerWidth` — compute `containerWidth` from the **rest** step only (fixed),
  and let the hovered fan overflow it. The per-card `computeHandLayout(... step ...)` already places
  cards symmetrically about center, so a larger hover `step` naturally spreads both ways; only the
  container sizing needs to stop tracking hover.
- **Nudge the whole hand left.** Add left margin / adjust the right cluster so the hand sits a bit
  further from the draw/discard piles, giving the hover spread room to grow rightward without
  overlapping them (fixes #2). Do this with a CSS custom property (e.g. `--hand-shift-left`) or by
  reordering/margining within the right cluster — not an inline literal. Verify against a screenshot
  that the widest hover fan clears `DrawDiscardPiles`.
- **Event cards must not move.** Because `EventCardsInPlay` is a separate flex child, once the hand's
  slot width is fixed it will already stop moving. Confirm there is no `flex-grow` on the hand causing
  residual reflow; if needed, give the hand `flex: 0 0 <rest-width>`.

**Do not** reintroduce the retired MTG-Arena centered overlay — the hand stays inline; this is purely
about making its hover spread overflow instead of reflow.

**Tests:** the fan geometry is already covered by `handLayout.test.ts`. Add/adjust a test asserting
the **container width is computed from the rest step only** (i.e. `containerWidth(hover)` ===
`containerWidth(rest)`) — extract that width calc into a tiny pure helper in `handLayout.ts` if it is
currently inline in the component, so it is testable. Assert the hovered fan's outermost card
`translateX` exceeds half the container width (i.e. it overflows symmetrically).

**Acceptance:** hovering the hand spreads its cards a little, symmetrically about the hand's center,
without moving the event-card section or the draw/discard piles; the widened fan does not overlap the
piles.

---

## Files touched (Stream D)

| File | Change |
|---|---|
| `src/hud/common/cardPosition.ts` (+ test) | `liftPx` param + upward bias before clamp (D1) |
| `src/hud/common/Card.tsx` | pass `ENLARGED_LIFT_PX` on both enlarge triggers; optional hover-overlay `pointer-events` (D1) |
| `src/hud/common/handLayout.ts` (+ test) | extract rest-only container-width helper (D2) |
| `src/hud/bottom/CardHand.tsx` | container width from rest step only; keep fan centered/overflowing (D2) |
| `src/hud/bottom/CardHand.css` | fixed slot width, `overflow: visible`, symmetric centered fan (D2) |
| `src/hud/bottom/BottomBar.css` + `src/index.css` | `--hand-shift-left`; `flex: 0 0` on the hand slot (D2) |
