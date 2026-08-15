# 05 — The prominent display, and touch

Owned by **M8** (the fixed anchor + the shared selection model) and **M9** (touch).

---

## 1. What "prominent display" already is

`uiStore.selectedCardId` → `<Card forceEnlarged>` → `CardEnlargedOverlay` → `createPortal` into the
shared pop layer at `--z-pop-raised` (45). The ask is explicit that this is *"already implemented"*;
the only complaint is its **position**.

---

## 2. Making the position fixed

> Clicking the card opens it in a prominent display (already implemented, however this prominent
> display position should be fixed, currently it is slightly relative to the cards position in the
> hand).

### 2.1 Why it moves today — read this before changing anything

`CardEnlargedOverlay.enlargedStyleFor` calls `computeEnlargedPosition(previewRect, viewport, size,
undefined, window.innerHeight * 1)`. Inside `cardPosition.ts`:

```ts
const idealLeft = centerX - enlargedSize.width / 2       // ← varies with the preview
const idealTop  = centerY - enlargedSize.height / 2 - liftPx
const left = clamp(idealLeft, margin, viewport.width - enlargedSize.width - margin)
const top  = clamp(idealTop,  margin, viewport.height - enlargedSize.height - margin)
```

`liftPx = window.innerHeight` guarantees `idealTop ≤ 0 < margin`, so **the vertical position is
already effectively fixed** — pinned to the top margin, for every card, at every viewport. That is
`ENLARGED_TOP_ANCHOR_FRACTION`'s whole job (iteration 3.1 stream D2) and it works.

**Only `left` varies**, and only by the hand's own fan step: at today's `restStep ≈ 12.6px`, the
enlarged card slides ~12.6px per card. *"Slightly relative to the cards position"* is a precise
description of a ~12.6px slide, and after item 4 raises the step to ~50px it would become a ~50px
slide across a 7-card hand — three times worse. Fixing it is not cosmetic.

**Do not fix it by editing `computeEnlargedPosition`.** That function is correct, pure, tested
(`cardPosition.test.ts`), and used by the `'preview'` anchor, which is still right for
`ResourceModal` / `EventCardTray` / `CommonPlayArea` / the combat surfaces / the discard card.
Add a third anchor instead, exactly as `'stagingBelow'` was added.

### 2.2 The new anchor

`hud/common/CardEnlargedOverlay.tsx`:

```ts
export type CardEnlargeAnchor = 'preview' | 'stagingBelow' | 'prompt'
```

`hud/common/cardEnlargeAnchor.ts` gains:

```ts
/** The most of the viewport height the prompt card may take. Below the top bar plus its own
 *  margins there is more room than this at every reference viewport; the cap is what stops a
 *  short-but-wide window (1280x600) from deriving a card taller than the screen. */
const PROMPT_MAX_HEIGHT_FRACTION = 0.68

/**
 * The `'prompt'` anchor: the FIXED rect the prominent display occupies, for a card selected in the
 * hand or in an in-play strip. Independent of which card was selected and of where its preview sat
 * — that independence IS the feature (iteration 14, item 4).
 *
 * **[Amended: live feedback, "Make the prominent view of cards appear on the right side of the
 * screen, not in the center."]** Originally shipped horizontally CENTRED on the viewport, to avoid
 * mirroring `--rail-w` (the LEFT rail) in TypeScript. Now anchored to the RIGHT edge instead,
 * `8 * scale` clear of it — the same base the right cluster (`CardHand` + `DrawDiscardPiles`)
 * already uses for its own `right` inset, `index.css`'s `--hud-gap: calc(8px * var(--ui-scale))`
 * (`BottomHud.css`'s `.hud-bottom-hud__cluster--right { right: var(--hud-gap) }`). No new mirroring
 * hazard: there is no right-hand rail to clear, and `--hud-gap`'s base is already a plain reusable
 * constant.
 *
 * This puts the prompt card in the same horizontal band the hand/draw/discard-pile cluster
 * occupies. Not a correctness bug — the overlay paints above the cluster's own stacking — and at
 * 1280x720/1920x1080 there is a real vertical gap besides (~39px / ~73px, prompt card's bottom edge
 * to the hand's highest full-hover top edge; ~23px / ~48px before the live-feedback hand re-tune
 * made the card 10% shorter). At 1280x600, the one reference viewport where
 * `PROMPT_MAX_HEIGHT_FRACTION`'s cap binds, the gap is ~18px — it was a near-touch before the
 * re-tune, and it is still the tightest of the three, but nothing in this function had to change
 * for it: the clearance is re-derived by `verify-geometry.mjs`'s own block whenever either side
 * moves.
 *
 * `top` is `0` and the real top inset is applied in CSS as `margin-top: var(--hud-safe-top)` on
 * `.hud-card-enlarged--prompt` — the same split `phoneTopEnlargedRect` already uses for
 * `--safe-top`, and for the same reason: this function is pure and DOM-free by contract, and
 * `env()`/`--topbar-h` are neither. `margin-top` ADDS to an inline `top`, so the stylesheet
 * supplies the inset without fighting the inline style React writes.
 *
 * PURE. Pass a viewport and a scale; get a rect.
 */
export function promptEnlargedRect(vw: number, vh: number, scale: number): EnlargedRect {
  if (isPhoneSizedViewport(vw, vh)) return phoneTopEnlargedRect(vw, vh)

  const byWidth = clamp(280 * scale, 0.24 * vw, 460 * scale)
  const byHeight = (vh * PROMPT_MAX_HEIGHT_FRACTION) / CARD_ASPECT
  const width = Math.max(MIN_WIDTH_PX, Math.min(byWidth, byHeight))
  const height = width * CARD_ASPECT

  return { left: Math.max(0, vw - width - 8 * scale), top: 0, width, height }
}
```

Resolved (right-anchored; sizes unchanged from the original centred version, only `left` moved):
**1280×720 → 307.2×474, left 964.8**, **1920×1080 → 460×709.7, left 1452**, **1280×600 →
264.4×408, left 1008.9** (the height cap binds), **393×852 → `phoneTopEnlargedRect`, unchanged**.
Compare today's cap of 340px wide: the prompt card is up to 1.35× larger, which is the right
direction now that the previews it grew from are 1.3× larger too.

`MIN_WIDTH_PX` (200) is reused from the file, not redeclared.

### 2.3 CSS

```css
/* hud/common/Card.css */
.hud-card-enlarged--prompt { margin-top: var(--hud-safe-top); }

@media (max-width: 767.98px), (max-height: 479.98px) {   /* PHONE_MEDIA_QUERY */
  /* The phone branch returns `phoneTopEnlargedRect`, which is pinned to the TOP of the screen
     (over whatever is there), not below the top bar. Its inset is the notch alone — the same
     value the existing phone rule on `.hud-card-enlarged` already supplies. */
  .hud-card-enlarged--prompt { margin-top: var(--safe-top); }
}
```

### 2.4 Call sites

`<Card enlargeAnchor="prompt">` on: `CardHand`, `EventCardsInPlay`, `TechnologiesInPlay`. Nothing
else. Every other `<Card>` keeps `'preview'`; `StagingModal`/`BuildingModal` keep `'stagingBelow'`.

---

## 3. The shared selection model

Specified in [`02`](./02-architecture.md) §4 — `hud/common/useCardSelection.ts`, one document
listener over a registry of container elements, `uiStore.selectedCardId` unchanged as the single
global slot.

The three behaviours it must have, each of which the current one-container version gets wrong once
there are three consumers:

1. **Selecting a card in strip B clears strip A's selection.** Free — one global slot.
2. **A `pointerdown` inside ANY registered container does not clear.** Today's check is
   `containerRef.current?.contains(target)`; with three containers it must be "inside any".
3. **A `pointerdown` inside the enlarged portal does not clear.** Already handled
   (`target.closest('.hud-card-enlarged')`); keep it verbatim.

Extract `CardHand.tsx:115-135` into the hook and delete it from the component; a done-when in
[`06`](./06-milestones.md) M8 is that `CardHand`'s own click-away test (if any) passes unmodified —
this repo's proof-of-faithful-extraction idiom (iteration 11's M6a).

---

## 4. Touch

> On mobile: tapping the general card hand area once: same effect as hovering over the general card
> area with the mouse. Pressing and holding on a specific card (1sec or so) opens the prominent
> display. On mobile, the "hover over specific card" effect is not needed.
>
> …in-play cards … when clicking them (press+hold on mobile) they have the same prominent display.

Four behaviours. Each maps onto machinery iteration 13 already built; none needs a new gesture
system.

### 4.1 Tap the cluster → lift it

The hand today wires `useLongPressHover` on its container (`CardHand.tsx:91-94`), so on touch the
cluster lifts after a **400 ms hold**. The ask is a **tap**. That is a change, not an addition:

- **Remove** `useLongPressHover` from the hand's *container*. (It stays on `<Card>` itself, and gets
  a second use in §4.2.)
- Add a tap toggle: on the container's `pointerup`, if `pointerType !== 'mouse'`, travel since
  `pointerdown` is under `CLICK_TRAVEL_THRESHOLD_PX` (reuse `scene/dnd/clickVsDrag.ts` — do not
  invent a second threshold), and no long-press select fired on this pointer, then
  `setHovered(prev => prev === null ? 'cluster' : null)`.
- Dismiss on a `pointerdown` outside the cluster. Reuse `useCardSelection`'s container registry
  rather than adding a second document listener — one listener, two jobs, and they can never
  disagree about what "outside" means.

Mouse is untouched: `onPointerEnter`/`onPointerLeave` still drive `'cluster'`, and the tap path is
`pointerType !== 'mouse'`-gated, which is `useLongPressHover`'s own desktop-identity discipline
(hazard H8).

The in-play strips get the same tap toggle, from the same helper. Put it in
**`hud/common/useClusterLift.ts`** so the hand and the two strips share one implementation —
[`README`](./README.md) commitment 3.

### 4.2 Press and hold a card → prominent display

`scene/dnd/longPressHover.ts` gains **one optional option**, additively:

```ts
export interface UseLongPressHoverOptions {
  onHoverStart(): void
  onHoverEnd(): void
  /** [Iteration 14] Hold duration, ms. Defaults to `LONG_PRESS_MS` (400) — so all five
   *  iteration-13 call sites are byte-identical and their tests pass unmodified. */
  pressMs?: number
}

/** [Iteration 14, item 4] A deliberate press that OPENS something, as opposed to a press that
 *  substitutes for hover. Longer than `LONG_PRESS_MS` so the two are distinguishable on the same
 *  element (a hand card carries both), and short enough not to feel stuck. The ask says
 *  "1sec or so"; see 08-open-questions.md Q7. */
export const SELECT_PRESS_MS = 700
```

Then, per card, `useLongPressHover({ pressMs: SELECT_PRESS_MS, onHoverStart: () => select(id),
onHoverEnd: () => {} })`. The no-op `onHoverEnd` is deliberate and must be commented: this hook
retracts unconditionally on pointerup, which is right for hover and wrong for a selection that must
persist. Do not "fix" the hook's unconditional retraction — five other call sites depend on it.

Everything else about the hook is exactly what this needs and is why it is being reused rather than
rebuilt: mouse is a no-op, a drag past the travel threshold cancels the timer (so a hand-scroll
never opens a card), one pointer owns the press, and `pointercancel` retracts.

### 4.3 Tap a card must NOT select

`onClick` fires for touch too, so leaving `onClick={() => select(id)}` in place would make a tap
select — contradicting §4.1, where a tap must lift the cluster.

Gate it on the pointer type of the gesture that produced the click. Record it in the same
`onPointerDown` the long-press hook already receives:

```ts
const lastPointerType = useRef<string>('mouse')
// onPointerDown: lastPointerType.current = e.pointerType
// onClick:       if (lastPointerType.current === 'mouse') toggle(id)
```

A ref, not state — it must not re-render, and it is read only inside an event handler.
`'mouse'` is the default so a synthetic click (keyboard `Enter` on the focusable `<Card>`,
a test's `fireEvent.click`) still selects, which is the accessible behaviour and keeps existing
tests honest.

### 4.4 No per-card hover on touch

> On mobile, the "hover over specific card" effect is not needed.

```ts
const perCardHoverEnabled = useHoverCapable()   // matchMedia('(hover: hover)')
```

`'cardHover'` is only ever reachable when that is true ([`04`](./04-cards-piles-hand.md) §4.2). This
is a **capability gate, not a device branch** — a hybrid touchscreen laptop keeps the effect for its
mouse, which is the rule `phoneViewport.ts`'s header sets out and which this iteration only sets
aside for the one layout decision in [`02`](./02-architecture.md) §5.

⚠ There is no `hud/common/hoverMediaQuery.ts` on `main` — only `hoverMediaQuery.test.ts`, which is a
**grep test over stylesheets**, not a hook. `useHoverCapable` is new; put it in
`hud/common/useHoverCapable.ts`, subscribe to the `MediaQueryList`'s `change` event (a laptop
docked to a mouse changes answer at runtime), and default to `true` when `matchMedia` is absent
(jsdom) so no existing component test changes behaviour.

### 4.5 The resulting gesture table

| Gesture | Mouse | Touch |
|---|---|---|
| pointer/finger enters the cluster | cluster lifts to 80% | — |
| tap the cluster | — | cluster lifts to 80%; tap again or outside to dismiss |
| pointer over one card | that card rises to 100% | — (§4.4) |
| click a card | prominent display | — (§4.3) |
| hold a card ~700 ms | — | prominent display |
| click/tap away | dismisses the prominent display | dismisses both |
| `Enter` on a focused card | prominent display | prominent display |
