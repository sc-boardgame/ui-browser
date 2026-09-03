*Part of [UI Design — As-Built](../ui-design.md).*


## 5. The card display model

One component owns preview, hover-enlarge, and on-demand loading for **every** card anywhere in the
app — the hand, event cards in play, the discard pile, and (Iteration 11) the event-card tray all
reuse it.

**Iteration 2 — larger playfield cards**: in-play and draw/discard cards were bumped ~25% wider,
centralized in `src/hud/common/cardSizes.ts` (`CARD_W_INPLAY = 72` for `EventCardsInPlay`,
`CARD_W_DRAW_DISCARD = 68` for `DrawDiscardPiles` — both were previously 56/54px), mirrored as
`--card-w-inplay`/`--card-w-draw-discard` custom properties in `src/index.css` for visibility (the
CSS vars are documentation only — components pass plain TS numbers as the `width` prop). Resource
cards (§7 below) are explicitly exempt — they keep their own, smaller sizing.

### `<Card>` (`src/hud/common/Card.tsx`)

- Renders a small **preview** `<img>` (`loading="lazy"`, `decoding="async"`) inside a fixed-size
  `div` (width prop, height derived from `CARD_ASPECT`), plus a lightweight CSS placeholder shown
  until the image is `loaded`.
- On `pointerenter` (after `ENLARGE_DELAY_MS = 130`) or `focus` (immediate, for keyboard/a11y),
  portals a full-quality `<img>` into the shared pop layer (see below), positioned by
  `src/hud/common/cardPosition.ts`'s `computeEnlargedPosition` — centers on the preview's screen
  rect, then clamps so the enlarged box (24% of viewport width, clamped to `[220, 340]`px) never
  overflows the viewport (`margin = 12`px). Collapses on `pointerleave` (`COLLAPSE_DELAY_MS = 100`,
  cancelled if the pointer re-enters either the preview or the portaled overlay) or `blur`.
- **(Iteration 14) `enlargeOnHover` is `false` for the three bottom-HUD card clusters — the hand,
  event cards in play, and technologies in play — and remains the default `true` everywhere else.**
  On those three surfaces a hovered/tapped card lifts (the overflow mechanism below) but does not
  pop the enlarged portal; only a **click** (or a touch hold, §4 below) does, via
  `forceEnlarged`/`enlargeAnchor="prompt"`. This is a deliberate, surface-scoped exception, not a
  change to the default — `ResourceModal`, `EventCardTray`, `CommonPlayArea`, the combat surfaces,
  and `DrawDiscardPiles`' discard card all keep the ordinary hover-enlarge behaviour untouched.
- **Iteration 3, D1 — lifted higher**: `computeEnlargedPosition` gained a `liftPx` parameter
  (default `0`, so every pre-existing caller is unaffected) that subtracts from the computed
  `idealTop` **before** the clamp runs — the enlarged box floats above the preview's center rather
  than being centered exactly on it, while the clamp still guarantees it never leaves the viewport
  (a large lift on an already-top-of-screen card just clamps to `margin`, never pushed off-screen).
  `Card.tsx` passed `height * ENLARGED_LIFT_FRACTION` (`ENLARGED_LIFT_FRACTION = 0.35`) to both
  triggers that share the one `computeEnlargedStyle` call.
- **Iteration 3.1, Stream D2 — top-anchored instead (D1's lift was ineffective)**: a fresh
  screenshot (`iteration3/cards.png`) showed enlarged cards STILL appearing at effectively the
  same height as before D1 — for a preview near the bottom of the screen (the hand, event cards,
  discard), the un-lifted "ideal" top already lands well past the clamp's bottom-anchored max, and
  D1's modest, card-height-relative lift (`~0.35 * ~470px ≈ 165px`) wasn't enough to pull the ideal
  top back under that max, so the clamp kept winning and the box stayed pinned low in practice. The
  fix scales the lift by the **viewport height** instead of the card's own height:
  `ENLARGED_TOP_ANCHOR_FRACTION = 1` (replacing `ENLARGED_LIFT_FRACTION`), fed into
  `computeEnlargedPosition` as `window.innerHeight * ENLARGED_TOP_ANCHOR_FRACTION`. Since the
  pre-clamp ideal top is at most `viewport.height`, subtracting a full viewport height from it
  always drives the ideal top to `<= 0`, i.e. below the clamp's `margin` floor — so the existing
  clamp reliably pins the enlarged card to the **top margin** regardless of card size, preview
  position, or viewport size, rather than depending on a lift magnitude tuned relative to the card.
  A preview already near the top clamps to the same margin either way (no regression). Both
  triggers that share `computeEnlargedStyle` — the hover-enlarge and the hand's
  click-`forceEnlarged` — get this top-anchor, so a hovered event/discard card and a clicked hand
  card now reliably float near the top of the viewport, clearing the lower play-area UI (other
  cards, piles, panels — including the bottom bar's cards) underneath; verified with new
  `cardPosition.test.ts` cases (a bottom-of-screen preview, a mid-screen preview, a top-of-screen
  no-regression check, and a grid sweep asserting the box never overflows the viewport) and a
  screenshot comparison confirming the bottom-bar cards stay visible/clickable underneath.
- Hover/enlarge state routes through `uiStore.hoveredCardId`/`enlargedCardId` — not local
  component state — so only one card is ever enlarged app-wide.

### A third anchor, `'prompt'` — the fixed prominent display (Iteration 14)

`computeEnlargedPosition`'s D2 top-anchor (above) already made the *vertical* position of an
enlarged card effectively fixed — `liftPx = window.innerHeight` drives every ideal top below the
clamp's margin floor, at every viewport, for every card. **Only the horizontal axis actually
varied**, by the hovered/selected card's own fan step — a ~12.6px slide across the old hand's
tight overlap, unnoticeable at that scale but exactly what the ask calls out: *"this prominent
display position should be fixed, currently it is slightly relative to the cards position in the
hand."* Once Iteration 14 raised the hand's own step from ~12.6px to ~50px, that slide would have
become three times as bad if left alone.

`CardEnlargeAnchor` gains a third member, `'prompt'`, alongside the pre-existing `'preview'`
(every ordinary hover-enlarge site) and `'stagingBelow'` (the Build/Staging overlay). Its
geometry, `src/hud/common/cardEnlargeAnchor.ts`'s `promptEnlargedRect(vw, vh, scale)`, is **pure,
DOM-free, and independent of which card was selected or of where its preview sat** — that
independence is the entire feature. Top is pinned via CSS `margin-top: var(--hud-safe-top)` rather
than inside the pure function (the same top/CSS-inset split `phoneTopEnlargedRect` already
established); on a phone-sized viewport it defers to that pre-existing `phoneTopEnlargedRect`
unchanged. Width/height are resolved at the four reference viewports: 1280×720 → 307×474px,
1920×1080 → 460×710px, 1280×600 → 264×408px (height-capped) — none of these moved when the
horizontal anchor did, below.

**Post-testing fix — anchored to the RIGHT edge, not centred.** It first shipped horizontally
centred on the *viewport* (deliberately not the map band, to avoid mirroring `--rail-w` in
TypeScript). Live feedback on that shipped version asked for it to move: *"Make the prominent view
of cards appear on the right side of the screen, not in the center."* `promptEnlargedRect` now
returns `left: vw − width − RIGHT_GAP_BASE_PX * scale`, reusing the exact `--hud-gap` gutter the
right cluster (`CardHand`/`DrawDiscardPiles`) already anchors to (`RIGHT_GAP_BASE_PX = 8`, the same
`8 * scale` shape as the token itself) — the prompt card now reads as part of the same right-edge
composition the hand/piles already establish, rather than a second, differently-spaced margin. At
1280×720, `left` moves from 486.4 (centred) to 964.8 (right-anchored); only the horizontal position
changed, not the width/height table above. This puts the prompt card in the same horizontal band
as the hand/pile cluster, which is not a correctness bug — the overlay paints at `--z-pop-raised`
(45), above the cluster's own stacking, and there is a real vertical gap at every reference
viewport (re-derived, not re-guessed, whenever the hand or this anchor moves — see
`verify-geometry.mjs`'s "hovered hand card vs. the prompt card" block).

`enlargeAnchor="prompt"` is set on four call sites — `CardHand`, `EventCardsInPlay`,
`TechnologiesInPlay`, and `LeadershipCard` (the Setup picker, both its surfaces; §14.2.3) — and
nowhere else; every other `<Card>` keeps `'preview'`, and `StagingModal`/`BuildingModal` keep
`'stagingBelow'`. Selecting **any** card on any of those surfaces opens the prominent display at
the identical rect, which is the ask's actual complaint resolved. The Leadership row is the same
complaint on a different surface, reported later and from a phone (*"the hold for prominent preview
of a leadership card is not in a fixed place for ALL leadership cards"*): three cards side by side,
each enlarging around its own preview, land in three different places.

The click-away/dismiss logic that used to be `CardHand`'s own inline effect is now
`src/hud/common/useCardSelection.ts` — one module-scoped registry of container elements and one
`document`-level `pointerdown` listener, shared by all three consumers (a per-component listener
would be the bug: with three containers, each would only know about its own, and clicking a card
in one cluster could fail to clear, or wrongly clear, another). `uiStore.selectedCardId` itself is
unchanged: a single global slot, correct because only one card is ever prominently displayed at a
time, and selecting a card in a different cluster dismisses whatever was selected before. A
`pointerdown` inside *any* registered container, or inside the portaled `.hud-card-enlarged`
overlay itself, does not dismiss.

A consumer may pass `null` instead of a container ref, and one does: the Setup picker's Leadership
preview row. Registering a container buys exactly one thing — pointerdowns landing back inside the
cluster do not dismiss, because the cluster still has gestures of its own to run (tap-to-lift,
swipe-to-scrub). A surface with no such second gesture wants the opposite, and that row's contract
is literally *"clicking anywhere again should close it"*, a tap on the card that opened it
included. `null` is that policy stated, not a missing argument.

### `useCardImage` (`src/hud/common/useCardImage.ts`)

- Gates loading behind an `IntersectionObserver` (`rootMargin: '200px'`) on the preview element, so
  off-screen/collapsed-hand cards never load — **or** an explicit `prefetch()` call (which `<Card>`
  fires on `pointerenter`, so the enlarge feels instant rather than waiting on scroll-into-view).
- Every load funnels through one **module-level, shared, concurrency-capped queue**
  (`src/hud/common/loadQueue.ts`'s `createConcurrencyQueue(4)`), so many simultaneously-visible
  cards don't all decode at once. An `inFlight: Map<url, Promise>` additionally de-dupes loads of
  the same asset across multiple `<Card>` instances (e.g. a card visible in both a hand sliver and
  the open fan).
- Environments without `IntersectionObserver` fall back to loading immediately (documented as a
  deliberate "load rather than never load" choice).

### The bottom-HUD overflow primitive (Iteration 14)

The hand, the draw/discard piles, and both in-play strips are one mechanism at three settings —
not three separate implementations of "a card cluster that hangs off the bottom edge and lifts on
interaction." The shared, DOM-free module is `src/hud/common/bottomOverflow.ts`:

```ts
export function hiddenPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number
export function visiblePx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number
```

A cluster anchors to the bottom safe-area line; each card is pushed **down**, off the screen, by
`hiddenPx` at the cluster's current `OverflowState` (`'rest' | 'clusterHover' | 'cardHover'`).
Three specs, each a `{ rest, clusterHover, cardHover }` fraction triple (monotone by contract,
1 = fully visible):

| Spec | rest | clusterHover | cardHover | Notes |
|---|---|---|---|---|
| `PILE_OVERFLOW` | 1/3 | 1/3 | 1/3 | Draw/discard piles — quoted from the ask ("overflow… by ~2/3"); static, since a pile has no hover behaviour of its own |
| `HAND_OVERFLOW` | 0.48 | 0.8 | 1.0 | The hand — the two upper numbers are quoted verbatim ("4/5 visible," "fully visible (no overflow)"); `rest` is a *choice*. First shipped at 0.55; a **post-testing live-feedback re-tune** (*"make the overflow of the hand outside of the screen a bit more"*) moved it to 0.48 — see "The hand," below, for the full re-tune |
| `IN_PLAY_OVERFLOW` | 0.7 | 0.9 | 0.9 | Both in-play strips — "slightly moved up" is the whole spec; there is no third tier, because the individual card is reached by click, not hover |

A cluster's own layout footprint is always sized to its cards' **resting** visible height —
`clusterHover`/`cardHover` are transient and pointer-driven, and nothing in the surrounding layout
is ever sized from them.

### Two implementation contracts, made explicit by a round of post-testing fixes

Seven defects were reported from the user testing the shipped build directly in a browser, after
the twelve milestones above had already landed and the suite was green. Four of the seven traced to
the same two underlying rules — not new mechanisms, but contracts this codebase was already relying
on without ever writing down, which is exactly why each one shipped wrong at least once. They are
recorded here because a future implementer extending any of these clusters needs both before adding
a fourth.

**A. Inline styles beat stylesheet `:hover` rules.** Every card cluster here computes its
transform — translate, rotate, the overflow `translateY` — as an **inline style in JS**, not a CSS
class. A plain stylesheet rule like `.foo:hover { transform: ... }` therefore does nothing: an
inline `style` attribute always wins over an external selector, hover or not, with no specificity
contest to even reveal the mistake in review. This bit three independent pieces of work in this
round: the phone compaction block, whose `left: 0; right: 0` stylesheet rule was silently overridden
by the centre cluster's own computed inline insets (see [§3 · Screen areas](./03-screen-areas.md));
the combat hand's new per-card hover lift (`src/hud/combat/CombatHands.tsx`/`CombatHands.css`),
which could not be a `:hover` transform override for the same reason; and, in a different guise, it
is why the pile/in-play-strip bottom-anchor bug below was silently wrong rather than loudly
broken — nothing in the stylesheet was fighting the inline value, the inline value itself was wrong.

**The established idiom, where it applies (an inline transform driven by a hover/interaction
state): the inline `transform` reads a CSS custom property, and the stylesheet's `:hover` rule only
ever sets that property** — never the transform itself. `CombatHands.css`'s fix is the canonical
example: the card's inline `transform` includes `calc(-50% + var(--combat-hand-hover-lift, 0px))`;
the rule `.hud-combat-hands__card:hover { --combat-hand-hover-lift: -24px; }` (wrapped in
`@media (hover: hover)`, since touch has no hover to get stuck) only ever changes the custom
property, which the browser then substitutes into the already-applied inline value. The `0px`
default is also the `var()` fallback, so an environment with no stylesheet at all (jsdom in a unit
test) degrades to no lift rather than a CSS parse hazard. The phone-compaction and pile/in-play
cases could not use this exact pattern (there is no hover state to gate a custom property on — the
value is decided once per render, not toggled by the pointer), so each was fixed by moving the
decision into the same TypeScript module that already computes the inline style, rather than
reaching for a second stylesheet rule that would only repeat the mistake.

**B. The bottom-anchor contract for the overflow primitive.** `bottomOverflow.ts`'s
`hiddenPx`/`visiblePx` pair only means what its own diagram says — `translateY(0)` = "fully
visible, flush with the anchor line" — if the card's DOM structure is a two-layer **frame/shift**
split: an outer **frame**, sized to the cluster's RESTING `visiblePx` (its on-screen layout
footprint, `overflow: visible`), and an inner **shift**, `position: absolute; bottom: 0` inside the
frame, carrying `translateY(hiddenPx(...))`. Bottom-anchoring the shift is load-bearing, not
cosmetic: put a full-height card in normal flow instead (top-anchored) inside a frame that is only
`visiblePx` tall, and the frame's own reduced height *already* shows exactly the top fraction that
should be visible, with no transform applied at all — `translateY(hiddenPx)` then applies the same
offset a **second time**, pushing the card's top edge `hiddenPx` further down than it should be.
The hand (`CardHand.tsx`'s `.hud-hand__card`) implemented this correctly from the start and was the
template; the draw/discard piles and both in-play strips did not, and both shipped broken:

- **The piles were completely invisible.** At 1280×720 the frame was 54px tall and the shift's
  `translateY` was 107px (`hiddenPx` at `PILE_OVERFLOW.rest`, 2/3) — applied on top of a
  top-anchored card whose own top-third-showing was already "free" from the frame height alone, the
  card's top edge ended up 53px *below* the bottom of the screen. Nothing rendered, at every
  viewport, and the fix is exactly the pattern above: `.hud-draw-discard__shift { position:
  absolute; left: 0; bottom: 0 }`.
- **The in-play strips were under-visible, not invisible** (`EventCardsInPlay`/`TechnologiesInPlay`
  never fully doubled the offset the way the piles' static spec did) — showing roughly 39% of a
  card (~56px at 1280×720) where `IN_PLAY_OVERFLOW.rest` (0.7) calls for ~99px. Same fix, same
  frame/shift split — but its scroll wrapper (`EventCardsInPlay`'s `overflow-x: auto` container)
  needed a genuine *adaptation*, not a copy: once the cards are bottom-anchored, `clusterHover`
  reveals MORE of a card than `rest` does, so the room that extra reveal needs sits **above** the
  frame's fixed rest-sized footprint, not below it. The old top-anchored code's `padding-bottom`
  (room for a downward push) became `padding-top: visiblePx(h, IN_PLAY_OVERFLOW, 'clusterHover') −
  frameHeight` (room for an upward reveal) — the same fix, applied on the correct side once the
  anchor direction flipped.

**C. The testing lesson this round leaves behind.** Every test that missed these two defects was a
*correct* arithmetic test: the pile tests asserted the frame's height and the shift's `translateY`
value, and both were individually right — nothing was ever on screen anyway, because the bug was in
how the two combined, not in either number alone. The resource-summary worker-icon defect (see
[§3 · Screen areas](./03-screen-areas.md) and [`10-known-limitations.md`](./10-known-limitations.md))
was the same shape from a different angle: the tests asserted the panel's total height, while the
icon itself rendered at ~10×10 CSS px
inside a correctly-sized box. The fixes for all of these added a test that resolves a box against
the **viewport edge** (not just its own declared height) or asserts a **non-empty resolved
background image** (not just that a `background-image` property is set) — checking the composed,
rendered result rather than each contributing number in isolation — and each new test was verified
to fail against the pre-fix code before the fix landed.

### The hand (`src/hud/bottom/CardHand.tsx`) — reworked for Iteration 14's overflow model

The hand has gone through three shapes across this repo's history: an Iteration-1
collapsed-stack-that-opens-on-hover; an Iteration-2 always-revealed MTG-Arena-style fan, screen-
centred and reachability-invariant; and Iteration 2.1's quiet, near-invisible inline sliver
(`restOverlap: 0.85`, `cardWidth: 84`, capped to ~8vw). **Iteration 14 is the fourth**, and reads
as a partial return to the Iteration-2 idea with two of the ask's own constraints attached: the
hand stays right-of-centre next to the piles (not screen-centred, so play-area cards keep their
room), and it does not aim for the reference image's full size or its curved arc — the MTG-Arena
image is cited for size and overflow only.

- **Three discrete overflow states**, driven by `HAND_OVERFLOW` above: `'rest'` at 0.48 visible
  (0.55 as first shipped; re-tuned post-testing on live feedback — see the re-tune paragraph below),
  `'clusterHover'` at 0.8 (hovering — or, on touch, tapping — anywhere in the hand's own hit area
  lifts every card together), `'cardHover'` at 1.0 (the individual card under the pointer rises
  fully into view; desktop-only, gated on `useHoverCapable()`, since *"on mobile, the 'hover over
  specific card' effect is not needed"*). `hovered` is one piece of component state with three
  meanings (`CardId | 'cluster' | null`), so the two hover tiers can never both be active.
- **The fan itself is unchanged in kind**: `translateX` plus a small `rotateDeg` (now up to 10°,
  was 6° pre-Iteration-14) — no arc, no droop, no per-card scale-on-hover. The vertical lift
  composes with that horizontal fan in a single `transform` string, in a pinned term order
  (`translate(...)` before `rotate(...)`) — reversing the order rotates the fan's spread instead of
  spreading the fan's rotation, which looks nearly identical until the fan gets wide.
- **Click-to-select, unchanged in mechanism, moved for its dismissal logic**: clicking a card still
  toggles `uiStore.selectedCardId`, and `<Card forceEnlarged={isSelected} enlargeAnchor="prompt">`
  still portals the same shared-pop-layer presentation used everywhere else. What moved is the
  click-away listener: the `document`-level `pointerdown` effect that used to live inline in
  `CardHand` is now the shared `useCardSelection` hook (see "A third anchor," above) — a faithful
  extraction, not a behaviour change, so the hand's own click-away tests pass on the extraction
  unmodified.
- **Not reflowing its neighbours (Iteration 3's D2 fix, now serving a different reason)**: the
  hand's own on-screen footprint (`handContainerWidth`) is still derived from the **rest** step
  only, never the hover step — but the hand is no longer a flex item with siblings to reflow (it
  is an absolutely-positioned cluster, §2/§3 in [screen areas](./03-screen-areas.md)); the
  rest-derived width now serves as the right cluster's own width budget instead. The widened hover
  fan still needs to clear the piles beside it, so a new pure helper, `handHoverOvershootPx(count,
  cfg)`, derives how far past that footprint the hovered fan reaches per side, applied as the
  hand's own `margin-right`. This **replaces** the old static `--hand-shift-left: 28px` (deleted
  from `index.css`), which was tuned against an 84px card and a 0.68 hover overlap and was wrong at
  every value this iteration sets.
- **What stays retired, from Iteration 2.1**: the whole-hand-lift, per-card focus-lift,
  `focusedCardScale`, arc-droop (`arcCurvePx`), and the reachability invariant
  (`handHoverLift`/`focusedCardLift`) are still gone and were not resurrected — the ask cites the
  MTG-Arena reference for size and overflow, not for a curved fan.

All layout math remains pure, in `src/hud/common/handLayout.ts`: `handRestStep`/`handHoverStep`
derive the per-card center-to-center step for the two horizontal states (rest constrained by both
a heavy-overlap floor and a ~26vw span budget — up from Iteration 2.1's ~8vw, `HAND_MAX_WIDTH_VW_
FRACTION: 0.26`; hover uses a smaller, fixed overlap and is allowed to exceed the rest budget).
`computeHandLayout` still returns each card's `translateX`/`rotateDeg`/`zIndex`; `cardWidth` in
`DEFAULT_HAND_CONFIG` (101px — first shipped at 112px, up from Iteration 2.1's 84px, then re-tuned
post-testing, see below) documents "what this resolves to at 1280×720, `--ui-scale: 1`" rather than
being the literal width every card renders at — the real, viewport-derived width comes from
`bottomCardSizes.ts`'s `handCardWidthPx(vw, vh, scale)` (the overflow primitive's own size table,
above), so a phone-sized viewport gets a smaller card without a second scaling pass.
`handContainerWidth`/`handHoverOvershootPx` are the two pure exports the right cluster's own width
is computed from ([screen areas](./03-screen-areas.md) §2).

**Post-testing re-tune — smaller, tighter, deeper, on direct live feedback**: *"Card hand is just a
little bit too large (make the individual cards a bit smaller and bring them closer together)"*,
*"Also make the overflow of the hand outside of the screen a bit more."* Four numbers moved, once,
together: `handCardWidthPx`'s `vw`/`vh` terms came down 10% (`0.088 → 0.080`, `0.155 → 0.140`) and
its cap came down 10% (`175 → 158`) — the "smaller" half; `restOverlap` went `0.55 → 0.60` — the
"closer together" half, each card still showing a 40px strip of its own face at 1280×720 (was
50px), deliberately not pushed further, since past ~0.7 the exposed strip stops being wide enough
to tell two cards apart; and `HAND_OVERFLOW.rest` (above) went `0.55 → 0.48` — the "more overflow"
half. `clusterHover` (0.8) and `cardHover` (1.0) are the ask's own verbatim quotes and were left
untouched, along with `hoverOverlap` (0.38) — hover is the READING state, and narrowing it further
would work against the whole point of the lift. Resulting geometry at 1280×720: a hand card is
100.8×155.5px, its resting visible slice **75px** (was ~94.7px pre-re-tune, ~19.4px
pre-Iteration-14), the rest step 40.3px; the right cluster's own width falls from 694.6px to
634.0px, which is what gives the centre cluster's cards room to grow from two to four visible
in-play cards. One side effect worth naming, since nothing here targeted it: the hovered fan's
overhang past its resting footprint widened (66px/side at 1280×720, was 56.9px) purely because
`hoverOverlap` stayed fixed while the now-smaller `cardWidth` multiplies it — `handHoverOvershootPx`
absorbs this automatically, so the piles' own clearance is unaffected. A second side effect: because
the hand card got 10% shorter, the clearance between it (fully hover-raised) and the prompt card
(above) widened too — at 1280×600, the tightest reference viewport, from ~5px to ~18px.

### Touch — the same states, reached by different gestures (Iteration 14)

Every bottom-HUD touch gesture is gated on the **pointer type of the event itself**, never on
viewport width — the one exception, the phone compaction, is a layout decision, not a gesture, and
lives in [screen areas](./03-screen-areas.md) §2. Two shared hooks carry all three clusters'
(hand, event cards in play, technologies in play) touch behaviour:

- **`useClusterLift`** — a tap anywhere in the cluster's hit area toggles `'clusterHover'` on and
  off (the hand's `useLongPressHover`-on-the-container from Iteration 13 is retired for this
  purpose; the hold gesture below replaces it, longer and moved to the card). Dismissal on a tap
  outside the cluster reuses the *same* `document`-level `pointerdown` listener `useCardSelection`
  already installs, rather than a second one — one listener, two jobs, so "outside" can never mean
  two different things depending on which one fires.
- **A hold of `SELECT_PRESS_MS` (700ms) on a card** opens the prominent display —
  `scene/dnd/longPressHover.ts`'s pre-existing hook, given one new optional `pressMs` (defaulting
  to the unchanged `LONG_PRESS_MS`, 400ms, so every iteration-13 call site is byte-identical),
  reused rather than rebuilt: mouse stays a no-op, a drag past the click-travel threshold cancels
  the press, one pointer owns it, `pointercancel` retracts. 700ms is deliberately well clear of
  400ms — a hand card carries both gates on the same element, and two thresholds within ~150ms of
  each other would be indistinguishable to a user.
- **A tap on a card must not also select it** — `onClick` fires for touch too, so it is gated on
  the pointer type of the gesture that produced it (a ref, not state, read only inside the handler;
  defaults to `'mouse'` so a synthetic/keyboard click still selects).
- **`useHoverCapable()`** (`matchMedia('(hover: hover)')`) is the capability gate behind
  `'cardHover'` — a hybrid touchscreen laptop keeps the per-card tier for its mouse; a touch
  pointer never reaches it, regardless of screen size.

### The event-card tray — a fourth `<Card forceEnlarged>` consumer (Iteration 11)

`src/hud/event/EventCardTray.tsx` is the fourth consumer of the click-to-select-and-persist
mechanism the hand established: `<Card forceEnlarged={selectedCardId === id}>`, the exact prop
`CardHand.tsx` drives, reused with **zero** second implementation. Selecting a card in the tray
toggles it enlarged (selecting the already-selected card deselects it, the same "click again to
close" gesture the hand's own toggle uses); clicking away — outside the tray's own container *and*
outside the portaled `.hud-card-enlarged` overlay — clears the selection, its own independent copy
of that click-away pattern (deliberately **not** the shared `useCardSelection` hook the hand and
the two Iteration-14 in-play strips now use — see below for why).

**The tray's selection is deliberately its own store, `src/live/hud/eventCardPlayStore.ts`'s
`selectedCardId`, never `uiStore.selectedCardId`.** That field belongs to the combat hand, for an
unrelated decision (which combat-hand card is enlarged); sharing it would mean selecting a card in
one surface silently deselects whatever was selected in the other. Two independent surfaces get two
independent selection cursors, each read by exactly the surface that owns it —
`EventCardTray.test.tsx` pins the independence with its own named test ("the tray's selection is
independent of `uiStore.selectedCardId`"). This is the same shape the hand and the tray each already
have with `enlargedCardId` (the shared *hover* slot, `<Card>`'s own field) — a third, `forceEnlarged`-
driven cursor that neither surface's click path ever touches.

Cards in the tray render at `CARD_W_EVENT_TRAY = 150` (`src/hud/common/cardSizes.ts`), a new sibling
of `CARD_W_INPLAY`/`CARD_W_DRAW_DISCARD` — deliberately larger than either, and larger than the
hand's own compact rest width, because the tray is meant to be read side-by-side (the maintainer's
"prominently... in the centre of the screen"), not skimmed as a thin sliver. `cardSizes.test.ts`
pins that at least four cards fit side by side, with margin to spare, at a conservative 16:9 desktop
width — the row's own width budget enforces that constraint, not the constant alone. Full account of
why the *component*, though not its store, lives at `src/hud/event/` rather than `src/live/hud/`:
[`16-event-cards.md`](./16-event-cards.md) §16.2.1.

### The shared pop layer (`src/hud/common/PopLayer.tsx` / `popLayerContext.ts`)

A single DOM node (`.hud-pop-layer`, `z-index: var(--z-hud-pop)` = 40) is created once by
`<PopLayerProvider>` (wrapping `TopBar`/`LeftRail`/`BottomBar`/`ResourceSummaryPanel` — renamed
from `ResourceCards` in iter. 3 — inside `<HudOverlay>` — `<CardHand>` is inside this tree too,
iter. 2.1, as a child of `<BottomBar>`) and
exposed via `usePopLayer()`. `<Card>`'s built-in enlarge overlay portals into this one node, so
expanded content renders above the bottom bar without shifting page layout. Consumers must
tolerate `null` on the very first render (the ref hasn't committed yet) and simply skip portaling
until it appears. **Iteration 2** briefly took `<CardHand>` out of this mechanism entirely (its own
fixed overlay, each hand card's focused-enlarge rendered in place rather than portaling).
**Iteration 2.1 reverses that**: hand cards go back through the same shared portal as every other
`<Card>` — a click sets `uiStore.selectedCardId`, `<CardHand>` passes `forceEnlarged={isSelected}`
to that card's `<Card>`, and `<Card>`'s existing `isEnlarged`/portal-into-`popLayer` logic (already
used for hover) does the rest; `forceEnlarged` is just a second trigger for the one presentation
path, independent of hover's `enlargedCardId`. **Iteration 3**: the new reusable `<Modal>`
(`src/hud/common/Modal.tsx`, §6/§2 — first consumed by the resource summary panel) portals into
this exact same `usePopLayer()` node, so the resource detail modal floats above the HUD the same
way an enlarged card does, without a second portal target.

### Event-card art — Iteration 2 retired the sprite-sheet slicing pipeline

Iteration 1 shipped 2 event cards sliced at runtime-adjacent build time from a 5000×4900 sprite
sheet (`eventcardsfront.jpg`, 10 columns × 45 cells) via `src/engine/eventCardGrid.ts`'s
`EVENT_GRID`/`eventCardRect(index)`. **Iteration 2 switched to individual, high-quality,
phase-sorted source files** instead — the upstream `assets/main/shared/cards/event/` sprite sheet
was replaced by per-card files (e.g. `.../event/1/Aggressive Strategy x2.jpg`), copied by
`scripts/prep-assets.mjs` straight to `public/assets/cards/event/{101,102,103}.jpg` (ids in the
100+ range, distinct from combat-card ids 0–20 in the same `Catalog.cards` map) and treated by
`<Card>` exactly like any other card. **`eventCardGrid.ts` and its test are left in the tree but are
now unused/dead code** — the plan only asked to "wire the new high-quality event-card files," but
the source sprite sheet it depended on was actually removed upstream, so the slicing module has no
live caller (see §8's Iteration 2 note and §10).

**Full per-card live mapping.** The 3 mock samples above (`101/102/103.jpg`) covered mock mode
only; **live mode** left every event card's `art` undefined (placeholder faces). That gap is now
closed by `src/live/projection/eventCardArtManifest.ts` — a hand-verified table mapping each of the
70-card base-game deck's **38 distinct `(printedName, stage)` designs** to its real source file
under `../assets/main/shared/cards/event/{1,2,3}/` (stage I/II/III → dir 1/2/3), copied by
`prep-assets.mjs` to `public/assets/cards/event/<name-slug>-<stage>.jpg`. `projectCatalog.ts` now
sets `art: eventCardArt(printedName, stage)` per event card, so live event cards render their real
images. The manifest documents its verification (the ` x2`/` x3` copy-count suffixes checked 1:1
against the engine's `event(name, count, …)` data, all ` - BW` Brood-War files excluded as
out-of-base-game, two rulesEngine↔filename spelling mismatches reconciled by content, and "Retreat"
correctly treated as two distinct designs — one at stage I, one at stage II — via the
stage-qualified key). Technology-card art stays a separate future follow-up.

### Technology-card art (Iteration 6, Stream H4 — `src/live/projection/technologyArtManifest.ts`)

The gap the previous paragraph called out is now closed for Technology cards too. All **36
distinct base-game Technology designs** (11 protoss + 12 terran + 13 zerg —
`rulesEngine`'s `TechCardFixtures.techCards(Race)`, one list per race, shared by both of that
race's leaders) resolve to real source files via `src/live/projection/technologyArtManifest.ts`,
a hand-verified table in the same shape as `cardArtManifest.ts`/`eventCardArtManifest.ts` above,
cross-checked on disk by `technologyArtManifest.test.ts` (self-skips without `../assets`, per
commit `5faa30f`'s established convention).

The source pack made this the messiest of the three manifests (docs/agents/tasks/iteration6/
10-technology-purchase.md §8, budgeted as the largest single item in that stream):

- **Technologies are race-level, but the art is filed per LEADER**, in three different filename
  conventions (`aldaris`'s `Title Case With Spaces.jpg`, `tassadar`'s `squashedlowercase.jpg`,
  and a Title Case convention shared by the other four leaders) — and **one leader,
  `terran/arcturusmengsk`, has no `technology/` directory on disk at all**. The manifest picks
  exactly **one leader per race as the sole source** for both of that race's leaders
  (`aldaris`/protoss, `jimraynor`/terran — the only option — `theovermind`/zerg), so
  `arcturusmengsk`'s missing directory is simply never read, and the manifest's own header
  records why each leader was picked over its same-race sibling.
- **Numeric-suffix files are printed-combat-value variants of one design**, not different
  technologies (e.g. `Yamato Gun 10-8.jpg` vs `Yamato Gun 9-9.jpg` are two printed copies of the
  same Terran technology with different footer values). Since art resolves by printed name only
  (cost never comes from name or art — see doc 10 §5), exactly one variant ships per name; opening
  a sample per race confirmed each depicts its named technology correctly regardless of the
  specific footer values.
- **Two entries are combined-printing scans**: `Summon Archon and Dark Archon.jpg` (protoss) and
  `Guardian and Devourer Aspect.jpg` (zerg) each depict the base-game unlock this catalog
  implements PLUS a Brood War unlock it does not. No base-game-only file exists for either design
  in the source pack; both were opened and read in full — the base-game ability text appears
  verbatim as a strict subset of the printed card. Recorded as a known limitation (see
  [`10-known-limitations.md`](./10-known-limitations.md)), not silently shipped.
- Every Brood War-only file (`Charon Boosters`, `Khaydarin Core`, `Lurker Aspect`, and 12 others
  across the three races) was excluded — none of them appear in `TechCardFixtures.java`'s
  base-game lists.

**Coverage: all 36 base-game technologies are verified — there is no unverified technology to
report.** Public path: `/assets/cards/technology/<race>/<slug>.jpg`, **race-keyed rather than
leader-keyed** (both of a race's leaders share one copied file), which is also what keeps the two
same-named-but-different designs (`Cloaking Field`: protoss 0m/1g, terran 0m/2g — doc 10 §5's own
example) from colliding on disk.

> **SUPERSEDED, post-Iteration-6 (see [`13-build-modal.md`](./13-build-modal.md) §13.28.5).** Two of
> the claims in this section are no longer true, and the manifest has been reworked accordingly.
> **(1) The art is per FACTION, not per race.** `terran/arcturusmengsk` now HAS its own
> `cards/technology/` directory (22 files), so all six leaders have one, and the files genuinely
> differ between the two leaders of a race (`md5sum`-verified on `Nuke`, `Recall`, `Consume`) — a
> technology is race-level as a *rule*, but its printed card is faction-specific art. The
> one-leader-per-race source rule and `TECHNOLOGY_SOURCE_LEADER` are gone; every leader's own
> directory is read. **(2) A numeric-suffix sibling is a different printed COPY, not an
> interchangeable variant of one design.** The catalog carries two or three separate `CardId` copies
> of most designs, and every value-bearing design's copies print different combat values, so shipping
> "exactly one variant per name" gave copies a player can hold at once the same card face. Each entry
> now lists one source file per printed copy, and `projectCatalog.ts` assigns them per `CardId` by
> matching each copy's own printed values against the filename's `<attack>-<health>` suffix. Public
> path is now `/assets/cards/technology/<leader>/<slug>-<copy>.jpg`. The combined-printing-scan and
> Brood-War-exclusion notes above are unchanged and still accurate.

**Now wired into `projectCatalog.ts`** (Iteration 6, Stream H3, doc 10 §8.0/§9). A sibling
`technologyCardArtById(catalog)` walks `catalog.raw.factionCardPool` — the exact same walk
`combatCardArtById` (above) already does — and matches by printed name against
`technologyArt(leader, printedName)` instead of `combatCardArt`. Its results merge into the same
`Catalog.cards[...].art` field: `art: artByCardId.get(c.id) ?? technologyArtByCardId.get(c.id)`.
The two never overlap on a real id (a card is either a real combat design or a real technology
design, never both), so the fallback order is immaterial. `TechnologyTile.tsx` and the staging
canvas's parked model both start showing real technology art with **zero** further changes — the
tile because it already rendered through `<Card id={cardIdForTech}>`, the parked model because
`buildModels.tsx`'s `ModelView` already had a `technologyArt` prop waiting to be threaded in
(`StagingCanvas.tsx`'s `ParkedItem` now resolves it via `catalog.technologyCardIds` → `catalog.cards[...].art`,
the same bridge the tile uses).

**The pre-existing `projectCatalog.test.ts` case this legitimately changed.** That file used to pin
"a Technology card never resolves art via this path" using id 31 ('Bunker') as its example — which,
it turns out, IS one of the 36 verified base-game technologies, so it now resolves real art rather
than staying undefined. The test was updated, not silently dropped: it now asserts (a) the
technology DOES resolve real art through the technology manifest, and (b) the ORIGINAL guarantee
that test protected — a technology card never inheriting a COMBAT card's art via the shared
`factionCardPool` entry (Bug B's original bug) — still holds, re-pinned inline via
`combatCardArt('jimraynor', 'Bunker')` staying `undefined`, and independently guaranteed by a
`cardArtManifest.test.ts` case that exercises the combat manifest directly and has nothing to do
with the technology manifest's existence. A second new test proves the negative case doc 10 §8.2
requires: a technology whose printed name has no manifest entry still degrades to `art: undefined`,
even when it rides a real `factionCardPool` entry the resolver walks — never a guessed path.

### Draw & discard piles — per-faction back, face-up discard (`src/hud/bottom/DrawDiscardPiles.tsx`)

Two corrections to the far-right piles:

- **Draw pile shows the LOCAL player's own faction card back**, not the single shared image every
  player used to see. Each base-game leader prints its own faction-colored `genericcardbg`
  (`../assets/main/<race>/<leader>/cards/genericcardbg.<ext>` — the extension is genuinely mixed
  jpg/png across leaders, so `src/state/cardBackArt.ts` is the hand-verified single source of truth
  both `prep-assets.mjs` and the runtime resolver read from; copied to `cards/back/<leader>.<ext>`).
  The pile resolves the local player's leader slug from `heroArt` (the same path `factions.ts`
  already uses) and passes it to `<CardBack>` via a new additive `artOverride?` prop — every other
  `<CardBack>` caller (collapsed-hand slivers) is unchanged and still uses the shared
  `Catalog.cardBackArt`, which also remains the fallback when the local player isn't resolvable yet.
- **Discard pile is public/face-up.** A combat discard is not secret, so it must never render a
  face-down back. With `discardTopId` it renders a face-up `<Card>` (unchanged); without one it now
  renders a neutral dashed **empty slot** (with the count when > 0), NOT a `<CardBack>` — there is no
  hidden discard card to represent. **Live-mode fix:** the wire discard is an unordered set (no ordered "top"), but it DOES carry the cards, so `projectLocalPlayer` now projects a deterministic representative (`discardPile[last]`) as `discardTopId` — a non-empty live discard shows a real face-up card, and `undefined`/the empty slot is reserved for a genuinely empty pile.

---

[← 4 · The 3D map viewport](./04-map-viewport.md) · [Overview](../ui-design.md) · [6 · Data & contracts →](./06-data-contracts.md)
