# Iteration 14 — acceptance report

**Pass:** documentation closing pass (M12), run in the isolated worktree
`.claude/worktrees/iteration14` on branch `feat/i14-floating-hud`, against
[`06-milestones.md`](./06-milestones.md) §2's twelve milestones and their own stated done-whens.
All code milestones (M1–M10) had already landed and the suite was fully green before this pass
began; M11 (device verification) was not run — see its own section below, stated plainly rather
than left to be inferred from a clean test run.

**Method.** Every milestone below was checked against the merged source directly — file, symbol,
and (where the plan named one) the specific done-when — not against a milestone's own commit
message or this report's memory of the plan. Where a claim could only be confirmed by reading
runtime behaviour on a real device, it is marked as such rather than rounded up because its
supporting logic is unit-tested. This pass changed no source file; every fact below is read off
the tree exactly as delivered by the eleven milestones before it.

---

## 1. Measured gates

| Gate | Result |
|---|---|
| `npm test` | **318 test files, 6793 tests passing, 269 skipped (7062 total), 0 failing** |
| `npx tsc -b --force` | clean |
| `npm run lint` | silent (oxlint) |
| `npm run build` | exit 0 |

Baseline at the iteration's start (per [`07-testing.md`](./07-testing.md) §1's own record):
**308 files / 6539 tests passing**. Net for the iteration: **+10 files, +254 tests**, all in the
already-merged M1–M10; this documentation pass added no test and changed no gate result — the
numbers above were re-measured against the fully-landed tree, not carried forward from an earlier
milestone's own report.

---

## 2. Per-milestone verdicts

| Milestone | Verdict | Evidence |
|---|---|---|
| **M1** — chrome removal + floating container | **PASS** | `src/hud/bottom/BottomHud.tsx`/`.css` exist, `BottomBar.tsx`/`.css` do not. `.hud-bottom-hud` has no `background`/`border-top`/`height` and is `pointer-events: none`; each `.hud-bottom-hud__cluster` re-enables `auto`. `hud/PlayBoundary.css`'s bottom edge is `calc(var(--safe-bottom) + var(--hud-gap))`. |
| **M2** — deletions (buildable units, module slots) | **PASS**, one clarified survivor | `BuildableUnits.tsx`/`.css`/`buildableUnitsLayout.ts` and `ModuleSlots.tsx`/`.css` are gone; `InventoryButton.tsx` carries the byte-identical `title`/`aria-label` string. `localPlayer.moduleSlots` is untouched in `engine/types.ts`/`projectView.ts`. `handleBuildUnitDrop` and its test block are gone; `resolveBuildPlacementTarget`/`findBuildDropTarget`/`buildDragStore`/`useBuildableNow`/the `'buildUnit'` `DragKind` all still exist with live callers. `AreaMarkers.tsx`'s two `buildUnit` branches are removed, with the deletion reasoned and recorded inline (`AreaMarkers.tsx:123-133`). **One correction from the plan's own justification, not from the milestone's own done-whens**: `SlotBox` was kept on the stated grounds that `CardPlaceholderFace.tsx` "uses" it, but that file only mentions it in a comment — its one real consumer was the now-deleted `ModuleSlots`. Recorded as a known limitation, not silently left implying live use. |
| **M3** — resource overview | **PASS** | No `workerpool.png` reference remains in `src/**` (confirmed by repo-wide grep). `workerPoolHeightPx`/`workerPoolHalfCenters`/`unavailableWorkerYOffsetPx`/`UNAVAILABLE_WORKER_Y_OFFSET_FRACTION`/`WORKERPOOL_ASSET_PX` are gone from `resourceLayout.ts`; `resourceFieldHeightPx`/`RESOURCE_BLANK_ASSET_PX`/`RESOURCE_FIELD_ANCHORS`/`worstDepletionOfType`/`depletionLabel` all survive. Gas renders below crystal by DOM order (`ResourceSummaryPanel.tsx`'s `resources-column`). Both worker halves carry paired `title`/`aria-label`; the unavailable icon is greyed via `filter: grayscale(1) brightness(0.65); opacity: 0.55`, its number un-styled. |
| **M4** — pure modules (overflow spec + size table) | **PASS** | `hud/common/bottomOverflow.ts` (`hiddenPx`/`visiblePx`/`PILE_OVERFLOW`/`HAND_OVERFLOW`/`IN_PLAY_OVERFLOW`) and `hud/common/bottomCardSizes.ts` (`handCardWidthPx`/`pileCardWidthPx`/`inPlayCardWidthPx`) exist and match the plan's formulas exactly. `cardSizes.ts` no longer exports `CARD_W_INPLAY`/`CARD_W_DRAW_DISCARD` — call sites (`DrawDiscardPiles.tsx`, `EventCardsInPlay.tsx`, `TechnologiesInPlay.tsx`) were switched over in the same change, the smaller of the two options the plan offered. |
| **M5** — piles | **PASS** | `DrawDiscardPiles.tsx`: the `Draw`/`Discard` `<span>` label is the first child of `.hud-draw-discard__pile`, before the card frame. Count badges (`CardBack.css`'s `.hud-cardback__count`, `.hud-draw-discard__empty-count`) are top-anchored. The non-empty discard now carries a `.hud-draw-discard__count` overlay (Q5's default, taken). `.hud-cardback` keeps `overflow: hidden`. |
| **M6** — the hand | **PASS** | `CardHand.tsx`: `hovered: CardId \| 'cluster' \| null` drives the three overflow states; `'cardHover'` is gated on `useHoverCapable()`. `handHoverOvershootPx` is applied as `marginRight`; `--hand-shift-left` is gone from `index.css`. Transform string is `translate(...) rotate(...)`, pinned order, single string per card. Click still routes through `uiStore.selectedCardId` (via the shared `useCardSelection`). |
| **M7** — in-play strips | **PASS** | `EventCardsInPlay.tsx`/`TechnologiesInPlay.tsx` both pass `enlargeOnHover={false}` + `forceEnlarged={isSelected}` + `enlargeAnchor="prompt"`; both overflow at rest and lift on cluster hover/tap. `EventCardsInPlay`'s scroll wrapper pins `height` to the resting visible height and `paddingBottom` to `hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')` — hazard H3's fix, present and commented in place. `<Card>`'s own `enlargeOnHover` default is unchanged (`true`) and every other call site is untouched. |
| **M8** — fixed prompt anchor + shared selection | **PASS** | `cardEnlargeAnchor.ts`'s `promptEnlargedRect(vw, vh, scale)` is pure and DOM-free; `CardEnlargeAnchor` is `'preview' \| 'stagingBelow' \| 'prompt'`. `computeEnlargedPosition`/`cardPosition.ts` and `stagingBelowEnlargedRect`/its existing test cases are unmodified. `useCardSelection.ts` implements the module-scoped container registry + single `document` listener design exactly as specified, including the M9 "one listener, two jobs" extension documented in its own header. |
| **M9** — touch | **PASS** | `useHoverCapable.ts`, `useClusterLift.ts` exist; `scene/dnd/longPressHover.ts` gained the optional `pressMs` (default `LONG_PRESS_MS`) additively; `SELECT_PRESS_MS = 700` lives in `useLongPressHover.ts`. All three cluster components gate mouse-only handlers on `pointerType === 'mouse'` and route touch through `useClusterLift`/hold-to-select, with the `lastPointerTypeRef` tap-must-not-select gate present in all three. |
| **M10** — fit-test rewrite | **PASS** (inferred from the green suite; not independently re-derived by this pass) | `hud/bottom/bottomHudScaling.test.ts` and `bottomHudLayout.test.ts` exist in place of the old `bottomBarScaling.test.ts`/`BottomBar.test.ts`, and the full suite — including these files — passes (§1). This pass did not re-verify the replacement invariant's exact assertions line-by-line; the green `npm test` run is the evidence. |
| **M11** — device verification | **NOT RUN** | See §4 below. Stated plainly, not rounded up or omitted. |
| **M12** — documentation (this pass) | **DONE** | This report; `docs/design/summarization.md`'s new closing paragraph; `docs/design/ui-design/03-screen-areas.md` §2 rewritten; `docs/design/ui-design/05-card-display-model.md`'s third anchor / overflow-spec / `enlargeOnHover`-exception sections; `docs/design/ui-design/10-known-limitations.md`'s new/updated rows. No source file touched; gates re-measured and unchanged. |

---

## 3. Two deliverables that fell between milestone boundaries

The plan's own milestone list assigned every file to exactly one milestone, but two pieces of work
turned out to need a landed dependency that did not exist yet when their nominal owner ran. Both
were absorbed as small, separately-commented follow-ups rather than left undone or forced into the
wrong milestone — worth recording here because the plan was otherwise followed closely and these
are the two places it wasn't, cleanly, by necessity.

**"M1b" — the centre cluster's computed insets** (closes [`08-open-questions.md`](./08-open-questions.md)
Q2). M1 owned `BottomHud.tsx`, and Q2's default asked for the centre cluster's `left`/`right` to be
computed in TypeScript from the pure size table `bottomCardSizes.ts`/`handLayout.ts`'s
`handHoverOvershootPx` provide. That table was M4's own deliverable and did not exist when M1 ran.
M1 shipped a documented CSS interim instead (`left: 50%; transform: translateX(-50%)` — see
`BottomHud.tsx`'s own header comment, which names this explicitly), and M7's own file-scope
correctly declined to fix it as out of scope for an in-play-strip milestone. Once M4 landed, a
small follow-up — `src/hud/bottom/centreClusterInsets.ts`, a new pure sibling module — replaced
the interim with the real computation, exactly as Q2 specified.

**"M1c" — the phone compaction block** ([`02-architecture.md`](./02-architecture.md) §5). Fully
specified in the plan, but owned by no milestone's file list, because it touches three different
components' stylesheets at once (`FactionPanel.css`, `InventoryButton.css`, and the centre
cluster's own positioning) — a genuine gap in the plan's milestone partition, not an oversight
by any one milestone. A second small follow-up landed it, and in doing so found the actual hazard
the plan's own CSS snippet would have hit: because M1b (above) made the centre cluster's position
an *inline* style, pasting §5's CSS block verbatim — `.hud-bottom-hud__cluster--centre { left: 0;
right: 0; ... }` — would have compiled cleanly, read correctly in code review, and done nothing:
an inline style always wins over a stylesheet rule with no specificity contest to even reveal it.
The phone case is decided inside `centreClusterInsets.ts` itself instead, so there is exactly one
code path deciding this cluster's position on every viewport, phone included — see that module's
own header comment for the full account.

---

## 4. Two plan inaccuracies found and corrected during implementation

- [`05-prominent-display-and-touch.md`](./05-prominent-display-and-touch.md) §4.1 names
  `CLICK_TRAVEL_THRESHOLD_PX` as the constant a tap's travel distance is checked against, but
  points readers at `scene/dnd/clickVsDrag.ts` — the file that actually defines
  `DRAG_THRESHOLD_PX = 4`, a distinct, unrelated constant from `sceneConstants.ts`'s own
  `CLICK_TRAVEL_THRESHOLD_PX` (the planet click-vs-pan discriminator). The shipped code uses
  `DRAG_THRESHOLD_PX` — the one `useLongPressHover`/the tap-toggle path genuinely reads and
  cancels against — not the name the doc used. `clickVsDrag.ts`'s own header comment records the
  distinction for a future reader.
- `centreClusterInsets.ts`'s `leftClusterContentWidthPx` ports the resource-panel/faction-panel/
  Inventory-button width terms as **literal, measured numbers** (100 / 56 / 70 / 92, taken from
  `verify-geometry.mjs`'s own left-cluster breakdown) rather than as a formula derived from each
  owning component, because neither `FactionPanel.tsx` nor `InventoryButton.tsx` exports a pure
  width function this milestone's file scope could import. This is recorded in the module's own
  header as a known, named limitation — if any of the three owning files' real widths drift, this
  computation drifts with them silently — rather than an oversight.

---

## 5. ⚠ M11 — device verification did not run

**Stated plainly: M11 was not run this iteration, by instruction, not by oversight, and this pass
does not imply otherwise anywhere else in the documentation set.** It requires
`npm run dev -- --host` and a live session against real iOS and Android touchscreen hardware
([`07-testing.md`](./07-testing.md) §5's fourteen-line script), and this documentation pass was
explicitly instructed not to perform live runs. No `device-verification.md` exists in this folder.

What that leaves genuinely unverified:

- Whether the map truly runs edge-to-edge on a real phone, with no residual band or gradient.
- Whether the phone compaction (§5's centre-cluster raise, the two hidden text labels) hides only
  text and never makes an affordance unreachable — a claim `centreClusterInsets.test.ts`-style
  pure-function tests can check arithmetically but cannot see rendered.
- Whether the tap-to-lift / hold-to-select touch sequence, simulated in jsdom via a synthetic
  `pointerType`, behaves the same way under a real finger's contact/release timing, multi-touch
  noise, and browser-native scroll/zoom gestures.
- **The one question the plan itself named as closed by no automated test**: whether a hand of
  large, overflowing cards (`rest: 0.55` visible) is genuinely usable and legible with a finger on
  a real phone screen, rather than merely satisfying the fit-invariant arithmetic. `08-open-
  questions.md` Q3 names `rest: 0.55` as "the number most likely to be retuned after M11"; nothing
  in this pass retuned it, because nothing tested it live.

This repo has a documented history — Iterations 4, 7, and 8's live-play/real-server passes, and
Iteration 13's own equivalently-deferred M11/M12 device check — of a live check catching a real
defect a fully-green unit-test suite did not. Treat Iteration 14's touch and overflow behaviour as
**implemented and unit-tested, not field-verified**, until a device pass actually runs. This is
recorded here, and in `docs/design/summarization.md`'s closing paragraph, so neither document
implies a pass that did not happen.

---

## 6. Regression posture

Per [`07-testing.md`](./07-testing.md) §6's own three-way framing, re-confirmed against the merged
tree:

- **Byte-identical, verified by the green suite**: `--rail-w`/`--bottom-h`/`--topbar-h`'s
  `clamp()` declarations, `uiScale.test.ts`, `modalWidths.test.ts`, `tokenBudget.test.ts`,
  `buildLayout.test.ts`, `cardPosition.test.ts`, `useLongPressHover.test.tsx`,
  `placementDrag.test.ts`, `live/sceneDrop.test.ts`, and every `live/projection/**` exact-shape
  test all pass unmodified per this iteration's own plan requirement — confirmed by the full
  318-file green run rather than re-run individually by this pass.
- **Deliberately changed**: the entire bottom band's composition and every card-size/overlap
  constant in it, the prominent display's position (now fixed, not preview-relative), and
  hover-enlarge on exactly the two in-play strips (now click-to-open, everywhere else untouched).
- **Deleted**: the buildable-unit grid and its map drag, the module slots, the worker-pool strip
  art (asset left in place, unreferenced), `--hand-shift-left`.

---

## 7. Known limitations recorded

Added or updated in [`docs/design/ui-design/10-known-limitations.md`](../../design/ui-design/10-known-limitations.md):
the retired buildable-tile → map drag (with the verified list of what survives it), the
now-orphaned `resources/workerpool.png` asset, `SlotBox.tsx`'s unreferenced status, and the
Cross-boundary DOM→Canvas row's worked-instance citation moved to the still-live Staging→map
placement drag.

---

## 8. Files changed by this pass

Documentation only, per M12's own scope — no `src/**` file was read for the purpose of changing it,
only to verify the docs against it:

- `docs/design/summarization.md` — one new closing paragraph (six sub-sections: the ask/mechanism,
  the M1b/M1c process note, the two plan inaccuracies, the deletions/known-limitations, the
  measured gates, the M11 gap).
- `docs/design/ui-design/03-screen-areas.md` — §2 rewritten in full (the container, the shared
  overflow primitive, all five bottom-HUD segments' current behaviour, the touch model, the phone
  compaction), plus small corrections elsewhere in the file that referenced "the bottom bar."
- `docs/design/ui-design/05-card-display-model.md` — the `enlargeOnHover` exception noted on
  `<Card>`'s own description; a new "third anchor" subsection (`'prompt'`, `promptEnlargedRect`,
  `useCardSelection`); a new "bottom-HUD overflow primitive" subsection (the three specs); "The
  hand" rewritten for its Iteration 14 shape; a new "Touch" subsection; a small correction to the
  event-card tray's own click-away description.
- `docs/design/ui-design/10-known-limitations.md` — the buildable-tile drag row rewritten as
  retired; the DOM→Canvas row's worked instance updated; two new rows (`SlotBox`,
  `resources/workerpool.png`).
- `docs/agents/tasks/iteration14/acceptance-report.md` — this file, new.
