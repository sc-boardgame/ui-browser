# 11 — `ChooseOpponentsEventCardChoice` (pick, M3 — with one unverified edge)

```java
// EventCardResolution.java:104
record ChooseOpponentsEventCardChoice(EventCardId card) implements EventCardResolution
```

**Pick** (`needsResolutionEditor` `:563-564` → `false`). One scalar component ⇒ each candidate is a
complete answer.

## Designs

| Design | × | Effect | What happens to the chosen card |
|---|---|---|---|
| Saboteur (II `:174`) | 2 | `DiscardsOpponentsEventCard()` | discarded from play |
| Informant (III `:202`) | 2 | `StealsAndExecutesOpponentsEventCard()` | **taken AND executed**, then placed in *your* play area |

## Naming the target is not a leak

The targets are cards at `EventCardLocation.InPlayArea(opponent)` (`:47`), which
`PlayerView.withoutHiddenEventCards` (`:117-144`) **never hides** — its redaction predicate
(`:121-124`) covers only `DrawnUnread`, non-owner `Revealed`, and non-owner
`DrawnForImmediateExecution`. So rendering an opponent's in-play card by printed name in a button
label is honest, and the art is already available (`eventCardArtManifest.ts`, all 38 designs).

**The tray must not conflate this with the local player's own hand.** `eventCardsInHand`
([`01-architecture.md`](../01-architecture.md) §3) is `Revealed(me)` only; these targets come from
the *candidates* of the offered commands, never from a projection of opponents' cards.

## UI (M3) — Saboteur

One button per legal `PlayEventCard`, labelled with the target's printed name, submitted **verbatim**.
Nothing composed. This is R4b at its simplest, and it is done.

## UI (M3) — Informant, and the edge that was NOT verified

Informant *steals and **executes*** the chosen card. If the stolen card's own design needs a
resolution, the submitted `PlayEventCard.resolutions` map would need a **second entry** — one for
Informant, one for the stolen card. That is the same one-command recursion that
[12 — The End Draws Near](./12-endDrawsNear.md) documents.

> **Whether `LegalCommandGenerator` enumerates that cross product was not verified for this plan.**
> Do not assume either way. See [`06-open-questions.md`](../06-open-questions.md) **Q3**.

**The conservative split M3 ships**, mirroring what `endDrawsNearModel` already does for The End
Draws Near (`resolutionEditor.ts:963-972`):

- targets whose own design needs **no** resolution (`needsResolution(def) === false`) → ordinary
  buttons, submitted verbatim;
- targets whose own design **does** need one → **not offered as a button**, and the options row
  renders a line saying so:
  > *Some cards in your opponents' play areas need choices of their own and can't be taken from the
  > board yet.* **[ open in console ▸ ]**

**It never silently shortens the list.** A filtered-out target must be visible as "filtered out",
because a player looking at an opponent's play area can see the card and will otherwise conclude the
UI is broken.

Note the deliberate asymmetry with `endDrawsNearModel`: that helper gates on the **broad**
`needsResolution` (`:971`), which over-filters — a *pick*-shaped nested card (Refinery Bombardement,
Rich Vein, Stellar Maelstrom, Saboteur itself) is excluded even though its answer is one button.
**M3 inherits the conservative gate**, because loosening it to `needsResolutionEditor` would require
composing a nested resolution, and `ResolutionSelection` has nowhere to put one
([12](./12-endDrawsNear.md) §"the model gap"). Loosening it is an **upstream** change, recorded as
such.

## Tests

- `eventCardPlay.test.ts` — Saboteur → `{kind:'pick'}`, one option per candidate, each `command`
  `toBe` an element of the input `legal`.
- Informant, seeded with two opponent in-play cards — one needing a resolution, one not — produces
  **one** button and a non-empty `partialReason`. The assertion that the filtered target is
  *reported*, not merely absent, is the one that pins the honest-degradation rule.
- A negative: no opponent `Revealed` or `DrawnUnread` id ever reaches a label, at any point.

---

[← `PurchaseTechnologyChoice`](./10-purchaseTechnology.md) · [index](./README.md) ·
[next: The End Draws Near →](./12-endDrawsNear.md)
