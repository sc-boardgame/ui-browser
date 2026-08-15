# 07 — Testing

---

## 1. The gate, and the baseline

```
npm --prefix ../ui-console run build     # or: npm run predev — nothing here works without it
npx tsc -b --force                       # NOT `tsc --noEmit` (checks nothing here)
                                         # NOT bare `tsc -b`  (reuses a stale cache)
npm run lint                             # must be silent
npm test                                 # must be all-green
npm run build                            # must exit 0
```

**Measure the baseline before touching anything and write it here:**

```
files: ____   tests: ____   (measured on main @ 5e16dcb, date: ____)
```

Do not quote the figure from `docs/design/summarization.md` — it is stale by several merges, and
this repo's own history has an iteration quoting a stale baseline into its acceptance report.

**A stale sibling `../ui-console/dist` silences every cross-repo alarm this repo has.** Rebuild it
first, always. That is not a build step, it is an audit.

---

## 2. Four reference viewports

Used by every arithmetic test in this iteration. They are iteration 13's, unchanged, so the two
iterations' fit tables are directly comparable.

| Viewport | `--ui-scale` | `--bottom-h` | what it is |
|---|---|---|---|
| 1280×720 | 1.000 | 120.0 | the documented desktop minimum — binds the horizontal fit |
| 1920×1080 | 1.000 | 178.2 | the common desktop |
| 393×852 | 0.500 | 100.0 | iPhone 15 Pro portrait |
| **852×393** | **0.546** | **65.5** | the same device rotated — **binds every vertical fit** |

`computeUiScale(w, h) = min(1, max(0.5, min(w/1280, h/720)))`;
`--bottom-h = clamp(120·s, 0.165·h, 200·s)`. Both already exist as pure, tested functions
(`state/uiScale.ts`, `hud/build/buildLayout.ts`) — **import them, do not re-implement them.**

⚠ 852×393 resolves to **0.546**, not the `UI_SCALE_MIN` floor of 0.5 — `min(852/1280, 393/720) =
min(0.666, 0.546)`. Reading it as 0.5 puts `--bottom-h` at 64.8 instead of 65.5, and it is the
viewport that binds three of the four cluster fit checks. Run
[`verify-geometry.mjs`](./verify-geometry.mjs) and port its numbers; do not hand-derive them.

---

## 3. Existing suites: what breaks, and what replaces it

### 3.1 ⚠ `bottomBarScaling.test.ts` → `bottomHudScaling.test.ts` — the invariant inverts

**Today (29 KB):** three `describe` blocks headed *"fit arithmetic — X against `--bottom-h`"*, for
`ResourceSummaryPanel`, `FactionPanel` and `BuildableUnits`, plus a sweep asserting that every fixed
px term in the bar's contents is `--ui-scale`-scaled.

**Two of the three subjects are being deleted or rebuilt, and the invariant itself is now false**
for the card clusters, deliberately ([`README`](./README.md), the boxed warning).

**The replacement invariant, in one sentence:**

> Every bottom-HUD cluster's **resting visible height** — the part that is on screen when nothing
> is hovered — fits inside `--bottom-h`, at all four reference viewports.

It is falsifiable in exactly the way the old one was, it is what `--bottom-h`'s five surviving
consumers actually depend on ([`02`](./02-architecture.md) §2), and it is why
[`03`](./03-resource-overview.md) §5 and [`04`](./04-cards-piles-hand.md) §2 have the numbers they
have. Concretely, for each of the four reference viewports:

| Cluster member | resting visible height | source |
|---|---|---|
| `ResourceSummaryPanel` | its full height (no overflow spec) | [`03`](./03-resource-overview.md) §5 |
| `DrawDiscardPiles` | `visiblePx(pileH, PILE_OVERFLOW, 'rest')` + label + gap | [`04`](./04-cards-piles-hand.md) §3.1 |
| `CardHand` | `visiblePx(handH, HAND_OVERFLOW, 'rest')` | [`04`](./04-cards-piles-hand.md) §2.2 |
| `EventCardsInPlay` / `TechnologiesInPlay` | `visiblePx(inPlayH, IN_PLAY_OVERFLOW, 'rest')` | [`04`](./04-cards-piles-hand.md) §2.2 |
| `FactionPanel` | unchanged from `main` | its existing block, kept |

Plus **three assertions the old file could not have made**, each guarding a specific way this
iteration can regress:

1. **`clusterHover` is allowed to exceed `--bottom-h`, and does.** Assert it explicitly, with a
   comment saying why (transient, pointer-driven, nothing is sized from it). Without this, a later
   reader "fixes" the hand by shrinking it.
2. **The three clusters' resolved widths sum to ≤ the viewport width** at each reference viewport,
   with the phone compaction applied at the two phone sizes —
   [`04`](./04-cards-piles-hand.md) §2.3's table, ported.
3. **Desktop identity for what did not change**: `FactionPanel`'s and the Inventory button's
   resolved sizes at 1280×720 are byte-identical to `main` (hazard H8).

**Keep** the file's existing "every fixed px term is scaled" sweep, minus the deleted components'
rows and plus the new modules' — it is what caught the `WORKERPOOL_FIELD_WIDTH_PX` /
`BADGE_SIZE_PX` unscaled-constant defects, and this iteration adds a dozen new constants.

### 3.2 `BottomBar.test.ts` → `bottomHudLayout.test.ts`

Asserts CSS strings (`height: calc(var(--bottom-h) + var(--safe-bottom))`, the gradient, the
`overflow-x`) and the bar's child order. Rewrite against the new container: **no** `height`, **no**
`background`, **no** `border-top`, `pointer-events: none`, three clusters in the order
left / centre / right, and each cluster `pointer-events: auto`.

### 3.3 `PlayBoundary.test.ts` — two edits

`:107`'s verbatim string and `:177`'s `after.bottom ≈ 90.867` → `≈ 25.367`
([`02`](./02-architecture.md) §2.3). Everything else in that 10 KB file is about the other three
edges and is untouched.

### 3.4 `resourceLayout.test.ts` — delete four blocks

The `workerPoolHeightPx` / `workerPoolHalfCenters` / `unavailableWorkerYOffsetPx` /
`WORKERPOOL_ASSET_PX` blocks go with their subjects. Everything else — the `ResourceModal` helpers,
`resourceFieldHeightPx`, the depletion helpers — stays.

### 3.5 `handLayout.test.ts` — new numbers, same structure

Every structural invariant passes unmodified ([`06`](./06-milestones.md) M4 done-when 4). Only
expected pixel values change. If a structural assertion breaks, the re-tune became a rewrite and
should be reviewed as one.

### 3.6 The four card-overlay suites

`cardSizes.test.ts` (loses two constants, gains the three functions' floors/caps),
`cardPosition.test.ts` (**unmodified** — M8 must not touch that function),
`cardEnlargeAnchor.test.ts` (existing `stagingBelow` cases **unmodified**, new `prompt` cases
added), `CardEnlargedOverlay.test.tsx` + `cardEnlargeStacking.test.tsx` (a third anchor in the
union; the stacking test's `--z-pop-raised` assertion is unaffected).

### 3.7 The two grep tests — hazard H7

`hoverMediaQuery.test.ts`'s allowlist: **remove** `hud/bottom/BuildableUnits.css`; **add** any new
stylesheet that authors a `:hover` rule (likely `InventoryButton.css`, possibly `BottomHud.css`).
`touchAction.test.ts`'s policy table: `touch-action: pan-x` moves from `.hud-bottom-bar` to
`.hud-event-cards`.

### 3.8 What must pass **unmodified** — the load-bearing check

If any of these needs an edit, a decision was implemented wrong, not merely differently:

- `state/uiScale.test.ts` — including `:202`'s verbatim `--hud-safe-bottom` declaration
- `state/tokenBudget.test.ts` — the `--rail-w` / `--bottom-h` / `--topbar-h` clamp mirrors
- `hud/common/modalWidths.test.ts` — every `--modal-h` / `--console-panel-h` number
- `hud/build/buildLayout.test.ts` — `bottomBarHeightPx` and every derived band number
- `hud/common/cardPosition.test.ts`
- `hud/common/useLongPressHover.test.tsx`
- `hud/build/placementDrag.test.ts`, `live/sceneDrop.test.ts` — M2's proof that it deleted only the
  dead path
- every `live/projection/**` exact-shape test — M2 removes a renderer, not a wire field

---

## 4. New test files

| File | Kind | Asserts |
|---|---|---|
| `hud/common/bottomOverflow.test.ts` | pure | monotonicity per spec; the three quoted fractions; `visiblePx + hiddenPx === h` |
| `hud/common/bottomCardSizes.test.ts` | pure | [`04`](./04-cards-piles-hand.md) §2.2's 12-width table; floors bind at 393×852; caps bind at 1920×1080 |
| `hud/common/useCardSelection.test.tsx` | jsdom | three containers, one slot; outside-clears; inside-any-container and inside-`.hud-card-enlarged` do not |
| `hud/common/useHoverCapable.test.tsx` | jsdom | `matchMedia` absent → `true`; `change` event re-renders |
| `hud/common/useClusterLift.test.tsx` | jsdom | tap toggles; drag past threshold does not; mouse path is a no-op |
| `hud/bottom/bottomHudScaling.test.ts` | pure | §3.1 in full |
| `hud/bottom/bottomHudLayout.test.ts` | css-text | §3.2 |
| `hud/bottom/ResourceSummaryPanel.height.test.ts` | pure | [`03`](./03-resource-overview.md) §5's table |
| `hud/bottom/CardHand.touch.test.tsx` | jsdom | [`06`](./06-milestones.md) M9 done-when 2 and 3 |

Three of those — `bottomCardSizes.test.ts`, `bottomHudScaling.test.ts` and
`ResourceSummaryPanel.height.test.ts` — are **seeded by [`verify-geometry.mjs`](./verify-geometry.mjs)**.
Run it, port its output as expectations, and delete nothing from it: it is also the artefact that
makes a future retune of the size table (Q3, Q7) a one-line change with a visible consequence.

**Prefer a pure module + a colocated `*.test.ts` over a component/DOM test** — this repo's stated
convention. Six of the nine above are pure, and that is the ratio to aim for: the geometry is the
risk, and the geometry is pure.

---

## 5. ⚠ What tests cannot cover — the device script (M11)

Four of this iteration's six items are about how something *feels*, and no assertion reaches that.
This repo has a documented history — iterations 4, 7, 8 — of a live check catching what a fully-green
suite could not. Run this on a real iOS device **and** a real Android device:
`npm run dev -- --host`, open the LAN URL, inspect via Safari Web Inspector (iOS, Mac only) or
`chrome://inspect` (Android).

**Layout**

1. The map is visible all the way to the bottom edge. No band, no gradient, no line.
2. Nothing in the bottom HUD is clipped horizontally in either orientation; the centre strip
   scrolls with a finger.
3. The left cluster's compaction ([`02`](./02-architecture.md) §5) does not hide the faction badge
   or the Inventory button — only their text.
4. The green `PlayBoundary` frame runs to the bottom and the floating cards overlap it without
   looking broken.

**The three card clusters**

5. Piles: ~1/3 visible, labels above them and legible, the draw count readable.
6. Hand at rest: each card's face is identifiable — this is the check that `rest: 0.48` is the
   right number, and the number to change if it is not. (It has already moved once on live
   feedback, 0.55 → 0.48, together with a 10% smaller card and a tighter `restOverlap` — 04 §1.
   That is the direction with a floor under it: 04 §1's 19.4px sliver is what "too far" looks
   like.)
7. Tap the hand → all cards lift to ~4/5. Tap again or elsewhere → they drop.
8. Hold a hand card ~700 ms → the prominent display opens **in the same place every time**, for
   every card. This is item 4's actual complaint; verify it by opening three different cards in
   a row.
9. Hold an in-play card → the same display, in the same place.
10. A finger-drag across the hand neither lifts a card nor opens one (the travel-threshold gate).

**Regression**

11. A unit drag from the map still works, including a drag that starts in the gap *between* two
    clusters — the `pointer-events: none` chain ([`06`](./06-milestones.md) M1 done-when 4).
12. Open the Build/Inventory overlay: the three panels still tile, and the Staging→map drop band is
    unchanged (`--hud-safe-bottom` was not touched).
13. Open the resource modal from the new panel; drag a worker onto a card.
14. The console panel still opens full-screen and scrolls.

Record every line's outcome in `device-verification.md`. **A failure is a finding, not a blocker** —
this plan's numbers are a starting table, and §5 items 6, 7 and 8 are exactly the ones the
maintainer is most likely to want retuned after seeing them.

---

## 6. Regression posture

Desktop at ≥1280×720 is the design target and is where this iteration deliberately changes a lot.
The honest statement of what "no regression" means here:

- **Byte-identical:** every layout token's value, every modal's geometry, the Build overlay, the
  combat viewport, the console panel, the left rail, the top bar, `computeEnlargedPosition`, and
  every `<Card>` outside the three bottom-HUD surfaces.
- **Deliberately changed:** the bottom band's entire composition, three card size constants, the
  hand's overlap constants, the prominent display's horizontal position, and hover-enlarge on the
  two in-play strips.
- **Deleted:** the buildable-unit grid and its map drag, the module slots, the worker-pool strip
  art, `--hand-shift-left`.

Say all three lists out loud in the M12 summarization paragraph. A reader six months from now
needs to know which of the three a surprising behaviour falls into.
