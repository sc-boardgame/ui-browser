# 05 — Testing

*Part of [Iteration 13](./README.md).*

---

## 1. The gate

```sh
git -C ../ui-console pull --ff-only && npm run prebuild
npx tsc -b --force     # ← the real type check
npm run lint           # oxlint, silent on success
npm test               # vitest run
npm run build          # exit 0
```

Two corrections this repo learned the hard way, restated because they are easy to lose:

- **`npx tsc --noEmit` checks nothing.** The root `tsconfig.json` declares `files: []` and only
  project references, so it reports clean against a tree that cannot parse.
- **Bare `npx tsc -b` is incremental** and was observed reusing a stale cache during iteration 12.
  `--force` is the gate.

And the cross-repo one: **a stale sibling `sc-console/dist` silences every cross-repo alarm this repo
has.** Rebuild it before trusting a green bar. (This iteration touches no wire shape, so the risk is
lower than usual — but the habit is cheap.)

---

## 2. Baseline

**Measure it; do not quote it from here.** The last recorded figure is 258 files / 5861 tests at the
close of iteration 12, and `main` has moved since. Run `npm test` on `main` before the first
milestone branch, write the number in, and treat the delta as the iteration's own:

```
Baseline (main @ 924bc2b): 260 files / 5872 tests (5604 passed, 268 skipped)
Close  (iteration13):      291 files / 6450 tests (6182 passed, 268 skipped)
```

Measured on the iteration-13 working checkout at `924bc2b` (the plan merge is docs-only, so this is
`main`'s number). `npx tsc -b --force`, `npm run lint` and `npm test` were all clean; the sibling
`../ui-console` was freshly cloned and built (`b1fac94`) before the run.

---

## 3. What is testable without a device

The environment is `vitest`, default `node`, with per-file `// @vitest-environment jsdom` opt-in
(`vite.config.ts`). **jsdom implements Pointer Events well enough to dispatch them, and implements
`touch-action`, pointer capture, `env()`, `dvh`, and layout not at all.** So the discipline this
repo already uses — extract the decision into a pure function, test that, and keep the React/DOM
part thin — is the only way most of this iteration gets covered. Every new module below is pure for
exactly that reason.

### 3.1 `uiScale.test.ts` — new, pure

| Assertion | Why |
|---|---|
| `computeUiScale(1280, 720) === 1` | The desktop identity. If this ever fails, every desktop layout has silently moved. |
| `computeUiScale(1920, 1080) === 1` and `computeUiScale(3840, 2160) === 1` | Capped, never > 1. |
| `computeUiScale(393, 852) === UI_SCALE_MIN` | Portrait phone floors out. |
| `computeUiScale(852, 393)` ≈ 0.546 | Landscape phone uses the height term. |
| Monotone in both arguments | A larger viewport never scales down. |
| `scaledPx(72, 1) === 72` | Integer identity at 1×. |

Plus a **grep test** (`viewportUnits.test.ts`, new — the same shape as this repo's existing
drift-alarm tests) over `src/**/*.css` and the layout `.ts` modules:

- no `100vh` survives in a `height`/`top`/`inset` position on a fill-to-bottom element (allowlist
  the proportion cases by explicit selector),
- `--bottom-h`, `--topbar-h` and the four `COMBAT_*_H` band constants still use `vh`, **not** `dvh`
  (hazard H6).

### 3.2 `pinch.test.ts` — new, pure, no DOM

| Assertion |
|---|
| `pinchScale` of two identical point pairs is `1`. |
| `pinchAngleDelta` is signed and wraps correctly across ±π (reuse `orbit.ts`'s `wrapAzimuth` — do not write a second wrapper). |
| `pinchCentroid` is the midpoint. |
| `pinchScaleToWheelDelta(s)` and a real wheel `deltaY` of matched magnitude produce the same distance change through `ZOOM_WHEEL_SENSITIVITY`. |
| **The precedence guard:** a recognizer fed a second pointer while a drag flag is set emits no gesture. Expressed as a pure `shouldStartCameraGesture(pointerCount, dragActive, placementActive)` so it is testable without a canvas. |

### 3.3 `pointerSession.test.ts` — new, jsdom

Against a fake target element with a stubbed `setPointerCapture`:

| Assertion |
|---|
| Binds exactly one each of `pointermove`/`pointerup`/`pointercancel`/`lostpointercapture`. |
| Removes all four on `pointerup`, on `pointercancel`, and on explicit dispose. |
| `pointercancel` calls `onCancel`, **never** `onUp`. |
| `lostpointercapture` calls `onCancel`. |
| The disposer is idempotent and re-entrant-safe. |
| A `setPointerCapture` that throws does not prevent the session from working. |

Per-system cancel semantics — the load-bearing part of M2, one test each:

| System | Assertion |
|---|---|
| `useDragToken` | on `pointercancel`: `uiStore.drag` cleared, `highlightId` null, and `submitAndReport` / `reportUnitDropMiss` / `handleUnitEntityClick` all **uncalled**. |
| `useDomDrag` | on `pointercancel`: `onDrop` **uncalled** (not called with `null`). |
| `placementDrag` | on `pointercancel`: nothing submitted, `placementStore.drag` cleared, no `consume()`. |
| `usePanZoom` | on `pointercancel`: `grab` cleared, camera position unchanged from its last move. |

`CombatDragContext.test.tsx`'s existing `pointercancel` block is the reference — read it before
writing these.

**`pointerId` isolation — the M14 enabler**, one test per system:

| Assertion |
|---|
| A `pointermove` carrying a **foreign** `pointerId` is ignored: no ground query, no highlight change, no ref write. |
| A `pointerup` carrying a foreign `pointerId` **does not end the drag** — the session stays active and nothing is submitted. This is the exact defect that makes "one finger drags, one finger presses" impossible today. |
| A `pointercancel` carrying a foreign `pointerId` does not cancel the session. |

### 3.3b `SetupRotateButtons.test.tsx` — new, jsdom (M14)

| Assertion | Why |
|---|---|
| `cycleSetupPlacement(+1)` and `handleSetupPlacementWheel(deltaY > 0)` produce the **same** `hoveredIndex`; `-1` matches `deltaY < 0`. | One walk, three callers — they can never disagree. |
| `handleSetupPlacementWheel` still returns `true` for a `'setupPlanet'` drag with `hoveredIndex === null` and with a no-sibling candidate. | The shipped zoom-suppression semantics survive the extraction. **This is a pre-existing test that must pass unmodified.** |
| Buttons render `disabled` when no `'setupPlanet'` drag is in flight, and render nothing at all in mock mode. | The gate. |
| **End to end:** a `'setupPlanet'` drag begun by pointer A, then `pointerdown`/`pointerup` from pointer B on the right button → `hoveredIndex` advanced **and** the drag still active. | The feature, stated as one assertion. |
| A subsequent `trackSetupPlacementPointer` within the same grid cell does **not** reset the cycled index. | The already-built same-cell guard, pinned from the button path rather than only the wheel path. |
| The buttons' resolved `left`/`bottom` clear `--rail-w` and `--hud-safe-bottom` at all four reference viewports. | Pure token arithmetic, same shape as M6's. |

### 3.4 `touchAction.test.ts` — new, grep

A hand-maintained table of drag-source selectors (the same "hand-maintained allowlist plus a drift
alarm" pattern `commandsArea.ts` already uses), asserting each has a `touch-action` declaration, and
a second table of scroll containers asserting each has a `pan-*` or `auto` one. **The drift alarm is
the point** — a future drag source added without `touch-action` fails this test rather than failing
silently on a phone.

Also: every stylesheet that authors a `:hover` rule has it inside `@media (hover: hover)`.

### 3.5 Layout arithmetic — extend existing suites

| Suite | Add |
|---|---|
| `hud/build/buildLayout.test.ts` | `mapDropBandPx(393, 852)` non-empty; `mapDropBandPx(1280, 720)` area ≥ today's; the three panels' resolved rects at 1280×720 **identical to the current pinned values**; no overlap at 393, 852, 1280, 1920. |
| `hud/combat/combatLayout.test.ts` | fixed bands + 120px floor ≤ viewport height at 393×852 and 852×393. |
| `hud/common/cardSizes.test.ts` | scaled widths at 0.5 still let ≥ 4 event-tray cards fit in `90vw` at 393px (or, if they cannot, that they **wrap** — the existing assertion's intent, restated for the phone case). |
| new `tokenBudget.test.ts` | the four rows of [`03`](./03-scaling-and-fit.md) §2.4 — resolved `--rail-w`/`--bottom-h`/`--topbar-h` at each reference viewport, computed from the same `clamp` arithmetic the CSS uses. **Including the 1280×720 row, unchanged.** |
| new `modalWidths.test.ts` | every row of [`03`](./03-scaling-and-fit.md) §6.1, including the `@1920` and `@1280` regression columns. |

---

## 4. What tests cannot cover, and must therefore be checked

Listed explicitly so nobody mistakes a green bar for coverage:

1. Whether a drag **actually works** with a finger. jsdom has no `touch-action`; the very mechanism
   under test does not exist there.
2. Whether `pointercancel` fires in the situations it is supposed to. It is a browser decision.
3. Whether pinch feels like the wheel, or twist like the right-drag.
4. Whether a panel is legible at `--ui-scale: 0.5`.
5. Whether iOS purges a `ModelTile`'s WebGL context (M11 exists for this).
6. Whether safe-area insets land where they should on a notched device.
7. Whether every Escape-dismissible surface has a reachable `×` — [`01`](./01-interaction-inventory.md)
   §7.5. This is a **per-surface acceptance row in §5, not an assumption.**

---

## 5. The device script (M12)

**At minimum: one real iOS device (Safari) and one real Android device (Chrome), both orientations.**
A desktop browser's device-emulation mode does not substitute — it emulates the viewport, not the
input stack, and every ❌/⚠️ in [`01`](./01-interaction-inventory.md) is an input-stack problem.

**Setup.** Vite binds to localhost by default, so a phone cannot reach it:

```sh
npm run dev -- --host          # prints a LAN URL; open that on the phone
cd ../server && ./gradlew run  # two seats; use the /join link so the phone types no token
```

Remote inspection — needed for the console-error checks in steps 1 and 22:

- **iOS**: Settings → Safari → Advanced → Web Inspector, then Safari on a Mac → Develop → *device*.
  There is no non-Mac path; if none is available, say so in the report rather than reporting a step
  as passed on visual inspection alone.
- **Android**: `chrome://inspect` in desktop Chrome with USB debugging on.

If HTTPS-only APIs misbehave over a plain-HTTP LAN URL, note it — nothing this iteration adds
requires a secure context, so it should not arise.

| # | Step | Pass criterion |
|---|---|---|
| 1 | Load the app | Main screen fits: TopBar, LeftRail, BottomBar and map all visible, no page scroll, no clipping. Both orientations. |
| 2 | Rotate the device | Layout re-scales; nothing is lost; no stuck scroll offset. |
| 3 | One-finger drag on empty map | Pans. The **page** does not move. |
| 4 | Two-finger pinch | Zooms the map. The **page** does not zoom. |
| 5 | Two-finger twist | Rotates azimuth. |
| 6 | Two-finger double-tap | Resets the view. |
| 7 | Drag a unit token to an adjacent area | Submits a real `MoveUnit`. |
| 8 | Start a unit drag, then drag off the canvas edge / take a notification | Drag aborts cleanly. **No stuck token, no wedged map, no toast.** ← the H3/D2 test |
| 9 | Scroll the BottomBar horizontally | Every segment reachable, including draw/discard and the hand. |
| 10 | Tap the resource panel | Modal opens, is readable, and its `×` is reachable and works. |
| 11 | Open the Build overlay | All three panels on screen; the row scrolls; a free map band is visible below it. |
| 12 | Drag a staged piece from Staging onto the map | Submits. ← the M8 headline |
| 13 | Drag a worker onto a resource card in the modal | Snaps and commits. |
| 14 | Scroll the Inventory tile grid | No blank tiles after scrolling past ~10 tiles. ← the M11 test |
| 15 | Long-press a hand card | Enlarges. Release retracts. A *drag* of the same card does **not** enlarge. |
| 16 | Long-press an on-map unit | Name tooltip appears and retracts. |
| 17 | Open the combat viewport | Five bands fit; no unit clips at the feet; bands 2/4/5 scroll. |
| 18 | Drag a combat unit into a skirmish slot; drag a card into a card slot | Both submit. |
| 19 | Open the console panel | Readable width; log scrolls; text is selectable/copyable. ← the H11 test |
| 20 | Setup phase: drag a planet from the staging strip | Places. |
| 20a | **Hold the planet drag with one finger; tap the bottom-left ◀/▶ rotate buttons with the other** | The ghost cycles through the offered candidates, **the drag stays held**, and releasing submits the *cycled* candidate. ← the M14 headline, and the one step that proves M2's `pointerId` filter end to end |
| 20b | Same, but tap ◀/▶ with no drag in flight | Buttons are visibly disabled and nothing happens. |
| 20c | Pinch while holding a planet drag | Map does **not** zoom (M4's precedence rule + the shipped wheel suppression, one device each). |
| 21 | Event-card tray with ≥ 5 cards | Wraps, then scrolls; every card reachable and tappable. |
| 22 | Play through one full round to `GAME_OVER` on the phone alone | No console-panel fallback required, no wedged state, zero uncaught exceptions. |
| 23 | Safe areas (notched iPhone, landscape both ways) | No control under the notch or the home indicator. |
| 24 | Address bar slide (scroll gesture on Android) | BottomBar stays on screen; no mid-drag reprojection. |

Also capture, for the record: **a desktop screenshot at 1280×720 and 1920×1080, before and after
the whole iteration.** They must be identical. That single artifact is the strongest evidence for
the iteration's central safety claim (hazard H8).

---

## 6. Regression posture

This iteration touches no command, no projection, no wire shape, and no rule. Its entire risk
surface is:

1. desktop layout regression (guarded by the `@1280`/`@1920` assertions and the screenshot diff),
2. a drag system's cancel path submitting or toasting when it should not (guarded by §3.3),
3. a scroll container that stops scrolling (guarded by §3.4 and device steps 9, 14, 19, 21).

If a defect is found in live play that none of those three describe, that is worth recording as a
finding in the M12 report — this repo has a documented pattern of live checks revealing a *class* of
gap the plan did not anticipate, and the note is worth more than the fix.

---

[← 04 · Milestones](./04-milestones.md) · [Overview](./README.md) · [06 · Open questions →](./06-open-questions.md)
