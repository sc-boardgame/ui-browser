# 04 — Stream 4: narration, rejections, and screens

Depends on Stream 1 only. Independent of Streams 2/3 — formatters and screens read the wire, not
the command layer — so this can run in parallel with either. File paths relative to `ui-console/`
unless stated; §6 covers the `ui-browser` half.

Everything here lands in `ui-console/src/core/format/**` and therefore reaches `ui-browser`'s
`EventFeed`/`ScreenView` for free. That is the whole point of the isomorphic core; resist adding a
browser-side formatter.

## 1. The standing rules (unchanged, and load-bearing here)

From `ui-console/docs/design/06-formatting-and-screens.md`:

- Formatters return **plain strings**; no ANSI, no colour, no I/O. The frontend colours.
- Everything **degrades instead of throwing**: unknown kind → `«Kind» {json}`; missing catalog
  entry → the raw id; malformed known event → caught and rendered.
- **Redaction awareness**: branch on a field's *presence/emptiness*, never on comparing viewer to
  owner. The wire already encodes visibility.
- A shared `who(ctx, player)` renders `you` for the viewer; **all pronouns are they/their**.

## 2. Event formatters — `src/core/format/event.ts`

`EVENT_FORMATTERS` must grow from 83 to **115** (an exhaustiveness test and the drift alarm both
insist). Draft one-liners below — refine the wording, keep the *information*. `«card»` means
`labelEventCard` (`#12 Stalling Tactic`), `«tech»` a bare `techName`, `«N»` a count.

### 2.1 Research (M10.2/M10.4) — 4

| Kind | Rendering |
|---|---|
| `ResearchStarted` | `you began a research order on Braken` |
| `ResearchStepAdvanced` | `research step → TECHNOLOGY` |
| `TechnologyPurchased` | `you purchased «tech» (2 cards → combat deck)` — `destination` decides the tail: `→ combat deck, deck reshuffled` vs `→ play area`. **Card identities are public for every viewer here** (`RCH-BG-060`, "must be announced"), unlike an ordinary draw — say so in a comment, it looks like a leak otherwise. |
| `TechnologyCardMovedToHand` | `you took a purchased technology card into hand (draw pile: 14)` — `hand` is owner-only, so branch on emptiness for the non-owner form. |

### 2.2 Battle modifiers & Adaptive Strategy (M11.1/M11.2) — 4

| Kind | Rendering |
|---|---|
| `BattleWideBonusGranted` | `ATTACKER gained a whole-battle bonus from «card»` |
| `CardPlayConstraintImposed` | `DEFENDER must place combat cards first and face-up («card»)` |
| `AdaptiveStrategyCardsDrawn` | own: `you drew two candidates for skirmish 1: #47 Assault, #52 Siege`; other: `player2 drew two adaptive-strategy candidates for skirmish 1` (`candidateA`/`candidateB` are the redacted fields — branch on presence) |
| `AdaptiveStrategyCardChosen` | `you kept #47 Assault and discarded #52 Siege on skirmish 1` |

### 2.3 Strategy family (M11.2) — 4

`IndustrialStrategyUsed` (`paid 1 mineral 1 gas via «card»`, always followed by
`ConquestPointsGained` + `StrategyChoiceResolved`), `CombatCardsRecoveredByStrategy`
(`recovered 2 combat cards into hand`), `StrategyChoiceResolved` (`…resolved their strategy
choice` — terse; it trails a more specific event or stands alone after a decline),
`StrategyCardSuperseded` (`«superseded» was discarded — superseded by a new strategy card`,
`REGR-BG-145`).

### 2.4 Event-card effects (M11.3–M11.6) — 16

| Kind | Rendering |
|---|---|
| `EventCardDiscardedFromPlayArea` | `«card» left your play area` |
| `UnitsGrantedByEventCard` | `«card» granted you 2 Marines in Braken area 1` |
| `TransportsGrantedByEventCard` | `«card» granted you 2 transports (r3, r7)` |
| `AreasDepletedByEventCard` | `«card» depleted Braken/a1 (→ PARTIALLY_DEPLETED), Char/a0 (→ FULLY_DEPLETED)` |
| `WorkersGrantedByEventCard` | `«card» granted you 2 workers (available)` — say *available*; the whole point is that these skip the `unavailable` area an ordinary Build uses |
| `AreaUndepletedByEventCard` | `«card» restored Braken/a1 to full` |
| `TransportsRelocatedByEventCard` | `«card» moved 2 of your transports (t0 → r4, t1 → r9)` |
| `NavigationRouteEndpointsSwapped` | `«card» swapped the ends of two z-axis routes: r11 major ↔ r14 minor` |
| `BuildingGrantedByEventCard` | `«card» granted you Barracks (FIRST, level 2)` |
| `ModuleGrantedByEventCard` | `«card» granted you an R&D module` |
| `TechnologyGrantedByEventCard` | as `TechnologyPurchased`, prefixed by the card |
| `TechnologyCardMovedToHandByEventCard` | as `TechnologyCardMovedToHand`, prefixed by the card |
| `EventCardDiscardedBySaboteur` | `player1 used a saboteur to discard «target» from player2's play area` — three distinct players can be involved (`actor`, `targetOwner`, viewer); `who()` all of them |
| `EventCardShuffledBackIntoDeck` | `«card» was shuffled back into the event deck (32 cards)` — **only `eventDeckSize` is on the wire**, never the order; never imply position |
| `PreemptiveActionUsed` / `UnexpectedActionUsed` | `you used «card» to place a bonus order on Char` |
| `PreemptiveActionDeclined` / `UnexpectedActionDeclined` | `you declined your preemptive action` |
| `PlanningPhaseCloseChoicesOpened` | `planning is closing — 2 players may still play an Unexpected Action` |
| `DoubleTimeUsed` | `you used «card» — all workers returned to your pool` |

### 2.5 Three existing formatters must change

| Kind | Change |
|---|---|
| `OrderRevealed` | new `special` component — `player1 revealed a **special** RESEARCH order on Char` |
| `PlanningPhaseBegan` | new `pendingPreemptiveActionChoices` — when non-empty, append `— 2 players may play a Preemptive Action first` |
| `RegroupingPhaseBegan` | new `pendingStrategyChoices` — when non-empty, append `— waiting on 1 strategy choice` (steps 1–7 are genuinely paused; a silent formatter here makes the game look hung) |

## 3. Rejection messages — `src/core/format/rejection.ts`

`REJECTION_MESSAGES` grows 96 → **118**. One bespoke explanation sentence per variant, using its
typed fields, above the `rule: <RuleId>` line. This table *is* the "explain why not" feature — the
editors deliberately don't validate because these messages are the authority.

| Kind | Sentence |
|---|---|
| `NoResearchInProgress` | `No research order is open for «order».` |
| `WrongResearchStep` | `That command doesn't belong to the current research step («actual»).` — and for `PassResearchStep` at `SPECIAL_CAPABILITY`, add: the step is mandatory, not declinable |
| `TechnologyNotInDeck` | `«techName» isn't in your technology deck.` |
| `NoFriendlyBase` | `A research order needs one of your bases on «planet» — presence alone isn't enough.` |
| `NoTechnologyPurchasedThisOrder` | `Taking a technology card to hand needs a combat-deck technology purchased on this order.` |
| `NotASpecialOrder` | `The one-resource discount is only available on a special (gold) order.` |
| `SpecialDiscountAlreadyUsed` | `This special order has already claimed its one-resource discount.` |
| `InsufficientResearchModules` | `You have «owned» R&D module(s) — you may have at most that many special orders placed this round.` |
| `ModuleSpaceExhausted` | `Your faction sheet has «limit» module spaces and they're all full.` |
| `WrongRaceUpgrade` | `«attempted» belongs to another race; you play «playerRace».` |
| `BlockedByLimitedOrbitalDefense` | `A Limited Orbital Defense module blocks transporting into «planet» area «areaIndex».` |
| `EventCardNotInPlayArea` | `«card» isn't in your play area.` |
| `NotAStartOfBattleEventCardAbility` | `«card» has no start-of-battle ability.` |
| `NoAdaptiveStrategyChoicePending` | `No adaptive-strategy draw is waiting on a choice.` |
| `NoStrategyChoiceOwed` | `You don't owe a strategy choice right now.` |
| `WrongStrategyChoiceCommand` | `«card» isn't the strategy card that command resolves.` |
| `IllegalCombatCardRecoverySelection` | `Those cards can't be recovered — check the count and that each is in your discard or draw pile.` |
| `NoPlanningPhaseChoiceOwed` | `You don't owe a Preemptive/Unexpected Action choice.` |
| `PreemptiveActionChoicePending` | `Order placement is paused until every Preemptive Action choice is made.` |
| `WrongEventCardEffectCommand` | `«card»'s effect isn't resolved by that command.` |
| `IllegalEventCardSelection` | `That set of event cards can't be executed together.` |
| `IllegalEventCardResolution` | `The extra choice supplied for «card» isn't legal.` |

Keep them one sentence, second person, no exclamation marks — match the existing 96.

## 4. Screens — the decision to take first

M10/M11 surface state that has no screen today: buildings/modules/play-area technologies, an open
Research order, and Event cards (yours revealed, everyone's in-play-area, the Strategy card in
force). Two options:

**Option A (recommended) — two new screens, `research` and `eventcards`.**
Clear separation, each is a small pure builder, and the browser panel's Overview tab gains two
tabs that map 1:1 to what a player asks ("what's in my play area?" / "what's this research order
doing?"). Cost: two new `ScreenKey`s, two builders, two tab entries, `screens.ts`/`repl.ts`
commands, help text.

**Option B — fold both into the existing `player` screen.**
Cheaper (one file), but `player` is already the longest screen and would become the place you look
for four unrelated things.

The rest of this section assumes **A**. If the maintainer picks B, the *content* below is
unchanged — only its home is.

### 4.1 `player.ts` — extend regardless of A/B

Already renders worker pool, building levels, module counts, discard, play-area technologies. Make
the new facts legible:

- `modules: 2/5` — count against `catalog.moduleSpaceLimit(race)` (a **display**, not a gate).
- Building levels as a per-track ladder (`FIRST 2 · SECOND 1 · THIRD 0`) so "one level at a time"
  is visible before `BuildingLevelSkipped` explains it.
- `technology deck: 9 cards` for others (`technologyDeckSizes`), the actual designs for yourself.
- Special-order tokens placed this round, if derivable from `orderStacks` — skip it if it isn't
  cleanly derivable; do not add a client-side tally.

### 4.2 `hand.ts`

Already splits Standard/Reinforcement and lists technology cards with cost/outcome. Add: the
`TechnologyOutcome.unlock` (M10.1) — `unlocks Archon (destroys 2× High Templar)` — since that is
the only place a player can see why a tech-required unit is buildable.

### 4.3 `battle.ts`

Three new `BattleFrame` fields to render, all M11.1/M11.2:

- `battleWideBonus` — `whole-battle bonus: ATTACKER +2 health (Flawless Defense Plan)`.
- `mustPlayCardsFirstFaceUp` — `DEFENDER must place cards first, face-up` (this changes what the
  existing "hidden placements" note means for that side — reconcile the two, don't print both).
- `pendingAdaptiveDraw` — `adaptive strategy: skirmish 1 awaiting a choice between #47 and #52`
  (owner-only identities; branch on presence).

### 4.4 `research.ts` (new, Option A)

`buildResearch(view, catalog) → string[]`: the open `ResearchFrame`'s planet, its step cursor as a
3-step ladder with the current one marked (mirroring `setup.ts`'s ladder), whether the order is
special, `purchasedCombatDeckCards` when non-empty, and the purchasable technologies from your own
`technologyDeck` grouped by `techName` with cost, copy count, and outcome. Empty state: `no
research order is open`.

### 4.5 `eventcards.ts` (new, Option A)

`buildEventCards(view, catalog) → string[]`:
- **your revealed cards** (Step 8's decision set), with printed name + card text;
- **every player's play-area cards** (public — this is where a Strategy card in force is visible,
  and where Saboteur/Informant targets live), grouped by owner;
- **your unread count** and everyone else's (`drawnEventCardCounts`) — counts only, never names;
- `event deck: 32` (`eventDeckSize`);
- the active Strategy effects in plain words when a `strategy: true` card is in your play area
  (`hand limit +1`, `may execute 2 event cards`, …) — read from `EventCardDef.effects`, do not
  hard-code per card name.

Redaction check: a `DrawnUnread` card is hidden **from everyone including its owner**. It appears
here as a count and nothing else.

### 4.6 `status.ts` / `board.ts`

- `status.ts`: the phase line is derived from the frame stack. A `ResearchFrame` sits inside an
  `ExecutionFrame`, so `phase` is still `EXECUTION` — correct; add the open sub-frame as a suffix
  (`EXECUTION · research`) the way a `BuildFrame` presumably already reads. Verify rather than
  assume.
- `board.ts`: no structural change. Depletion already renders; M11.4's cards move that state, and
  the existing renderer picks it up for free. Confirm with a fixture that a `FULLY_DEPLETED` area
  whose `resourceCards` entry has been *dropped* still renders sensibly.

### 4.7 Fixtures — `src/core/format/fixtures.ts`

The two hand-written fixture views double as living documentation of the `PlayerView` shape. Add a
third: a **Regrouping Step 8** view with revealed event cards, a play-area Strategy card, a
`pendingStrategyChoices` roster, and a `ResearchFrame` variant of the mid-game state. Every screen
test in this stream reads from these.

## 5. Rendering typed catalog data (`EventCardEffect`) — keep it cheap

`eventcards.ts` and doc 03's editor both want a human sentence for a typed effect. Write **one**
pure helper — `describeEffect(effect): string` in `src/core/format/eventCardEffect.ts` — and use it
in both places. Cover the ~20 variants with a `switch` and a default that falls back to the
variant's `kind` plus its numeric fields. Do **not** try to reproduce printed card text from typed
data; `EventCardDef.cardText` already carries the real printed text and should lead. The typed
description is the *mechanical* gloss underneath it.

## 6. The `ui-browser` half

All of the above arrives through `sc-console/core` automatically. The panel needs:

- **`consoleStore.ts`**: `ScreenKey` gains `'research' | 'eventcards'` (Option A).
- **`screenBuilders.ts`**: two cases dispatching to `buildResearch`/`buildEventCards`. It is a pure
  dispatch table with its own test — add the cases there too.
- **`screenSelection.ts`**: `defaultScreen(view)` currently returns `battle` → `setup` → `board`.
  Add: if the top frame is a `ResearchFrame`, default to `research`; if a `RegroupingFrame` is at
  `PLAY_EVENT_CARDS` **or** has a non-empty `pendingStrategyChoices`, default to `eventcards`.
  Keep it a pure function of the view, as it is today, and extend `screenSelection.test.ts`.
- **`contextBanner.ts`**: a `ResearchFrame` case (`Research on Braken — step TECHNOLOGY`, plus the
  "mandatory" note at `SPECIAL_CAPABILITY`), and extend the `PlanningFrame`/`RegroupingFrame` cases
  to name a pending Preemptive/Unexpected/Strategy roster. `battleBanner` gains the
  `pendingAdaptiveDraw` and `mustPlayCardsFirstFaceUp` facets — it already enumerates the
  `PendingBattleDecision` facets, so follow that shape exactly.
- **`ScreenTabs`** (in `ScreenView.tsx`): two more tabs.
- **`EventFeed.tsx`**: **no change**. It renders `formatEvent` output; the 32 new formatters flow
  through untouched. If someone proposes a browser-side formatter here, that is the wrong answer.

## 7. Definition of done

- [ ] `event.test.ts` exhaustiveness green at 115; the three changed formatters covered.
- [ ] `rejection.test.ts` exhaustiveness green at 118.
- [ ] `screens.test.ts` covers the new screens and the extended `player`/`hand`/`battle` output
      against the new fixtures (substring assertions, the existing convention).
- [ ] `describeEffect` unit-tested per variant with a raw-fallback case.
- [ ] `ui-browser`: `screenBuilders.test.ts`, `screenSelection.test.ts`, `contextBanner.test.ts`
      extended; `npm run build && npm run lint && npm test` clean.
- [ ] Read the new feed lines out loud against a real game. A formatter that is technically correct
      and unreadable is not done.
