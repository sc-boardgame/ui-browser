# 04 — Milestones

*Part of [Iteration 13](./README.md).*

Fourteen milestones in four waves. Each has **owned files**, a **falsifiable "done when"**, and a
row in the **collision map** (§4) saying who it may run beside.

---

## 1. Wave map

```
WAVE 0 — runs ALONE, owns every shared token
  M1  --ui-scale + the document shell
        │
        ├──────────────────────────────┬──────────────────────────────┐
WAVE 1 — INPUT (parallel)         WAVE 2 — FIT (parallel)             │
  M2  pointer sessions              M6  main-screen fit + map framing  │
  M3  touch-action sweep            M7  BottomBar overflow             │
  M4  map gesture layer (pinch)     M8  Build overlay  ← biggest       │
  M5  long-press-as-hover           M9  Combat viewport fit            │
  M14 Setup rotate buttons ← M2     M10 modals & panels                │
                                    M11 WebGL context budget           │
        └──────────────────────────────┴──────────────────────────────┘
                                    │
WAVE 3 — CLOSE
  M12 device verification (manual, on real hardware)
  M13 documentation
```

**M1 runs alone.** It owns `src/index.css`, `index.html` and `App.tsx` — every other milestone reads
tokens it defines. This repo's own history is the argument: iteration 11's single real defect and
iteration 12's duplicate-import parse error both came from individually-correct milestones merging
into a contradiction on a shared file.

**Wave 1 and Wave 2 are genuinely independent** — Wave 1 touches event listeners and
`touch-action`/`user-select`; Wave 2 touches geometry. The one overlap is stated as a rule in §4.

---

## 2. The milestones

### M1 — `--ui-scale` and the document shell · **runs alone**

**Owns:** `index.html`, `src/index.css`, `src/App.tsx`, `src/state/uiScale.ts` *(new)*,
`src/state/uiScale.test.ts` *(new)*, `src/hud/UiScale.tsx` *(new)*, `src/hud/left/LeftRail.css`
(the one `100vh`→`100dvh` line), `src/console/ConsolePanel.css` (the one `100vh` line),
`src/hud/combat/combatLayout.ts` (the one `COMBAT_PLACEMENT.height` line).

**Does:** [`02`](./02-platform-foundations.md) §1 (viewport meta, `dvh`, safe-area insets, global
touch behaviour) + [`03`](./03-scaling-and-fit.md) §2 (the pure `computeUiScale`, the `<UiScale/>`
effect, the retuned `--rail-w`/`--bottom-h`/`--topbar-h`/`--hud-gap`/`--space-*` tokens,
`--ui-font-scale`, the `--hud-safe-bottom`/`--hud-safe-top` safe-area additions).

**Done when:**
1. `computeUiScale(1280, 720) === 1` and `computeUiScale(1920, 1080) === 1` — **and a full-page
   desktop screenshot at 1280×720 and 1920×1080 is pixel-identical to `main`'s.**
2. `computeUiScale(393, 852) === 0.5`; `computeUiScale(852, 393)` ≈ `0.546`.
3. `:root` declares `--ui-scale: 1` statically (so a non-app context that pulls in the stylesheet is
   the desktop layout), **and `index.html` sets the real value in a synchronous inline `<head>`
   script before the module script** — a React effect runs after first commit, so without it a phone
   paints the desktop layout and reflows. `uiScale.test.ts` pins the inline expression against
   `computeUiScale`; this is the plan's one deliberate constant duplication.
4. A grep test proves no `100vh` remains in a *fill-to-bottom* position, and that every band/
   proportion `vh` is still `vh` ([`05`](./05-testing.md) §3.1).
5. `<UiScale/>` writes at most once per ~100 ms during a continuous resize.

---

### M2 — Pointer sessions: capture + `pointercancel` · Wave 1

**Owns:** `src/hud/common/dnd/pointerSession.ts` *(new)* + its test, and the listener-bookkeeping
blocks *only* of: `scene/controls/useDragToken.ts`, `scene/controls/usePanZoom.ts`,
`hud/common/dnd/useDomDrag.ts`, `hud/build/BuildDragContext.tsx`, `hud/build/placementDrag.ts`,
`hud/bottom/BuildableUnits.tsx`, `hud/setup/SetupStaging.tsx`, `hud/event/EventCardStaging.tsx`.
(`hud/combat/CombatDragContext.tsx` and `CombatPanRail.tsx` are already correct — **read them
first, they are the reference implementation**, and do not change them.)

**Does:** [`02`](./02-platform-foundations.md) §4.

**Done when:**
1. Every one of the eight systems binds `pointercancel` **and** `lostpointercapture`, and both route
   to an `onCancel` that is *not* the commit path.
2. `onCancel` for `useDragToken` submits nothing, toasts nothing, and opens no chooser. Pinned by a
   test that dispatches `pointercancel` mid-drag and asserts `submitAndReport`/`reportUnitDropMiss`/
   `handleUnitEntityClick` were all uncalled.
3. `onCancel` for `useDomDrag` does **not** call `onDrop(null)` — a cancel is not a miss.
4. **Every event is filtered by the session's own `pointerId`; events from any other pointer are
   ignored.** Today no system does this, so a second finger touching anything ends the drag — which
   is precisely what M14's "one finger drags, one finger presses the rotate button" requires. This
   requirement was **added by the maintainer's M14 ruling**; it is not in the original M2 scope.
   Pinned by a test that dispatches a foreign-`pointerId` `pointerup` mid-drag and asserts the drag
   is still active.
5. **Every pre-existing test for all eight systems passes unmodified.** This is the milestone's
   central claim: it changes bookkeeping, nothing else.
6. A disposer called twice is a no-op (idempotent), and calling it from inside `onCancel` does not
   re-enter.

---

### M3 — `touch-action` and `user-select` sweep · Wave 1

**Owns:** the `touch-action` / `user-select` / `-webkit-touch-callout` declarations in every
stylesheet, plus the map- and combat-canvas rules. **Owns no other property in any file it edits.**

**Does:** [`02`](./02-platform-foundations.md) §3.

**Done when:**
1. `#app-root`, both `<canvas>` elements, and every drag source resolve `touch-action: none`.
2. **Every existing scroll container still scrolls** — `.hud-left-rail`, `.hud-modal__content`,
   `.live-retreat__list`, the console's screen/log views, `.combat-pan-rail`. This is half the
   milestone, not an afterthought: a `touch-action: none` root kills descendant scrolling.
3. `user-select: none` appears on drag sources only. **The console panel's log output and bug-report
   text are still selectable.** (Hazard H11 — a global `user-select: none` would break the one
   copy/paste workflow this app has.)
4. A grep test enumerates the drag-source selectors and asserts each has a `touch-action`
   declaration ([`05`](./05-testing.md) §3.4).

> **Boundary with Wave 2:** M3 owns `touch-action` on *existing* elements. A Wave-2 milestone that
> **creates** a new scroll container (M7's BottomBar, M8's panel row, M9's band rows) owns the
> `touch-action: pan-x`/`pan-y` on the container it created. M12 audits the union.

---

### M4 — The map gesture layer · Wave 1

**Owns:** `src/scene/lib/pinch.ts` *(new)* + test, `src/scene/controls/useTouchGestures.ts` *(new)*,
and the *additive* wiring in `scene/controls/usePanZoom.ts` / `scene/MapViewport.tsx`.

**Does:** [`02`](./02-platform-foundations.md) §5.1 — two-finger pinch → `ctrl.zoomAt`, two-finger
twist → `ctrl.rotateBy`, two-finger double-tap → `ctrl.resetView`, plus `gesturestart`/
`gesturechange` suppression on iOS.

**Done when:**
1. `pinch.ts` is pure and tested with no DOM: `pinchScale`, `pinchAngleDelta`, `pinchCentroid`,
   `pinchScaleToWheelDelta`.
2. `pinchScaleToWheelDelta` is calibrated so a pinch and a wheel notch of equal magnitude produce
   equal camera distance change — asserted against `ZOOM_WHEEL_SENSITIVITY` directly.
3. **`cameraController.ts` is not modified.** The gesture layer only calls its existing methods.
4. A second pointer arriving while `uiStore.drag` or `placementStore.drag` is set starts **no**
   camera gesture (hazard H4, pinned by test).
5. Mouse paths are byte-identical: the `wheel` listener, the `button===2` drag and the `contextmenu`
   suppression are unchanged.

---

### M5 — Long-press as hover · Wave 1

**Owns:** `src/hud/common/useLongPressHover.ts` *(new)* + test; the five call sites in
[`02`](./02-platform-foundations.md) §5.2; one `@media (hover: hover)` guard added per stylesheet
that authors a `:hover` rule (20 files, one mechanical rule each).

**Done when:**
1. The hook fires only for `pointerType !== 'mouse'`.
2. A press that moves beyond `CLICK_TRAVEL_THRESHOLD_PX` **cancels the timer** and never emits hover
   (hazard H5). Reuses the existing constant — no second threshold is introduced.
3. `pointercancel` retracts the hover, in every call site.
4. The 20 `:hover` stylesheets resolve identically on a `hover: hover` device — pinned by grep, and
   by the desktop screenshot in M12.
5. No component's own hover logic is rewritten; each passes the callbacks it already has.

---

### M14 — Setup planet rotate buttons · Wave 1 · **depends on M2**

**Owns:** `src/hud/setup/SetupRotateButtons.tsx` + `.css` *(new)* + test, the mount line in
`hud/HudOverlay.tsx`, and the `cycleSetupPlacement` extraction in `live/liveGestures.ts`.

**Does:** [`02`](./02-platform-foundations.md) §5.3 — the maintainer's ruling
(*"2 small left right rotate buttons at the bottom left during setup (one finger drags, one finger
presses rotation button)"*). Closes Q2.

**Done when:**
1. `cycleSetupPlacement(-1 | 1)` exists in `liveGestures.ts` and is the **only** caller of
   `cycleCandidateIndex`; `handleSetupPlacementWheel` routes through it.
2. `handleSetupPlacementWheel` still returns `true` for the **entire duration** of a `'setupPlanet'`
   drag, cycled or not — the shipped zoom-suppression behaviour is unchanged. Pinned by the existing
   test, unmodified.
3. Right button and `deltaY > 0` step the **same** direction; left and `deltaY < 0` likewise.
4. The buttons render for the whole planet-placement step in live mode, `disabled` when no
   `'setupPlanet'` drag is in flight, and mount nothing in mock mode.
5. They sit clear of the LeftRail and the BottomBar at every reference viewport
   (`left: calc(var(--rail-w) + var(--space-2)); bottom: var(--hud-safe-bottom)`) — a pure token
   assertion, like M6's.
6. They act on `onPointerDown`, stop propagation, and carry `touch-action: none`.
7. **The load-bearing one:** with a `'setupPlanet'` drag held by pointer A, a `pointerdown` +
   `pointerup` from pointer B on a rotate button cycles the candidate and **leaves the drag
   active**. This is M2's `pointerId` filter observed end to end, and it is the assertion that
   proves the feature works rather than merely renders.
8. Releasing the drag afterwards submits the **cycled** candidate, not the originally hovered one —
   i.e. `trackSetupPlacementPointer`'s same-grid-cell guard held across the intervening pointer
   moves. Pinned by test.

---

### M6 — Main-screen fit and map framing · Wave 2

**Owns:** `hud/top/TopBar.css`, `hud/left/LeftRail.css`, `hud/PlayBoundary.tsx/.css`,
`src/scene/lib/framing.ts` *(new)* + test, `scene/camera/cameraController.ts`,
`scene/constants.ts` (header note only — see [`03`](./03-scaling-and-fit.md) §7).

**Does:** consumes M1's scaled tokens and safe-area insets in the three edge panels; makes the
initial camera distance and the dolly clamp aspect-aware.

**Done when:**
1. At each of the four reference viewports, the resolved chrome cost matches
   [`03`](./03-scaling-and-fit.md) §2.4's table (a pure test over the token arithmetic, not a
   screenshot).
2. `framingDistance(base, 16/9) === base` — a 16:9 viewport is unchanged, exactly.
3. `CAMERA_TILT_DEG` and `CAMERA_FOV_DEG` are untouched.
4. The main screen at 393×852 and at 852×393 shows the map, all four areas, and **no scrollbar on
   `#app-root`**.

---

### M7 — BottomBar overflow · Wave 2

**Owns:** `hud/bottom/BottomBar.css`, `hud/bottom/BottomBar.tsx`, and the scaled `<Card width>` call
sites in `EventCardsInPlay.tsx` / `TechnologiesInPlay.tsx` / `DrawDiscardPiles.tsx` /
`CardHand.tsx`.

**Does:** [`03`](./03-scaling-and-fit.md) §3 — `overflow-x: auto`, `flex-wrap: nowrap`,
`touch-action: pan-x`, scaled card widths.

**Done when:**
1. At 393px wide with a full bar (faction, 6 buildable units, modules, resources, 3 event cards, 2
   technologies, a 7-card hand, draw + discard) **every segment is reachable by horizontal scroll**
   and none is clipped away.
2. `flex-wrap` is *not* `wrap` (hazard: doubling the bar height eats the map).
3. Segment order is unchanged.
4. At 1280×720 the bar does not scroll and is pixel-identical to `main`.

---

### M8 — Build overlay · Wave 2 · **the biggest**

**Owns:** `hud/build/buildLayout.ts` + `buildLayout.test.ts`, `hud/build/BuildOverlay.tsx/.css`,
`hud/build/BuildingModal.tsx`, `hud/build/StagingModal.tsx`, `hud/bottom/ResourceModal.tsx`'s
placement consumption, `hud/build/ModelTile.tsx` / `ImageTile.tsx` min-width.

**Does:** [`03`](./03-scaling-and-fit.md) §5.

**Done when** (every "today" figure below is measured by `verify-geometry.mjs`, not estimated):
1. **`mapDropBandPx` clamps to the viewport**, and its returned rect lies entirely on screen at all
   four reference viewports. Today at 393×852 it returns a 149.3px-wide band of which **123.1px**
   exists — non-empty but **optimistic**, which is the actual defect. *(An earlier draft of this
   milestone asserted the band was "negative today". It is not; that assertion would have been
   unfalsifiable and the real bug would have shipped.)*
2. At 393×852, **all three panels have non-zero on-screen width**. Today Inventory computes to
   **−40.2px**, clamped by CSS to 0 — it mounts and shows nothing.
3. **Staging's right edge ≤ viewport width** at all four reference viewports. Today it overhangs by
   **26.3px** at 393 wide.
4. `mapDropBandPx(1280, 720)`'s area is **≥ 178 022 px²** (today's measured value) — the band must
   not regress on desktop.
5. At 1280×720 the three panels' resolved rects are **identical to today's measured values**:
   Resources `12.8 → 270.8`, Staging `278.8 → 765.2`, Inventory `773.2 → 1260.8`. Asserted
   numerically in `buildLayout.test.ts`, not eyeballed.
6. `buildLayout.ts` no longer mirrors `--space-2` as a bare `8` — it reads the live scale
   (**hazard H1**), and a test asserts the TS band maths agrees with the CSS at `--ui-scale: 0.5`.
7. The row is horizontally scrollable at 393px wide.
8. Drag system 3.4 (Staging → map) completes on a phone. **Manual, M12** — no test can assert it.

**Scope note the measurement changed:** the overlay is **intact at 852×393 and above** (Inventory
232.9px, band 100% on screen). This is a *portrait-phone* milestone, not the codebase-wide breakage
an earlier draft described. Size the work accordingly.

---

### M9 — Combat viewport fit · Wave 2

**Owns:** `hud/combat/combatLayout.ts`, `CombatViewport.css`, `CombatStagingArea.css`,
`CombatModulesStrip.css`, `CombatHands.css`, `CombatCommands.css`, `combatSceneLayout.ts`'s aspect
handling, `combatHandConfig.ts`.

**Does:** scaled band heights; horizontal scroll on bands 2/4/5 (the `CombatPanRail` pattern);
verification that the battlefield camera fit is sane at portrait aspects (~0.46) as well as the
landscape aspects it was fit against.

**Done when:**
1. The four fixed bands plus the 120px battlefield floor sum to ≤ `100dvh` at 393×852 **and** at
   852×393 (a pure arithmetic test — the existing `combatLayout.test.ts` degenerate-viewport case is
   the template).
2. Bands 2, 4 and 5 scroll horizontally instead of clipping when a side has many units/modules/cards.
3. At a portrait aspect, no unit model clips at the feet — the **exact** defect the one live smoke
   run found in iteration 8, at a different aspect. Manual, M12.
4. `COMBAT_HOTSEAT`, the nine-step flow, and every submit path are untouched.

---

### M10 — Modals and floating panels · Wave 2

**Owns:** `src/index.css`'s `--modal-*` and `--console-panel-*` values *(coordinate with M1 — see
§4)*, `hud/common/Modal.css`, `hud/common/ConfirmModal.tsx`, `console/ConsolePanel.css`,
`hud/event/EventCardTray.css`, `hud/event/CommonPlayArea.css`.

**Does:** [`03`](./03-scaling-and-fit.md) §6 — the `min()` inversion fix on four tokens, the tray's
max-height + scroll, the common-play-area rail offset.

**Done when:**
1. Every row of [`03`](./03-scaling-and-fit.md) §6.1's table resolves as tabulated, at all three
   listed viewports. **The `@1920` and `@1280` columns are the regression guard and are asserted.**
2. The event-card tray with six cards at 393×852 is fully reachable (wraps, then scrolls).
3. The common play area does not overlap the LeftRail at any viewport.
4. `FactionPicker`, the chooser popover, the retreat picker, the commands area, the opponents'
   picker and both staging placements are **untouched** — verified by `git diff --stat`.

---

### M11 — WebGL context budget · Wave 2

**Owns:** `hud/build/ModelTile.tsx`, `hud/common/staging/StagingTile.tsx`, and a new shared
`src/hud/common/staging/canvasBudget.ts` if one proves necessary.

**Does:** every `StagingTile`/`ModelTile` mounts its **own** `<Canvas>`, i.e. its own WebGL context.
iOS Safari purges the oldest context past a low limit and the tile goes blank. Measure the worst
case (a full Inventory page, a Setup staging strip, an event-card staging row), and if it exceeds
~8 simultaneous contexts, bound it — the cheapest bound that preserves the layout is to render only
the tiles inside the visible scroll window (an `IntersectionObserver` gate that unmounts the
`<Canvas>`, not the tile).

**Done when:**
1. The worst-case simultaneous context count is **measured on a real iPhone** and recorded in
   [`05`](./05-testing.md) §5.
2. If bounded: no tile is removed, reordered or resized; only its canvas mounts lazily, and its
   label/frame/drag source are unaffected (a tile whose canvas is not yet mounted is still a working
   drag source).
3. `ImageTile.tsx`'s existing "a `ModelTile` costs a WebGL context" header comment is updated with
   the measured number rather than left as a general caution.

> ⚠️ This milestone is the one whose problem **cannot be observed in any test environment**. If §1's
> measurement comes back comfortably under the limit, M11 closes as "measured, no change needed" —
> which is a real outcome, recorded, not a skipped milestone.

---

### M12 — Device verification · Wave 3

**Owns:** nothing in `src/`. Produces `docs/agents/tasks/iteration13/device-report.md`.

**Does:** [`05`](./05-testing.md) §5's script, on **at least one real iOS device and one real
Android device**, in both orientations.

**Done when:** every row of §5's script has a PASS/FAIL and a screenshot, and every FAIL is either
fixed or written into `ui-design/10-known-limitations.md` as a dated row. A green test suite does
not close this milestone. See the [README](./README.md)'s closing note for why this repo treats that
as a rule rather than a preference.

---

### M13 — Documentation · Wave 3

**Owns:** `docs/design/summarization.md` (a new running paragraph), `ui-design/03-screen-areas.md`
(the token table + the BottomBar's new overflow behaviour), `ui-design/07-design-tokens.md` (a "New
design tokens (Iteration 13)" section for `--ui-scale`, `--ui-font-scale`, `--safe-*`),
`ui-design/04-map-viewport.md` §4.5 (the touch gestures beside the mouse ones),
`ui-design/10-known-limitations.md` (**retire** the "no responsive/mobile layout" row and replace it
with what is and is not true after this iteration — **and note that the Setup wheel-cycle gap the
plan's first draft expected to record here does not exist**, because R-1's rotate buttons closed it),
`ui-design/14-setup-phase.md` (the rotate buttons beside the wheel-cycle they join),
`ui-element-hookup-guide.md` (one paragraph: a new drag source must route through
`pointerSession.ts`, filter by `pointerId`, and declare `touch-action`).

**Done when:** the "desktop-landscape only, target minimum ~1280×720" claim no longer appears
anywhere as a current statement, and every deviation from this plan is recorded.

---

## 3. Dependency graph

```
M1 ──┬─→ M2 ──┬─→ (M3 for the drag sources it touches)
     │         └─→ M14   ← HARD: needs M2's pointerId filter to exist
     ├─→ M3
     ├─→ M4 ──(needs M3's touch-action on the canvas to be testable on device)
     ├─→ M5
     ├─→ M6 ──→ M7
     │          M8 ──(needs M6's --rail-w only for the band's left edge)
     │          M9
     │          M10 ──(needs M1's --ui-scale for --modal-w)
     │          M11
     └────────────────────────→ M12 → M13
```

Hard edges: **everything depends on M1**, and **M14 depends on M2** (§4). M4 is *testable* without
M3 but not *usable* without it — sequence M3 first if one agent takes both. M12 requires every other
milestone.

---

## 4. Collision map

| | M1 | M2 | M3 | M4 | M5 | M6 | M7 | M8 | M9 | M10 | M11 | M14 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **M1** | — | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **M2** | ✗ | — | ⚠ | ⚠ | ✓ | ✓ | ✓ | ⚠ | ✓ | ✓ | ✓ | ✗ |
| **M3** | ✗ | ⚠ | — | ⚠ | ✓ | ✓ | ⚠ | ⚠ | ⚠ | ⚠ | ✓ | ✓ |
| **M4** | ✗ | ⚠ | ⚠ | — | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ |
| **M5** | ✗ | ✓ | ✓ | ✓ | — | ✓ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ✓ |
| **M6** | ✗ | ✓ | ✓ | ⚠ | ✓ | — | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ |
| **M7** | ✗ | ✓ | ⚠ | ✓ | ⚠ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| **M8** | ✗ | ⚠ | ⚠ | ✓ | ⚠ | ⚠ | ✓ | — | ✓ | ⚠ | ⚠ | ✓ |
| **M9** | ✗ | ✓ | ⚠ | ✓ | ⚠ | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ |
| **M10** | ✗ | ✓ | ⚠ | ✓ | ⚠ | ✓ | ✓ | ⚠ | ✓ | — | ✓ | ✓ |
| **M11** | ✗ | ✓ | ✓ | ✓ | ⚠ | ✓ | ✓ | ⚠ | ✓ | ✓ | — | ✓ |
| **M14** | ✗ | ✗ | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |

✓ safe in parallel · ⚠ shared file, coordinate · ✗ must not run in parallel

**The four pairs that actually matter:**

- **M3 × every fit milestone** — resolved by the ownership rule in M3's box: M3 owns `touch-action`
  on *existing* elements; the milestone that *creates* a scroll container owns that container's
  `touch-action`.
- **M1 × M10** on `src/index.css`'s `--modal-*` / `--console-panel-*`. Resolved by sequence: M1
  lands the scale tokens; M10 lands the `min()` fixes afterwards, in a separate commit, touching
  only those four declarations.
- **M2 × M8** on `hud/build/placementDrag.ts`. M2 owns its listener block; M8 owns its geometry.
  Both must add an **own headed section** and their own import lines — and then read iteration 12's
  lesson before merging: two milestones each appending their own import line for the same symbol
  produced no conflict and a duplicate-declaration parse error that broke 51 test files. **Check the
  import block by hand after any M2/M8 merge.**
- **M2 → M14** is a hard **sequence**, not a coordination. M14's whole premise ("one finger drags,
  one finger presses") is unreachable until M2's `pointerId` filter exists — build it after M2 has
  merged, not beside it. **M4 × M14** is the softer pair: both touch the zoom-suppression contract
  around a `'setupPlanet'` drag (M4 through `usePanZoom`'s new gesture layer, M14 through
  `handleSetupPlacementWheel`'s return value), from different files. Whoever lands second re-reads
  the other's suppression path.

---

## 5. Hazards

| | Hazard | Where | Mitigation |
|---|---|---|---|
| **H1** | `buildLayout.ts` mirrors `--space-2` as a bare `8` and `--bottom-h` as `clamp(120, .165h, 200)` in TypeScript. Scaling the CSS tokens makes both mirrors **silently wrong** — the browser lays out at one number, `mapDropBandPx()` computes against another, and every test still passes. | M1 → M8 | M8 §3's done-when. Highest-probability silent breakage in the iteration. |
| **H2** | ~~`touch-action: none` on `#app-root` kills scrolling in every descendant.~~ **RETRACTED** (maintainer ruling, post-merge device test): the touch-action intersection stops at the nearest inclusive scroll-container ancestor, so an `overflow:auto` box re-enables its own panning under the root `none` — verified against the Pointer Events spec sentence and both Blink's `AdjustTouchActionForElement` and WebKit's `computeUsedTouchAction`. See [`02`](./02-platform-foundations.md) §3's correction block. **The real hazard, same milestone:** a scroll container whose `touch-action` names an axis its `overflow` does NOT scroll (`pan-x` on a Y-only scroller) intersects to nothing and is dead — Blink re-enables pan per axis. | M3 | Axis agreement for all eighteen containers, `hud/common/dnd/touchAction.test.ts`. |
| **H3** | Collapsing `onCancel` into `onUp`/`onDrop(null)`: a cancelled unit drag toasts "illegal drop", a cancelled worker drag returns the worker to the pool. | M2 | M2 §2–3. |
| **H4** | A second finger during a token drag starts a camera gesture; the map zooms out from under the drag. | M4 | M4 §4. |
| **H5** | Long-press timer competing with drag start — a slow drag opens a card preview over the board. | M5 | M5 §2. |
| **H6** | Using `dvh` for combat band **heights** (rather than only for fills): the address bar sliding re-derives the battlefield projection mid-drag, and the drag's hit test is that projection's exact inverse. | M1 | [`02`](./02-platform-foundations.md) §1.2's rule + the grep test. |
| **H7** | `<UiScale/>` writing `:root` every resize frame → layout thrash, and the same mid-drag reprojection as H6. | M1 | Debounce, M1 §5. |
| **H8** | Any milestone silently changing a resolved value at ≥1280×720. The whole iteration's safety argument is "desktop is untouched". | all | Every fit milestone carries a `@1280` regression row; M12 takes a desktop screenshot diff. |
| **H9** | WebGL context exhaustion. Invisible to every test environment. | M11 | Measure on device; it is the milestone. |
| **H10** | Scaling `--bottom-h` moves **every** bar-aware modal at once via `--hud-safe-bottom` (`BUILDING_PLACEMENT`, `RESOURCE_BUILD_PLACEMENT`, `--modal-h`, `CommandsArea`). Intended — but four surfaces move for a change made in one. | M1 | Re-verify all four in M12, not just the bar. |
| **H11** | A global `user-select: none` breaks the console panel's log/bug-report copy-paste — the app's one copy workflow. | M3 | M3 §3. |
| **H12** | **False confidence.** jsdom has no `touch-action`, no pointer capture, no visual viewport, no Safari. A fully green suite says nothing about whether a drag works on a phone. | all | M12 is a milestone, not a checkbox. |
| **H13** | **The second finger ends the drag.** No drag system filters by `pointerId`, so pointer B's `pointerup` on a rotate button is indistinguishable from pointer A's release. M14 renders correctly and does nothing useful. | M2 → M14 | M2 §4 (the filter), M14 §7 (the end-to-end assertion), device step 20a. |
| **H14** | A rotate button placed inside a container that fades or goes `pointer-events: none` mid-drag — unpressable exactly when it is needed. This repo has shipped that defect twice already (`13-build-modal.md` §13.8.2 and the iteration-5 integration fix), both times from the other direction. | M14 | Own fixed-position element, not a child of `SetupStaging`. [`02`](./02-platform-foundations.md) §5.3. |
| **H15** | Folding `cycleSetupPlacement`'s return value into `handleSetupPlacementWheel`'s: the wheel's `true` means "consumed for the whole drag" (zoom stays suppressed), the cycle's means "a step happened". Collapsing them silently re-enables map zoom mid-drag — a regression of a shipped fix, with no test failing. | M14 | M14 §2, pinned by the existing wheel test, unmodified. |

---

## 6. Commit discipline

One milestone per branch, one logical change per commit, and — for M2 and M5 especially — the
repo's own **proof-of-faithful-extraction** idiom: the commit's acceptance criterion is that every
pre-existing test passes *unmodified*. Where a pre-existing test must change (M8's
`buildLayout.test.ts` band pins, M1's token pins), change it in its own commit with the reason
stated, exactly as iteration 6's Stream J did when it deliberately broke M6/D2's own pin.

---

[← 03 · Scaling and fit](./03-scaling-and-fit.md) · [Overview](./README.md) · [05 · Testing →](./05-testing.md)
