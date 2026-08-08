# 03 — Scaling and fit: the layout layer

*Part of [Iteration 13](./README.md).*

> "Everything fits on the screen / is scrollable if it doesn't fit. The main screen needs to fit
> fully on the screen, make the main screens smaller therefore. We generally want to avoid overflow
> and rather have things be smaller."

That sentence is a two-step policy, and this document builds it in that order:

> **1. Make it smaller. 2. If it still doesn't fit, make it scroll. Never clip, never restructure.**

---

## 1. The fit budget today

Four reference viewports, resolved against the shipped tokens
(`--rail-w: clamp(140px, 12.5vw, 220px)`, `--bottom-h: clamp(120px, 16.5vh, 200px)`,
`--topbar-h: clamp(40px, 6vh, 56px)`):

| Viewport | topbar | bottom-h | rail-w | Map region | Chrome cost |
|---|---|---|---|---|---|
| **Phone portrait** 393×852 | 51.1 | **140.6** | **140** ← *floor wins* | 253 × 660 | **36% of width** |
| **Phone landscape** 852×393 | **40** ← floor | **120** ← *floor wins* | **140** ← *floor wins* | 712 × 233 | **41% of height** |
| **Tablet portrait** 820×1180 | 56 | 194.7 | **140** ← floor | 680 × 929 | 17% of width |
| **Desktop** 1280×720 | 43.2 | 120 (floor, just) | 160 | 1120 × 557 | 12.5% / 22.7% |

**The finding, stated once:** on every phone viewport, all three sizing tokens resolve to their
`clamp()` **minimum**, not to their `vw`/`vh` term. Those minimums were chosen as desktop floors —
nobody picked 140px as a phone rail width, and 12.5vw would have given 49px in portrait. The
proportional terms are already correct; the floors are what break.

`--bottom-h` in landscape is the sharpest case: 120px of a 393px-tall viewport is **31% of the
screen height** spent on a bar whose contents are ~900–1100px wide and therefore mostly clipped
anyway ([`01`](./01-interaction-inventory.md) §5.3).

---

## 2. `--ui-scale` — one number, two consumers (M1)

### 2.1 The pure definition

New: **`src/state/uiScale.ts`**

```ts
/** The viewport this app's geometry was authored against — the documented desktop minimum
 *  (10-known-limitations.md: "target minimum ~1280×720"). Scale is 1 at or above it. */
export const UI_SCALE_REF_W = 1280
export const UI_SCALE_REF_H = 720

/** Below this the UI stops shrinking and starts scrolling instead (§4). Chosen so the
 *  smallest panel chrome stays hit-testable rather than for any legibility reason —
 *  text has its own, gentler floor (§2.3). */
export const UI_SCALE_MIN = 0.5

/** PURE. No DOM, no store. */
export function computeUiScale(viewportW: number, viewportH: number): number {
  const raw = Math.min(viewportW / UI_SCALE_REF_W, viewportH / UI_SCALE_REF_H)
  return Math.min(1, Math.max(UI_SCALE_MIN, raw))
}
```

Resolved values:

| Viewport | raw | `--ui-scale` |
|---|---|---|
| 393×852 portrait | min(0.307, 1.183) = 0.307 | **0.50** (floor) |
| 852×393 landscape | min(0.666, 0.546) = 0.546 | **0.55** |
| 820×1180 tablet portrait | min(0.641, 1.639) = 0.641 | **0.64** |
| 1180×820 tablet landscape | min(0.922, 1.139) = 0.922 | **0.92** |
| 1280×720 | 1.0 | **1.00** |
| 1920×1080 | 1.5 → capped | **1.00** ← *desktop is byte-identical* |

**The last row is the acceptance criterion for M1**: at every viewport ≥ 1280×720, `--ui-scale` is
exactly `1`, every `calc(Npx * 1)` resolves to `Npx`, and nothing on desktop moves by a pixel.

### 2.2 Where it lives, and why in `state/`

`state/`, not `hud/` — because both `scene/**` (M6's camera framing) and `hud/**` need it, and
`live/**` may read it without importing `hud/**`. That is the exact reason `placementStore.ts` and
`confirmStore.ts` already live there, and their headers say so. Follow the established pattern; do
not invent a new home.

Shape: a tiny zustand store (`uiScale: number`) plus a render-nothing effect component
**`<UiScale/>`**, mounted in `App.tsx` beside the existing `<FactionTheme/>`. `<UiScale/>`:

1. subscribes to `resize` **and** `orientationchange` (and `visualViewport`'s `resize` where
   available, so an iOS address-bar slide is picked up),
2. computes `computeUiScale(innerWidth, innerHeight)`,
3. writes `document.documentElement.style.setProperty('--ui-scale', …)` and `--ui-font-scale`,
4. writes the same number into the store for TS consumers.

**`useFactionTheme.ts` is the precedent for step 3** — one render-nothing effect owning one `:root`
custom property. Copy its shape, including its "this default is what's visible before the effect
first runs" comment discipline: `index.css` must declare `--ui-scale: 1` on `:root` so a
non-app context (or the first paint) is the desktop layout, never an unset variable.

⚠️ **The first write must land before first paint, or a phone flashes the desktop layout.** A React
effect runs *after* the first commit, so `:root`'s static `--ui-scale: 1` paints once at full
desktop size and then reflows to 0.5 — a visible flash, and a reflow that can land mid-mount. Fix it
with a **synchronous inline script in `index.html`'s `<head>`**, ahead of the module script:

```html
<script>
  /* Mirrors state/uiScale.ts's computeUiScale. Duplicated deliberately: it must run before any
     module loads, and it is one expression. uiScale.test.ts pins the two against each other. */
  document.documentElement.style.setProperty('--ui-scale', String(
    Math.min(1, Math.max(0.5, Math.min(innerWidth / 1280, innerHeight / 720)))))
</script>
```

`<UiScale/>` then owns every *subsequent* write. This is the one place in the plan where a constant
is duplicated on purpose, and the test pinning the duplicate to its source is not optional.

⚠️ **Debounce the write, but not the first one.** A resize storm during an iOS address-bar slide
must not thrash `:root` every frame; a ~100 ms trailing debounce with a leading call is enough.
Recomputing on every frame would also re-derive the combat camera projection mid-drag — the failure
`combatLayout.ts`'s header already warns about.

### 2.3 The font scale

Geometry may halve; 11px text may not become 5.5px.

```css
--ui-font-scale: max(0.85, var(--ui-scale));
```

Text sizes that are scaled at all are multiplied by `--ui-font-scale`, never `--ui-scale`. Most text
in this app is already 11–13px, i.e. already at its floor, so **M6's default is to leave font sizes
alone entirely** and only apply `--ui-font-scale` where a size is above ~16px. Fewer changes, less
risk; the token exists so the decision is expressible rather than because every rule needs it.

### 2.4 The retuned tokens — `src/index.css`

Every sizing token's **fixed px terms** are multiplied; the proportional terms are untouched:

```css
--rail-w:   clamp(calc(140px * var(--ui-scale)), 12.5vw, calc(220px * var(--ui-scale)));
--bottom-h: clamp(calc(120px * var(--ui-scale)), 16.5vh, calc(200px * var(--ui-scale)));
--topbar-h: clamp(calc(40px  * var(--ui-scale)),  6vh,   calc(56px  * var(--ui-scale)));
--hud-gap:  calc(8px * var(--ui-scale));
--space-1:  calc(4px * var(--ui-scale));
--space-2:  calc(8px * var(--ui-scale));
```

⚠️ **`--space-2` is mirrored in TypeScript** as `SPACE_2_PX = 8` in `hud/build/buildLayout.ts`, with
a comment demanding the two be kept in sync by hand. Scaling the CSS var breaks that mirror silently
— `mapDropBandPx()` would compute against 8 while the browser lays out against 4. **M8 owns this**
and must make `buildLayout.ts` read the live scale, not the literal. It is the single most likely
silent breakage in the iteration and is hazard **H1** in [`04`](./04-milestones.md) §5.

Resolved main-screen budget after M6 — **machine-computed, not estimated** (see §2.6):

| Viewport | scale | topbar | bottom-h | rail-w | Map region | Chrome cost |
|---|---|---|---|---|---|---|
| 393×852 | 0.500 | 28 | **100** | **70** | 323 × 724 | **17.8% of width**, 15.0% of height |
| 852×393 | 0.546 | 23.6 | **65.5** | 106.5 | 745.5 × 303.9 | 12.5% / 22.7% |
| 820×1180 | 0.641 | 35.9 | 128.1 | 102.5 | 717.5 × 1016 | 12.5% / 13.9% |
| 1280×720 | 1.000 | 43.2 | 120 | 160 | 1120 × 556.8 | **unchanged** |

Compared against §1's before-table: portrait chrome cost halves (**35.6% → 17.8%** of width) and the
landscape bottom bar goes from **40.7% → 22.7%** of screen height. **The main screen fits fully, in
both orientations, at every reference viewport, with no scrolling.** That is the ask's hard
constraint, discharged.

⚠️ **One non-obvious result worth reading before tuning anything.** At 393×852 `--bottom-h` resolves
to **100px — the scaled *maximum*, not the scaled minimum**: `16.5vh` of an 852px-tall phone is
140.6px, which exceeds `200px × 0.5`. So on a tall portrait phone the binding constraint is the
scaled `max`, not the scaled `min`. Anyone re-tuning these tokens by adjusting the floors will find
portrait does not move. (This corrected an earlier hand-computed draft of this table that assumed
the min bound in all four rows.)

### 2.6 These numbers are checked, and the check is reusable

`verify-geometry.mjs`, beside this document, replicates the exact `clamp()` arithmetic above and
`hud/build/buildLayout.ts`'s pure band functions, and prints every table in this file. Run it with
plain `node` — no dependencies, no build:

```sh
node docs/agents/tasks/iteration13/verify-geometry.mjs
```

It is the seed for M6's `tokenBudget.test.ts` and M8's extended `buildLayout.test.ts`: port the
assertions, do not re-derive them by hand. **Every number in §2.4 and §5.1 came out of it**, after a
hand-computed draft of both tables was found to contain four errors.

### 2.5 The TypeScript mirror

Card widths are plain px **numbers** passed to `<Card width>` (`hud/common/cardSizes.ts` says so
explicitly: the CSS custom properties are documentation, the TS numbers are the runtime source of
truth). They cannot read a CSS var. So:

```ts
// state/uiScale.ts
export function useUiScale(): number          // subscribes to the store
export function scaledPx(px: number, scale: number): number   // PURE — Math.round(px * scale)
```

Call sites, each multiplying at the point of use (the constants themselves stay as authored, so the
"what it is at 1×" documentation value is preserved):

| Constant | File | Consumer |
|---|---|---|
| `CARD_W_INPLAY = 72` | `cardSizes.ts` | `EventCardsInPlay.tsx` |
| `CARD_W_DRAW_DISCARD = 68` | `cardSizes.ts` | `DrawDiscardPiles.tsx` |
| `CARD_W_EVENT_TRAY = 150` | `cardSizes.ts` | `EventCardTray.tsx` |
| `CARD_W_COMMON_PLAY = 72` | `cardSizes.ts` | `CommonPlayArea.tsx` |
| `DEFAULT_HAND_CONFIG.cardWidth = 84` | `handLayout.ts` | `CardHand.tsx` (`maxFanWidthPx` is already viewport-derived — leave it) |
| `COMBAT_HAND_CONFIG` | `combatHandConfig.ts` | `CombatHands.tsx` |
| `DETAIL_CARD_WIDTH_PX = 116` | `resourceLayout.ts` | `ResourceModal.tsx` **and** `buildLayout.ts`'s width arithmetic |
| `--worker-icon-size: 52px` / `-detail: 60px` | `index.css` | scale in CSS, not TS |

**`CardHand.tsx` already has a `useViewportWidth()` hook** (and so do `CombatHands.tsx`,
`CombatViewport.tsx`, `CombatDragContext.tsx`, `CardEnlargedOverlay.tsx`). M1 does **not** unify
them — that would be a refactor with no mobile consequence. It only adds `useUiScale()` alongside.
Recorded so a later reader knows the duplication was seen and deliberately left.

---

## 3. Overflow policy — one table, applied everywhere (M7, M10)

Where scaling is not enough, the rule is **scroll on the axis that overflows, never clip, never
wrap into a different layout**.

| Surface | Today | Policy |
|---|---|---|
| **BottomBar** | `overflow: hidden`, no wrap → **truncates content** | `overflow-x: auto; overflow-y: hidden; flex-wrap: nowrap` + `touch-action: pan-x` + `scrollbar-width: thin`. The flex spacer between the clusters becomes `flex: 0 1 auto` so it collapses before any segment does. **Segments keep their order and their `flex-shrink: 0`.** |
| **LeftRail** | `overflow-y: auto` | ✅ already correct; add `touch-action: pan-y` (M3) |
| **`.hud-modal__content`** | `overflow: auto` | ✅ already correct; add `touch-action: pan-y` |
| **Build overlay row** | three absolutely-positioned panels | §5 — bounded height, horizontal scroll strip |
| **Inventory tile grid** | grid of ~300px-min `ModelTile`s | `overflow: auto` inside the panel + a scaled tile min-width (§6) |
| **Event-card tray stack** | `top:50%; translateY(-50%)`, no max-height | `max-height: calc(100dvh - var(--hud-safe-top) - var(--hud-safe-bottom)); overflow-y: auto; touch-action: pan-y` |
| **Combat bands 2/4/5** | staging rows, modules strip, hands | horizontal scroll per row — `CombatPanRail` already establishes the pattern for band 3 |
| **Console panel body** | already scrolls | ✅ verify `touch-action` |
| **Retreat picker list** | `max-height:40vh; overflow-y:auto` | ✅ already correct |

**Anti-pattern, stated explicitly because it is tempting:** do **not** add `flex-wrap: wrap` to the
BottomBar. Wrapping would double the bar's height, eat the map, and produce a layout that exists
nowhere on desktop — a redesign, not a scale.

---

## 4. Why `UI_SCALE_MIN = 0.5` and not lower

Scaling forever would eventually make every panel fit without any scrolling, which sounds like it
satisfies "avoid overflow and rather have things be smaller". It does not satisfy "it generally
works": below roughly half size, an 8px gap becomes 4px, a 22px module slot becomes 11px, and the
1px panel borders disappear into sub-pixel rendering.

`0.5` is therefore where the policy hands over from step 1 (smaller) to step 2 (scroll). It is a
**tunable number with one knob and one consequence**, and if a device is found where 0.5 still
overflows the main screen, the fix is more scrolling, not a lower floor — because the main screen at
0.5 already fits at every reference viewport (§2.4) with margin.

---

## 5. The Build overlay (M8) — the worst offender

### 5.1 Why it breaks

`hud/build/buildLayout.ts` tiles three panels with mixed `vw` + fixed-px arithmetic:

| Panel | `left` | `width` | `right` |
|---|---|---|---|
| Resources | `1vw` | `calc(234px + 3 × var(--space-2))` = **258px** | auto |
| Staging | `calc(1vw + 234px + 4 × var(--space-2))` | `38vw` | auto |
| Inventory | `calc(39vw + 234px + 5 × var(--space-2))` | auto | `1.5vw` |

The `234px` is `2 × DETAIL_CARD_WIDTH_PX (116) + 2 × MODAL_BORDER_PX (1)`. Resolved at **393×852**
(§2.6's script, not by hand):

- **Resources**: `3.9 → 261.9px` — 258px wide, **65.6% of the screen**.
- **Staging**: `269.9 → 419.3px` — **26.3px off the right edge**.
- **Inventory**: `left: 427.3px` against a right edge of `387.1px` → computed width **−40.2px**,
  which CSS clamps to **0**. The panel mounts, occupies no space, and shows nothing.
- **`mapDropBandPx(393, 852)`** returns `149.3 × 434.5` — **non-empty**, but the function never
  clamps to the viewport, so it reports 149.3px of drop surface where only **123.1px** exists.

**Two corrections to an earlier draft of this section, both material:**

1. The band is **not** negative and the drop surface does **not** cease to exist — 82% of it is on
   screen. The real defect is subtler and arguably worse: `mapDropBandPx` returns an **optimistic**
   answer that a test can assert as "non-empty" and pass while a quarter of the band is unreachable.
2. "Broken below ~1000px" was wrong. The measured thresholds:

   | Panel | Intact above |
   |---|---|
   | Inventory has positive width | **460.5px** viewport width |
   | Staging fully on screen | **436.1px** viewport width |

   So the overlay is **intact at landscape phone (852×393) and everything above it** — Inventory is
   232.9px there, the band is 100% on screen. **It breaks in portrait phone only.** That lowers M8's
   urgency without removing it: portrait is a target orientation.

This is not a styling problem. It is arithmetic that assumes a viewport wide enough for 234 fixed
pixels plus 38vw plus a remainder — which is true from ~461px up.

### 5.2 The fix, and the two rejected alternatives

**Rejected — stacking the panels vertically below a breakpoint.** A different layout. Violates the
one rule.

**Rejected — scaling alone.** At `--ui-scale: 0.5` the arithmetic resolves to Resources 4→133px,
Staging 137→286px, Inventory 290→387px. Everything is technically on screen — but Inventory is 97px
wide holding tiles with a ~300px intrinsic minimum, which is a panel that exists and shows nothing.

**Chosen — scale + minimum content widths + a horizontally-scrollable panel row.**

1. Every fixed-px term in `buildLayout.ts` is multiplied by the live `--ui-scale`
   (`234px` → `calc(234px * var(--ui-scale))`, and `SPACE_2_PX` in the TS band maths reads the live
   scale — **hazard H1**).
2. Each panel gets a **minimum content width** (Resources: two scaled detail columns; Staging: its
   canvas floor; Inventory: one scaled tile plus padding).
3. The three panels move from three independent `position: fixed` boxes into **one fixed-position
   flex row** at the top of the screen — same three panels, same order, same left-to-right
   relationship, `flex-shrink: 0` at their minimums, and the row itself is
   `overflow-x: auto; touch-action: pan-x`. On desktop the minimums never bind, the row never
   scrolls, and the resolved geometry is identical to today's. On a phone the player swipes the row.
4. The row is height-bounded: `max-height: min(calc(30vh + …), 45dvh)`, so a contiguous free map
   band always exists **beneath the whole row, across the full viewport width** — strictly larger
   than today's band, which only spanned Staging's own x-range.
5. **`mapDropBandPx()` is rewritten to express (4)** and its existing test file
   (`buildLayout.test.ts`) becomes the acceptance: the band must be non-empty and its area must be
   ≥ today's at 1280×720, at every viewport in the reference table.

Step 3 is the only structural edit in the whole iteration, and it is deliberately the smallest form
of one: three absolutely-positioned siblings become three flex children in the same visual order.
Nothing is hidden, reordered, restyled, or collapsed. **If an implementer finds a way to get the
same guarantee without step 3, take it** — but `mapDropBandPx()`'s non-emptiness at 393px wide is
the criterion, not the mechanism.

---

## 6. Per-surface fit changes (M10)

### 6.1 The `min()` inversion — three surfaces have the same bug

```css
--console-panel-w: min(480px, 34vw);      /* 393px viewport → 133px */
width: min(440px, 34vw);                  /* ConfirmModal → 133px */
--modal-w: 25vw;                          /* Resource modal → 98px */
```

`min(fixed, proportional)` is a *desktop* cap: it stops the panel getting silly-wide on a 4K screen.
On a phone the proportional term is the smaller one, so the cap becomes a **floor-less shrink**.

The corrected shape, which preserves the desktop cap exactly:

```css
min( <desktop cap> , max( <content minimum> , <proportional> ) , 92vw )
```

| Token | Today | Becomes | @1920 | @1280 | @393 |
|---|---|---|---|---|---|
| `--console-panel-w` | `min(480px, 34vw)` | `min(480px, max(320px, 34vw), 92vw)` — floor bare **on purpose**, see below | 480 ✓ | 435 ✓ | 320 |
| `--console-panel-h` | `min(70vh, 620px)` | `min(620px, max(calc(280px * var(--ui-scale)), 70vh), 88dvh, calc(100dvh - --topbar-h - --safe-top - --hud-gap - --hud-safe-bottom))` | 620 ✓ | 504 ✓ | 596 |
| ConfirmModal width | `min(440px, 34vw)` | `min(440px, max(300px, 34vw), 92vw)` | 440 ✓ | 435 ✓ | 300 |
| `--modal-w` | `25vw` | `min(92vw, max(calc(258px * var(--ui-scale)), 25vw))` | 480 ✓ | 320 ✓ | **129** |

The `@1920`/`@1280` columns are the regression guard: **every value at a desktop viewport is
unchanged**, which is what makes this a fit fix rather than a restyle. Pinned by
[`05`](./05-testing.md) §3.5.

> **Correction, made during M10 (iteration 13 implementation).** `--modal-w`'s `@393` cell read
> **361** in the plan as handed over. That is exactly `92vw` at a 393px viewport — the outer clamp
> was recorded instead of the expression being evaluated. Resolved properly at 393×852
> (`--ui-scale` = 0.5): `max(258 × 0.5, 25vw) = max(129, 98.25) = 129`, then
> `min(361.56, 129) = **129**`. The `92vw` term can never bind while `--ui-scale ≤ 1`, because the
> content minimum would have to exceed 92vw to select it. 129px still improves on today's
> `25vw` = 98.25px, and it is the scaled content minimum, which is what the fix is for. M10
> implemented the formula as written and pinned **129**; the table is corrected here to match the
> arithmetic rather than the implementation being bent to match the table. The other three rows
> were re-checked and are correct as tabulated at all three viewports.

> **Correction, made after the merged build was tested on a real phone** ("the console is not
> scrollable and not fully displayed (overflow outside of the screen) on mobile"). Three findings,
> all in the `--console-panel-*` rows; the `--modal-w` and ConfirmModal rows above are unchanged and
> still correct as tabulated.
>
> **(a) The height floor was bare px and it overflowed.** `280px` did not scale while `--modal-w`'s
> floor did. At 740×360 the unscaled floor beat `70vh` (252px) and put the panel's bottom edge at
> 305.6px against a bottom bar whose top edge is at 300px — 5.6px underneath it, unreachable, since
> `#app-root` is `overflow: hidden` by design. That floor now scales.
>
> **(b) The real defect was that NO term knew the bottom bar existed.** All three terms were
> proportions of the viewport, and `70vh` is a proportion of the *large* viewport at that. With a
> browser address bar showing (`dvh` ≈ 0.86 × `vh` on Chrome Android — the state a phone is
> essentially always in) the panel went through the bar by **48.45px** at 740×360 and **13.6px** at
> 360×740 *portrait*, neither of which any `dvh == vh` calculation in this plan could ever have
> shown. The fourth `min()` term is the fix, in the shape `--modal-h` already used: a fill from the
> panel's own top edge down to `--hud-safe-bottom`. The panel now clears the bar by ≥8px **by
> construction** at every viewport in both `dvh` models, rather than by arithmetic re-checked per
> device. It is inert on desktop (540.8px @1280×720, 829.8px @1920×1080 — both above the 504/620 the
> other terms already select), and `modalWidths.test.ts` asserts that non-binding directly.
>
> **(c) The WIDTH floor must NOT scale — the symmetry argument is wrong here.** It was scaled during
> this fix pass (giving `@393` = 160) and **reverted by maintainer ruling**. §2.4's rule assumes the
> surface's contents scale with the frame; the console's do not — every font in `console/**` is a
> fixed 10/11/12px and `--console-tabbar-h` is `26px` — so shrinking the frame only clips the chrome
> harder: the tab bar alone needs ~208px of min-content, so a 160px panel cuts the Overview tab off
> entirely. The floor stays `320px` and `92vw` protects a narrow device. The right fix for chrome
> that does not fit is §3's own step 2 — **make it scroll**: `.console-connect` and `.console-tabbar`
> now carry `overflow-x: auto` + `touch-action: pan-x`, which is what actually answers the "not
> scrollable" half of the report. Three floors, three different correct answers; the deciding
> question is "do this surface's contents scale, or do they clip?", never "does it look like the
> token next to it?".
>
> One row of the device report did **not** reproduce: a 320px-wide device was said to overflow
> horizontally, but `92vw` already caps the width at 294.4px there, floor or no floor.
>
> Also fixed alongside, same defect class, different axis: `.console-panel` and `.console-toggle`
> read no `--safe-*` inset at all, though both are edge-anchored and `TopBar` adds `--safe-top` to
> its own height (M6). On a notched phone the panel's header opened *underneath* the 87px top bar,
> and in landscape the toggle that opens the console sat inside the `--safe-right` cutout. Both are
> wired into M1's propagation contract now; the height's fourth term subtracts the same `--safe-top`
> the `top` adds, so the two are one contract and move together.

### 6.2 The remaining surfaces

| Surface | Change |
|---|---|
| **Common play area** | `CommonPlayArea.css` is `position: fixed; top: var(--hud-safe-top); left: var(--space-2)` — i.e. it already sits **under the LeftRail** at every viewport, desktop included. `left` becomes `calc(var(--rail-w) + var(--space-2))`. A position fix; the strip itself is untouched. (This is a pre-existing overlap, not one the scaling introduces — worth noting in M13.) |
| **Event-card tray** | scaled `CARD_W_EVENT_TRAY`; `max-height` + `overflow-y: auto` on `.event-card-tray__stack` (§3). The `flex-wrap: wrap` + `max-width: 90vw` already there stay. |
| **`ModelTile` / `ImageTile`** | the ~300px intrinsic min-width becomes `calc(300px * var(--ui-scale))`; the grid gets `overflow: auto`. |
| **Console toggle** | 26×120px tab, vertically centred in the right gutter — already fine; scale it and re-derive its `top` against `100dvh` (§[`02`](./02-platform-foundations.md) 1.2). |
| **Setup rotate buttons** *(new, M14)* | `left: calc(var(--rail-w) + var(--space-2)); bottom: var(--hud-safe-bottom)` — the same "anchor past the rail, above the bar" technique the common-play-area fix above uses. Both terms are M1-scaled, so the pair shrinks with everything else. Full spec: [`02`](./02-platform-foundations.md) §5.3. |
| **`FactionPicker`** | **no change.** Already `flex: 1 1 0` with `cqw` text clamps — the most responsive surface in the repo. M12 verifies it and nothing else. |
| **Chooser popover, retreat picker, commands area, opponents' picker, Setup/event staging** | **no change.** Already viewport-clamped ([`01`](./01-interaction-inventory.md) §6). Verify only. |

---

## 7. Map framing (M6)

`CAMERA_DEFAULT_FOCUS_DISTANCE = 15` carries its own comment: *"tuned so ~4 planets are comfortably
visible at once on a 1280+ wide viewport."* On a 393px-wide portrait canvas at the same 40° FOV,
roughly one planet fills the frame — the map "works" but the player cannot see the board.

This is a **framing** change, not a UI change: the same camera, the same fixed tilt, the same
controls, pointed further back so the same world extent is on screen.

New pure module: **`src/scene/lib/framing.ts`**

```ts
/** The aspect the shipped distance was tuned at (1280×720). */
export const FRAMING_REF_ASPECT = 16 / 9

/** PURE. Distance that frames the same world extent at a narrower aspect. Never returns
 *  less than the tuned distance — a wide viewport is already correct. */
export function framingDistance(base: number, aspect: number): number {
  return base * Math.max(1, FRAMING_REF_ASPECT / Math.max(aspect, 0.0001))
}
```

At a 393×852 portrait canvas (aspect 0.46) this asks for `15 × 3.86 ≈ 58`, which
`CAMERA_MAX_DISTANCE = 22` would clamp away. So `CAMERA_MAX_DISTANCE` becomes aspect-derived too
(`framingDistance(22, aspect)`), and **that is a real change to `scene/constants.ts`, a file whose
header calls itself FROZEN.** Do not edit it silently: add the aspect-aware derivation in
`framing.ts`, leave the frozen constants as the *base* values it multiplies, and note the extension
in the frozen file's header. Same discipline `orbit.ts` used when azimuth became user-controlled.

Consumers: `cameraController.ts`'s initial distance and its dolly clamp read `framingDistance(...)`
against the live canvas aspect (R3F's `size`, which already updates from a `ResizeObserver`), not a
bare constant.

**Do not** change `CAMERA_TILT_DEG` or `CAMERA_FOV_DEG`. The fixed-angle contract is load-bearing
for `stagingGroundPoint`, `combatSceneLayout`, and every screen→world inverse in the app.

---

## 8. What this document deliberately does not change

- **World-space constants.** `DROP_SNAP_RADIUS`, `ROUTE_PICK_RADIUS`, `UNIT_MODEL_HEIGHT`,
  `AREA_SNAP_RADIUS_FRAC` — all world units. Scaling them to make targets easier to hit with a
  finger is exactly the "more user friendly" change the ask rules out. Recorded as Q3.
- **`CLICK_TRAVEL_THRESHOLD_PX = 5`.** A finger travels more than a mouse; 5px is tight. Raising it
  is a comfort change, not a works change. Q3 again, with a stated default of *leave it*.
- **Any component's DOM structure**, except the Build overlay's three-siblings→flex-row move (§5.2
  step 3), which is argued for explicitly and bounded to that one file pair.
- **Any font family, colour, radius, or asset.**

---

[← 02 · Platform foundations](./02-platform-foundations.md) · [Overview](./README.md) · [04 · Milestones →](./04-milestones.md)
