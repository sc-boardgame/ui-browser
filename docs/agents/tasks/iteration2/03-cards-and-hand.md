# 03 — Cards & Hand

**Stream C. Depends on Stream A (`01`) for the event-card catalog change; the sizing/hand work is
independent.** Suggested agent: **Sonnet 5** (DOM/CSS + fiddly interaction; pure layout math is
unit-tested).

All work is under `src/hud/`. Reuse the existing `<Card>` model
(`src/hud/common/Card.tsx` + `useCardImage.ts`) — **do not** build a second preview/enlarge/load path.

---

## 1. Make all playfield cards a little larger

A global, modest bump (~15–25%) to every card the play area renders. These are driven by a `width`
prop on `<Card>` / `<CardBack>` (height derives from `CARD_ASPECT` in `cardGeometry.ts`).

- `EventCardsInPlay.tsx` — currently `<Card width={56}>`; bump (e.g. → `72`).
- `DrawDiscardPiles.tsx` — bump the draw/discard card widths similarly.
- Resource cards (`04`) are explicitly **small** — exempt from this bump; they have their own sizing.
- The hand has its own, larger sizing (§3) — its numbers are set there, not here.

Centralize the shared bump as named constants (module-level or `:root` CSS custom properties in
`src/index.css`, e.g. `--card-w-inplay`) rather than scattering literals, so "a little larger" is one
edit. Verify enlarged-on-hover overlays still position correctly (`cardPosition.ts` is size-driven and
should just work, but confirm).

---

## 2. Event cards — use the new high-quality phase-sorted files

Individual high-quality event-card files live under `assets/main/shared/cards/event/{1,2,3}/` (sorted
by phase; ≈1340×2100, card aspect), with per-phase backs in `event/Backs/`. See `01` §4.5 for the copy
list and example filenames.

- Pick 2–3 example cards for `eventCardsInPlay` (any phase), copied via `prep-assets.mjs` to
  `cards/event/<id>.jpg`; point the catalog's event `CardDef.art` at the full files.
- Catalog change lives in `src/engine/fixtures/catalog.ts` (`EVENT_CARD_*`). These are independent
  full-quality files (like combat cards) and no longer need `eventCardGrid.ts` slicing — leave that
  module + test intact (harmless) but reference the copied JPGs directly.
- Keep `CARD_ASPECT` (`cardGeometry.ts`) — the event JPGs share it closely; no per-type aspect needed.

---

## 3. Rebuild the hand (MTG: Arena style)

The hand (`src/hud/bottom/CardHand.tsx` + `src/hud/common/handLayout.ts`) is reworked from the current
"collapsed card-backs that fan open on hover" into a **always-revealed, bottom-protruding, dynamically
spaced fan with MTG-Arena hover behavior**.

### 3.1 Target behavior (from the prompt)

1. **Cards moved further into the middle** of the screen and **already revealed** (face-up `<Card>`,
   not `<CardBack>`). Centered horizontally on the play area, not tucked in the bottom-right cluster.
2. **Bigger**, and **partly protruding out of the bottom of the screen** at rest (the bottom portion
   of each card is clipped by the viewport edge — only the readable top ~⅔ shows at rest).
3. **Dynamic spacing/overlap** computed from the **card count**: few cards → spread out, barely
   overlapping; many cards → tighter overlap, all kept within a max fan width. No fixed per-card pixel
   step.
4. **Hover the hand region → the whole hand lifts up** so every card is fully visible (none clipped by
   the bottom edge).
5. **Hover an individual card → that card lifts even higher, enlarges, and is fully readable**, above
   its neighbors.
6. **Reachability invariant (important):** the enlarged/lifted card must rise **high enough that its
   neighbors remain hoverable** — the user can slide the mouse sideways to switch which card is
   enlarged without the big card covering the others' hover targets. This is the defining MTG-Arena
   feel: the lifted card clears the row so the row underneath stays reachable.

### 3.2 Layout math (pure, unit-tested) — extend `handLayout.ts`

Replace the fixed-`spacingPx` model with a count-driven one:

```ts
export interface HandLayoutConfig {
  cardWidth: number         // rest width of a hand card (bigger than today's 92)
  maxFanWidth: number       // total horizontal budget (≈ play-area width); fan never exceeds it
  minOverlap: number        // 0..1 — most a card may overlap its neighbor (many cards)
  maxGap: number            // px — most spacing between card centers (few cards)
  restProtrudePx: number    // how far cards sit below the viewport bottom at rest
  arcCurvePx: number        // gentle vertical arc across the fan
  maxRotateDeg: number
}

export interface HandCardLayout {
  translateX: number        // horizontal offset from hand center
  translateYRest: number    // vertical offset at rest (positive = pushed down / off-screen)
  rotateDeg: number
  zIndex: number
}

// Step between card centers is derived from count so the fan fits maxFanWidth:
//   step = clamp(maxFanWidth / count, cardWidth*(1-maxOverlap), cardWidth + maxGap)
export function computeHandLayout(count: number, index: number, cfg: HandLayoutConfig): HandCardLayout
```

Plus the interaction deltas as pure, tested functions so the component stays declarative:

```ts
// Whole-hand hover lift (all cards fully on-screen):
export function handHoverLift(cfg): number
// Per-card focus lift — MUST exceed handHoverLift by enough that neighbors' hover
// targets remain uncovered (the reachability invariant, §3.1.6):
export function focusedCardLift(cfg): number   // > handHoverLift + (enlargedHeight - cardHeight)/…
export function focusedCardScale(cfg): number  // enlarge factor for the hovered card
```

**Tests (`handLayout.test.ts`, mandatory):**
- Monotonic tightening: `step(count=3) > step(count=7) > step(count=12)`, and `step` never drops below
  `cardWidth*(1-maxOverlap)` nor above `cardWidth+maxGap`.
- Fan width never exceeds `maxFanWidth` for large counts.
- Symmetry: index 0 and index `count-1` are mirror images in X; center card has `translateX≈0`.
- Reachability: `focusedCardLift > handHoverLift` and the lifted+enlarged card's bottom edge sits
  **above** the top edge of the resting row by a positive margin (so neighbors stay hoverable).
- `zIndex` orders so the focused card is above all others; at rest the center is highest.

### 3.3 Component rework — `CardHand.tsx`

- Render **all** hand cards face-up via `<Card id width>` (remove the `CardBack` collapsed stack and
  the pinned/portal open-state machinery, or repurpose the pop-layer only for the enlarged focused
  card). The hand is now always shown.
- Position the hand as a **fixed, horizontally-centered** overlay at the bottom of the play area
  (own container, `pointer-events:auto`), overlapping the map (it's an overlay, like the fan is today).
  It should visually protrude past the viewport bottom at rest (`overflow` visible; cards translated
  down by `restProtrudePx`).
- State: track `hoveredIndex` (which card, if any) and a `handHovered` boolean (pointer within the
  hand region). Drive the three visual states from the pure functions in §3.2. Keep continuous
  transforms in CSS transitions (not React per-frame) — these are discrete hover states, so
  transitions on `transform`/`width` are the right tool.
- Per-card enlarge to full quality reuses `<Card>`'s built-in hover-enlarge, OR you render the focused
  card larger inline; pick one path (don't double-enlarge). Ensure the focused card is fully readable
  (renders the full-quality art via `useCardImage`, same as today's enlarge).
- Keep `uiStore.hoveredCardId`/`enlargedCardId` in sync if other code reads them; `handOpen` may become
  vestigial — if you drop it, remove it from `uiStore` and its (unused) consumers, keeping the build
  green.
- **Reachability in practice:** set `restProtrudePx`, `handHoverLift`, and `focusedCardLift` so that
  when a card is focused, the still-resting neighbors' top edges remain uncovered by the enlarged card
  — verify live by sweeping the mouse across the hand and confirming the enlarged card follows the
  cursor smoothly with no dead zones.

### 3.4 Fixture

The hand fixture is currently 7 combat cards (`hand: [0..6]`). Keep ~7 (a good mid-count to show
dynamic spacing). Optionally add a note/toggle to try 3 and 12 during manual verification of the
count-driven spacing.

---

## 4. Deliverables & tests for Stream C

- `src/hud/common/handLayout.ts` (+ `handLayout.test.ts`) — count-driven layout + interaction-lift
  helpers, fully tested per §3.2.
- `src/hud/bottom/CardHand.tsx` (+ `CardHand.css`) — always-revealed, centered, protruding,
  hover-lift/enlarge hand.
- `src/hud/bottom/EventCardsInPlay.tsx`, `DrawDiscardPiles.tsx` — larger card widths.
- `src/engine/fixtures/catalog.ts` — new event-card art from `event/{1,2,3}/` (see `01` §4.5).
- `src/index.css` / relevant CSS — shared card-size custom properties.
- `docs/design/ui-design.md` — update the card + hand sections (orchestrator).

**Acceptance:** playfield cards visibly larger; hand centered and protruding at the bottom, revealed
face-up, with overlap that visibly changes when the card count changes; hovering the hand lifts all
cards fully on-screen; hovering one card lifts+enlarges it to full readability while its neighbors stay
reachable (you can slide across to switch the focused card). Build/lint/test green.
