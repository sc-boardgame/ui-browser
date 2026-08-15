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

**⚠ Superseded numbers below.** §§1–8 describe the M12 pass exactly as it ran, against the tree as
it stood at that moment. Seven post-testing fixes landed afterward (found by the maintainer testing
the build in a browser) and a second documentation pass — this same file's own §9/§10 — brought this
report up to date with them. The gate numbers in §1 immediately below are the **M12-pass**
numbers; §9 has the current ones.

---

## 1. Measured gates (as of the M12 pass — see §9 for current numbers)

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

**Still true after §9's seven post-testing fixes — see §9's own closing note.** The maintainer's
desktop-browser testing that produced those seven fixes is real evidence of the same kind Iterations
4/7/8 already documented, and it is a genuine, if partial, answer to this section's own worry — but
it exercised a desktop browser, not a touchscreen, and touched none of the phone/touch-specific
mechanisms this iteration built. It does not close M11, and this report does not treat it as if it
did.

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

---

## 9. Post-testing fixes — seven defects from live browser testing, and a second documentation pass

**Pass:** a second documentation-only pass, run after the M12 pass above, in the same isolated
worktree on the same branch. Its job: bring §§1–8 above (and `docs/design/summarization.md`,
`docs/design/ui-design/03-screen-areas.md`, `docs/design/ui-design/05-card-display-model.md`,
`docs/design/ui-design/10-known-limitations.md`) up to date with seven defects the maintainer found
and fixed by testing the M12-pass build directly in a browser. This section narrates that round;
§10 lists what this pass itself touched. As with the M12 pass, no source file was read for the
purpose of changing it here — only to verify the docs against it.

### 9.1 The seven fixes

| Commit | Defect | Fix |
|---|---|---|
| `833830b` | Draw/discard piles rendered **completely invisible**. | The overflow offset was applied twice: a top-anchored card inside a frame already sized to its own `visiblePx` already showed exactly its resting fraction with no transform at all; the shipped `translateY(hiddenPx)` then pushed it down a second time. Fixed by bottom-anchoring the shift layer — the same contract `CardHand`'s own card already implemented. |
| `b49007c` | The new 22px worker-summary-row icon rendered at ~10×10px — effectively invisible. | `markers/special/worker.png` is a 6000×9000 scan whose pictogram occupies only ~22% of the canvas (x:[867,5133], y:[2513,6633]). `object-fit: contain` into a 22px box fitted the mostly-empty canvas, not the art. Fixed by cropping to the measured content box via `background-size`/`background-position` on a `background-image` div, not by resizing the token or the source file. |
| `cfd6ccc` | Prominent card display centred, not right-anchored, on a maintainer follow-up ask. | Re-anchored to the RIGHT edge, reusing the right cluster's own `--hud-gap` gutter (`RIGHT_GAP_BASE_PX`). `left` at 1280×720: 486.4 → 964.8. Size logic and the identity-of-anchor-regardless-of-selected-card property are unchanged. |
| `48b9ee8` | Combat hand had **no vertical hover lift at all** — a new affordance requested, not a regression. | 24px per-card lift via a CSS custom property (`--combat-hand-hover-lift`) the inline `transform` reads and a `:hover` rule (mouse-gated) sets — see §9.2, rule A. |
| `527a351` | Left cluster composition/ordering, on maintainer follow-up feedback. | Faction badge + player name moved out of the bottom cluster and the map viewport entirely, into the left rail's own screen column (`position: fixed; left: 0; width: var(--rail-w)`) — the one HUD element deliberately not floating over the map. Inventory button enlarged ~30%. Inventory/resource-overview swapped by DOM order. `leftClusterContentWidthPx` corrected 352 → 222 at scale 1. The phone rule hiding the faction name was removed (it existed only for the old, now-gone three-member cluster's overrun); the Inventory-label phone rule was kept. |
| `1d6f16a` | In-play strips under-visible (~39% shown, 56px, where the spec asks for 70%, 99px, at 1280×720) — the piles' bug, same shape, smaller magnitude. | Same frame/shift bottom-anchor fix as the piles — but the scroll wrapper needed an *adaptation*, not a copy: once bottom-anchored, `clusterHover` reveals MORE than `rest`, so the clip-room padding moved from `padding-bottom` (right for a top-anchored card) to `padding-top: visiblePx(clusterHover) − frameHeight` (right once bottom-anchored). |
| `be29a76` | Hand retuned smaller/tighter/deeper on direct maintainer feedback ("a bit too large… bring them closer together," "make the overflow… a bit more"). | `handCardWidthPx` vw/vh terms 0.088→0.080 / 0.155→0.140, cap 175→158; `restOverlap` 0.55→0.60; `HAND_OVERFLOW.rest` 0.55→0.48. `clusterHover` (0.8) and `cardHover` (1.0) are the ask's own verbatim quotes and were left untouched. Resulting geometry at 1280×720: card 100.8×155.5px, resting visible **75px**, rest step 40.3px. Right cluster 694.6 → 634.0px, giving the centre strip room for four in-play cards instead of two. Prompt-card clearance at 1280×600 widened ~5px → ~18px as a side effect. |

### 9.2 Two cross-cutting rules, now written down rather than left as folklore

Four of the seven fixes above (piles, combat lift, phone compaction — carried over from the M12
milestones but only now diagnosed correctly, and the in-play strips) trace to two contracts this
codebase was already relying on without ever stating. Both are now written up in
[`ui-design/05-card-display-model.md`](../../design/ui-design/05-card-display-model.md)'s "Two
implementation contracts" section, not only here, on the reasoning that a future implementer
extending any of these clusters needs to find them beside the mechanism, not buried in a report:

- **(A) Inline styles beat stylesheet `:hover` rules.** Every card cluster here computes its
  transform as an inline style in JS, so a plain `.foo:hover { transform: ... }` override silently
  does nothing — inline always wins, with no specificity contest to reveal the mistake in review.
  This bit the phone compaction block (`left: 0; right: 0` overridden by the centre cluster's
  computed inline insets), the combat hover lift (could not be a bare `:hover` transform for the
  same reason), and is part of why the pile bug was invisible rather than merely wrong — nothing in
  a stylesheet was fighting the inline value; the inline value itself was wrong. The idiom this
  codebase now follows where a hover state needs to reach an inline transform: **the inline
  transform reads a CSS custom property, and the stylesheet only ever sets that property** — e.g.
  `calc(-50% + var(--combat-hand-hover-lift, 0px))`, with the `:hover` rule only ever touching
  `--combat-hand-hover-lift`.
- **(B) The bottom-anchor contract for the overflow primitive.** `bottomOverflow.ts`'s
  `hiddenPx`/`visiblePx` contract only holds if the card's **bottom edge starts on the anchor line**,
  so that `translateY(0)` means "fully visible, flush with the bottom edge." A top-anchored card
  inside a `visiblePx`-tall container applies the overflow **twice**. All three clusters now
  implement this the same way (`position: absolute; bottom: 0` on a shift layer inside a frame sized
  to the resting `visiblePx`). This bug shipped in two of the three clusters (the piles, the in-play
  strips) before being written down as a contract instead of left implicit — the hand implemented it
  correctly from the start and was the template the other two now match.
- **(C) The testing lesson, worth generalizing rather than filed as a one-off.** Every test that
  missed these bugs was individually *correct* arithmetic: the pile tests asserted the frame height
  and the transform value — both right — while nothing was on screen; the resource tests asserted
  panel height while the icon rendered at 10×10px. The fixes added tests that resolve a box against
  the viewport edge, or assert a non-empty resolved background image — checking the composed,
  rendered result rather than each contributing number in isolation — and each was verified to fail
  on the pre-fix code before the fix landed.

### 9.3 Re-measured gates

| Gate | Result |
|---|---|
| `npm test` | **319 test files, 6826 tests passing, 269 skipped (7095 total), 0 failing** |
| `npx tsc -b --force` | clean |
| `npm run lint` | silent (oxlint) |
| `npm run build` | exit 0 |

Against the iteration's own start-of-iteration baseline (308 files / 6539 tests passing, §1): **+11
files, +287 tests**. Against the M12-pass numbers in §1 (318 files / 6793 tests): **+1 file, +33
tests**, entirely from the seven fixes' own new/extended tests — this second documentation pass
added none and changed no gate result itself.

### 9.4 M11 is still not run — this round does not close it

**Stated plainly, the same way §5 states it, so neither section can be read in isolation as implying
otherwise.** All seven fixes above were found and fixed by the maintainer using the running build in
a **desktop browser**. That is real evidence of the same kind this repo's documented history
(Iterations 4, 7, 8, Iteration 13's own M11/M12) already says to expect from a live look, and it is
a genuine, partial answer to §5's own worry about untested touch behaviour — four of the seven were
render-time defects no arithmetic-only test could have caught. But none of the seven exercised a
real touchscreen, none of the phone/touch-specific mechanisms this iteration built
(`useClusterLift`, the 700ms hold-to-select gesture, the phone compaction block) were touched by
this round, and `07-testing.md` §5's fourteen-line device script still has no executed record — no
`device-verification.md` exists for this iteration, now or before. Treat Iteration 14's touch and
overflow behaviour exactly as §5 already treats it: **implemented and unit-tested, not
field-verified**, until a real device pass runs.

---

## 10. Files changed by this second pass

Documentation only, per this pass's own scope — no `src/**` file was read for the purpose of
changing it, only to verify the docs against it:

- `docs/design/summarization.md` — a new closing paragraph block after Iteration 14's own (the
  seven-fix rundown, rules A/B/C, the re-measured gates, the M11-still-not-run clarification).
- `docs/design/ui-design/03-screen-areas.md` — the piles/in-play-strip sections gained their bug/fix
  accounts; the hand's stale `0.55` reference corrected to `0.48`; the left cluster, the faction
  panel, the phone compaction, and the resource-summary worker-icon sections rewritten for the
  current (post-`527a351`/`b49007c`) shape; the ASCII cluster diagram corrected.
- `docs/design/ui-design/05-card-display-model.md` — the "third anchor" section rewritten for the
  right-edge anchor (`cfd6ccc`); the `HAND_OVERFLOW` table and "The hand" section's stale numbers
  corrected to the post-`be29a76` values, plus a new re-tune paragraph; a new "Two implementation
  contracts" section (rules A/B/C, §9.2's fuller original).
- `docs/design/ui-design/10-known-limitations.md` — the `worker.png` entry gained a sub-bullet
  recording the content-box-crop fix and the two larger (52px/60px) badge contexts it did not reach.
- `docs/agents/tasks/iteration14/acceptance-report.md` — this file: §1's gates table marked
  superseded, §5 cross-referenced to this section, and this §9/§10.
