# 06 — Open questions

*Part of [Iteration 13](./README.md).*

**Nothing here blocks implementation.** Every question has a stated default; build the default and
record the outcome. Two of them (Q1, Q3) are worth a maintainer's answer *before* M6/M12, because
changing the answer afterwards means re-tuning; the rest can be answered from the M12 report.

---

## Q1 — Is `UI_SCALE_MIN = 0.5` the right floor?

0.5 is derived from a constraint ("the main screen must fit at 393×852 without scrolling"), not from
a legibility judgement — and at 0.5 the main screen fits with margin
([`03`](./03-scaling-and-fit.md) §2.4), so the number could go up as well as down.

- **Higher** (0.6–0.65): bigger, more comfortable chrome; the BottomBar and Build overlay scroll
  more.
- **Lower** (0.4): almost nothing scrolls; 8px gaps become 3px and 1px borders start disappearing
  into sub-pixel rendering.

**Default: 0.5.** It is one constant in one pure module with one test; changing it after M12 is a
one-line edit and a re-measure, not a redesign. **Best answered by looking at a phone after M6** —
which is a step in [`05`](./05-testing.md) §5 anyway.

---

## Q2 — The Setup wheel-cycle has no touch spelling. Accept the gap?

`handleSetupPlacementWheel` cycles a dragged Setup planet among the server's offered candidates on a
wheel notch, *while a finger is already holding the drag*. Every spelling considered is bad:

| Option | Why it was not taken |
|---|---|
| Two-finger gesture during a one-finger drag | Fragile, undiscoverable, and fights M4's own precedence rule (no camera gesture during a drag). |
| A tap-to-cycle affordance on the dragged ghost | A control that does not exist on desktop — violates the one rule. |
| Cycle on each successive tap-without-drag | Changes what a tap means, only in Setup, only on touch. |

**Default: leave it desktop-only and say so.** A Setup planet placed by touch takes the first offered
candidate. Recorded as a new dated row in `ui-design/10-known-limitations.md` by M13, and as device
step 20 in [`05`](./05-testing.md) §5 — an *observed* gap, not an undiscovered one.

**If the maintainer wants it closed**, the least-bad option is a small ⟲ affordance rendered
**beside the drag ghost on both desktop and touch** — which makes it a desktop feature too and
therefore no longer a violation. That is a scope addition, not a fix, and needs authorization.

---

## Q3 — Do finger-sized hit targets get any relief at all?

Three constants make targeting harder with a finger than a mouse, and all three are explicitly out
of scope under "we don't want to change UI elements for them to be more user friendly":

| Constant | Today | Effect on touch |
|---|---|---|
| `CLICK_TRAVEL_THRESHOLD_PX` | 5 | A tap that wobbles 6px becomes a pan, and planet-focus / destroy-chooser never fires. |
| `DROP_SNAP_RADIUS` | `STUB_REACH` = 2.5 **world** units | Does not shrink with scale, but at phone zoom adjacent areas are only a few screen-px apart. |
| `ROUTE_PICK_RADIUS` | world units | Iteration 12 already recorded that its comfort *at desktop zoom* was never verified. |

**Default: change none of them.** They are the clearest case of the ask's explicit non-goal.

**But note the asymmetry**: `CLICK_TRAVEL_THRESHOLD_PX` is arguably not a comfort knob at all — at
5px a finger tap frequently *cannot* produce the click at all, which makes it a "works" problem, not
a "friendly" problem. If M12 shows planet-focus or the destroy chooser is unreliable on a phone, the
minimal honest fix is a `pointerType`-gated threshold (5 for mouse, ~10 for touch) — capability-gated
like everything else in [`02`](./02-platform-foundations.md), not a device branch. **Do not build it
pre-emptively.** Let the device report decide.

---

## Q4 — Does the Build overlay's three-panel row really need to become a flex row?

[`03`](./03-scaling-and-fit.md) §5.2 argues for it and is honest that it is the iteration's only
structural edit. The criterion is `mapDropBandPx(393, 852)` being non-empty with all three panels
on screen and each above its content minimum.

**Default: build the flex row.** But the *criterion* is what M8 owns, not the mechanism — if an
implementer finds a way to keep three `position: fixed` boxes and still satisfy M8's five
assertions, that is strictly better and should be taken. Record which was built.

---

## Q5 — Asset weight on a phone

`public/assets/` is ~600 MB on disk: cards 399 MB, markers 94 MB, resources 53 MB, combat 38 MB.
Files are fetched lazily and individually, so nothing here blocks "generally works" — but a full
card enlarge on a mobile connection pulls a multi-MB JPEG, and the technology-card set alone went
31 MB → 128 MB in the post-iteration-6 work.

**Default: out of scope, recorded.** Nothing in this iteration touches assets. If the M12 report
shows card enlarge is unusably slow on a real mobile connection, that is a **new iteration** —
`scripts/prep-assets.mjs` already has the offline-processing machinery (`buildArtCrop.mjs`,
`sharp`) that a responsive-image pass would build on.

Same posture for the ~1.2 MB unsplit JS bundle, which is already a known limitation.

---

## Q6 — Which devices are the target?

The plan is written against four reference viewports (393×852, 852×393, 820×1180, 1280×720) and
"iOS Safari + Android Chrome, current versions". Two things follow from the browser baseline and are
worth confirming rather than assuming:

- `dvh` needs Safari 15.4+ / Chrome 108+.
- `env(safe-area-inset-*)` needs `viewport-fit=cover`, which needs iOS 11+.

**Default: current-1 major version of both browsers**, i.e. everything above is safely available.
If an older WKWebView (an embedding app, a kiosk) is a target, say so before M1 — the `vh` fallback
line in [`02`](./02-platform-foundations.md) §1.2 exists for exactly that case but has not been
tested there.

---

## What is *not* an open question

Recorded so it is not reopened mid-implementation:

- **Whether to add mobile-only controls.** No. The [README](./README.md)'s non-goal list.
- **Whether to collapse the LeftRail or restructure the BottomBar.** No. Same list.
- **Whether to use `OrbitControls`.** No — [`02`](./02-platform-foundations.md) §5.1 rejects it with
  reasons.
- **Whether `pointercancel` handling is optional.** No. It is the highest-severity item in the
  iteration and it is a correctness bug on desktop too (a browser can cancel a pointer for reasons
  unrelated to touch).
- **Whether a device check is required.** Yes — M12, and the [README](./README.md)'s closing note
  says why this repo treats that as a rule.

---

[← 05 · Testing](./05-testing.md) · [Overview](./README.md)
