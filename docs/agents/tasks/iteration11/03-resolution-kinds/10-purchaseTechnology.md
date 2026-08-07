# 10 — `PurchaseTechnologyChoice` (already built; M5 adds the opening, M8 the missing flag)

```java
// EventCardResolution.java:96-97
record PurchaseTechnologyChoice(String techName, Map<ResourceCardId, Integer> payment,
                                boolean addOneToHand) implements EventCardResolution
```

**Form** (`needsResolutionEditor` `:552` → `true`). **This is the one resolution kind already
shipped** — `13-build-modal.md` §13.19 (`:1436-1541`), Iteration 6 Stream I-b.

## Designs

| Design | × | Effect |
|---|---|---|
| Technological Advance (I `:123`) | 2 | `GrantsTechnology(false)` — *"at a discount of 1 resource"* |
| Technological Breakthrough (III `:214`) | 2 | `GrantsTechnology(true)` — *"for free"* |

## What already works today

A player who opens the Build overlay themselves during `PLAY_EVENT_CARDS` gets a Technology page
listing what `legal` offers, drags a card into the Staging area, pays with staged workers, and drags
it out to submit a real `PlayEventCard` carrying the payment at `resolutions[].value.payment`. The
whole flow is real and shipped.

## What iteration 11 changes: the **opening**, not the flow

`10-known-limitations.md:613-620` records the gap:

> *"The overlay does not auto-open for this page. Every other page opens itself on an `OverlayPage`
> transition (§13.14), but this page is selected from `legal` rather than from the wire view — the
> Regrouping `PLAY_EVENT_CARDS` step is open for every player every round and carries no roster
> saying who holds a technology-granting card, so the view alone cannot derive it. Widening
> `overlayPageForFrame` to read `legal` is a change to a shared, contended derivation (docs 10 §2 /
> 11 §4 / 12 §1.2 all key off it) that this milestone chose not to make on its own. **Consequence:**
> the player must open the Build overlay themselves."*

**M5 closes it, and iteration 11 still does not widen `overlayPageForFrame`.** R4c gives a strictly
better trigger than the one that was deferred:

> The player **selects the card in the tray**. `eventCardPlay.ts` classifies it as
> `{kind:'handoff', target:'overlayTechnology'}`, and the options row's single button —
> *"Buy a technology…"* — opens the overlay at that page.

This is not auto-open-from-a-frame; it is open-because-the-player-just-asked. **It cannot fire for a
player who was not asking**, which is the property the deferred version could not guarantee. The
contended derivation is untouched.

**M5 is therefore small**: a `handoff` branch in `eventCardPlay.ts`, one button, and a call into the
existing overlay open path. It is a good early PR precisely because the expensive half already
exists.

## What iteration 11 defers: `addOneToHand`

`10-known-limitations.md:621-625`:

> *"The engine offers each design twice, with and without 'also move one gained copy into the Combat
> hand' (`SPO-BG-110`). A drag out of the Staging area expresses no such intent, so the map gesture
> always names the `addOneToHand: false` branch. **A player who wants the card in hand still uses the
> console's `ResolutionEditor`** — the one thing about this flow that genuinely still routes through
> the panel."*

§13.19's own words: *"a statement about what the **gesture** means, not a legality judgement. The
`true` branch remains legal and remains the console `ResolutionEditor`'s"*
(`13-build-modal.md:1499-1502`).

**The tray finally gives the flag a home** — but not a free one. The flag must be decided **before
the drag** and carried on `PlacementDrag`, in the same place `funding` is
(`src/state/placementStore.ts:164`), because the release path is where the command is selected. That
is a real edit to a shared drag shape for the benefit of two card designs.

**Decision: M8, optional, and the designated cut if the iteration runs long.** If cut, the existing
`10-known-limitations.md` row **stays and is re-dated** — not deleted, and not silently left
implying iteration 11 covered it.

The UI shape is a maintainer question, not an implementation detail:
[`06-open-questions.md`](../06-open-questions.md) **Q4** — two buttons (*"Buy…"* / *"Buy and add one
to hand…"*), or one button plus a sticky toggle in the options row?

## The `techName → cost` trap, restated so M6 does not re-learn it

**A technology's NAME does not determine its price** (`13-build-modal.md:1263-1268`). The shipped
catalog carries two distinct `Cloaking Field` designs at different costs, and the engine prices from
the lowest-`CardId` matching copy in the player's **own deck** — a field that is redacted. So a
`techName → cost` catalog lookup is **wrong, not merely indirect**. The cost comes from **the offered
command's own payment, summed** (`src/live/technologyCost.ts`). Nothing in M5/M8 may reintroduce a
name lookup.

## Tests

- **No regression**: every §13.19 test passes unmodified through M5. M5 adds an opening, not a flow.
- `eventCardPlay.test.ts` — both designs → `{kind:'handoff', target:'overlayTechnology'}`, and the
  free variant is **not** a distinct branch (its emptiness is the payment's, not the classifier's).
- If M8 lands: a test asserting the `true`/`false` branches select **different** `legal` elements by
  `toBe`, since the engine enumerates each design twice and picking the wrong one is silent.

---

[← `PurchaseBuildingOrModuleChoice`](./09-purchaseBuildingOrModule.md) · [index](./README.md) ·
[next: `ChooseOpponentsEventCardChoice` →](./11-chooseOpponentsEventCard.md)
