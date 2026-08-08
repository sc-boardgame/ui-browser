# Iteration 13 — make it work on a phone

**STATUS: plan only, and CLEARED FOR HANDOVER.** No production code has been written for it.
Nothing in this folder has landed; every file path described as "new" does not exist yet.

---

## ▶ If you are an implementing agent, start here

1. **Get a working checkout first.** This iteration needs `npm install` **and** a sibling
   `../ui-console` checkout — `predev`/`prebuild` run `npm --prefix ../ui-console run build`, and
   nothing in this repo builds or tests without it. Then `npx tsc -b --force` (**not**
   `tsc --noEmit`, which type-checks nothing here, and **not** bare `tsc -b`, which reuses a stale
   cache — see [`05`](./05-testing.md) §1).
2. **Measure the baseline before you touch anything.** `npm test`, and write the number into
   [`05`](./05-testing.md) §2. Do not quote the figure carried in this folder; `main` has moved.
3. **Run `node docs/agents/tasks/iteration13/verify-geometry.mjs`.** No install needed. It prints
   every layout number this plan asserts, and it is the seed for two of the test files
   [`05`](./05-testing.md) asks for. **Port its assertions; do not re-derive them by hand** — a
   hand-computed draft of those tables contained four errors, which is why the script exists.
4. **Read [`01`](./01-interaction-inventory.md) §3 before anything else.** It is where the work is:
   eight drag systems sharing three defects, which is one fix repeated eight times, not eight fixes.
5. **Take one milestone.** [`04`](./04-milestones.md) §2 gives each its owned files and a falsifiable
   *done when*; §4's collision map says who you may run beside. **M1 runs alone** — it owns every
   shared token, and this repo's history (iteration 11's M3×M7, iteration 12's duplicate-import parse
   error) is what that rule is made of. **M14 must wait for M2**, not merely coordinate with it.
6. **Do not wait on an open question.** [`06`](./06-open-questions.md) has no blockers: Q2 is closed
   by ruling, and Q1/Q3/Q4/Q5/Q6 each state a default to build today.
7. **Two things no test can close.** Whether a drag works with a finger, and whether iOS purges a
   `ModelTile`'s WebGL context. They are M12 and M11, and [`05`](./05-testing.md) §5 is the script.
   You will need a real device: run `npm run dev -- --host` and open the LAN URL on the phone;
   inspect via Safari Web Inspector (iOS, Mac only) or `chrome://inspect` (Android).

---

## The ask

> Read through ui-browser summarization docs. Get a good overview of all UI interactions. Then build
> a thorough plan of making this generally mobile compatible for both iOS and Android. We don't want
> to "change" UI elements for them to be more user friendly, the goal is only that it generally
> works, drag and drop works and everything fits on the screen / is scrollable if it doesn't fit.
> The main screen needs to fit fully on the screen, make the main screens smaller therefore. We
> generally want to avoid overflow and rather have things be smaller.

Two follow-up rulings, given after the first draft of this plan was read, are quoted here because
one of them closes the plan's only open capability gap:

> **R-1 (planet rotation).** *"For the rotation of planets, add 2 small left right rotate buttons at
> the bottom left during setup (one finger drags, one finger presses rotation button)."*
>
> **R-2 (zoom).** *"Map zoom should work by pinching."*

R-2 confirms what [`02`](./02-platform-foundations.md) §5.1 already proposed. **R-1 overrides this
plan's own prior recommendation** — the draft had argued for accepting the Setup wheel-cycle as a
permanent touch gap. It is now **M14**, and it also adds a requirement to M2 that the draft did not
have (`pointerId` filtering — without it a second finger anywhere ends the drag). See
[`06`](./06-open-questions.md) Q2 for the full account of why the ruling is better than the default
it replaced.

Four commitments are read out of the ask, and every decision in this plan is resolved against them
rather than against precedent:

1. **Works** — every interaction reachable with a mouse must be reachable with a finger. Chiefly:
   drag-and-drop, pan, zoom, rotate.
2. **Fits** — nothing is clipped or pushed off-screen. Where a surface genuinely cannot fit, it
   **scrolls**; where it can be made smaller, it **is** made smaller.
3. **Smaller, not different** — no element is redesigned, relocated, hidden, or replaced by a
   mobile-specific affordance. The layout is the same layout, at a smaller scale.
4. **The main screen is the hard constraint** — the map + TopBar + LeftRail + BottomBar composition
   must fit fully inside the phone viewport, in both orientations, with no scrolling and no clipping.

### What "don't change UI elements" rules out

This is the constraint most likely to be violated by a well-meaning implementer, so it is stated as
a list of explicit **non-goals**:

- ❌ Collapsing the LeftRail into a drawer / hamburger on narrow screens.
- ❌ Turning the BottomBar into tabs, a carousel, or a bottom sheet.
- ❌ Replacing the three-panel Build overlay with a single-panel stack.
- ❌ Adding **mobile-only** buttons ("Zoom in", "Rotate", "Menu") that do not exist on desktop. (The
  Setup rotate buttons of R-1 are not this: they render on both, which is exactly what makes them
  admissible — see [`06`](./06-open-questions.md) Q2.)
- ❌ Hiding any panel, segment, or card at a breakpoint.
- ❌ Larger tap targets "because 44px is the HIG minimum". Targets shrink with everything else; the
  goal is reachability, not comfort.

What it **does** allow, and what this plan is built out of:

- ✅ One global scale factor that makes every panel proportionally smaller.
- ✅ Overflow that scrolls instead of clipping (the same content, reachable).
- ✅ Touch gestures that map onto the **existing** mouse gestures (pinch → wheel-zoom, two-finger
  twist → right-drag-rotate, long-press → hover).
- ✅ A new control that both platforms get (R-1's rotate buttons), where a gesture genuinely has no
  touch spelling.
- ✅ Platform plumbing with no visual consequence at all (`touch-action`, pointer capture,
  `pointercancel`, `dvh`, safe-area insets).

---

## Where the repo stands today

[`ui-design/10-known-limitations.md`](../../design/ui-design/10-known-limitations.md) says it
plainly, and it is still accurate:

> no responsive/mobile layout (desktop-landscape only, target minimum ~1280×720)

Two facts sharpen that. **The good news:** every interaction in this codebase is already built on
**Pointer Events**, not mouse events — `pointerdown`/`pointermove`/`pointerup` throughout, in all
eight drag systems ([`01-interaction-inventory.md`](./01-interaction-inventory.md) §3). A touch
already produces those events. The input model does not need to be rewritten; it needs to be made
**survivable** on a touch screen.

**The bad news:** there is not one `@media` query, not one `pointercancel` listener outside
`CombatPanRail`, no `touch-action` on the map canvas or on most drag sources, no pointer capture
anywhere, and the layout tokens have **desktop-sized floors** (`--rail-w` never goes below 140px,
`--bottom-h` never below 120px) that consume a phone screen. The BottomBar is
`display:flex; overflow:hidden` with no wrap and no scroll — on a phone it does not overflow, it
**silently truncates**.

---

## The two halves

Everything in this iteration is one of two things, and they are independent enough to run in
parallel after Wave 0:

| Half | Question it answers | Docs |
|---|---|---|
| **Input** | Does the gesture work with a finger? | [`01`](./01-interaction-inventory.md), [`02`](./02-platform-foundations.md) |
| **Fit** | Is it on screen, at a size that fits? | [`03`](./03-scaling-and-fit.md) |

---

## Documents

| Doc | Covers |
|---|---|
| [`01-interaction-inventory.md`](./01-interaction-inventory.md) | **The overview the ask starts with.** Every UI interaction in the app — the four screen areas, the map's camera gestures, all eight drag systems, every hover-only affordance, every click/popover — each with a verdict on touch and a pointer at the milestone that fixes it |
| [`02-platform-foundations.md`](./02-platform-foundations.md) | **The input layer.** Viewport meta, `dvh`, safe-area insets, `touch-action` discipline, pointer capture + `pointercancel` (the single biggest cause of stuck drags), the pinch/twist gesture layer, long-press-as-hover, and the iOS-vs-Android differences that actually bite |
| [`03-scaling-and-fit.md`](./03-scaling-and-fit.md) | **The layout layer.** The `--ui-scale` token and its TS mirror; the scale-aware retune of every layout token; the fit budget for the main screen at four reference viewports; the per-surface overflow policy; the Build overlay's three-panel arithmetic, which is the worst offender in the codebase |
| [`04-milestones.md`](./04-milestones.md) | **Fourteen milestones in four waves.** Owned files, dependency graph, collision map, falsifiable *done when* per milestone, hazard table, doc-update list |
| [`05-testing.md`](./05-testing.md) | The test bar per milestone, the pure-function seams that make touch testable without a device, the jsdom limits, and the **manual device script** — the part no test can replace |
| [`06-open-questions.md`](./06-open-questions.md) | Six questions. **None blocks implementation** — each has a stated default to build against today |
| [`verify-geometry.mjs`](./verify-geometry.mjs) | **Runnable, zero-dependency.** Prints every layout number in [`03`](./03-scaling-and-fit.md) §2.4 and §5.1 from the same arithmetic the CSS and `buildLayout.ts` use. The source of truth for those tables, and the seed for M6's/M8's tests |

**Read first, in this order:** [`01`](./01-interaction-inventory.md) §3 (the drag systems — this is
where the work is), then [`02`](./02-platform-foundations.md) §3 (`touch-action` + pointer capture:
get this wrong and every drag on the list breaks the same way), then
[`03`](./03-scaling-and-fit.md) §2 (the scale token: every fit milestone is downstream of it).

---

## The one rule

> **A phone gets the same UI, smaller. When smaller is not enough, it scrolls. It is never a
> different UI.**

Four things that are *not* violations of it, each load-bearing:

1. **A new gesture that maps onto an existing one.** Pinch is the wheel. Two-finger twist is the
   right-drag. Double-tap is the double-right-click. Long-press is hover. These add no capability
   the desktop lacks and remove none — they are the same command with a touch spelling. A gesture
   with **no** desktop equivalent would be a violation.
1a. **A new control that BOTH platforms get.** R-1's Setup rotate buttons exist because one gesture
   (the wheel-cycle) genuinely has no touch spelling. They render on desktop as well, beside the
   still-working wheel, so the UI stays one UI. **A control gated to touch would be a violation** —
   that gating, not the button, was what the plan's earlier draft objected to.
2. **A scroll container.** `overflow-x: auto` on the BottomBar shows the same segments in the same
   order; it does not restructure them. Clipping them (today's behaviour) is what loses content.
3. **A floor lowered.** `--rail-w`'s `140px` minimum is not a design decision anybody made for
   phones; it is a desktop floor that predates phones being considered. Lowering it is scaling, not
   redesigning.

---

## Scope boundary

**In scope:** the main screen (map + four areas), the Build/Inventory/Staging overlay, the Combat
viewport, the Setup surfaces, the event-card tray and its pickers, the Resource modal, the Console
panel, and every drag/click/hover gesture in all of them.

**Explicitly out of scope**, and each is recorded in
[`06-open-questions.md`](./06-open-questions.md) rather than silently dropped:

- Asset weight. `public/assets/` is ~600 MB on disk (cards alone are 399 MB). Nothing here reduces
  it. It is fetched lazily and per-file, so it does not block "generally works", but it is a real
  mobile cost and Q5 records it.
- The ~1.2 MB unsplit JS bundle (already a known limitation).
- Accessibility beyond what already exists.
- Offline / PWA / install prompts.
- Any change to game rules, commands, projection, or the `sc-console/core` contract. **This
  iteration touches no wire shape and submits no new command.**

---

## Green bar

The gate this repo's own history says to trust (iteration 12 corrected the older, vacuous
`tsc --noEmit` instruction — see [`05-testing.md`](./05-testing.md) §1):

```sh
git -C ../ui-console pull && npm run prebuild   # a stale sibling dist silences every cross-repo alarm
npx tsc -b --force                              # NOT `tsc --noEmit` (checks nothing), NOT bare `tsc -b` (stale cache)
npm run lint                                    # oxlint, silent on success
npm test                                        # vitest
npm run build                                   # exit 0
```

**Baseline to re-measure at the start of implementation, not to quote from here.** The last recorded
figure is 258 test files / 5861 tests at the close of iteration 12; `main` has moved since (the
version-badge work, PR #43). Measure it, write the number into
[`05-testing.md`](./05-testing.md) §2, and treat the delta as the iteration's own.

---

## Live verification is not optional this time

This repo has a documented history — iteration 4's real-server run, iteration 7's live-play rework,
iteration 8's live hookup, iteration 12's own smoke run — of a live check catching what a fully
green suite could not. **That history applies with unusual force here.** jsdom has no
`touch-action`, no pointer capture, no visual viewport, no rubber-band scrolling, no Safari. A green
suite proves the pure geometry is right; it cannot prove a drag works on an iPhone.

[`05-testing.md`](./05-testing.md) §5 is the device script. It is short, it is specific, and it is
the acceptance criterion for M12.
