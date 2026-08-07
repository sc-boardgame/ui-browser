# 12 — `GainConquestPointChoice` + `ExecuteAnotherEventCardChoice` (pick, M3 — partial, and loudly so)

```java
// EventCardResolution.java:111
record GainConquestPointChoice() implements EventCardResolution
// EventCardResolution.java:119
record ExecuteAnotherEventCardChoice(EventCardId card) implements EventCardResolution
```

Two wire variants, **one** UI model — `resolutionModelsFor` `:852-853` maps the single effect
`OffersConquestPointOrExecutesAnotherEventCard` to the `endDrawsNear` model. Both are **picks**
(`needsResolutionEditor` `:565` → `false`).

## Design

| Design | × | Effect | Kind |
|---|---|---|---|
| The End Draws Near (III `:217`) | **3** | `OffersConquestPointOrExecutesAnotherEventCard(1)` | `EventCardKind.END_DRAWS_NEAR` |

*"You must immediately execute this card and place it into the common play area. You may either gain
1 conquest point OR execute another Event card. If two or more The End Draws Near cards are in the
common play area at the end of the Play Event Cards step, the game ends."*

Three copies — the joint-most of any design in the deck (tied with Stalling Tactic), and the card
that **ends the game**. It is worth getting right.

Note *"You **must** immediately execute this card"*: the engine may not offer `DeclineEventCards`
while one is held. **The UI must not encode that** — as always, `legal`'s contents are the answer. If
Decline is absent from `legal`, the Commands bar simply has no Decline row
(`commandsAreaEntries` only ever narrows `legal`, `commandsArea.ts:351-354`).

## What `sc-console/core` actually does — read, not assumed

`endDrawsNearModel` (`resolutionEditor.ts:944-980`):

- always offers the conquest-point branch (`executeCard: null`);
- collects `ExecuteAnotherEventCardChoice` targets from the offered candidates (`:951-953`) **plus**
  every `Revealed` card owned by the viewer (`:956-961` — a deliberate, documented deviation);
- excludes `self` (`:966`);
- splits the rest into `executable` and `needingResolution` (`:963-972`) and offers only the former.

## The gap: it does not recurse — and this plan must not inherit it silently

`:968-970`, verbatim:

> *"'Needs a resolution of its own' is read off the catalog, not guessed. **Deliberately NOT
> `resolutionModelsFor` recursing**: two revealed The-End-Draws-Near cards would each ask about the
> other forever, and §7.4 rules the recursive editor out of this iteration anyway."*

**Two further facts make the gap wider than that comment alone suggests**, and both were verified:

1. **It gates on the broad `needsResolution` (`:971`), not `needsResolutionEditor`.** So a nested
   card whose own resolution is a flat *pick* — Refinery Bombardement, Rich Vein, Saboteur, Stellar
   Maelstrom — lands in `needingResolution` and is **not offered**, even though its answer is a
   single button. The over-filtering is real.
2. **The selection type has nowhere to put a nested resolution.**
   `ResolutionSelection.endDrawsNear` (`:232`) carries only `executeCard: EventCardId | null`, and
   `toResolution` (`:296-300`) emits only the two no-nesting shapes.

⇒ **This is not a front-end gap that a better UI closes. It is a `sc-console/core` model gap.** The
engine's own wire supports it — `PlayEventCard.resolutions` is
`Map<EventCardId, EventCardResolution>` (`Command.java:383`), keyed by *whichever* card needs one,
including nested ones — but the console's selection model does not.

## Decision: M3 ships the pick, states the gap, and files the upstream ask

**What renders:** a button for *"take the conquest point"*, plus one button per **executable**
target, each submitted **verbatim** from `legal`. That is genuinely useful and covers the common
case.

**What is said, when at least one target was filtered out** — never silence, never a shortened list
presented as complete:

> *One or more of your cards need choices of their own before another card can execute them. That
> isn't available from the board yet.* **[ open in console ▸ ]**

**What is filed**, in the same commit, as a row in `docs/design/ui-design/10-known-limitations.md`
(the repo's standing rule: a deferral gets its row in the deciding commit, iteration6 doc 05 §2), and
as an upstream ask against `ui-console`:

1. `ResolutionSelection.endDrawsNear` gains a nested-resolution field, and `toResolution` learns to
   emit it — the necessary precondition for anything else;
2. `endDrawsNearModel` gates on `needsResolutionEditor` rather than `needsResolution`, so at least
   the pick-shaped nested cards become composable. **Cheap, and independently valuable to the console
   itself** — it removes the same over-filtering from the TUI and the console panel, not just from
   this tray.

Neither is a `ui-browser` change. See [`06-open-questions.md`](../06-open-questions.md) **Q5**.

## The contrast worth keeping in view

**Accelerated Progress is the recursion the engine already split into two commands, and iteration 11
gets it nearly free** — the drawn card parks at `DrawnForImmediateExecution` and the only legal
continuation is `ResolveDrawnEventCard` (`EventCardLocation.java:33-42`), so the drawn card re-enters
the tray as a fresh selection and is served by whichever bucket its own design falls into
([`02-card-taxonomy.md`](../02-card-taxonomy.md) §7.1, milestone M4).

**The End Draws Near and Informant are the recursions the engine resolves in ONE command**, and those
are exactly the ones the console cannot compose either. The difference is the engine's, not the UI's,
and it is the cleanest available explanation for why one recursion ships in M4 and the other does
not.

## Tests

- `eventCardPlay.test.ts` — a fixture with three of the viewer's own `Revealed` cards: one
  needing no resolution, one pick-shaped, one form-shaped. Assert **two** options (conquest point +
  the resolution-free target), a non-empty `partialReason`, and that `self` is never among them.
- The `self`-exclusion is its own named case: a board with two The End Draws Near cards must not
  offer either as the other's target through a path that could loop.
- Every offered `command` is `toBe` an element of the input `legal`.

---

[← `ChooseOpponentsEventCardChoice`](./11-chooseOpponentsEventCard.md) · [index](./README.md)
