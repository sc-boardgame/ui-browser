# 04 — Cards: sizes, piles, hand, in-play (items 4 and 5)

Owned by **M4** (the pure size + overflow modules), **M5** (piles), **M6** (hand), **M7** (in-play).

Every number below is derived, not eyeballed, and every derivation is reproducible by running
[`verify-geometry.mjs`](./verify-geometry.mjs) in this folder (`node
docs/agents/tasks/iteration14/verify-geometry.mjs`, no install needed). **Port its assertions; do
not re-derive them by hand** — a hand-computed draft of the tables below contained four errors,
which is why that script exists, exactly as it did for iteration 13.

Reference hand: **7 cards** (`fixtures/playerView.ts:373`). Reference in-play: **3 event cards**
(`:374`). Reference piles: draw `9`, discard top `cardId(4)` (`:390-394`).

---

## 1. "Much larger" — what the reference image actually says

[`rp38ieqh1gca1.png`](./rp38ieqh1gca1.png) is 1604×907. Measured off it: hand cards are ~105px wide
with ~85px between centres — **6.5% of viewport width, ~19% overlap**, and the hand spans ~54% of
the screen.

This repo's hand today: `cardWidth: 84` at a 1280 reference = **6.6% of viewport width, 85%
overlap**, spanning 8vw.

**The card width is already right; the overlap and the overflow are what is wrong.** That is the
single most useful thing to know before touching `handLayout.ts`, and it is why this plan raises the
width by ~1.2× (not 3×) and cuts the rest overlap from 0.85 to 0.60 (a 3.2× increase in the visible
sliver). The perceived size jump comes mostly from the second change and from the overflow: a card
that is 48% visible at 156px tall shows 75px of face, against today's 15%-visible sliver of a 130px
card showing ~19px.

> **[Amended — live feedback on the shipped version]** *"Card hand is just a little bit too large
> (make the individual cards a bit smaller and bring them closer together)"* and *"Also make the
> overflow of the hand outside of the screen a bit more"*. Three coordinated knobs moved, each by a
> modest amount, and every number in this document below is the POST-re-tune one:
>
> | Knob | Was | Now | Effect at 1280×720 |
> |---|---|---|---|
> | `handCardWidthPx`'s vw/vh terms + cap (§2.1) | `0.088` / `0.155` / `175` | `0.080` / `0.140` / `158` | card 111.6 → 100.8 px (−10%) |
> | `DEFAULT_HAND_CONFIG.restOverlap` (§4.1) | `0.55` | `0.60` | rest step 50.2 → 40.3 px (−20%) |
> | `HAND_OVERFLOW.rest` (§4.2) | `0.55` | `0.48` | resting face 94.7 → 75 px |
>
> Net: the resting fan spans 343px instead of 413px (−17%) and stands 75px tall instead of 95px.
> The cap moved with the vw/vh terms deliberately — it binds only on large displays (≥ ~1975×1130
> at scale 1), which is exactly where "too large" is loudest; the FLOOR (`80 * scale`) did not,
> because it binds only on a phone, where the hand is already the smallest thing on screen. And the
> re-tune stops well short of undoing §1: 75px of face is still 3.8× the 19.4px sliver this
> iteration replaced, which is the constraint every one of the three magnitudes was chosen against.
> `HAND_OVERFLOW`'s `clusterHover` (0.8) and `cardHover` (1.0) are quoted from the ask verbatim and
> did NOT move; `hoverOverlap` did not either — hover is the reading state (see §4.1).

*"Though not quite as big"* is honoured by capping the rest fan at 26vw of span rather than the
reference's 54%, and by leaving the hand right-of-centre rather than screen-centred.

---

## 2. The size table

**New pure module: `src/hud/common/bottomCardSizes.ts`** (+ test). `cardSizes.ts` keeps
`CARD_W_EVENT_TRAY` / `CARD_W_COMMON_PLAY` (other surfaces, out of scope) and **loses**
`CARD_W_INPLAY` / `CARD_W_DRAW_DISCARD`, which move here as functions.

### 2.1 The formulas

```ts
/** A bottom-HUD card's width, px, at a given viewport and `--ui-scale`.
 *
 *  Three terms, and each earns its place:
 *   - the `vw` term is the design intent (a proportion of the screen, like the MTG-Arena
 *     reference measures at ~6.5% per hand card);
 *   - the `vh` term stops a wide-but-short viewport (852x393 — a phone in landscape) from
 *     deriving a card taller than the screen, which the `vw` term alone does;
 *   - the `clamp` floor/cap are `* scale`, exactly like `--rail-w`/`--bottom-h`/`--topbar-h`
 *     in `index.css` (iteration 13 M1), so a phone's 0.5 scale halves them.
 *
 *  PURE and DOM-free: viewport and scale are parameters, so every number in
 *  `docs/agents/tasks/iteration14/04-cards-piles-hand.md` §2.2 is reproducible in a test with
 *  no browser. */
export function handCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(80 * scale, Math.min(0.080 * vw, 0.140 * vh), 158 * scale)  // [re-tuned, see §1]
}
export function pileCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(84 * scale, Math.min(0.082 * vw, 0.145 * vh), 160 * scale)
}
export function inPlayCardWidthPx(vw: number, vh: number, scale: number): number {
  return clamp(76 * scale, Math.min(0.072 * vw, 0.128 * vh), 140 * scale)
}
```

Note the piles' floor (84) is *above* the hand's (80): at phone sizes the piles are the more
important of the two to keep legible, since they are static reference art with a count badge, while
the hand is reached by tap-then-hold anyway.

### 2.2 Resolved, at the four reference viewports

Widths, rounded; heights are `width × CARD_ASPECT`; "visible" is `visiblePx` at the state named.

⚠ **`852×393` resolves to `--ui-scale 0.546`, not 0.5** — `min(852/1280, 393/720) = 0.546`. It is
the tightest viewport in the table and the one that binds three of the four fit checks; assuming
0.5 there is one of the four errors `verify-geometry.mjs` caught.

| | 1280×720 (s=1.000) | 1920×1080 (s=1.000) | 393×852 (s=0.500) | 852×393 (s=0.546) |
|---|---|---|---|---|
| `--bottom-h` | **120.0** | **178.2** | **100.0** | **65.5** |
| hand width | 100.8 | 151.2 | 40.0 | 55.0 |
| hand height | 155.5 | 233.3 | 61.7 | 84.9 |
| hand visible @ rest (0.48) | **74.6** ✓ | **112.0** ✓ | **29.6** ✓ | **40.7** ✓ |
| hand visible @ clusterHover (0.8) | 124.4 | 186.6 | 49.4 | 67.9 |
| pile width | 104.4 | 156.6 | 42.0 | 57.0 |
| pile height | 161.1 | 241.6 | 64.8 | 87.9 |
| pile visible (1/3) + label | **68.7** ✓ | **95.5** ✓ | **29.1** ✓ | **37.5** ✓ |
| in-play width | 92.2 | 138.2 | 38.0 | 50.3 |
| in-play height | 142.2 | 213.3 | 58.6 | 77.6 |
| in-play visible @ rest (0.7) | **99.5** ✓ | **149.3** ✓ | **41.0** ✓ | **54.3** ✓ |
| resource panel height ([`03`](./03-resource-overview.md) §5) | **112.8** ✓ | **112.8** ✓ | **57.4** ✓ | **62.5** ✓ |

✓ = passes [`07`](./07-testing.md) §3.1's fit invariant (resting visible height ≤ `--bottom-h`).
**`clusterHover` deliberately exceeds the band** at every viewport — it is transient,
pointer-driven, and nothing is sized from it. Say so in the test, or a later reader will "fix" it.

Note the hand hits its `80 × scale` floor at 393×852 (40.0px) while the piles hit theirs
(`84 × scale` → 42.0px) — that inversion is deliberate, see §2.1. Post-re-tune the phone row is the
ONE viewport where the hand card did not shrink at all, for that reason: the floor binds there and
the floor did not move (§1's amendment).

⚠ The components round twice — `Math.round(width × CARD_ASPECT)`, then `visiblePx`'s own round — so
the numbers that reach the DOM (and that `bottomHudScaling.test.ts` pins) are the whole-pixel
**75 / 112 / 30 / 41** at rest and **125 / 186 / 50 / 68** at `clusterHover`. The table above is the
unrounded arithmetic `verify-geometry.mjs` prints; both are correct, and the script prints both.

Growth vs. today, at 1280×720: hand `84 → 100.8` (1.2×), piles `68 → 104.4` (1.5×), in-play
`72 → 92.2` (1.3×). Visible card face, hand, at rest: **`19.4px → 74.6px` (3.8×)** — which is where
*"much larger"* actually comes from (§1).

### 2.3 Horizontal fit

Cluster widths at 1280×720, a 7-card hand:

| Term | px | derivation |
|---|---|---|
| hand rest span | 342.7 | `6 × 40.3 + 100.8`; step = `min(100.8 × 0.40, 332.8/6) = 40.3` |
| hand hover overshoot per side | 66.5 | `((6 × 62.5 + 100.8) − 342.7) / 2`; hover step = `100.8 × 0.62` |
| piles | 216.8 | `2 × 104.4 + 8` |
| **right cluster** | **634.0** | 49.5% of 1280 |
| left cluster | 222.0 | resources `100 + 8 + 2` + button 104 + one gap 8 |
| **centre available** | **408.0** | 4 in-play cards at 92.2 + gap ✓ |

At 1920×1080: right 943.1 (49.1%), left 222, centre 738.9 → 5 in-play cards ✓.

⚠ The overshoot GREW (56.9 → 66.5) even though everything else shrank, and that is expected: the
rest step tightened while `hoverOverlap` deliberately did not, so the hovered fan now overhangs its
(smaller) resting footprint by more. Nothing has to be re-tuned for it — `handHoverOvershootPx` is
derived and `CardHand` applies it as its own `margin-right`, so the piles' clearance follows
automatically (§4.3). The right cluster is still 60px narrower than before.

**On a phone the centre cluster does not compete for horizontal space at all.** At 393×852 the left
and right clusters alone are ~367 of 393px even *with* [`02`](./02-architecture.md) §5's compaction,
which would leave the in-play strip ~15px — a sliver, not a strip. So §5's media block also **raises
the centre cluster onto its own full-width row above the other two**
(`bottom: calc(var(--safe-bottom) + var(--bottom-h))`), which is the "composition abandoned rather
than shrunk" case `phoneViewport.ts`'s header licenses. With it:

| Viewport | right | left | sum vs. vw | centre | in-play cards |
|---|---|---|---|---|---|
| 1280×720 | 634.0 | 222.0 | 856.0 / 1280 ✓ | 408.0 | 4 |
| 1920×1080 | 943.1 | 222.0 | 1165.1 / 1920 ✓ | 738.9 | 5 |
| 393×852 | 254.4 | 81.0 | 335.4 / 393 ✓ | 393 (own row) | 9 |
| 852×393 | 346.1 | 88.2 | 434.3 / 852 ✓ | 852 (own row) | 15 |

(The `left` column also carries the separate live-feedback follow-up that moved `FactionPanel` out
of this cluster and enlarged the Inventory button — `centreClusterInsets.ts`'s own header owns that
arithmetic. The `right` column is this re-tune's.)

---

## 3. The piles (item 4a)

**Owns:** `hud/bottom/DrawDiscardPiles.tsx` `.css`, `hud/common/CardBack.css`.

> Move the "Draw" and "Discard" Descriptions above the piles. Move the numbers up on the cards
> aswell. The piles should not be fully in picture — the pile cards should "overflow" the screen on
> the bottom by ~2/3.

### 3.1 Labels above

`.hud-draw-discard__pile` is already `flex-direction: column`. Move `<span class="…__label">` to be
the **first** child, before the card. Nothing else changes; do not reach for `order`, which would
put the DOM and the visual order out of step for a screen reader.

The label must stay on screen: it sits above `visiblePx(height, PILE_OVERFLOW, 'rest')` = 53.7px at
1280, so the cluster's own on-screen height is `label (≈13px) + gap (2px×scale) + 53.7 = 68.7px` —
the number in §2.2's table.

### 3.2 Overflow

The pile cluster is `.hud-bottom-hud__cluster--right`'s second child, `align-items: flex-end`,
`bottom: var(--safe-bottom)`. Each `<CardBack>` / `<Card>` gets

```tsx
style={{ transform: `translateY(${hiddenPx(pileHeightPx, PILE_OVERFLOW, 'rest')}px)` }}
```

and its wrapper gets `height: visiblePx(...)` with `overflow: visible`, so the pile's *layout*
footprint is the visible third while its *paint* runs off the bottom edge.

⚠ **`.hud-cardback` is `overflow: hidden`.** That is correct and stays — it clips the back art to the
card's rounded corners. The overflow is on the wrapper, not inside the card.

### 3.3 Numbers up

Both count badges are bottom-anchored today and would be entirely off-screen once 2/3 of the card
is:

```css
/* hud/common/CardBack.css — .hud-cardback__count */
-  right: 3px;  bottom: 3px;
+  right: 3px;  top: 3px;

/* hud/bottom/DrawDiscardPiles.css — .hud-draw-discard__empty-count */
-  right: calc(3px * var(--ui-scale));  bottom: calc(3px * var(--ui-scale));
+  right: calc(3px * var(--ui-scale));  top: calc(3px * var(--ui-scale));
```

⚠ `.hud-cardback__count` has **one other consumer**: `CardHand`'s collapsed-hand slivers historically
used `<CardBack count>`. Grep before editing — on `5e16dcb` the only live caller with a `count` is
`DrawDiscardPiles`, but confirm rather than assume, and if a second one appears, move the badge with
a modifier class instead of editing the base rule.

### 3.4 The discard pile has no count today

When `discardTopId` is present, `DrawDiscardPiles.tsx:54` renders a bare `<Card>` — no badge. Only
the *empty* slot shows a number. So *"move the numbers up on the cards"* has, strictly, one subject
(the draw pile). Adding a matching badge to the non-empty discard is a small, obviously-intended
addition; it is [`08`](./08-open-questions.md) **Q5**, default **yes, add it**, as a
`.hud-draw-discard__count` overlay positioned identically to `.hud-cardback__count` — not by giving
`<Card>` a `count` prop, which would push pile-specific chrome into the shared card component.

---

## 4. The hand (item 4b)

**Owns:** `hud/bottom/CardHand.tsx` `.css`, `hud/common/handLayout.ts` (+ test).

### 4.1 `handLayout.ts` changes

| Symbol | Was | Becomes | Why |
|---|---|---|---|
| `DEFAULT_HAND_CONFIG.cardWidth` | `84` | `101` | documents "what it is at 1280×720, scale 1"; the component always overrides with `handCardWidthPx(...)` |
| `DEFAULT_HAND_CONFIG.restOverlap` | `0.85` | `0.60` | the sliver becomes a readable card face (§1) — 0.55 as first shipped, then 0.60 on the live-feedback re-tune (*"bring them closer together"*) |
| `DEFAULT_HAND_CONFIG.hoverOverlap` | `0.68` | `0.38` | close to the reference image's ~0.19, backed off so the fan stays right-of-centre. ⚠ Deliberately NOT tightened by the re-tune: hover is the READING state, and it narrows by 10% in px anyway via the smaller card |
| `DEFAULT_HAND_CONFIG.maxRotateDeg` | `6` | `10` | a visible fan, still far short of the reference's arc |
| `HAND_MAX_WIDTH_VW_FRACTION` | `0.08` | `0.26` | the rest fan's span budget; §2.3's "right cluster ≈ 54%" falls out of this |
| `handContainerWidth` | rest-derived | **unchanged** | see §4.3 |
| — | — | **new** `handHoverOvershootPx(count, cfg)` | see §4.3 |

`handRestStep`, `handHoverStep`, `computeHandLayout`, `handCardHeight` keep their signatures and
their bodies. `handLayout.test.ts`'s existing cases keep passing with new expected numbers; its
structural invariants (`hoverStep > restStep`, `hoverStep < cardWidth`, symmetry about centre) are
untouched and are the check that this is a re-tune and not a rewrite.

### 4.2 Overflow — three tiers

```
rest            cluster hovered        this card hovered
                (pointer in hand)      (desktop only)
┌────┐                                    ┌────┐
│    │           ┌────┐                    │    │
│    │           │    │                    │    │
├────┤ 48%       ├────┤ 80%                │    │ 100%
│    │           │    │                    │    │
════╪════════════╪════════════════════════ ╪════ viewport bottom
    │            │                         └────┘  (flush)
    └────┘       └────┘
```

`rest: 0.48` is a **choice**, not a quote — the ask only says "you don't see the entire cards", and
the live-feedback re-tune (*"make the overflow of the hand outside of the screen a bit more"*) moved
it from the 0.55 first shipped. It is chosen so that (a) the resting visible height 75px clears
`--bottom-h` = 120px at 1280×720 with 45px to spare, and (b) a card's art region — roughly its top
half — is what shows, so a resting hand is identifiable at a glance. Just past half the card is now
hidden rather than just under it, which is the smallest step that reads as "more overflow" rather
than as rounding; 75px of a 156px card is still 3.8× the 19.4px sliver §1 exists to replace, and
that floor — not taste — is what bounds this number from below. `0.8` and `1.0` are quoted from the
ask verbatim (*"4/5 visible"*, *"fully visible (no overflow)"*) and are NOT ours to re-tune.

Component state: `const [hovered, setHovered] = useState<CardId | 'cluster' | null>(null)` — one
value, three meanings, so the two tiers can never both be active. Per card:

```ts
const state: OverflowState =
  hovered === id && perCardHoverEnabled ? 'cardHover' : hovered !== null ? 'clusterHover' : 'rest'
```

`perCardHoverEnabled` is `matchMedia('(hover: hover)').matches` —
[`05`](./05-prominent-display-and-touch.md) §4.2, item 4's *"on mobile, the 'hover over specific
card' effect is not needed"*.

The `translateY` composes with the existing per-card `translate(calc(-50% + Xpx), -50%) rotate(…)`.
Keep it in **one** `transform` string, in a fixed term order, and pin that order in a test — a card
that rotates about a translated origin is a different card than one that translates about a rotated
origin, and the two look nearly identical until the fan gets wide.

### 4.3 Not reflowing the piles

`handContainerWidth` stays rest-derived (iteration 3's D2 fix) — but its *reason* changes, and the
comment must change with it. The hand is no longer a flex item with siblings to reflow
([`02`](./02-architecture.md) §1.2); the rest-derived width now serves a different purpose: it is
the hand's on-screen footprint, and it is what the right cluster's total width is computed from.

The hover spread still overflows it. New pure helper, so the gap to the piles is derived rather
than the current hand-tuned `--hand-shift-left: 28px`:

```ts
/** PURE. How far past `handContainerWidth`'s edge the HOVERED fan reaches, per side (px).
 *  `CardHand` applies it as the hand's own right margin, so the widest hover spread still clears
 *  `DrawDiscardPiles`. Replaces the static `--hand-shift-left: 28px`, which was tuned against a
 *  0.68 hover overlap and an 84px card and is wrong at every value this iteration sets. */
export function handHoverOvershootPx(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  const hoverSpan = (count - 1) * handHoverStep(count, cfg) + cfg.cardWidth
  return Math.max(0, Math.round((hoverSpan - handContainerWidth(count, cfg)) / 2))
}
```

`--hand-shift-left` is deleted from `index.css` and `BottomBar.css`'s rule that consumed it goes
with the file. The leftward overshoot is unmanaged, deliberately: it reaches over the centre
cluster, which is behind it in DOM order ([`02`](./02-architecture.md) §6) and is a display-only
strip.

### 4.4 What the MTG-Arena reference does NOT license

- **No arc / droop.** Iteration 2.1 deleted `translateYRest` / arc-droop / `focusedCardLift` /
  `focusedCardScale` / the reachability invariant from `handLayout.ts` when the centred overlay was
  retired. Do not resurrect them. The ask cites the reference for *size and overflow*; the fan is
  `rotateDeg` only, as today.
- **Not screen-centred.** *"still be placed further right on the screen next to the piles (not
  centered) so we leave enough space for play-area cards."* The hand stays in the right cluster.
- **No per-card scale-on-hover.** The card that is hovered rises to 100% visible; it does not also
  grow. Growing it is what the prominent display is for, and doing both is how a hover becomes
  jittery.

### 4.5 Click still opens the prominent display

Unchanged in mechanism, changed in position — [`05`](./05-prominent-display-and-touch.md). The
click handler moves from a bare `useState` pair to `useCardSelection`
([`02`](./02-architecture.md) §4), and `<Card enlargeOnHover={false} forceEnlarged={isSelected}>`
stays exactly as it is.

---

## 5. The in-play strips (item 5)

**Owns:** `hud/bottom/EventCardsInPlay.tsx` `.css`, `hud/bottom/TechnologiesInPlay.tsx` `.css`.

> In-play cards (like event cards or specific technology cards) should have an overflow out of the
> screen by default aswell. When hovering over them they are slightly moved up, when clicking them
> (press+hold on mobile) they have the same prominent display as the hand cards (fixed position).

### 5.1 The change, in three lines per component

Both components are tiny files of the same shape — EventCardsInPlay.tsx is 23 lines, TechnologiesInPlay.tsx is 37 (the extra is mostly doc comment; the code bodies are comparable) — and both change identically:

1. `width` comes from `inPlayCardWidthPx(vw, vh, scale)` instead of `scaledPx(CARD_W_INPLAY, scale)`.
2. Each card is wrapped in a `translateY(hiddenPx(h, IN_PLAY_OVERFLOW, state))` div, `state` driven
   by the strip's own `hovered` flag.
3. `<Card>` gains `enlargeOnHover={false}` + `forceEnlarged={isSelected}` and an `onClick` through
   `useCardSelection` — **this is the behaviour change with the most reach**, and §5.2 is about it.

Keep them as two components. `TechnologiesInPlay.tsx`'s own header argues that at length (*"two
lists with different semantics reading through one component is how a display grows a `kind` prop it
shouldn't need"*), and it is still right. What they share is the primitive, not the component.

### 5.2 ⚠ This changes hover-enlarge behaviour, on purpose

Today both strips use `<Card>`'s **default** `enlargeOnHover={true}`: hovering an in-play card pops
the enlarged portal after 130 ms. Item 5 replaces that with *hover lifts, click opens*.

That is a deliberate behaviour change and it must be stated in the commit message and in
`ui-design/05-card-display-model.md`, because `<Card>`'s hover-enlarge remains the default
**everywhere else** (`ResourceModal`, `EventCardTray`, `CommonPlayArea`, the combat surfaces,
`DrawDiscardPiles`' discard card). This iteration changes it for exactly the three bottom-HUD
surfaces the ask names and nowhere else. Do not "make it consistent" by flipping the default.

**One consequence to check by hand** ([`07`](./07-testing.md) §5): the strips are the surfaces most
likely to have a card the player wants to read *while doing something else*. Hover-to-lift plus
click-to-open is two gestures where there was one. If that reads badly on device, the fallback —
recorded here so it is not re-derived — is to keep a 400 ms hover-enlarge on the strips *in addition
to* the lift, gated on `(hover: hover)`. That is [`08`](./08-open-questions.md) **Q6**; default is
the ask as written.

### 5.3 The centre cluster scrolls

`.hud-event-cards` inherits the bar's retired scroll container ([`02`](./02-architecture.md) §3.4):
`overflow-x: auto; overflow-y: visible; touch-action: pan-x; scrollbar-width: thin`.

⚠ **`overflow-x: auto` with `overflow-y: visible` does not work** — CSS computes the visible axis to
`auto` when the other is not `visible`, which would clip the deliberate bottom overflow. Two ways
out; take the second:

1. `overflow: clip visible` + `overflow-clip-margin` — poor Safari support at the time of writing.
2. **Put the scroll on a wrapper whose height is the resting visible height, and let the cards'
   `translateY` render below it via a `padding-bottom` equal to the hidden part.** The scroll
   container is then tall enough to contain the overflow, so nothing is clipped, and the horizontal
   scroll still works. Pin this with a test that asserts the padding equals
   `hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')` — the largest hidden amount any state produces —
   not the resting one.

`TechnologiesInPlay` does not scroll: a player's play-area technologies are bounded by their
faction's pool, and it is `flex: 0 0 auto` today for that reason.
