# 03 — Stream 3: M11 Event-card effects in the command layer

Depends on Stream 1. The largest and least mechanical stream. File paths relative to
`ui-console/` unless stated.

M11 turned 37 Event-card designs from inert no-ops into real mechanics, across every phase. For the
console that means three separate problems, in increasing difficulty:

1. **Thirteen ordinary new commands** (§2) — Strategy choices, Planning-phase bonus orders, Double
   Time, Adaptive Strategy, battle-modifier cards. Small parameter spaces, existing machinery, no
   new mechanism.
2. **`PlayEventCard`'s shape change** (§3) — one card became a *list*, and it now carries a
   `resolutions` map keyed by card.
3. **The `EventCardResolution` editor** (§4–§7) — thirteen variants of "and where / which / how
   many", enumerated by the engine as a **cross product** that will flood any menu. This is the
   design work.

## 1. Read these first

- `rulesEngine/docs/api-reference.md` §3.8 + **§3.8.1** (the resolution table), §3.2, §3.3, §3.7.
- `rulesEngine/docs/plans/m11-event-card-effects-plan.md` — the rationale, especially Decision 1
  (Strategy effects are read at their call site, not hook-dispatched).
- `rulesEngine/src/main/java/engine/LegalCommandGenerator.java`,
  `legalPlayEventCards` + `candidateEventCardResolutions` + `resolutionCombinations` — **the exact
  shape of what will arrive in `legal-commands`**. Read this before designing the menu; it is the
  constraint everything in §4–§7 is reacting to.
- `ui-console/docs/design/05-command-layer.md` — "Combinatorial collapse", the existing precedent.

## 2. The thirteen straightforward commands

### 2.1 Specs — `src/core/commands/catalogOfCommands.ts`

| `@type` | phase | fields after `player` | editable | groupBy |
|---|---|---|---|---|
| `UseEventCardStartOfBattleAbility` | `combat` | `order`, `card` (`eventCardId`) | — | `['card']` |
| `UseRetreatEventCard` | `combat` | `order`, `card`, `destAreaIndex` (`int`) | — | `['card', 'destAreaIndex']` |
| `UseAdaptiveStrategy` | `combat` | `order`, `skirmishIndex` (`int`), `card` | — | `['skirmishIndex']` |
| `ChooseAdaptiveStrategyCard` | `combat` | `order`, `skirmishIndex`, `chosen` (`cardId`) | — | `['chosen']` |
| `UseIndustrialStrategy` | `regrouping` | `card`, `payment` | `['payment']` | `[]` |
| `UseProgressiveStrategy` | `regrouping` | `card` | — | `[]` |
| `UseSpecializedStrategy` | `regrouping` | `card`, `cards` (`cardIdSet`) | `['cardSet']` | `[]` |
| `DeclineStrategyChoice` | `regrouping` | `card` | — | `[]` |
| `UsePreemptiveAction` | `planning` | `card`, `type` (`enum` OrderType), `special` (`bool`), `planet` | — | `['type', 'special', 'planet']` |
| `DeclinePreemptiveAction` | `planning` | — | — | `[]` |
| `UseUnexpectedAction` | `planning` | `card`, `type`, `special`, `planet` | — | `['type', 'special', 'planet']` |
| `DeclineUnexpectedAction` | `planning` | — | — | `[]` |
| `UseDoubleTime` | `execution` | `order`, `card` | — | `[]` |

(Thirteen rows. Together with doc 02's four Research specs that is the full +17.
`PlayEventCard` is §3 — it is a *changed* spec, not a new one.)

### 2.2 The one real subtlety: `UseSpecializedStrategy.cards`

It reuses the existing `cardSet` editable aspect, **but not the existing choice builder**.
`setEditors.ts`'s `cardSetChoices(view, preselected, catalog)` reads `player.hand` — correct for
`DiscardCombatCards`, wrong here: Specialized Strategy recovers up to 2 cards *from your discard
pile or your draw pile* into hand.

Add a sibling builder rather than parameterising the existing one into ambiguity:

```ts
export function recoverableCardChoices(view, preselected, catalog): CardChoice[]
// own `discardPile` (public, face-up) ++ own `combatCardDrawPile` (owner-only; present in your
// own view, empty for others — branch on emptiness, never on comparing viewer to owner)
```

That last clause is the standing redaction rule from `06-formatting-and-screens.md`: the wire
already encodes visibility. Label each row with its source (`discard` / `draw pile`) so a user
recovering from the draw pile knows they are seeing their own hidden information.

Then `composeFlow.ts`'s `runEditor` / `ui-browser`'s `CardSetEditor` must pick the right builder
per command `@type`. One `switch`, in the editor, not a new aspect.

### 2.3 Labels

Every one of these commands names an `EventCardId`. `labelEventCard` already resolves
`#12 Stalling Tactic` from the catalog. Make sure the *printed name* leads in the menu label —
`use Preemptive Action: place a BUILD order on Char` reads; `use event card #12` does not.

## 3. `PlayEventCard`'s new shape

```
was:  { player, card: EventCardId }
now:  { player, cards: EventCardId[], resolutions: MapEntry<EventCardId, EventCardResolution>[] }
```

Three consequences:

1. **`cards` is a list because of Versatile Strategy** (M11.2), which raises
   `eventCardExecutionLimit` from 1 to 2, and because a mandatory "The End Draws Near" set must
   resolve together as exactly `cards`. In the common case it is one element.
2. **`resolutions` is keyed by card**, and is empty/unread for every card whose effect needs no
   extra choice — which is most of them (the 8 Strategy designs, the 4 battle-modifier designs, the
   3 M11.6 marker designs all take none).
3. Convenience constructors exist engine-side; on the wire there is only the three-field form.
   `toWireJson` must always emit `cards` and `resolutions`, `resolutions` as `[]` when empty.

**Spec:**

| `@type` | phase | fields | editable | groupBy |
|---|---|---|---|---|
| `PlayEventCard` | `regrouping` | `cards` (`eventCardIdList`, new kind), `resolutions` (`resolutionMap`, new kind) | `['eventCardResolution']` (new aspect) | `['cards']` |

Two new `FieldSpec.kind`s and one new `EditableAspect`. Both are additive to the existing unions;
`serialize.ts` needs no per-kind logic (it emits values verbatim), but `composer.ts`'s `subFieldsOf`
should describe `resolutionMap` so `compose PlayEventCard` remains usable.

## 4. The problem: `legal-commands` is a cross product

`LegalCommandGenerator.legalPlayEventCards` tries, for each held revealed card, **every candidate
resolution** — and then every 2-card pair against the cross product of both cards' candidates.
`candidateEventCardResolutions` enumerates, per design:

| Design family | Candidate space |
|---|---|
| Unit gifts (`GainUnits`) | every printed OR-branch × **every friendly-or-empty area in the galaxy** |
| Invasion Preparation (`GainUnitsOrTransports`) | the above, **plus** every `transportRouteCount`-sized subset of routes |
| Surprise Assault (`RelocatesUpToNUnitsToAnyPlanet`) | every subset ≤ `maxUnits` of **one source area's units**, for every source area × every friendly-or-empty destination area |
| Deplete areas | every `≤ maxAreas` subset of eligible areas |
| Emergency Rerouting | every reassignment of ≤ `maxTransportsToRelocate` own transports |
| Navigation Error | every ordered pair of z-axis route ends |
| Purchases (M11.5) | every legal building/module/tech × one canonical payment |

On a mid-game 12-planet board this is **hundreds to thousands of `PlayEventCard` entries with the
same `@type`**, differing only in a nested `@kind`-tagged object. Rendering that as menu leaves is
unusable; rendering it *at all* may be a payload problem (doc 00 §4 asks for the measurement).

## 5. The answer: extend the existing combinatorial collapse

`buildMenuTree` already solves this shape for `PlaceStartingForces` (440 live-measured
arrangements), `Retreat`, and `DiscardCombatCards`: when more than one command survives the
drill-down **and** the spec's `editable` includes a list aspect, it emits **one representative
leaf** with `collapsedCount` set, and selecting it opens the editor *as the selection step*.

Apply the same rule with two extensions:

### 5.1 Collapse on the new `eventCardResolution` aspect

Add it to the set of aspects that trigger collapse. Same mechanics, same "backing out of the editor
backs out of the leaf" behaviour.

### 5.2 `groupBy: ['cards']` needs a **list-valued group key**

Today `groupBy` levels group by the *distinct values* of a scalar field. `cards` is an array. Give
`grouping.ts` a keying function per field kind:

```ts
// stable, order-insensitive key for a set-like list field
key = [...cards].sort().join('+')          // "12" | "12+37"
label = cards.map(labelEventCard).join(' + ')   // "#12 Stalling Tactic + #37 Rich Vein"
```

So the user first picks **which card(s) to execute** — the decision they actually think in — and
only then lands in an editor for *where/which*. A single-card, no-resolution card (the common case)
collapses to a plain leaf with no editor at all, because its candidate list is a single command.

Keep the leaf label honest: `execute #12 Stalling Tactic` when there is one candidate;
`execute #21 Reinforcements — 84 legal placements (opens editor)` when collapsed.

### 5.3 `DeclineEventCards` stays a sibling leaf

Unchanged, but make sure it is *visible* next to the collapsed leaves — it is refused when you hold
a mandatory card (`EndDrawsNearCardMustBePlayedFirst`), which is exactly when a user needs to see
why it is missing.

## 6. The resolution editor — `src/core/commands/resolutionEditor.ts` (new, pure)

A new pure core module, sibling of `paymentEditor.ts`/`setEditors.ts`, driven by **two** inputs:

1. **The catalog's typed effect** (`EventCardDef.effects`, Stream 1 §6) — tells you *which* editor
   shape the card needs and its bounds (`maxAreas`, `maxUnits`, `transportRouteCount`,
   `maxTransportsToRelocate`, the printed OR-branch list for a gift).
2. **The offered candidates** — the `EventCardResolution`s carried by the collapsed group's
   commands. These give you the *legal* option sets without any client-side rulebook: the distinct
   `(planet, areaIndex)` pairs a gift may land in, the routes that exist, the areas that are
   depletable, the technologies purchasable and their canonical payments.

```ts
export type ResolutionModel =
  | { kind: 'gainUnits'; options: {index: number; label: string}[]
                       ; destinations: {planet: PlanetId; areaIndex: number; label: string}[] }
  | { kind: 'gainTransports'; count: number; routes: {id: RouteId; label: string}[] }
  | { kind: 'depleteAreas'; max: number; optional: boolean; areas: AreaChoice[] }
  | { kind: 'undepleteArea'; areas: AreaChoice[] /* plus a "none" option */ }
  | { kind: 'relocateTransports'; max: number; transports: …; routes: … }
  | { kind: 'chooseRoute'; routes: … }
  | { kind: 'swapZAxis'; ends: {route: RouteId; majorEnd: boolean; label: string}[] }
  | { kind: 'relocateUnits'; max: number; units: …; destinations: … }
  | { kind: 'purchaseBuildingOrModule'; upgrades: …; free: boolean }
  | { kind: 'purchaseTechnology'; techs: …; free: boolean; addOneToHandAllowed: boolean }
  | { kind: 'chooseOpponentsEventCard'; cards: {id: EventCardId; owner: PlayerId; label: string}[] }
  | { kind: 'endDrawsNear'; otherRevealedCards: … }   // conquest point OR execute another
  | { kind: 'none' }
// 12 model kinds for 13 wire variants: `endDrawsNear` covers both `GainConquestPointChoice`
// and `ExecuteAnotherEventCardChoice` — one card, two branches, one form.

export function resolutionModelFor(card, def, candidates, view, catalog): ResolutionModel
export function toResolution(model, selection): EventCardResolution
```

Rules for this module, non-negotiable:

- **Pure.** No prompting, no React, no I/O — the same contract `paymentEditor.ts` keeps. The two
  frontends (TUI prompts, React components) drive it.
- **No legality decisions.** `resolutionModelFor` *presents* what the candidates and the catalog
  say; it never computes whether an area is friendly, whether a level may be skipped, or whether a
  payment covers a cost. `IllegalEventCardResolution(card)` is the authority.
- **Free deviation is allowed, exactly like `payment`.** The user may compose a resolution that
  was not offered — the engine validates independently, and provoking rejections is a documented
  console feature. Seed from a candidate; do not lock to the candidate set.
- **Two purchase variants reuse the payment editor.** `PurchaseBuildingOrModuleChoice` and
  `PurchaseTechnologyChoice` each carry a `payment` map; hand it to `paymentEditor.ts` unchanged,
  with `buildCostOf` extended (doc 02 §3) and the `free: true` case rendering "free — payment must
  be empty" rather than a zero-cost tally.

## 7. Decisions to make before writing code

### 7.1 Candidate-seeded vs. free composition — **recommendation: seeded, deviation allowed**

Seeding from the offered candidates keeps the common path one keypress deep and needs no catalog
completeness. Allowing deviation keeps the console's "provoke a rejection" property. This mirrors
`payment` exactly and needs no new philosophy. The alternative (pure catalog-driven composition,
ignoring candidates) is more work, more client-side inference, and more ways to be subtly wrong.

### 7.2 What to do if the payload measurement (doc 00 §4) comes back large

Console-side mitigation, in preference order:
1. **Group and discard duplicates early.** `buildMenuTree` is lazy; make the `cards`-level grouping
   pass extract the distinct `cards` keys *without* materialising the per-card candidate lists, and
   fetch candidates only when the leaf is opened.
2. **Cap what the editor lists**, with an explicit "showing 200 of 3,412 offered placements — any
   legal value may be entered directly" line. **Never silently truncate**: a truncated list that
   looks complete is worse than a big list.
3. If neither is enough, escalate to the engine/server as doc 00 §4 describes. Do **not** add a
   client-side filter that guesses which resolutions are "sensible" — that is a rulebook.

### 7.3 Does the TUI need a new prompt primitive?

`prompts.ts` has `select` / `checkbox` / `input`. `relocateTransports` (a map of transport → route)
and `swapZAxis` (two ordered endpoint picks) are the two that don't fit a single call. Recommended:
compose them from repeated `select`s in `editors.ts` rather than growing `prompts.ts` — the same
way `startingForcesRows` drives a per-row `select` today.

### 7.4 `The End Draws Near`'s recursion

`ExecuteAnotherEventCardChoice` names *another* of your currently-revealed cards, and that card may
itself need a resolution — the engine recurses through `EventCardDecider.resolveCard`. **Do the
console's editor recurse too?** Recommendation: **no, not this iteration.** Offer the
`GainConquestPointChoice` branch and the `ExecuteAnotherEventCardChoice` branch limited to cards
that need no resolution of their own; for the rest, point the user at the offered candidate list
(which the engine already enumerated correctly) and let them pick a prepared one. Record it as a
known limitation. A recursive editor is a genuine second feature and should not ride along
un-scoped.

## 8. Redaction — do not leak

Everything in this stream touches Event cards, which are the most redaction-sensitive objects in
the game:

- A `DrawnUnread` card is hidden **from everyone including its owner** until Step 8. Never label
  one by name.
- Another player's `Revealed` cards are stripped from your view entirely (only
  `drawnEventCardCounts` remains).
- `InPlayArea` cards are public — which is why Saboteur/Informant's
  `ChooseOpponentsEventCardChoice` can list them by name across players. That is correct and
  intended; state it in a comment so a later reader doesn't "fix" it.

Branch on **presence/emptiness of the wire field**, never on comparing viewer to owner.

## 9. Definition of done

- [ ] 13 new specs + the reshaped `PlayEventCard` spec; `catalogOfCommands.test.ts` and the drift
      alarm green.
- [ ] `grouping.test.ts` covers: list-valued `cards` grouping key; collapse on
      `eventCardResolution`; a single-candidate card producing a **plain** leaf with no editor.
- [ ] `resolutionEditor.test.ts` — one test per `ResolutionModel` kind, built from a fixture
      candidate list, asserting `toResolution` round-trips to the exact wire shape (including
      `UndepleteAreaChoice`'s `null` and `GainConquestPointChoice`'s no-fields object).
- [ ] `serialize.test.ts` golden for a `PlayEventCard` with two cards and two resolutions.
- [ ] `setEditors.test.ts` covers `recoverableCardChoices` and its own-draw-pile emptiness branch.
- [ ] Live: reach Regrouping Step 8 holding a unit-gift card, execute it from the menu, place the
      units, and see `UnitsGrantedByEventCard` narrate in the feed.
