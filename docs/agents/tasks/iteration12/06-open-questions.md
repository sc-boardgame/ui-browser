# 06 — Open questions

Four rulings (R-A…R-D) closed three of the matrix's questions. What follows is what remains.

> **Handover status: nothing blocks implementation.** Q1 was adopted at its stated default so that
> M4 is not stalled (see its own box). **Q2 blocks only M12**, which is a 0.5-size optional
> milestone nothing else depends on, and **Q3 blocks only M11**, which defaults to *cut*. Q4, Q6 and
> Q7 have defaults an implementer can build against today. **Q5 is not a code question at all** — it
> is an upstream ask that needs the maintainer's authorisation, and it changes nothing in this
> iteration either way.
>
> Every default below is written so that "nobody answered" produces a *correct, honest* build, not a
> stalled one. If you are an implementing agent: **build the defaults, do not wait.**

---

## Already answered — recorded so nobody re-opens them

| Was | Answer | Where it landed |
|---|---|---|
| Matrix §4.3 / Q1 — does the split-effect branch get a button row, or does the board disambiguate? | **R-D: button row first, then the board.** This overrides the matrix's own recommendation, which argued for board disambiguation | [`02-architecture.md`](./02-architecture.md) §1.2's `branch` shape; M8 |
| Matrix §5.6 / Q3 — is the opponents'-play-area surface in scope? | **R-A: yes**, with per-player grouping and the player's name above each group | [`03-new-surfaces.md`](./03-new-surfaces.md) §1; M5 |
| The common play area | **R-B: display only, top-left of the map, only when non-empty** | [`03-new-surfaces.md`](./03-new-surfaces.md) §2; M6 |
| (new) The depletion marker | **R-C: place it beside the base, in the base's own area grid** | [`03-new-surfaces.md`](./03-new-surfaces.md) §3; M0 |

---

## Q1 — ✅ **DECIDED BY DEFAULT (handover pass).** What does a click on bare map space mean while targeting?

> **Decision of record, so that M4 is not blocked at handover: the stated default below is adopted.**
> While a `target` or `branch` plan is active, a press on bare map space or on a **non**-target
> area/route does **nothing** — it neither submits nor clears the selection. The only ways out are
> the explicit **Cancel** row in the button area and the tray toggle.
>
> This was taken as a decision rather than left open because nothing in the plan depends on the
> *other* answer being possible, and because it is the non-destructive side: a player two areas into
> a three-area composition cannot lose it to a stray click. **It is reversible in one place** —
> `EventCardTray.tsx`'s click-away effect, which would regain a "clear on bare-space press" branch
> gated on the active plan. Overrule it any time; the cost is that one effect plus M4's clear-down
> test.
>
> The original question, and the reasoning behind the default, is preserved below.

Today, a `pointerdown` anywhere outside the tray and outside a marked selection surface **clears the
selection** — that is the click-away, narrowed by the last defect fix but still present. Once the
map itself is a targeting surface, "click the map" carries two meanings and they collide:

- a click on a **highlighted** area/route is a target pick — unambiguous;
- a click on **bare space, or a non-target area** is either *"cancel, I picked the wrong card"* or
  *"nothing, I missed"*.

It matters most for M4's composer: a player two areas into a three-area selection who misclicks the
background and loses the whole composition will be, reasonably, annoyed.

**Default if unanswered:** bare space does **nothing** while a `target`/`branch` plan is active; the
only way out is the explicit **Cancel** row in the button area. This is the safer default (nothing is
silently lost) and it is the one M4's design assumes. The cost is one extra click to change your mind.

**Why it was written as blocking:** flipping it later touches `EventCardTray`'s click-away effect,
which the composer's clear-down logic sits on top of. On re-examination that is one effect and one
test, not a design fork — which is why the handover pass took the default rather than stalling M4.

## Q2 — ⛔ **BLOCKS M12.** Should the purchase handoff drop its button?

Technological Advance/Breakthrough and Base Construction/Brilliant Engineering currently render a
button (*"Buy a technology…"*) whose only effect is to open the Build overlay. The granted-unit
staging area, by contrast, opens itself off a `legal` presence check with **no** button — and
`EventCardOptionsRow.tsx`'s own header states the reason: *"a button that 'opens' a surface that
already opened itself would be the same two-surfaces defect from the other direction."*

Making the purchase handoff match would remove two buttons and one inconsistency.

**Default if unanswered:** **do nothing.** M12 is not built. This is a behaviour change to a path
that has shipped and works, and the argument for it is consistency rather than a reported problem.

## Q3 — Is Navigation Error worth building?

M11 (`SwapZAxisRouteEndpointsChoice`) is the most genuinely new interaction in the plan: an ordered
two-step pick with a major/minor-end distinction that has no existing UI vocabulary anywhere in this
repo. It serves **1 design / 2 copies**, and the card is rarely decisive.

**Default if unanswered:** **cut it.** Navigation Error keeps its current honest degradation
(*"use the console for now"*), its `10-known-limitations.md` row is re-dated rather than deleted, and
`'routeEnd'` stays out of `WIRED_TARGET_KINDS`. Everything else in the plan is unaffected.

## Q4 — What should a *partially* composed selection look like on the board?

For M4/M7/M10 the player accumulates targets. The already-picked ones need to read differently from
the still-available ones — a second highlight state.

**Default if unanswered:** picked targets get the **same** ring in a distinct colour (a new
`PICKED_HIGHLIGHT_COLOR` beside the existing `DROP_HIGHLIGHT_COLOR` in `sceneConstants.ts`), plus the
Confirm row showing `n / max`. No new geometry, one constant. This is cheap and reversible, so it is
a real default rather than a deferral.

## Q5 — 🔺 The upstream nested-resolution gap. **Still not raised.**

Unchanged from [`../iteration11/06-open-questions.md`](../iteration11/06-open-questions.md) Q5, and
repeated here because iteration 11's own closing notes record that *it was never raised, and that the
plan's instruction had been to raise it on day one regardless of whether it blocks anything, because
it is someone else's review cycle.*

The gap: The End Draws Near and Informant can target a card that itself needs a resolution. The
engine expects that nested resolution in the **same** submitted command, and `sc-console/core` cannot
express it — `ResolutionSelection.endDrawsNear` (`resolutionEditor.ts:232`) carries only
`executeCard: EventCardId | null`, and `endDrawsNearModel` gates on the broad `needsResolution`
rather than `needsResolutionEditor`, so even a nested card whose answer is a single button is
filtered out.

**Nothing in this iteration closes it**, and M5's picker inherits it exactly: a nested-resolution
target simply is not in `legal`, so no card in the picker claims it exists. That is honest, and it is
also a real hole in "the console should not be required anymore in a finished game."

**This needs the maintainer's authorisation to raise upstream, not a plan's.** It is asked here for
the second time.

## Q6 — Should `PlayerSummary.eventCardsInPlay` be rendered anywhere *outside* the picker?

M5 projects every player's public in-play cards. The picker shows them only while a card that
targets them is selected. But they are public information the viewer currently cannot see at all —
an opponent's Aggressive Strategy sitting in their play area changes how you play, and today you
would have to open the console to know it is there.

**Default if unanswered:** **project it, render it only in the picker.** The field is additive and
display-only, so a later always-on opponents' strip is a component, not a projection change. Flagged
because "we projected it and then hid it" is worth stating deliberately rather than discovering.

## Q7 — Does the depletion marker need to show *whose* resource it is?

R-C specifies one marker per depleted area, beside the base. It says nothing about ownership, and the
asset has no owner colouring — one shared texture, two faces.

**Default if unanswered:** **no ownership indication.** Depletion is a property of the area, not of
the player who holds the card, and the engine models it that way (`Planet.depletion[]`, not a field
on any resource-card owner). The marker states a board fact.
