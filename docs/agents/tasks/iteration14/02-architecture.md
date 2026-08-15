# 02 — Architecture

---

## 1. From a bar to a floating HUD

`BottomBar.tsx` → **`BottomHud.tsx`** (renamed; `BottomBar.css` → `BottomHud.css`). The rename is
not cosmetic — every doc comment in this repo that says "the bottom bar" is describing a chrome
element that no longer exists, and leaving the name invites the next reader to restore its
background.

### 1.1 The container

```css
.hud-bottom-hud {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  /* No height. No background. No border. The map is behind this, all the way down. */
  display: block;
  /* ⚠ INVERTED from `.hud-bottom-bar`: the container must not eat map drags in the gaps
     between clusters. Each cluster re-enables `auto` on itself — the same pattern
     `.hud-overlay` already uses for TopBar/LeftRail/BottomBar. */
  pointer-events: none;
}
```

The three clusters are `position: absolute` children of it, each `bottom: var(--safe-bottom)` and
each `pointer-events: auto`.

### 1.2 Why three clusters, not one flex row

The one flex row exists because the bar had a fixed height and every segment had to fit inside it.
Once the height is gone, the row buys nothing and costs three things this iteration needs:

1. **Different bottom anchoring per cluster.** The piles hang 2/3 off the edge; the hand hangs ~45%
   off and moves; the in-play strip hangs 30% off. A single `align-items` cannot express that, and
   three different `translateY`s inside one `align-items: center` row is a fight, not a layout.
2. **The hand's hover spread must overflow its neighbours**, not reflow them. Iteration 3's D2 fix
   (`handContainerWidth` derived from the REST step only, so the flex slot never changes width)
   exists purely to stop that reflow. With the hand in its own absolutely-positioned cluster there
   is nothing left to reflow, and the D2 constraint is satisfied structurally instead of
   arithmetically.
3. **The empty middle.** `EventCardsInPlay` is currently the bar's only `flex-grow: 1` element and
   doubles as the spacer — a coupling `EventCardsInPlay.css` documents at length after an
   iteration-13 pass broke it. Three absolutely-positioned clusters have no spacer, so the coupling
   disappears rather than being re-tuned.

### 1.3 The three clusters

```
┌─ .hud-bottom-hud (fixed, bottom: 0, pointer-events: none) ────────────────────────────────┐
│                                                                                            │
│  ┌ --left ────────────────┐   ┌ --centre ───────────────────┐   ┌ --right ───────────────┐│
│  │ ResourceSummaryPanel   │   │ EventCardsInPlay            │   │ CardHand               ││
│  │ FactionPanel           │   │ TechnologiesInPlay          │   │ DrawDiscardPiles       ││
│  │ InventoryButton        │   │                             │   │                        ││
│  └────────────────────────┘   └─────────────────────────────┘   └────────────────────────┘│
│  left: rail-w + gap            left: <after left>                right: gap                │
│                                right: <before right>                                       │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

`BottomHud.tsx` renders exactly this and nothing else:

```tsx
export function BottomHud() {
  return (
    <div className="hud-bottom-hud">
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--left">
        <ResourceSummaryPanel />
        <FactionPanel />
        <InventoryButton />
      </div>
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--centre">
        <EventCardsInPlay />
        <TechnologiesInPlay />
      </div>
      <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--right">
        <CardHand />
        <DrawDiscardPiles />
      </div>
    </div>
  )
}
```

**Left-cluster order is the resource overview FIRST** — that is item 3's *"move the entire resource
overview section further to the left"*. Item 2's deletions already move it left by the width of the
buildable grid + module slots (~330px at 1× — measurable in
[`bottombar_current.png`](./bottombar_current.png)); putting it ahead of the faction panel is the
rest of the move. See [`08`](./08-open-questions.md) Q1 — this is the default, and it is what to
build today.

The centre cluster's horizontal bounds are the only place the three clusters need to know about each
other. Express it in CSS with two custom properties on `.hud-bottom-hud`, set by the left/right
clusters' own widths — or, simpler and what this plan specifies, give the centre cluster
`left`/`right` insets computed from the same pure size table
([`04`](./04-cards-piles-hand.md) §2) rather than from measurement. See
[`08`](./08-open-questions.md) Q2.

---

## 2. `--bottom-h` survives, and its meaning changes

This is the load-bearing decision of item 1, and it is the opposite of what "remove the bottom bar"
sounds like.

### 2.1 The problem

Six things read the bar's height ([`01`](./01-current-state.md) §4). Only ONE of them
(`PlayBoundary`) is asking *"where does the chrome stop?"*. The other five are asking a question
that survives the chrome's deletion intact: **"how much of the bottom of the screen is covered by
HUD?"** — the camera's focus inset, every modal's bottom clearance, the Build overlay's free drop
band, the Setup rotate buttons, the Commands area.

Deleting `--bottom-h` would mean answering that question five more times, with five new numbers that
can drift apart. Renaming it would touch ~15 files and 6 test suites for zero behaviour change and
would invalidate three verbatim-string assertions.

### 2.2 The decision

**Keep `--bottom-h`, keep its `clamp()` byte-identical, and redefine what it documents:**

> `--bottom-h` is the height of the screen band at the bottom that floating HUD occupies. It used to
> be the height of an opaque bar; it is now a reserve. Nothing draws a background at this height any
> more, and no element is clipped to it — the card clusters deliberately overflow past the bottom
> edge. It remains the answer to "how far up from the bottom edge is the map effectively covered",
> which is what all five of its non-`PlayBoundary` consumers actually ask.

Change the comment in `src/index.css` above the token and the header comment on
`buildLayout.ts`'s `bottomBarHeightPx`. Change nothing else. `uiScale.test.ts`,
`modalWidths.test.ts`, `buildLayout.test.ts` and `tokenBudget.test.ts` all keep passing unmodified —
which is the check that this decision was the cheap one.

**This is what makes [`07`](./07-testing.md) §3.1's replacement fit invariant meaningful**: "every
cluster's resting visible height fits inside `--bottom-h`" is a real constraint precisely because
five other subsystems are relying on that number to be true.

### 2.3 The one thing that does move

`hud/PlayBoundary.css`:

```css
/* Iteration 14, item 1: the map now runs to the bottom edge — there is no bar to clear, only
   floating clusters that are allowed to overlap this decorative, pointer-events:none frame
   (exactly as they overlap the map itself). The `--safe-bottom` term stays: a notched device's
   home indicator is a physical obstruction, not chrome. */
bottom: calc(var(--safe-bottom) + var(--hud-gap));
```

`PlayBoundary.test.ts:107` (verbatim string) and `:177` (`after.bottom ≈ 90.867` → now
`≈ 25.367`: `21` safe-bottom `+ 4.367` gap at that fixture's scale) are updated with it.

`mapDropBandPx` (`buildLayout.ts`) keeps `bottomBarHeightPx` as its bottom edge, unchanged — the
band is the region *no panel and no HUD covers*, and the floating clusters cover exactly as much as
they did. This is the one Build-overlay-adjacent line item 1 touches, and it touches it by leaving
it alone deliberately rather than by accident. Say so in the code comment.

---

## 3. The shared overflow primitive

**New pure module: `src/hud/common/bottomOverflow.ts`** (+ `bottomOverflow.test.ts`).

All three card clusters are the same mechanism at three settings. This module is that mechanism,
and it is pure — no DOM, no React, no store — so the geometry is testable without jsdom and the
three components share one definition of "2/3 off the bottom".

### 3.1 The model

A cluster is anchored to the bottom safe-area line. Each card is then pushed DOWN, off the screen,
by however much of it should be hidden:

```
                      ┌──────────┐  ← card top
   visible fraction   │          │
   of the card        │          │
─────────────────────  ──────────  ← viewport bottom (minus --safe-bottom)
   hidden             │          │     translateY = hiddenPx
                      └──────────┘  ← card bottom
```

```ts
/** How much of a card is on screen, per interaction state. 1 = fully visible, 0 = fully hidden.
 *  Monotone by contract: rest ≤ clusterHover ≤ cardHover. */
export interface OverflowSpec {
  /** Nothing is being interacted with. */
  rest: number
  /** The pointer is anywhere in the cluster's own hit area. */
  clusterHover: number
  /** The pointer is on THIS card. Ignored on touch — see 05 §4.2. */
  cardHover: number
}

export type OverflowState = 'rest' | 'clusterHover' | 'cardHover'

/** PURE. Pixels of the card that hang below the viewport's bottom (safe) edge. */
export function hiddenPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * (1 - spec[state]))
}

/** PURE. The visible height (px) at a given state — the term 07 §3.1's fit invariant is written in. */
export function visiblePx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * spec[state])
}
```

### 3.2 The three specs

```ts
/** Piles — "should not be fully in picture… overflow the screen on the bottom by ~2/3."
 *  Static: a pile has no hover behaviour of its own (its `<Card>`/`<CardBack>` still enlarges,
 *  which is a separate mechanism). All three states are equal by design, not by omission. */
export const PILE_OVERFLOW: OverflowSpec = { rest: 1 / 3, clusterHover: 1 / 3, cardHover: 1 / 3 }

/** Hand — "by default… you don't see the entire cards" / "almost fully visible… 4/5 visible" /
 *  "fully visible (no overflow)". The two upper numbers are quoted from the ask; `rest` is
 *  chosen — see 04 §4.2 for why 0.48 and not 1/3. (Shipped at 0.55; re-tuned to 0.48 on live
 *  feedback — "make the overflow of the hand outside of the screen a bit more" — 04 §1.) */
export const HAND_OVERFLOW: OverflowSpec = { rest: 0.48, clusterHover: 0.8, cardHover: 1.0 }

/** In-play strips (item 5) — "overflow out of the screen by default… when hovering over them
 *  they are slightly moved up". "Slightly" is the whole spec; there is no third tier, because
 *  item 5 routes the individual card to the prominent display by CLICK, not by hover. */
export const IN_PLAY_OVERFLOW: OverflowSpec = { rest: 0.7, clusterHover: 0.9, cardHover: 0.9 }
```

`bottomOverflow.test.ts` asserts, for each spec: monotonicity (`rest ≤ clusterHover ≤ cardHover`),
`hiddenPx(h, spec, 'cardHover') === 0` for the hand only, `visiblePx + hiddenPx === h` (within
rounding), and the three numbers quoted from the ask verbatim.

### 3.3 The component-side shape

Each cluster is a `position: relative` box whose height is its cards' `visiblePx` at rest — so the
cluster's own footprint is what is *on screen*, and the layout above it (nothing, here) is never
sized by the hidden part. Each card is then:

```tsx
<div className="…__card" style={{ transform: `translateY(${hiddenPx(h, SPEC, state)}px)` }}>
```

with `transition: transform 180ms cubic-bezier(0.2, 0.8, 0.3, 1)` — the same curve
`.hud-hand__card` already uses, so the two tiers of hand movement and the in-play lift feel like one
system. **The transform is CSS-transitioned, not animated in React**, per the repo's no-`setState`-
per-frame rule: `state` is one of three discrete values and changes only on pointer enter/leave.

### 3.4 Where the in-play strip's scroll container went

`.hud-bottom-bar`'s `overflow-x: auto` + `touch-action: pan-x` (iteration 13 M7) move onto
`.hud-event-cards`, which is the only cluster member that can grow without bound (the hand and the
piles have bounded card counts; in-play cards do not). Update
`hud/common/dnd/touchAction.test.ts`'s policy table in the same commit — that test is a grep over a
hand-maintained list, so a silent move is a failing test, which is the intent.

---

## 4. Selection, and where it lives

Items 4 and 5 both end in *"prominent display"*, driven by a click (desktop) or a long press
(touch). Today only `CardHand` has that: it writes `uiStore.selectedCardId` and renders
`<Card forceEnlarged>`, with a click-away `pointerdown` listener scoped to its own container.

Item 5 gives the same behaviour to two more surfaces. **Do not copy the effect twice.** New shared
hook:

**`src/hud/common/useCardSelection.ts`**

```ts
/** The one owner of `uiStore.selectedCardId`'s click-away contract. Any cluster that can select a
 *  card registers its own container; a `pointerdown` outside EVERY registered container and
 *  outside the enlarged portal clears the selection. */
export function useCardSelection(containerRef: RefObject<HTMLElement | null>): {
  selectedCardId: CardId | null
  toggle(id: CardId): void
  isSelected(id: CardId): boolean
}
```

Implementation note that matters: the existing effect in `CardHand.tsx:124-135` checks
`containerRef.current?.contains(target)` — one container. With three consumers that check must be
"inside ANY registered container", or clicking an in-play card would clear the hand's selection and
vice versa. Keep a module-level `Set<HTMLElement>` of registered containers and one document
listener, mounted while any selection is active. `uiStore.selectedCardId` itself is unchanged — it
is already a single global slot, which is correct: only one card is prominently displayed at a time,
and selecting an in-play card should dismiss a selected hand card.

---

## 5. The phone

Iteration 13's rule — no breakpoints, capability gates only — holds for everything in this
iteration except **one** layout decision, admitted for the reason `phoneViewport.ts`'s header
already sets out: *"they are not smaller versions of the desktop composition; they are the
composition being abandoned because there is nothing left to compose around."*

At 393×852 (scale 0.5) the three clusters' natural widths total ~480px against a 393px viewport
([`04`](./04-cards-piles-hand.md) §2.3 has the arithmetic). One block fixes it, and it originally
did **two** things, not one:

```css
@media (max-width: 767.98px), (max-height: 479.98px) {   /* PHONE_MEDIA_QUERY, verbatim */
  /* 1. [SUPERSEDED — see the live-feedback note below] The left cluster used to drop its two text
        labels here: the leader's name and the word "Inventory". */
  .hud-faction-panel__name    { display: none; }
  .hud-inventory-button__label { display: none; }

  /* 2. The centre cluster gets its OWN full-width row, above the other two. Compaction alone
        leaves it ~15px wide at 393x852 — a sliver, not a strip. Raising it by `--bottom-h` (the
        reserve band the other two clusters occupy, §2) gives it the whole width and costs nothing
        else: at 393x852 it then spans 100..141px above the bottom edge, still well clear of the
        top bar. This is the "composition abandoned rather than shrunk" case `phoneViewport.ts`'s
        header licenses, and it is the ONE such case this iteration adds. */
  .hud-bottom-hud__cluster--centre {
    left: 0;
    right: 0;
    bottom: calc(var(--safe-bottom) + var(--bottom-h));
  }
}
```

Use `PHONE_MEDIA_QUERY` from `hud/common/phoneViewport.ts` — do not retype the numbers.
`phoneViewport.test.ts` reads every `@media` block in `src/**` that uses those thresholds and
asserts agreement; a hand-typed `768px` fails it, which is the point.

### 5.1 [Live feedback, iteration 14 follow-up — mobile] Re-deciding item 1: the Inventory button

*"on mobile device, the inventory button is very small, does not have text and is barely visible"*

Item 1's `.hud-faction-panel__name` half is now moot — a later follow-up moved `FactionPanel` out
of this cluster entirely, into its own fixed rail column (`FactionPanel.css`'s own header), so it no
longer shares this cluster's width budget at all and its phone rule was deleted outright.

The `.hud-inventory-button__label` half stayed, on the reasoning that the button still shares a
tight width budget with the resource panel. That reasoning was sound on width grounds and **wrong
on usability grounds**: hiding the label left a ~10px-tall box with no visible content beyond a
faint border — reachable, per the original claim, but not legible as a control.

**Re-examined with the actual numbers**, now that `FactionPanel` is gone from this cluster:

- Left-cluster budget at 393×852 (the binding, narrowest phone reference viewport): the right
  cluster (hand + piles) needs ~254px, the resource panel + one gap needs ~60px, leaving **~79px**
  for the Inventory button.
- The button's font-size (`12px`) is NOT scaled down by `--ui-scale` (doc 03 §2.3's sub-floor rule
  for text under ~16px), so a rendered "Inventory" label needs roughly the same ~90-110px it needs
  at desktop size — the desktop labeled footprint is 104px. That does not fit in ~79px.
- At 852×393 (the other phone reference viewport, landscape) the budget is enormous (~440px free)
  — the label would fit there easily. But `PHONE_MEDIA_QUERY` is one bucket, not a second
  breakpoint (hazard H6): the decision has to be made once, for the worst case, not per-orientation.

**Decision: the label stays hidden** (the width arithmetic that justified it is still correct — it
just needed re-checking, not reversing), but it is no longer replaced with nothing. The phone branch
now does two things instead of one:

1. A small decorative icon glyph (`.hud-inventory-button__icon`, a 16×16px dot-grid,
   `aria-hidden="true"` — the button's `title`/`aria-label` already carries the full sentence) takes
   the label's place, so the box is not empty.
2. The button itself grows to a literal, **unscaled** `min-width`/`min-height: 44px` — the usual
   mobile minimum-tappable-size guidance — regardless of `--ui-scale`, plus a stronger rest-state
   background (0.14 → 0.28 alpha) so it reads as a control without relying on `:hover`, which touch
   does not have.

```css
@media (max-width: 767.98px), (max-height: 479.98px) {
  .hud-inventory-button {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    background: rgba(58, 208, 176, 0.28);
    border-color: rgba(58, 208, 176, 0.8);
  }
  .hud-inventory-button__label { display: none; }
  .hud-inventory-button__icon {
    display: block;
    width: 16px;
    height: 16px;
    background-image: radial-gradient(circle, #eaf3f1 35%, transparent 36%);
    background-size: 8px 8px;
  }
}
```

This still fits the budget with margin: at 393×852 the left cluster becomes 104px (was 81px with
the label-less box), and 104 + 254 = 358 ≤ 393 (35px to spare). At 852×393 it becomes ≈109.3px, well
inside that viewport's much larger budget. `centreClusterInsets.ts`'s `leftClusterContentWidthPx`
carries the corrected literal (44, unscaled, replacing the old `42 * scale`) — see that module's own
header for the exact arithmetic, and `verify-geometry.mjs`'s §2.3 block for the ported numbers.

---

## 6. z-order

Unchanged, and worth stating because three overlapping clusters make it look like a new problem.

| Layer | Token | What |
|---|---|---|
| 0 | `--z-canvas` (0) | `.map-viewport` — now visible all the way down |
| 10 | `--z-hud` (10) | `.hud-overlay`, and therefore every cluster |
| 40 | `--z-hud-pop` (40) | the shared pop layer; Inventory / Staging / Resources panels |
| 45 | `--z-pop-raised` | `.hud-card-enlarged` — the prominent display, above the panels |
| 50 | `--z-pop-blocking` | `ConfirmModal` |

Within `.hud-bottom-hud`, the clusters are siblings in DOM order (left, centre, right), so the right
cluster paints over the centre one. That is the correct order for the one case where they overlap:
the hand's hover spread reaching leftward past the in-play strip. Do not add `z-index` to the
clusters — DOM order already says it, and a new stacking context here would trap
`.hud-card-enlarged`'s portal target reasoning that `cardEnlargeAnchor.ts` documents.
