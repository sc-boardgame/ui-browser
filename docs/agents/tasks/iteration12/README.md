# Iteration 12 — pointing at the board instead of reading a list of buttons

**STATUS: plan only, and CLEARED FOR HANDOVER.** No production code has been written for it. The two
defect fixes described in [`01-event-card-action-matrix.md`](./01-event-card-action-matrix.md) §6
(the dead Execute button, the floating tray toggle) *have* landed — they were defects, not design —
and this plan is written on top of them (commit `12e77cb`).

---

## ▶ If you are an implementing agent, start here

1. **`git -C ../ui-console pull` then `npm run prebuild`.** A stale sibling `sc-console/dist`
   silences every cross-repo alarm this repo has — that is recorded in this repo's own history as a
   lesson, not a theory. Everything in
   [`07-implementation-seams.md`](./07-implementation-seams.md) is read from that package.
2. **Read [`07-implementation-seams.md`](./07-implementation-seams.md) §1 and §3 before anything
   else.** Five things will bite; §7 ranks them. The worst is that `toResolution` **throws at
   runtime** on a model/selection kind mismatch — both its arguments are wide unions, so there is no
   type error to warn you.
3. **Take one milestone.** [`04-milestones.md`](./04-milestones.md) §2 gives each one its owned
   files; §2.6 gives it a falsifiable *"done when"*; §4's collision map says who you may run beside.
   **M1 runs alone** — it owns every shared file, and iteration 11's one real defect came from two
   individually-correct milestones merging into a contradiction.
4. **Do not wait on an open question.** [`06-open-questions.md`](./06-open-questions.md) has no
   blockers left: Q1 is decided, Q2 gates only the optional M12, Q3 defaults to *cut*. Build the
   defaults.
5. **Two things cannot be verified by any test** and must be looked at in the running app: which
   face of the depletion marker is red (M0), and whether the route pick radius is comfortable (M3).
   [`05-testing.md`](./05-testing.md) §5 is the script.

---

## The ask

Maintainer report on the merged iteration-11 build, in three parts. The first two were defects and
are fixed. **This plan is the third**, plus four follow-up rulings given after the matrix was read.

> **(2)** *"buttonarea is used too often for options. Think in detail. Create a detailed matrix of
> every event card and what kind of ui action is executed. Think if there is any logical way of
> executing it using ui functionality or if we have to fall back to buttonarea. Example: there is an
> event card that destroys all transports on a route — I don't want to select the route in the
> buttonarea, I want to click the route on the map!! When clicking that event card I want the event
> cards to be hidden and then have a free view on the map where I can click the transport route.
> This has to be contextual per event card!!"*

The matrix is [`01-event-card-action-matrix.md`](./01-event-card-action-matrix.md) and it is the
input to everything here. Its finding, restated: **all six bucket-B designs — every card whose UI
today is a list of buttons — name something that is, or could be, on screen.** So does every one of
the five bucket-C designs currently degraded to *"use the console for now."* The button area's real
job during Step 8 is much smaller than what it is doing.

Four subsequent rulings, quoted, each of which this plan implements:

> **R-A (opponents' play area).** *"Choosing an opponents in play area card — when this is executed,
> show all of the opponents in play area event cards (display them similar as event cards during
> event card selection). Above each of the event cards, show the players name. Clicking a card
> should select the card."*
>
> **R-B (common play area).** *"CommonPlayArea (The End Draws Near) — this is not yet implemented —
> for now just display the 'common play area' cards in the top left corner of the map (only when
> there is actually something in the common playarea)."*
>
> **R-C (depletion marker).** *"Depletion of areas: While this is already mostly implemented, we
> currently do not place the depletion marker on the map
> (`assets/main/shared/marker/planetary/resources/depletemarkers.jpg`,
> `assets/main/shared/models/DepletedToken.obj`) — keep in mind, one side of that asset is partly
> depleted (yellow), the other side fully depleted (red). Place the marker in the same grid as a
> base (depletion marker placed next to base in area)."*
>
> **R-D (split-effect cards).** *"Options: example: emergency rerouting → combination of buttonarea
> and ui integration — first choose via buttonarea what you want to do (relocate transports, new
> transport), then execute corresponding ui interaction (staging area → drop transport on new route
> OR drag drop existing transport)."*

**R-D answers the matrix's own open question §4.3 / Q1, and it answers it against this document's
prior recommendation.** The matrix argued the board should disambiguate the branch (press an empty
route = gain, drag an existing transport = move). The maintainer chose the explicit two-step:
**button area first for the branch, board second for the target.** That ruling is taken as given
throughout, and it generalises into this plan's central rule — see §"The one rule" below.

---

## Documents

| Doc | Covers |
|---|---|
| [`01-event-card-action-matrix.md`](./01-event-card-action-matrix.md) | **All 38 designs, classified by what the player must point at.** The rollup, the per-target build costs, the two shipped fixes, and the questions R-A…R-D answer |
| [`02-architecture.md`](./02-architecture.md) | **The targeting layer.** How a target set is derived from `legal` and never from a card table; the fifth and sixth plan shapes; the one new store and why single-click targets don't touch it; the contextual hide; the import-boundary hazard and its resolution; the map wiring points |
| [`03-new-surfaces.md`](./03-new-surfaces.md) | **R-A, R-B, R-C in full.** The opponents'-play-area picker; the common-play-area corner; the depletion marker (assets, model, UV, geometry, the face-orientation verification step). Each with its projection change and its redaction test |
| [`04-milestones.md`](./04-milestones.md) | **Eleven milestones in four waves**, the dependency graph, the file-ownership collision map, the hazard table, the doc-update list, the green bar |
| [`05-testing.md`](./05-testing.md) | The test bar per milestone, the load-bearing assertions, the grep list, the live-verification script |
| [`06-open-questions.md`](./06-open-questions.md) | What R-A…R-D did **not** settle. **Nothing blocks implementation** — every remaining question has a default an implementer builds against today |
| [`07-implementation-seams.md`](./07-implementation-seams.md) | **⚠ Read before writing code for M2 onward.** The three id vocabularies and the table between them; wire↔ui ids via `ProjectionIndex`; **the exact compose→submit path, whose `toResolution` call throws at runtime on a kind mismatch**; where R-D's branch labels come from; what M9 does and does not reuse from Setup |

**Read first, in this order:** [`01-event-card-action-matrix.md`](./01-event-card-action-matrix.md)
end to end; then [`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) §3.1
(select-never-construct) and §5.2 (one function for highlight and hit-test); then
[`../iteration11/01-architecture.md`](../iteration11/01-architecture.md) §5 (the pick/form spine
this plan extends rather than replaces) and
[`../iteration11/02-card-taxonomy.md`](../iteration11/02-card-taxonomy.md) §6.1 (the
non-exhaustive-candidates subtlety, which §4.2 of the matrix argues *dissolves* under a composer);
then [`../../../design/ui-design/14-setup-phase.md`](../../../design/ui-design/14-setup-phase.md)
§14.4 (the staging→map drop and the transport→route drop this plan reuses twice).

---

## The one rule

Everything in this plan derives from one sentence, and disagreements should be resolved by
re-reading it rather than by precedent-hunting:

> **The button area is for actions with no board referent. Anything that names a thing on the board
> is chosen by pointing at that thing.**

Three things that are *not* violations of it, and each is load-bearing:

1. **A confirmation.** Bucket A's *"Play &lt;card&gt;"* — 18 designs, 31 copies — stays exactly as
   it is. There is nothing to point at.
2. **An abstention.** *"Don't un-deplete anything"* (Rich Vein), *"take 1 conquest point instead"*
   (The End Draws Near), `DeclineEventCards`, and a **Confirm** row closing a multi-step board
   composition. These are the decision *not* to point, and they have no board referent by
   definition.
3. **A branch, per R-D.** When one card offers two *kinds* of action (Emergency Rerouting: move my
   transports, or gain a new one), the choice *between the kinds* has no board referent either — so
   it is a button row, and the board takes over the instant a branch is chosen. R-D makes this
   explicit and this plan generalises it: **branch in the button area, target on the board.**

---

## The shape of the work

**This is another hookup iteration and, like iteration 11, most of it is selecting the right
existing thing.** The genuinely new machinery is small and concentrated.

| What this iteration needs | The shipped thing it reuses |
|---|---|
| A `legal`-driven set of highlighted areas + a click that submits | `AreaMarkers.tsx:200`'s live-mode `onClick` chain (`handleSetupAreaClick`) + its existing `highlight` prop |
| A `legal`-driven route pick | `RouteMarkers.tsx`'s `RouteSnapRing`/`RouteDropTarget` — `snap.id` **is** the ui route id already |
| Dropping a *new* transport on a route | `liveAcceptsSetupTransportDrop` / `commitSetupTransportDrop` / `useSetupTransportDropHighlight` — the Setup starting-forces gesture, complete and shipped |
| Dragging an *existing* transport route→route | The whole drag exists in `RouteMarkers.tsx`; it is merely switched **off** in live mode by `routeMarkerDraggable()` |
| Dragging ≤N units to an area | `UNIT_DROP_MATCHERS` — an ordered, disjoint-by-`@type` matcher list consulted by both the drop resolver **and** the hover highlight |
| A staging area that opens itself with a piece in it | `hud/event/EventCardStaging.tsx` (generalise from units to transports) — `StagingTile` needs zero changes |
| A centred row of clickable cards with player names | `hud/event/EventCardTray.tsx` + `hud/common/Card.tsx`'s `forceEnlarged` |
| A composed selection submitted as one field substitution | `withResolution(cmd, card, toResolution(model, sel))` — the `withRetreatUnits` / `withResolutionPayment` precedent, **three deep already** |
| A flat two-faced token snapped to an area | `BaseMarker.tsx` + `useBaseMarkerModel.ts` + `baseMarkerGeometry.ts` — copy the *shape* of all three |
| A per-area board fact the wire already carries | `projectView.ts:658`'s `planetsById.get(...).depletion` read — already in the file, currently used only for the local player's own resource cards |

**Genuinely new:** one pure target-projection module, two plan shapes, one composition store, two
map click handlers, two highlight hooks, three components, three projection fields, one model hook,
one asset-pipeline entry. That is the whole diff.

**Budget it as** ~30% the targeting layer and its taxonomy tests, ~25% the three new surfaces,
~25% the two drag reuses (transports, ≤N units), ~20% the composers and their Confirm flow.

---

## What this plan deliberately does **not** do

- **It does not touch bucket A.** 18 designs, 31 copies, 44% of the deck: unchanged, on purpose.
- **It does not re-derive any legality.** Every target exists because a command in `legal` names it;
  no capacity, ownership, adjacency or limit test appears anywhere in this plan's code.
- **It does not close the upstream nested-resolution gap.** The End Draws Near / Informant recursing
  into a card that itself needs a resolution is a `sc-console/core` model gap
  (`ResolutionSelection.endDrawsNear` carries only `executeCard`). It stays open and stays recorded
  — [`06-open-questions.md`](./06-open-questions.md) Q5, inherited unchanged from iteration 11 where
  it was also never raised.
- **It does not add a second surface for anything.** The iteration-11 lesson that cost a defect —
  M3 and M7 each correct alone, wrong together, because both rendered for the same `legal` fact — is
  encoded here as an explicit rule in [`04-milestones.md`](./04-milestones.md) §4 and as a test.
