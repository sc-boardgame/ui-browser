# 06 — Milestones

Twelve. **M1 runs alone.** M4 is the second gate — three milestones consume its pure modules and
none of them can start before it lands.

---

## 1. Wave map

```
wave 0   M1  chrome removal + the floating container            ← ALONE
wave 1   M2  deletions (buildable units, module slots)
         M3  resource overview
         M4  the pure modules (overflow spec + size table)      ← gate for M5/M6/M7
wave 2   M5  piles          M8  fixed prompt anchor + selection
         M6  hand           M10 fit-test rewrite
         M7  in-play (lands after M8)
wave 3   M9  touch                                              ← needs M6 + M7 + M8
wave 4   M11 device verification                                ← needs everything
         M12 documentation
```

---

## 2. The milestones

### M1 — Chrome removal and the floating container · **runs alone**

**Owns:** `hud/bottom/BottomBar.tsx` → `BottomHud.tsx`, `BottomBar.css` → `BottomHud.css`,
`hud/HudOverlay.tsx` (one import + one element), `hud/PlayBoundary.css`, `hud/PlayBoundary.test.ts`,
`src/index.css` (the `--bottom-h` comment only), `hud/bottom/BottomBar.test.ts`.

**Does:** [`02`](./02-architecture.md) §1–§2. Deletes the background/border/height/`pointer-events:
auto`; introduces the three absolutely-positioned clusters; drops `PlayBoundary`'s bottom edge to
`calc(var(--safe-bottom) + var(--hud-gap))`; rewrites `--bottom-h`'s doc comment to the reserve-band
contract and adds the matching note to `buildLayout.ts`'s `bottomBarHeightPx` header.

**Does NOT:** touch any child component. Every one of the nine renders exactly as it does on `main`,
just repositioned. That is what makes this milestone reviewable.

**Done when:**
1. `.hud-bottom-hud` has no `background`, no `border-top`, no `height`, and `pointer-events: none`;
   each cluster has `pointer-events: auto`.
2. `--bottom-h`'s **declaration** in `index.css` is byte-identical to `main` — only the comment above
   it changed. `uiScale.test.ts`, `modalWidths.test.ts`, `tokenBudget.test.ts`, `buildLayout.test.ts`
   pass **unmodified**. (If any of those needed editing, the §2.2 decision was implemented wrong.)
3. `PlayBoundary.test.ts`'s two assertions are updated to the new bottom edge and pass.
4. A click on the map in the gap between two clusters reaches the canvas (jsdom test on the
   `pointer-events` chain, plus M11's device check).
5. `--hand-shift-left` still exists and still works (M6 deletes it, not this milestone).

---

### M2 — Deletions · Wave 1

**Owns:** `hud/bottom/BuildableUnits.tsx` `.css` `buildableUnitsLayout.ts` + all three test files,
`hud/bottom/ModuleSlots.tsx` `.css`, new `hud/bottom/InventoryButton.tsx` `.css`,
`live/buildDrop.ts` (one export), `live/buildDrop.test.ts` (one `describe`),
`hud/common/hoverMediaQuery.test.ts` (one allowlist row).

**Does:** [`01`](./01-current-state.md) §3.

**Done when:**
1. The Inventory button renders, opens the overlay, and its `title`/`aria-label` are byte-identical
   to `BuildableUnits.tsx:140-142`.
2. `handleBuildUnitDrop` and its test block are gone; `resolveBuildPlacementTarget`,
   `findBuildDropTarget`, `buildDragStore`, `useBuildableNow` and the `'buildUnit'` `DragKind` all
   still exist and still have live callers — **assert this by running
   `hud/build/placementDrag.test.ts` and `live/sceneDrop.test.ts` unmodified**, not by reading the
   code.
3. `AreaMarkers.tsx`'s two `p.kind === 'buildUnit'` branches are reached by
   `stagingDragHandover.test.tsx`. If they are not, they are dead and go in this milestone — record
   which it was in the commit message.
4. `SlotBox` still exists (`CardPlaceholderFace.tsx` uses it).
5. `localPlayer.moduleSlots` is untouched in `engine/types.ts`, `projectView.ts`, `gameStore.ts` and
   the fixtures; `projectView`'s exact-shape tests pass unmodified.
6. `hoverMediaQuery.test.ts` passes with `BuildableUnits.css` removed from its allowlist.

---

### M3 — Resource overview · Wave 1

**Owns:** `hud/bottom/ResourceSummaryPanel.tsx`, `ResourceSummary.css`, `resourceLayout.ts` +
`resourceLayout.test.ts`, `src/index.css` (`--worker-icon-size-summary` only).

**Does:** [`03`](./03-resource-overview.md) in full.

**Done when:**
1. No reference to `workerpool.png` remains in `src/**`.
2. `workerPoolHeightPx`, `workerPoolHalfCenters`, `unavailableWorkerYOffsetPx`,
   `UNAVAILABLE_WORKER_Y_OFFSET_FRACTION` and `WORKERPOOL_ASSET_PX` are deleted, along with their
   test blocks; `resourceFieldHeightPx`, `RESOURCE_BLANK_ASSET_PX`, `RESOURCE_FIELD_ANCHORS`,
   `worstDepletionOfType`, `depletionLabel` and every `ResourceModal` helper survive.
3. Gas renders **below** crystal (DOM order, not `order`).
4. Both worker halves carry a `title` and a paired `aria-label`; the unavailable icon is greyed and
   its number is not.
5. A pure test reproduces [`03`](./03-resource-overview.md) §5's table — ported from
   [`verify-geometry.mjs`](./verify-geometry.mjs), not re-derived: the panel's total height at each
   of the four reference viewports, and `≤ --bottom-h` at all four. **852×393 is the binding one**
   (3.0px of margin), and its `--ui-scale` is 0.546, not 0.5 — hazard H9.
6. Clicking anywhere in the panel — including on a worker half — still opens `ResourceModal`.

---

### M4 — The pure modules · Wave 1 · **gate for M5/M6/M7**

**Owns:** new `hud/common/bottomOverflow.ts` + test, new `hud/common/bottomCardSizes.ts` + test,
`hud/common/cardSizes.ts` (removes two constants), `hud/common/handLayout.ts` + test.

**Does:** [`02`](./02-architecture.md) §3 and [`04`](./04-cards-piles-hand.md) §2, §4.1, §4.3. No
component changes at all — this milestone is arithmetic plus tests.

**Done when:**
1. `bottomOverflow.test.ts` asserts monotonicity for all three specs and the numbers quoted from the
   ask verbatim (`1/3`, `0.8`, `1.0`).
2. `bottomCardSizes.test.ts` reproduces [`04`](./04-cards-piles-hand.md) §2.2's full table — 12
   widths at four viewports — as `toBeCloseTo` assertions, **ported from
   [`verify-geometry.mjs`](./verify-geometry.mjs)'s output rather than hand-derived** (hazard H9).
3. `handHoverOvershootPx` exists, is tested, and is ≥ 0 for every `count` from 0 to 12.
4. `handLayout.test.ts`'s structural invariants (`hoverStep > restStep`, `hoverStep < cardWidth`,
   symmetry about the fan centre, `count <= 1 → step 0`) pass **unmodified**; only its expected
   pixel numbers change.
5. `npm run build` is green — i.e. nothing still imports `CARD_W_INPLAY` /
   `CARD_W_DRAW_DISCARD`. (They are still imported at this point, by `EventCardsInPlay` /
   `TechnologiesInPlay` / `DrawDiscardPiles`, so **M4 either keeps them as deprecated aliases until
   M5/M7 land, or M4 lands together with the one-line call-site edits.** Pick the second; it is
   smaller. Record which in the commit.)

---

### M5 — Piles · Wave 2 · needs M4

**Owns:** `hud/bottom/DrawDiscardPiles.tsx` `.css`, `hud/common/CardBack.css`.

**Does:** [`04`](./04-cards-piles-hand.md) §3.

**Done when:**
1. `Draw` / `Discard` are the first DOM child of their pile, not the last.
2. Both count badges are top-anchored; grep confirms `DrawDiscardPiles` is `.hud-cardback__count`'s
   only `count`-passing consumer, or a modifier class is used instead.
3. A test asserts the pile wrapper's height equals `visiblePx(h, PILE_OVERFLOW, 'rest')` and the
   card's `translateY` equals `hiddenPx(...)`, at 1280×720 and 393×852.
4. `.hud-cardback` keeps `overflow: hidden`.
5. Q5's default (a count badge on a non-empty discard) is implemented, or explicitly recorded as
   skipped in the commit message.

---

### M6 — The hand · Wave 2 · needs M4

**Owns:** `hud/bottom/CardHand.tsx` `.css`, `src/index.css` (deletes `--hand-shift-left`,
`--hand-card-w`, `--hand-max-fan-w` doc mirrors).

**Does:** [`04`](./04-cards-piles-hand.md) §4. Desktop only — the tap path is M9.

**Done when:**
1. Three discrete states render three distinct `translateY`s, and `'cardHover'` is unreachable
   unless `useHoverCapable()` is true.
2. The hovered fan's widest spread does not reach `DrawDiscardPiles`: a test asserts
   `handHoverOvershootPx(7, cfg) ≤` the hand's applied right margin at all four reference viewports.
3. `--hand-shift-left` is gone from `index.css` and from every consumer.
4. One `transform` string per card, with a pinned term order (translate → rotate), asserted in a
   test.
5. Clicking a card still opens the prominent display via `uiStore.selectedCardId` (M8 changes where
   it appears, not whether).

---

### M7 — In-play strips · Wave 2 · needs M4, M8

**Owns:** `hud/bottom/EventCardsInPlay.tsx` `.css`, `hud/bottom/TechnologiesInPlay.tsx` `.css`,
`hud/common/dnd/touchAction.test.ts` (one policy-table row).

**Does:** [`04`](./04-cards-piles-hand.md) §5.

**Done when:**
1. Both strips overflow at rest and lift on cluster hover; neither enlarges on hover any more
   (`enlargeOnHover={false}`).
2. Clicking a card in either strip opens the **same** prompt-anchored overlay a hand card does, and
   clears any hand selection (one global slot).
3. The centre cluster scrolls horizontally without clipping the bottom overflow — §5.3's
   wrapper-with-`padding-bottom` approach, with the padding pinned to
   `hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')`.
4. `touchAction.test.ts`'s table records `touch-action: pan-x` moving from `.hud-bottom-bar` to
   `.hud-event-cards`.
5. `<Card>`'s `enlargeOnHover` default is still `true`, and every other call site is untouched.

---

### M8 — Fixed prompt anchor + shared selection · Wave 2

**Owns:** `hud/common/cardEnlargeAnchor.ts` + test, `hud/common/CardEnlargedOverlay.tsx` + tests,
`hud/common/Card.tsx` (the `CardEnlargeAnchor` union), `hud/common/Card.css`, new
`hud/common/useCardSelection.ts` + test, `hud/bottom/CardHand.tsx` (extraction only).

**Does:** [`05`](./05-prominent-display-and-touch.md) §2–§3.

**Done when:**
1. `promptEnlargedRect` is pure, DOM-free, and reproduces §2.2's four resolved rects.
2. Selecting **any** hand card at a fixed viewport produces the **identical** rect — asserted as
   equality across all 7 cards, which is the whole point of the milestone.
3. `computeEnlargedPosition` and `cardPosition.test.ts` are **unmodified**.
4. `stagingBelowEnlargedRect` and `cardEnlargeAnchor.test.ts`'s existing cases are **unmodified**.
5. `useCardSelection` clears on an outside `pointerdown`, does not clear inside any registered
   container, and does not clear inside `.hud-card-enlarged`; `CardHand`'s pre-existing click-away
   behaviour is preserved by extraction (its tests, if any, pass unmodified).

---

### M9 — Touch · Wave 3 · needs M6, M7, M8

**Owns:** `scene/dnd/longPressHover.ts` (one optional option + one constant),
`hud/common/useLongPressHover.ts` (re-export), new `hud/common/useHoverCapable.ts` + test, new
`hud/common/useClusterLift.ts` + test, the three cluster components' pointer wiring.

**Does:** [`05`](./05-prominent-display-and-touch.md) §4.

**Done when:**
1. `useLongPressHover.test.tsx` passes **unmodified** — `pressMs` defaults to `LONG_PRESS_MS`, so
   all five iteration-13 call sites are byte-identical.
2. A jsdom test drives `pointerType: 'touch'` through: tap cluster → lifts; tap again → drops; hold
   a card 700 ms → selects; tap a card → does **not** select; drag past
   `CLICK_TRAVEL_THRESHOLD_PX` → neither lifts nor selects.
3. `pointerType: 'mouse'` through the same component produces today's behaviour exactly.
4. `useHoverCapable` defaults to `true` when `matchMedia` is absent, so no existing component test
   changes.
5. Exactly one document-level `pointerdown` listener serves both dismissals
   ([`05`](./05-prominent-display-and-touch.md) §4.1).

---

### M10 — Fit-test rewrite · Wave 2 · may run beside M3/M5/M6/M7 but lands last of them

**Owns:** `hud/bottom/bottomBarScaling.test.ts` → `bottomHudScaling.test.ts`,
`hud/bottom/BottomBar.test.ts` → `bottomHudLayout.test.ts`.

**Does:** [`07`](./07-testing.md) §3.

**Done when:** §3.1's replacement invariant is asserted for all four clusters at all four reference
viewports, and the file no longer references `BuildableUnits` or the deleted worker-pool helpers.

---

### M11 — Device verification · Wave 4

**Does:** [`07`](./07-testing.md) §5, on a real iOS and a real Android device.

**Done when:** every line of §5's script has a recorded pass/fail in a new
`device-verification.md` in this folder. A failure is a finding, not a blocker — record it.

---

### M12 — Documentation · Wave 4

**Owns:** `docs/design/summarization.md` (one new paragraph),
`docs/design/ui-design/03-screen-areas.md` (§2, the bottom bar → the floating HUD),
`docs/design/ui-design/05-card-display-model.md` (the third anchor, the three overflow specs, the
`enlargeOnHover` exception), `docs/design/ui-design/10-known-limitations.md` (the orphaned
`workerpool.png`, the retired buildable-tile drag), and an `acceptance-report.md` in this folder.

**Done when:** the summarization paragraph states the measured final test count, the
`npm run build` / `npm run lint` results, and — plainly — whether M11 ran and what it found.

---

## 3. Dependency graph

```
M1 ──┬─→ M2
     ├─→ M3
     ├─→ M4 ──┬─→ M5
     │        ├─→ M6 ──┐
     │        └─→ M7 ──┼─→ M9
     ├─→ M8 ───────────┘
     └─→ M10 (lands after M3/M5/M6/M7)
                     └─→ M11 → M12
```

Hard edges: **everything depends on M1**; **M5/M6/M7 depend on M4**; **M7 depends on M8** (it needs
the prompt anchor to exist before it can point at it); **M9 depends on M6, M7 and M8**.

## 4. Collision map

`✗` = must not run concurrently · `⚠` = shared file, coordinate · `✓` = independent

| | M1 | M2 | M3 | M4 | M5 | M6 | M7 | M8 | M9 | M10 |
|---|---|---|---|---|---|---|---|---|---|---|
| **M1** | — | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **M2** | ✗ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ |
| **M3** | ✗ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ |
| **M4** | ✗ | ✓ | ✓ | — | ✗ | ✗ | ✗ | ✓ | ✓ | ⚠ |
| **M5** | ✗ | ✓ | ✓ | ✗ | — | ✓ | ✓ | ✓ | ⚠ | ⚠ |
| **M6** | ✗ | ✓ | ✓ | ✗ | ✓ | — | ✓ | ⚠ | ✗ | ⚠ |
| **M7** | ✗ | ✓ | ✓ | ✗ | ✓ | ✓ | — | ⚠ | ✗ | ⚠ |
| **M8** | ✗ | ✓ | ✓ | ✓ | ✓ | ⚠ | ⚠ | — | ✗ | ✓ |
| **M9** | ✗ | ✓ | ✓ | ✓ | ⚠ | ✗ | ✗ | ✗ | — | ✓ |
| **M10** | ✗ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ✓ | ✓ | — |

The `⚠` column on M10 is the reason it lands last of wave 2: it asserts numbers the other five
milestones produce. It may be *written* in parallel; it may not be *merged* first.

M6 × M8 and M7 × M8 are `⚠` because M8 edits `CardHand.tsx` (the click-away extraction) while M6
rewrites its layout. Sequence M8's extraction commit first, or take both.

---

## 5. Hazards

**H1 — the mirror.** `buildLayout.ts`'s `bottomBarHeightPx` hand-mirrors `--bottom-h`'s `clamp()`.
This iteration adds three more viewport-derived size functions
([`04`](./04-cards-piles-hand.md) §2.1). None of them mirrors a CSS token — they are the source of
truth, consumed by TS only — which is deliberate. **Do not add a CSS custom property that duplicates
them.** The old `--hand-card-w`/`--hand-max-fan-w` "documentation mirrors" in `index.css` are
deleted in M6 for exactly this reason.

**H2 — the fit invariant inverts.** Iteration 13's `bottomBarScaling.test.ts` asserts things fit
inside `--bottom-h`. Item 4 makes that false for the raw card heights and true for their *visible*
heights. An agent who "fixes" the failing test by shrinking cards has undone the iteration. §3.1 of
[`07`](./07-testing.md) is the replacement; read it before touching that file.

**H3 — `overflow-x: auto` implies `overflow-y: auto`.** The centre cluster must scroll horizontally
AND overflow vertically. Naïvely setting both properties clips the design.
[`04`](./04-cards-piles-hand.md) §5.3.

**H4 — the click-away listener.** Three containers, one global selection slot. A per-component
listener is the bug ([`05`](./05-prominent-display-and-touch.md) §3).

**H5 — tap vs. click on touch.** `onClick` fires for touch. Ungated, a tap selects, which
contradicts tap-to-lift ([`05`](./05-prominent-display-and-touch.md) §4.3).

**H6 — `pointerType` gating is not device detection.** Every touch behaviour is gated on
`pointerType !== 'mouse'` or `(hover: hover)`, never on a viewport width. The single exception is
[`02`](./02-architecture.md) §5's compaction block, and it must use `PHONE_MEDIA_QUERY` verbatim or
`phoneViewport.test.ts` fails.

**H7 — the two grep tests.** `hoverMediaQuery.test.ts` (an allowlist of stylesheets with `:hover`
rules) and `touchAction.test.ts` (a policy table) both break silently-in-spirit if a file is added,
renamed or deleted without editing them. M1 renames `BottomBar.css`; M2 deletes
`BuildableUnits.css`; M7 moves `touch-action`. All three must edit the corresponding test.

**H8 — desktop identity where this plan is silent.** `scaledPx(N, 1) === N`. Anything this plan does
not explicitly change must be pixel-identical at 1280×720 and above.

**H9 — 852×393 is `--ui-scale 0.546`, not 0.5, and it binds three of the four fit checks.**
`min(852/1280, 393/720) = 0.546`; the `UI_SCALE_MIN` floor of 0.5 does *not* apply there. Reading it
as 0.5 makes `--bottom-h` 64.8 instead of 65.5 and turns a 3.0px margin into a 0.5px failure — which
is exactly what a hand-computed draft of [`03`](./03-resource-overview.md) §5 did.
**Run [`verify-geometry.mjs`](./verify-geometry.mjs) and port its numbers.** In the real tests,
import `computeUiScale` and `bottomBarHeightPx` rather than copying them, so this can never drift
again.

---

## 6. Commit discipline

One milestone per branch, one logical change per commit, and — following iteration 13's own rule —
**a pure extraction/rename lands in its own commit with no behaviour change**, so its acceptance
criterion can be "every pre-existing test for this passes unmodified". That applies to at least
three things here: `BottomBar` → `BottomHud` (M1), the Inventory button extraction (M2), and
`CardHand`'s click-away → `useCardSelection` (M8).
