# 02 — The card taxonomy: all 38 designs, and which UI path serves each

Source of truth: `rulesEngine/src/main/java/engine/catalog/EventCardFixtures.java`
(`STAGE_I_EVENT_CARDS` `:85-129`, `STAGE_II_EVENT_CARDS` `:132-186`, `STAGE_III_EVENT_CARDS`
`:189-223`), read directly for this document. The classifier is
`ui-console/src/core/commands/resolutionEditor.ts`'s `needsResolution` (`:507-509`, over
`RESOLUTION_BEARING_EFFECTS` `:490-504`) and **`needsResolutionEditor` (`:542-573`)**.

> **A counting correction.** The research digest and one verification pass both reported *"38 designs"*
> and a rollup of *"17 resolution-bearing → 10 form + 7 pick."* Both the 17 and the 10/7 are wrong;
> the tables below were recounted line-by-line against the fixture file and **the copy counts close to
> exactly 70**, which is the arithmetic check. The right numbers are **20 resolution-bearing → 14 form
> + 6 pick**, and **18 with no resolution at all**. Also: *38 designs* is right but *38 distinct
> printed names* is not — **"Retreat" is printed twice**, once at Stage I (`:114`) and once at
> Stage II (`:168`), identical text, two different physical designs. 38 specs / **37 distinct names**.
> `eventCardArtManifest.ts` already knows this: it keys on `(printedName, stage)` throughout and its
> header at `:76` says *"38 … entries — 37 distinct printed names"* (`:34-37` explains the collision).

---

## 1. The engine's six card locations, and which one this iteration reads

`rulesEngine/.../engine/state/EventCardLocation.java` — a sealed interface (`:10`) with six variants:

| Line | Variant | Who may see the card's identity | In scope |
|---|---|---|---|
| `:17` | `DrawnUnread(player)` | **nobody**, including its owner | never named |
| `:30` | `Revealed(player)` | the owner only | **yes** — this *is* "my hand" |
| `:43` | `DrawnForImmediateExecution(player)` | the owner only | **yes** — Accelerated Progress's drawn card |
| `:47` | `InPlayArea(player)` | everyone (public) | read-only; already rendered by `EventCardsInPlay.tsx` |
| `:51` | `InCommonPlayArea()` | everyone (ownerless — The End Draws Near only) | as above |
| `:55` | `Discarded()` | everyone | not rendered |

`DrawnForImmediateExecution`'s own Javadoc (`:33-42`) states the constraint the UI must reproduce:
it is *"never optional (no `Command.DeclineEventCards` target) and never independently playable as an
ordinary `Command.PlayEventCard` candidate — the only legal continuation is
`Command.ResolveDrawnEventCard` naming this exact card."*

**Redaction is server-side and verified** (`PlayerView.withoutHiddenEventCards` `:117-144`, logic at
`:121-124`): `DrawnUnread` is hidden from **everyone including its owner**; `Revealed` and
`DrawnForImmediateExecution` are hidden from **non-owners only**; the three public locations are
never hidden. Counts leak instead, via `drawnEventCardCounts` (`:296-320`).

**Two easy-to-miss publications** (`EventRedactor.java`): `Event.EventCardExecuted` (`:83-84`) and
`Event.EventCardsDiscardedUnexecuted` (`:120-121`) are public **unconditionally** — no `viewer`
comparison anywhere in either branch, unlike their gated siblings `EventCardsRevealedToOwner`
(`:81-82`) and `TechnologyCardMovedToHandByEventCard` (`:115-118`). So a previously-hidden `Revealed`
card's name becomes public the moment Step 8 executes or force-discards it. **This is the engine's
decision, not ours**, and nothing in this iteration may re-hide it or act on it.

---

## 2. The legality window

`PlayEventCard` / `DeclineEventCards` / `ResolveDrawnEventCard` are legal in exactly **one** place:
Regrouping Step 8, gated by `EventCardTurnQuery.currentPlayer` (`:40-47`), which is non-empty only
when the player has held `Revealed` cards **or** a pending recursive resolution (`:42`). Turn order
is strictly sequential — **only one player is on the clock at a time**, which is what makes the R6
toggle's lifetime crisply definable.

The per-turn limit is `EventCardTurnQuery.eventCardExecutionLimit` (`:184-190`): `1 + bonus`, where
the only bonus source is `IncreasesEventCardsExecutedPerRegroupingPhase` — i.e. **Versatile Strategy
raises it to 2**. `PlayEventCard.cards` is a `PVector<EventCardId>` (`Command.java:383`) and is
normally exactly one; the multi-card convenience constructor at `:392-394` exists for exactly this
case. **The UI never computes this limit.** A second card being playable is expressed by `legal`
still containing a `PlayEventCard` after the first resolves — nothing else.

**Three rejections enforce recursive precedence** (`Rejection.java`):
`RecursiveEventCardResolutionMustBeResolvedFirst` (`:313` — an ordinary `PlayEventCard`/
`DeclineEventCards` is refused outright while a resolution is pending),
`NoRecursiveEventCardResolutionPending` (`:321`, carries the offending card), `EventDeckExhausted`
(`:330`). All three surface through the ordinary toast path; **the UI must not pre-empt any of them
with a client-side check.**

---

## 3. The three buckets

`needsResolutionEditor` (`:542-573`) is the whole **A+B vs C** classification, and its body is short
enough to state in full here because everything downstream depends on reading it exactly right:

> **CORRECTION (M3, landed).** *"`needsResolutionEditor` is the whole classification"* is one
> predicate short. It answers `false` for bucket **A** as well as bucket **B** — a design with no
> resolution-bearing effect at all falls through its switch to the `return false` at `:572`. So it
> separates C from A+B, and **`needsResolution` (`:507-509`) is what then separates A from B**.
> `src/live/eventCardPlay.ts` calls both, in that order, and its own header records why neither is
> redundant. Getting this wrong in the other direction is a live hazard too:
> `needsResolution(undefined)` is **`false`**, so an unguarded "no resolution ⇒ confirm" path turns
> an unknown design into a one-click submit — the exact inversion of `needsResolutionEditor`'s
> fail-safe `:543`. The landed classifier checks `def === undefined` **before** either predicate,
> and a named test pins it.

- **7 effect kinds are unconditionally "form"** (`:546-553`): `GainUnits`, `GainUnitsOrTransports`,
  `RelocatesOrGrantsTransports`, `SwapsZAxisRouteEndpoints`, `RelocatesUpToNUnitsToAnyPlanet`,
  `GrantsBuildingOrModule`, `GrantsTechnology`.
- **5 are unconditionally "pick"** (`:561-566`): `GrantsWorkersAndOptionallyUndepletesArea`,
  `DestroysTransportsOnChosenRoute`, `DiscardsOpponentsEventCard`,
  `StealsAndExecutesOpponentsEventCard`, `OffersConquestPointOrExecutesAnotherEventCard`.
- **`DepleteAreas` is the only conditional one** (`:554-560`):
  `return num(effect,'maxAreas',1) > 1 || bool(effect,'optional')`.
- **A `undefined` def returns `true`** (`:543`) — fail-safe toward the editor, never toward a
  fabricated menu. The UI must inherit that polarity: unknown ⇒ `{kind:'unsupported'}`, never
  `{kind:'confirm'}`.

The prose contract behind it is the Javadoc at `:511-541`, which records the **real shipped defect**
this predicate exists to prevent, and is worth quoting because it is also the clearest statement of
the R4a/R4b vs R4c/R4d line:

> *"Getting the two confused is what produced the live defect: **Refinery Bombardement**
> (`DepleteAreas(maxAreas: 1, optional: false)`) needs a resolution, so the bucket held 8 commands,
> so the collapse fired and offered an editor — but its resolution has exactly ONE component to
> choose, and the eight commands the engine already enumerated *are* the eight answers."*
>
> *"**form** — two or more independently chosen components, so the enumerated candidates are a cross
> product and listing them floods the menu… **pick** — one component, so each candidate is already a
> complete answer with a perfectly good `describeResolution` label… These become ordinary leaves —
> one per command the engine offered, submitted verbatim."*

### The rollup

| Bucket | Requirement | Designs | Physical copies | UI path |
|---|---|---|---|---|
| **A — no resolution at all** | **R4a** | **18** | **31** | One button: *"Play &lt;card&gt;"* |
| **B — "pick"** (`needsResolutionEditor === false`) | **R4b** | **6** | **13** | N buttons, one per legal command, submitted verbatim |
| **C — "form"** (`needsResolutionEditor === true`) | **R4c / R4d** | **14** | **26** | Hand off to a real UI, or degrade honestly |
| | | **38** | **70** ✓ | |

**A + B is 24 of 38 designs and 44 of 70 physical cards — 63% of the deck — and needs no drag, no
overlay, no staging area, and no new placement machinery.** That is the entire sequencing argument
for [`04-milestones.md`](./04-milestones.md): ship the shell plus every A and B card first.

---

## 4. Bucket A — 18 designs / 31 copies. One confirmation button (R4a)

No `RESOLUTION_BEARING_EFFECTS` member ⇒ `needsResolution === false` ⇒ nothing to choose. The legal
set contains exactly one `PlayEventCard` for the card, and the button submits it verbatim.

| Stage | Design | × | Effect / Ability | Keeps in play area |
|---|---|---|---|---|
| I `:86` | Advanced Reconnaissance | 2 | `Ability.ForcesOpponentCardsFirstFaceUp` | ✓ |
| I `:89` | Aggressive Strategy | 2 | `IncreasesCombatCardHandLimit(1)` + `GrantsBonusCombatCardDrawWhenStartingBattle(1)` | ✓ |
| I `:96` | Defensive Strategy | 2 | `GrantsBonusCombatCardDrawWhenBattledAgainst(2)` | ✓ |
| I `:102` | Flawless Defense Plan | 2 | `Ability.GrantsBattleWideBonus(0, 2)` | ✓ |
| I `:108` | Preemptive Action | 1 | `GrantsBonusOrderAtPlanningPhaseOpen()` | ✓ |
| I `:114` | **Retreat** (stage I print) | 2 | `Ability.CancelsBattleBeforeCombatCardsDrawn` | ✓ |
| I `:126` | Versatile Strategy | 2 | `IncreasesEventCardsExecutedPerRegroupingPhase(1)` | ✓ |
| II `:133` | Adaptive Strategy | 1 | `OffersDrawTwoChooseOneFromDeck()` | ✓ |
| II `:144` | Flawless Attack Plan | 2 | `Ability.GrantsBattleWideBonus(2, 0)` | ✓ |
| II `:147` | Industrial Strategy | 1 | `OffersConquestPointForResourceCostAtRegroupingOpen(Cost(1,1), 1)` | ✓ |
| II `:156` | Progressive Strategy | 2 | `OffersEventCardDrawAtRegroupingOpen()` | ✓ |
| II `:168` | **Retreat** (stage II print) | 2 | `Ability.CancelsBattleBeforeCombatCardsDrawn` | ✓ |
| II `:177` | Specialized Strategy | 1 | `OffersCombatCardRecoveryAtRegroupingOpen(2)` | ✓ |
| II `:183` | Unexpected Action | 1 | `GrantsBonusOrderAtPlanningPhaseClose()` | ✓ |
| III `:190` | **Accelerated Progress** | 2 | `DrawsAndExecutesTopEventCard()` | ✗ — see §7 |
| III `:193` | Double Time | 2 | `AllowsWorkersRecalledBeforeOrderExecution()` | ✓ |
| III `:208` | Stalling Tactic | 3 | `GrantsConquestPointAndReshufflesIntoDeck(1)` | ✗ (reshuffles) |
| III `:220` | Unconventional Strategy | 1 | `IgnoresResearchModuleCapForSpecialOrders()` | ✓ |

**Sixteen of the eighteen park in the play area and their real choice fires later, at a different
phase, via a wholly separate command.** Per maintainer ruling R8, **playing them is in scope up to
and including the moment they land in the play area; using them afterwards is not.** See §8 for the
honest status of each later use.

**Accelerated Progress is the one bucket-A card that is not simply "confirm and done"** — see §7.

---

## 5. Bucket B — 6 designs / 13 copies. All the options as buttons (R4b)

Every enumerated candidate is already a complete answer. The options row lists **one button per legal
command**, labelled by the candidate's own resolution, and submits that command **verbatim** — no
`withResolution`, no `toResolution`, no composition of any kind. This is the cheapest correct UI in
the whole plan and it covers a sixth of the deck.

| Stage | Design | × | Effect | Resolution kind | What the buttons are |
|---|---|---|---|---|---|
| I `:111` | Refinery Bombardement | 2 | `DepleteAreas(1, false)` | `DepleteAreasChoice` | one per eligible resource area |
| II `:171` | Rich Vein | 2 | `GrantsWorkersAndOptionallyUndepletesArea(2)` | `UndepleteAreaChoice` | one per undepletable area, **plus a "no area" candidate** (the field is `Optional`) |
| II `:174` | Saboteur | 2 | `DiscardsOpponentsEventCard()` | `ChooseOpponentsEventCardChoice` | one per opponent's **public** `InPlayArea` card |
| II `:180` | Stellar Maelstrom | 2 | `DestroysTransportsOnChosenRoute()` | `ChooseRouteChoice` | one per route |
| III `:202` | Informant | 2 | `StealsAndExecutesOpponentsEventCard()` | `ChooseOpponentsEventCardChoice` | one per opponent's public in-play card — **but see §7.2** |
| III `:217` | The End Draws Near | 3 | `OffersConquestPointOrExecutesAnotherEventCard(1)` | `GainConquestPointChoice` / `ExecuteAnotherEventCardChoice` | "take the conquest point" + one per executable other card — **but see §7.2** |

**Rich Vein is deliberately not a bucket-C card despite granting something.** Its two workers land
automatically in the Worker Pool with no placement choice; the only choice is the *optional*
undeplete. This is exactly the kind of card a "it grants units, so it must need placement" heuristic
would misfile — don't write that heuristic; call `needsResolutionEditor`.

**Naming an opponent's `InPlayArea` card by printed name is not a leak** — that location is public
(`withoutHiddenEventCards` never hides it). Saboteur's and Informant's target lists are honest.

---

## 6. Bucket C — 14 designs / 26 copies. Hand off to a real UI (R4c/R4d)

| Stage | Design | × | Effect | Resolution kind | Handoff target | Milestone |
|---|---|---|---|---|---|---|
| I `:117` | Scouting Party | 2 | `GainUnits` (Marine×2 / Zergling×2 / Zealot×1) | `GainUnitsChoice` | **R4d** granted-unit staging → map drop | M7 |
| II `:136` | Air Support | 2 | `GainUnits` (Wraith / Mutalisk / Scout) | `GainUnitsChoice` | as above | M7 |
| II `:162` | Reinforcements | 2 | `GainUnits` (Marine+Tank / Hydra+Ultra / Zealot+Reaver) | `GainUnitsChoice` | as above | M7 |
| III `:196` | Flagship | 2 | `GainUnits` (BC / Guardian+Scourge / Carrier) | `GainUnitsChoice` | as above | M7 |
| I `:93` | Base Construction | 2 | `GrantsBuildingOrModule(false)` | `PurchaseBuildingOrModuleChoice` | **R4c** overlay → UPGRADES page | M6 |
| II `:142` | Brilliant Engineering | 1 | `GrantsBuildingOrModule(true)` — free | `PurchaseBuildingOrModuleChoice` | as above | M6 |
| I `:123` | Technological Advance | 2 | `GrantsTechnology(false)` | `PurchaseTechnologyChoice` | **R4c** overlay → TECHNOLOGY page — **ALREADY BUILT** (§13.19) | M5 (selection→open only) |
| III `:214` | Technological Breakthrough | 2 | `GrantsTechnology(true)` — free | `PurchaseTechnologyChoice` | as above — **ALREADY BUILT** | M5 |
| II `:150` | Invasion Preparation | 2 | `GainUnitsOrTransports(units, 2)` | **two models**: `GainUnitsChoice` + `GainTransportsChoice` | units half → M7; transports half **deferred** | M7 (partial) |
| I `:99` | Emergency Rerouting | 2 | `RelocatesOrGrantsTransports(2, 1)` | **two models**: `RelocateTransportsChoice` + `GainTransportsChoice` | **deferred** | — |
| I `:105` | Navigation Error | 2 | `SwapsZAxisRouteEndpoints()` | `SwapZAxisRouteEndpointsChoice` | **deferred** | — |
| III `:211` | Surprise Assault | 2 | `RelocatesUpToNUnitsToAnyPlanet(2)` | `RelocateUnitsChoice` | **deferred** | — |
| II `:159` | Refinery Sabotage | 2 | `DepleteAreas(2, true)` | `DepleteAreasChoice` (multi) | **deferred** — see §6.1 | M8 (optional) |
| III `:205` | Materials Shortage | 1 | `DepleteAreas(3, true)` | `DepleteAreasChoice` (multi) | as above | M8 (optional) |

**Of the 14 form designs, 2 (4 copies) are already shipped** (§13.19's card-funded technology
purchase). Iteration 11 adds a further 5 designs (11 copies) across M5–M7, leaving **5 designs / 9
copies** on the honest-degradation path — 13% of the physical deck, each of which says so plainly and
keeps the console reachable.

### 6.1 The subtlety: the engine's candidate list is **not always exhaustive**

`LegalCommandGenerator.depleteAreasChoices` (`:2158-2177`, Javadoc `:2152-2157`) builds a
**deliberately non-exhaustive sample** of the multi-area answer space. Read from source, its three
rules are:

1. the **empty** selection — only `if (effect.optional())` (`:2166-2168`). So Refinery Bombardement
   (`optional: false`) gets no empty candidate at all;
2. **every single eligible area** — unconditional (`:2169-2171`), where eligible means the planet is
   placed and the depletion is not already `FULLY_DEPLETED`;
3. **one** `maxAreas`-sized combination — `if (maxAreas > 1 && eligible.size() >= maxAreas)`, and it
   is always `eligible.subList(0, maxAreas)`: the **first** N in planet-name/area-index order. One
   arbitrary combination, not `C(n, maxAreas)`.

Concretely: for **Refinery Sabotage** (`2, true`) with 12 eligible areas the server offers
**1 + 12 + 1 = 14 candidates out of the 79 possible ≤2-subsets.** `needsResolutionEditor`'s own
comment (`:557-559`) says exactly this: *"the engine's own candidate list is deliberately a
non-exhaustive sample of that set's space… so the editor is the only way to reach the rest."*

**The consequence for this plan, stated as a rule:**

> **"Here are the server's candidates" is an honest presentation of the complete option set for
> bucket-B cards ONLY.** For a multi-area `DepleteAreas`, presenting the 14 offered candidates as
> "your options" would be a **lie by omission** — the player genuinely can pick a pair the server
> never enumerated.

Two responses, and this plan takes the first now and the second only as an optional trailing
milestone:

- **Now (M3):** Refinery Sabotage and Materials Shortage classify as `{kind:'unsupported'}` and say
  so in words that name the real reason — *"this card lets you choose a combination the server
  doesn't pre-list; use the console for now."* Honest, cheap, and correct.
- **Optionally (M8):** a board-click composer. The player clicks resource areas to build a set; the
  submit takes **one offered command from `legal`** and substitutes **only** its `areas` field via
  core's `withResolution(cmd, card, toResolution(model, selection))` — the identical
  select-then-substitute-one-field move that `withRetreatUnits` makes in `RetreatPicker`
  (`retreatPickerStore.ts:68-75`) and `withResolutionPayment` makes in §13.19
  (`13-build-modal.md:1487-1491`). Every other field is carried through verbatim, and the server
  adjudicates the result. **This is not command construction** and the precedent chain is three deep.
  See [`03-resolution-kinds/03-depleteAreas.md`](./03-resolution-kinds/03-depleteAreas.md).

**`gainUnitsChoices` is the opposite case and must not be tarred with the same brush.**
`LegalCommandGenerator.java:2313-2330` crosses **every** printed option with **every**
friendly-or-empty area of **every placed planet** (`:2319-2324`), re-running each through
`Decider.decide` before offering it. It is genuinely exhaustive, which is precisely why
`GainUnitsChoice` reduces to *one drag, one drop, one submit* (see
[`01-architecture.md`](./01-architecture.md) §6).

---

## 7. The two recursions — and why they are not the same problem

Three designs execute another event card. **The engine treats two of them completely differently
from the third, and that difference decides what this iteration can and cannot build.**

### 7.1 Accelerated Progress — the recursion the engine already split into two commands. **In scope.**

`DrawsAndExecutesTopEventCard()` draws the **event deck's top card**, whose identity nobody —
`legalCommands` included — can know before the draw. So the engine stops: it emits
`Event.EventCardDrawnForImmediateExecution`, parks the card at
`EventCardLocation.DrawnForImmediateExecution(player)` (`:43`), and offers exactly one continuation,
`Command.ResolveDrawnEventCard(player, card, resolutions)` (`Command.java:430-437`), generated only
while `EventCardTurnQuery.pendingRecursiveResolution` (`:57-63`) names a card
(`LegalCommandGenerator.legalResolveDrawnEventCard` `:2370-2384`).

**This is a gift.** The drawn card is a *new selection in the same tray*, classified by the *same*
`eventCardPlay.ts` against `@type === 'ResolveDrawnEventCard'`, and served by whichever of buckets
A/B/C its own design falls into. Iteration 11 gets the whole recursion for the price of one extra
projection field and one extra matcher (M1 + M4).

Two details that must not be missed:

- **`candidateResolutionsFor`'s `type` argument is load-bearing.** Its signature is
  `(commands, cards, card, type: string = 'PlayEventCard')` (`resolutionEditor.ts:410-419`).
  Post-`cf028d6` the same card can be offered under **both** `@type`s at once, and those are two
  different offers that must not merge. **Always pass it explicitly.**
- **`groupBy` differs between the two commands**: `PlayEventCard` is `groupBy: ['cards']`
  (`catalogOfCommands.ts:438`), `ResolveDrawnEventCard` is `groupBy: ['card']` — **singular**
  (`:464`). Use `resolvedCardsOf(command)` (`resolutionEditor.ts:394-398`), which unifies both, and
  never hand-roll `cmd.cards ?? [cmd.card]`.

### 7.2 The End Draws Near and Informant — the recursion resolved in ONE command. **Deferred, loudly.**

Here the engine expects `PlayEventCard.resolutions` to carry an entry for the **nested** card too, in
the same submitted command. There is no second round trip.

**The console cannot do this either, and this plan must not inherit the gap silently.** Verified in
source: `resolutionModelsFor` (`:852-853`) delegates The End Draws Near to `endDrawsNearModel`
(`:944-980`), which **does not recurse** and says so in its own comment (`:968-970`):

> *"'Needs a resolution of its own' is read off the catalog, not guessed. Deliberately NOT
> `resolutionModelsFor` recursing: two revealed The-End-Draws-Near cards would each ask about the
> other forever, and §7.4 rules the recursive editor out of this iteration anyway."*

It splits candidate targets into `executable` and `needingResolution` (`:963-972`) and offers only
the former. **Two further facts make the gap wider than it first looks:**

1. **It gates on the broad `needsResolution`, not `needsResolutionEditor`** (`:971`). So a nested
   card whose own resolution is a flat *pick* — Refinery Bombardement, Saboteur, Rich Vein, Stellar
   Maelstrom — lands in `needingResolution` and is **not offered**, even though its answer is a
   single button.
2. **The selection type has nowhere to put a nested resolution.** `ResolutionSelection.endDrawsNear`
   (`:232`) carries only `executeCard: EventCardId | null`, and `toResolution` (`:296-300`) emits
   only the two no-nesting shapes. So this is not a UI gap that a better front end closes — it is a
   **`sc-console/core` model gap**.

**Decision: iteration 11 defers nested resolutions, explicitly and in the UI's own words.** The
options row offers exactly what `endDrawsNearModel` offers — "take the conquest point" plus each
*executable* target — and, when at least one target was filtered out, renders a plain line saying so
and keeps the console row reachable. It **never** silently shortens the list.

> **CORRECTION (M3, landed) — the shipped shape is simpler and strictly more honest than this.**
> `src/live/eventCardPlay.ts` does **not** call `endDrawsNearModel` at all, and therefore does not
> inherit its `needsResolution` filter (fact 1 above). A bucket-B card's buttons are **exactly the
> `EventCardResolution`s the offered commands in `legal` carry, one button per candidate, submitted
> verbatim** — so The End Draws Near and Informant show precisely what the engine enumerated,
> neither more nor less. There is nothing to filter and so nothing to announce as filtered: if
> `LegalCommandGenerator` never enumerated a nested-resolution target, that target is simply not in
> `legal` and no button claims it exists. **The gap is real but it lives entirely upstream**, which
> is what §7.2's own closing paragraph already says; the recorded row in
> `docs/design/ui-design/10-known-limitations.md` states it in those terms. The "renders a plain
> line saying so" behaviour this paragraph specified would have required this repo to re-derive
> which targets the engine *should* have offered — a client-side rulebook, and the one thing the
> hookup guide forbids outright.

**Recorded as an upstream ask**, in the same commit that ships M3 (per the repo's standing rule that
a deferral gets its `10-known-limitations.md` row in the deciding commit, iteration6 doc 05 §2): the
honest fix is `ResolutionSelection.endDrawsNear` gaining a nested-resolution field in
`sc-console/core`, plus `endDrawsNearModel` gating on `needsResolutionEditor` rather than
`needsResolution` so at least the pick-shaped nested cards become composable. Neither is a
`ui-browser` change. See [`06-open-questions.md`](./06-open-questions.md) Q5.

**Informant is the same shape at one remove and is NOT verified.** `StealsAndExecutesOpponentsEventCard`
classifies as a pick (`:564`), so its target choice is a plain button list. But the stolen card is
then *executed*, and if it needs a resolution of its own, the submitted `PlayEventCard.resolutions`
map would need a second entry. **Whether `LegalCommandGenerator` enumerates that cross product was
not verified for this plan.** Treat Informant as bucket B for targets whose own design needs no
resolution, and as `{kind:'unsupported'}` otherwise — the same conservative split The End Draws Near
gets — and confirm the engine's behaviour before widening. [`06-open-questions.md`](./06-open-questions.md) Q3.

---

## 8. Out of scope (maintainer ruling R8) — and the honest status of each

R8: *"There already is a mechanic for event cards that are placed in the playarea — so I guess this
is fulfilled already."* Iteration 11 therefore covers **only the act of playing a card at Regrouping
Step 8**. It does **not** cover the later use of a card sitting in the play area.

**That ruling is right for six of the eleven deferred commands and generous for the other five.**
Stating this is the whole point of the section: the boundary should read as a deliberate deferral,
not as an implied claim of coverage.

| Deferred command | Reachable from the board today? | Where |
|---|---|---|
| `DeclinePreemptiveAction` | ✅ yes | `commandsArea.ts:121` (`'prompted'`) |
| `DeclineUnexpectedAction` | ✅ yes | `commandsArea.ts:122` (`'prompted'`) |
| `UseDoubleTime` | ✅ yes | `commandsArea.ts:129` (`'common'` — behind the Commands toggle) |
| `UseProgressiveStrategy` | ✅ yes | `commandsArea.ts:108` (`'prompted'`) |
| `UseSpecializedStrategy` | ✅ yes | `commandsArea.ts:119` + `CommandsArea.tsx:90-145`'s `StrategyCardSetRow` |
| `UseIndustrialStrategy` / `DeclineStrategyChoice` | ✅ yes | the Build overlay's Strategy page (`13-build-modal.md` §13.16) |
| `UseEventCardStartOfBattleAbility` | ❌ **console only** | `commandsArea.ts:251` |
| `UseRetreatEventCard` | ❌ **console only** | `commandsArea.ts:252`; recorded at `10-known-limitations.md:32` |
| `UseAdaptiveStrategy` | ❌ **console only** | `commandsArea.ts:253` |
| `ChooseAdaptiveStrategyCard` | ❌ **console only** | `commandsArea.ts:254` |
| `UsePreemptiveAction` | ❌ **not in any submission path** | `commandsArea.ts:146` — classification comment only |
| `UseUnexpectedAction` | ❌ **not in any submission path** | `commandsArea.ts:147` — classification comment only |

**The two rows worth reading twice**: a player can **DECLINE** a preemptive or unexpected action from
the board (`:121`, `:122`) but **cannot USE one** (`:146`, `:147`). That asymmetry predates this
iteration, is unchanged by it, and is a real gap in "the console should not be required anymore in a
finished game." **It is named here so that R8's boundary is not mistaken for coverage.**

**Also explicitly out of scope, and untouched:**

- **`src/hud/bottom/EventCardsInPlay.tsx`** — 20 lines, header `:1-4`: *"Read-only — display +
  hover-enlarge via `<Card>`."* Sized at `CARD_W_INPLAY = 72` (`src/hud/common/cardSizes.ts:18`).
  **Do not touch it.** It is the closest *sizing* precedent for the tray (§9) and nothing more.
- **`TakeEventCardOption`** (`commandsArea.ts:162`) — already a map gesture (an order-stack click
  follow-up). Do not duplicate it.
- **`src/engine/eventCardGrid.ts`** — dead code (`10-known-limitations.md:17`). Do not resurrect it.
- **The one-resource discount on card-funded purchases** (`10-known-limitations.md:626-637`) — the
  honest fix is upstream.

---

## 9. Layout precedents for the tray (R1/R2)

No verbatim component exists. Two shipped surfaces bracket the design:

- **Interaction shape** — `src/hud/setup/FactionPicker.tsx`: a full-width centred row of ~6
  equally-weighted cards, click → confirm → submit. This is the closest match to R1–R3.
- **Sizing** — `EventCardsInPlay.tsx`'s flex row at `CARD_W_INPLAY = 72`
  (`src/hud/common/cardSizes.ts:18`). R2 asks for *"not too large, so that theoretically multiple fit
  next to each other"* — a constraint driven by "several must fit", not by a pixel value. **Add a
  named constant beside `CARD_W_INPLAY` rather than inventing an inline number**; the row's own
  width budget, not the constant, is what enforces R2.

**`<Card>` supports the selection model with no fork.** `src/hud/common/Card.tsx:90` —
`const isEnlarged = forceEnlarged || enlargedCardId === id` — is independent of the shared hover slot,
which is exactly how `CardHand.tsx` already does click-to-select-and-persist: `selectedCardId` read
from `uiStore` at `:74-75`, toggle-select at `:95-99` (clicking the same card again deselects), a
document-level `pointerdown` click-away listener at `:102-115` (registered `:113`),
`isSelected` at `:133`, `forceEnlarged={isSelected}` at `:150`.

**One caveat that must be designed around, not assumed away:** `forceEnlarged` / `selectedCardId` is
a pure **display** concept today and carries **nothing** toward the command layer. Composing
"selected card → its legal options" is new code, and it is `eventCardPlay.ts`
([`01-architecture.md`](./01-architecture.md) §5). Also: the tray must **not** reuse
`uiStore.selectedCardId` — that field is the combat hand's, and sharing it would let a hand selection
and a tray selection silently overwrite each other. The tray owns its own `selectedCardId` in
`eventCardPlayStore`.

---

[README](./README.md) · [01 — architecture](./01-architecture.md) ·
[03 — resolution kinds](./03-resolution-kinds/README.md) · [04 — milestones](./04-milestones.md) ·
[05 — testing](./05-testing.md) · [06 — open questions](./06-open-questions.md)
