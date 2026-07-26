# 01 — Stream 1: the wire mirror catch-up (`ui-console/src/core/model/**`)

**Land this first, alone.** Everything in docs 02–05 imports these types. It is mechanical,
large, and independently reviewable; the objective completion signal is
`ui-console/src/core/model/wireManifest.test.ts` going from red to green.

All file paths in this doc are relative to `ui-console/`.

## 0. The loop you are running

`ui-console/docs/design/08-drift-alarm.md` describes it, and it has run twice before (M9, M10.1):

1. `npm test` → `wireManifest.test.ts` fails, naming exactly what is missing/stale, in both
   directions, per roster.
2. Add the roster entries + field lists.
3. Chained exhaustiveness tests then fail: `event.test.ts` (every kind needs a formatter),
   `rejection.test.ts` (every kind needs a message), `catalogOfCommands.test.ts` (every command
   needs a spec). Those are docs 02/03/04's work — **but the roster and the mirror types are this
   stream's**, and this stream is not done until all four suites are green.

The alarm covers `Command`, `RedactedEvent`, `Rejection` **only**. Frames, enums and catalog shapes
are *not* alarmed and must be reconciled by hand against
`rulesEngine/docs/api-reference.md` §8.2/§8.5/§9 — the same hand-reconciliation M9's `BattleFrame`
reshape needed. §4 and §5 below list them so nothing is missed.

## 1. Commands — `src/core/model/commands.ts`

### 1.1 Seventeen new interfaces

Field order matters: it is what `serialize.ts` emits and what the alarm's in-order check pins.
`player` is always first and comes from `Base<T>`.

**Research (M10.2) / special Research (M10.4)** — §3.6 of the engine api-reference:

| `@type` | Fields after `player` |
|---|---|
| `DrawResearchCombatCards` | `order: OrderId` |
| `PassResearchStep` | `order: OrderId` |
| `PurchaseTechnology` | `order: OrderId`, `techName: string`, `payment: PaymentWire` |
| `ChooseSpecialResearchCapability` | `order: OrderId`, `choice: SpecialResearchCapability` |

**Battle-modifier Event cards (M11.1)** — §3.7:

| `@type` | Fields after `player` |
|---|---|
| `UseEventCardStartOfBattleAbility` | `order: OrderId`, `card: EventCardId` |
| `UseRetreatEventCard` | `order: OrderId`, `card: EventCardId`, `destAreaIndex: number` |

**Strategy family + Adaptive Strategy (M11.2)** — §3.7/§3.8:

| `@type` | Fields after `player` |
|---|---|
| `UseAdaptiveStrategy` | `order: OrderId`, `skirmishIndex: number`, `card: EventCardId` |
| `ChooseAdaptiveStrategyCard` | `order: OrderId`, `skirmishIndex: number`, `chosen: CardId` |
| `UseIndustrialStrategy` | `card: EventCardId`, `payment: PaymentWire` |
| `UseProgressiveStrategy` | `card: EventCardId` |
| `UseSpecializedStrategy` | `card: EventCardId`, `cards: CardId[]` |
| `DeclineStrategyChoice` | `card: EventCardId` |

**Planning-phase & pre-execution Event cards (M11.6)** — §3.2/§3.3:

| `@type` | Fields after `player` |
|---|---|
| `UsePreemptiveAction` | `card: EventCardId`, `type: OrderType`, `special: boolean`, `planet: PlanetId` |
| `DeclinePreemptiveAction` | *(none)* — `Base<'DeclinePreemptiveAction'>` |
| `UseUnexpectedAction` | `card: EventCardId`, `type: OrderType`, `special: boolean`, `planet: PlanetId` |
| `DeclineUnexpectedAction` | *(none)* |
| `UseDoubleTime` | `order: OrderId`, `card: EventCardId` |

Add all seventeen to the `Command` union and to `CommandType`. Update the file's header comment
(it says "all 48 variants") to 65.

### 1.2 Seven changed field lists — **breaking, get these exactly right**

| `@type` | Was | Now |
|---|---|---|
| `PlaceOrder` | `type, planet` | `type, planet, **special: boolean**` |
| `BuildWorkers` | `order, count, payment` | `…, **useSpecialDiscount: boolean**` |
| `BuildTransport` | `order, route, payment` | `…, **useSpecialDiscount**` |
| `BuildUnit` | `order, unit, areaIndex, payment, destroys` | `…, **useSpecialDiscount**` |
| `BuildBase` | `order, areaIndex, payment` | `…, **useSpecialDiscount**` |
| `PurchaseBuildingOrModule` | `order, upgrade, payment` | `…, **useSpecialDiscount**` |
| `PlayEventCard` | `card: EventCardId` | `**cards: EventCardId[]**`, `**resolutions: MapEntry<EventCardId, EventCardResolution>[]**` |

`PlayEventCard` is a *rename plus a shape change*, not an addition — every existing reference to
`cmd.card` breaks at compile time, which is what you want. `resolutions` is a wire map, so it
follows the established `MapEntry<K, V>[]` (`{key, value}[]`) convention, same as `payment`.

`useSpecialDiscount` and `special` are **not optional** on the wire — the codec rejects a missing
field. Default them to `false` wherever the console constructs a command itself (the composer);
when carrying a command that came from `legal-commands`, carry the offered value verbatim.

### 1.3 New nested union — `EventCardResolution`

Declare it next to `Upgrade` in `commands.ts` (it is an inbound nested union, so `@kind`-tagged,
per the server codec's discriminator split). **Thirteen** variants — verified against
`engine/command/EventCardResolution.java`, and matching `rulesEngine/docs/api-reference.md`
§3.8.1's table row for row:

```ts
export type EventCardResolution =
  | { '@kind': 'GainUnitsChoice'; optionIndex: number; planet: PlanetId; areaIndex: number }
  | { '@kind': 'GainTransportsChoice'; routes: RouteId[] }
  | { '@kind': 'DepleteAreasChoice'; areas: AreaResourceCardId[] }
  | { '@kind': 'UndepleteAreaChoice'; area: AreaResourceCardId | null }
  | { '@kind': 'RelocateTransportsChoice'; moves: MapEntry<TransportId, RouteId>[] }
  | { '@kind': 'ChooseRouteChoice'; route: RouteId }
  | { '@kind': 'SwapZAxisRouteEndpointsChoice'; routeA: RouteId; routeAMajorEnd: boolean
                                              ; routeB: RouteId; routeBMajorEnd: boolean }
  | { '@kind': 'RelocateUnitsChoice'; units: UnitId[]; planet: PlanetId; areaIndex: number }
  | { '@kind': 'PurchaseBuildingOrModuleChoice'; upgrade: Upgrade; payment: PaymentWire }
  | { '@kind': 'PurchaseTechnologyChoice'; techName: string; payment: PaymentWire; addOneToHand: boolean }
  | { '@kind': 'ChooseOpponentsEventCardChoice'; card: EventCardId }
  | { '@kind': 'GainConquestPointChoice' }
  | { '@kind': 'ExecuteAnotherEventCardChoice'; card: EventCardId }
```

`GainConquestPointChoice` and `ExecuteAnotherEventCardChoice` are The End Draws Near's two
branches — two variants, not one. Count them off the engine source, not this snippet.

Notes that will bite:
- `UndepleteAreaChoice.area` is an `Optional` → `value-or-null` on the wire (the codec's documented
  choice: present-but-null, never omitted).
- `GainConquestPointChoice` has **no** fields. Keep the `@kind` key; do not collapse it to a string.
- `PurchaseBuildingOrModuleChoice.upgrade` reuses the *existing* `Upgrade` union verbatim. Do not
  fork a second copy.

## 2. Events — `src/core/model/events.ts`

Add 32 kinds to `EVENT_KINDS` (83 → **115**). Components listed here so doc 04's formatters can be
written straight from this table; they come from the engine's own generated manifest, so they are
the *redacted* shapes actually on the wire (note e.g. `combatCardDrawPileSize`, not the full pile).

| Kind | Components |
|---|---|
| `ResearchStarted` | `owner, planet` |
| `ResearchStepAdvanced` | `owner, step` |
| `TechnologyPurchased` | `owner, techName, cardsGained, destination, technologyDeckSize, combatCardDrawPileSize, discardPile, playAreaTechnologies, payments` |
| `TechnologyCardMovedToHand` | `owner, hand, combatCardDrawPileSize` |
| `BattleWideBonusGranted` | `side, card, bonus` |
| `CardPlayConstraintImposed` | `constrainedSide, card` |
| `AdaptiveStrategyCardsDrawn` | `player, side, skirmishIndex, card, candidateA, candidateB, combatCardDrawPileSize, discardPile` |
| `AdaptiveStrategyCardChosen` | `player, side, skirmishIndex, chosen, discarded` |
| `IndustrialStrategyUsed` | `player, card, payment` |
| `CombatCardsRecoveredByStrategy` | `player, card, cards` |
| `StrategyChoiceResolved` | `player` |
| `StrategyCardSuperseded` | `player, superseded` |
| `EventCardDiscardedFromPlayArea` | `player, card` |
| `UnitsGrantedByEventCard` | `player, card, units, planet, areaIndex` |
| `TransportsGrantedByEventCard` | `player, card, transportRoutes` |
| `AreasDepletedByEventCard` | `player, card, depletions` |
| `WorkersGrantedByEventCard` | `player, card, workers` |
| `AreaUndepletedByEventCard` | `player, card, area` |
| `TransportsRelocatedByEventCard` | `player, card, newRoutes` |
| `NavigationRouteEndpointsSwapped` | `player, card, routeA, routeAMajorEnd, newRouteAEndpoint, routeB, routeBMajorEnd, newRouteBEndpoint` |
| `BuildingGrantedByEventCard` | `player, card, building, track, level, payments` |
| `ModuleGrantedByEventCard` | `player, card, module, payments` |
| `TechnologyGrantedByEventCard` | `player, card, techName, cardsGained, destination, technologyDeckSize, combatCardDrawPileSize, discardPile, playAreaTechnologies, payments` |
| `TechnologyCardMovedToHandByEventCard` | `player, card, hand, combatCardDrawPileSize` |
| `EventCardDiscardedBySaboteur` | `actor, targetOwner, target` |
| `EventCardShuffledBackIntoDeck` | `player, card, eventDeckSize` |
| `PreemptiveActionUsed` | `player, card, planet` |
| `PreemptiveActionDeclined` | `player` |
| `UnexpectedActionUsed` | `player, card, planet` |
| `UnexpectedActionDeclined` | `player` |
| `PlanningPhaseCloseChoicesOpened` | `pendingUnexpectedActionChoices` |
| `DoubleTimeUsed` | `player, card, order` |

**Three existing events changed shape** (not alarmed by the field check, which the alarm only runs
for commands — check these by hand):

| Kind | Was | Now |
|---|---|---|
| `OrderRevealed` | `owner, type, planet` | `owner, type, planet, **special**` |
| `PlanningPhaseBegan` | `firstPlayer, pending` | `…, **pendingPreemptiveActionChoices**` |
| `RegroupingPhaseBegan` | *(no components)* | `**pendingStrategyChoices**` |

All three have live formatters in `format/event.ts` that should now surface the new field
(doc 04 §2).

## 3. Rejections — `src/core/model/rejections.ts`

Add 22 kinds to `REJECTION_KINDS` (96 → **118**). The `rule` component is last on every variant
(an invariant the alarm pins); components below exclude it.

| Kind | Components |
|---|---|
| `NoResearchInProgress` | `order` |
| `WrongResearchStep` | `actual` |
| `TechnologyNotInDeck` | `techName` |
| `NoFriendlyBase` | `planet` |
| `NoTechnologyPurchasedThisOrder` | — |
| `NotASpecialOrder` | — |
| `SpecialDiscountAlreadyUsed` | — |
| `InsufficientResearchModules` | `owned` |
| `ModuleSpaceExhausted` | `limit` |
| `WrongRaceUpgrade` | `attempted, playerRace` |
| `BlockedByLimitedOrbitalDefense` | `planet, areaIndex` |
| `EventCardNotInPlayArea` | `card` |
| `NotAStartOfBattleEventCardAbility` | `card` |
| `NoAdaptiveStrategyChoicePending` | — |
| `NoStrategyChoiceOwed` | — |
| `WrongStrategyChoiceCommand` | `card` |
| `IllegalCombatCardRecoverySelection` | — |
| `NoPlanningPhaseChoiceOwed` | — |
| `PreemptiveActionChoicePending` | — |
| `WrongEventCardEffectCommand` | `card` |
| `IllegalEventCardSelection` | — |
| `IllegalEventCardResolution` | `card` |

## 4. Frames & state — `src/core/model/view.ts` (**not** alarmed; hand-reconcile)

Source: `rulesEngine/docs/api-reference.md` §8.2.

### 4.1 New frame: `ResearchFrame`

```ts
export interface ResearchFrame {
  '@kind': 'ResearchFrame'
  order: OrderId
  planet: PlanetId
  step: ResearchStep
  purchasedCombatDeckCards: CardId[]
}
```

Add it to the `Frame` union. **Grep for every exhaustive `switch` over `Frame['@kind']`** — at
minimum `ui-browser/src/console/contextBanner.ts` (doc 05) and `ui-console/src/tui/doMenu.ts`;
`tsc` will find the rest once the union grows.

### 4.2 Fields on existing frames

| Frame | Add |
|---|---|
| `PlanningFrame` | `pendingPreemptiveActionChoices: PlayerId[]`, `pendingUnexpectedActionChoices: PlayerId[]` |
| `BuildFrame` | `specialDiscountUsed: boolean` |
| `RegroupingFrame` | `pendingStrategyChoices: PlayerId[]` — and while you are here, **give this frame a real shape**. It is currently `{ step?: RegroupingStep; [field: string]: unknown }`, an index-signature escape hatch; it should be `{ '@kind', step, owesDiscard: PlayerId[], pendingStrategyChoices: PlayerId[] }`. Check what the loose typing was hiding before tightening. |
| `BattleFrame` | `battleWideBonus: MapEntry<BattleSide, unknown>[]` (M11.1 — the value is `Ability.GrantsBattleWideBonus`, catalog-internal; type it as a narrow `{ attack: number; health: number }`-ish shape only if the exported JSON confirms it, else leave `unknown` and render defensively), `mustPlayCardsFirstFaceUp: BattleSide \| null`, `pendingAdaptiveDraw: AdaptiveStrategyDraw \| null` |
| new | `AdaptiveStrategyDraw = { side: BattleSide; skirmishIndex: number; candidateA: CardId; candidateB: CardId }` |

### 4.3 `PlayerView` / `Player`

No new components on `PlayerView` itself (`combatCardDrawPileSizes`/`technologyDeckSizes` are
already mirrored). Confirm `Player` still matches §8.3 — `buildingLevels`, `moduleCounts`,
`playAreaTechnologies`, `technologyDeck` are all already there and become *load-bearing* for the
first time this iteration (doc 04 §3).

## 5. Enums — `src/core/model/enums.ts`

```ts
export type ResearchStep = 'COMBAT_CARDS' | 'TECHNOLOGY' | 'SPECIAL_CAPABILITY'
export type SpecialResearchCapability = 'DRAW_EVENT_CARD' | 'TECH_CARD_TO_HAND'
export type TechnologyDestination = 'COMBAT_DECK' | 'PLAY_AREA'
```

And **fix an existing one**: `VictoryKind` is `'NORMAL' | 'END_GAME' | 'ELIMINATION'` here but
`NORMAL, SPECIAL, END_GAME, ELIMINATION` in the engine (§8.5) — `SPECIAL` arrived with the
Special-Victory gap-fix. A real `GameEnded(kind: 'SPECIAL')` currently type-errors or renders
wrong.

> `ResearchStep`'s third value: the engine's api-reference §8.5 lists only two. `engine/state/
> ResearchStep.java` and §3.6 of the same document both have `SPECIAL_CAPABILITY`. The code wins.

## 6. Catalog — `src/core/model/catalog.ts` + `src/core/catalogIndex.ts`

The header comment says `schemaVersion 16`; the engine is at **31**. Changes since:

| Shape | Change |
|---|---|
| `CatalogJson` | new component `moduleSpaceLimit: IdValue<Race, number>[]` (M10.3), new component `specialVictoryObjectives: IdValue<Faction, SpecialVictoryObjectiveJson>[]` (gap-fix) → 22 components |
| `EventCardDefJson` | new `abilities: unknown[]` (M11.1), `strategy: boolean` (M11.2), `effects: EventCardEffectJson[]` (M11.2–M11.6) |
| `ModuleDefJson` | new `abilities: unknown[]` (M10.3) |
| `CardDefJson` (Standard/Reinforcement) | new `abilities: unknown[]` (M9 — **already on the wire and already missing here**; the M9 catch-up mirrored commands/events/rejections but not the catalog) |
| `TechnologyOutcome` (`PermanentPlayAreaEffect`) | new `unlock: TechRequiredUnitUnlock \| null` (M10.1) — `{ unit, cost, destroys, destroyCount }` |

**How deep to type `abilities`/`effects`:** type `EventCardEffect` as a discriminated union with a
`kind` tag and permissive bodies — the console needs to *read* a handful of them
(`IncreasesCombatCardHandLimit`, `IncreasesEventCardsExecutedPerRegroupingPhase`, the three
`Offers*AtRegroupingOpen` variants, `GainUnits`/`GainUnitsOrTransports`'s `options`, and the
`maxAreas`/`maxUnits`/`maxTransportsToRelocate`/`transportRouteCount` counts) to drive doc 03's
editors. Leave `Ability` as `unknown[]` — no console feature reads it, and it is the largest,
most volatile union in the catalog.

> Note the exporter's own conventions, already recorded in `catalog.ts`'s header: plain `"kind"`
> tags (not `@kind`) and map keys merged in as `"id"`. That does not change here — don't
> "fix" it to match the command codec.

New `catalogIndex.ts` accessors this iteration needs (doc 02/03/04 all use them):
`moduleSpaceLimit(race)`, `eventCardDef(id)` (printed name + text + `strategy` + `effects`),
`buildingDef(id)`, `technologyOutcome(cardId)`, `techNamesInDeck(...)`.

## 7. The barrel — `src/core/index.ts`

Every new type must be re-exported, or `ui-browser` cannot see it (`export type *` already covers
the model modules; the new *value* exports — none expected in this stream — would need explicit
lines). Verify with `ui-browser`'s `importBoundary.test.ts` and a `tsc -b` in `ui-browser` after
`npm run build` in `ui-console`.

## 8. Definition of done for Stream 1

- [ ] `wireManifest.test.ts` green: 65 / 115 / 118, field lists in order, both directions.
- [ ] `event.test.ts`, `rejection.test.ts`, `catalogOfCommands.test.ts` green — which means docs 02,
      03, 04 have contributed their entries; **coordinate the landing, or land Stream 1 with
      placeholder formatter/message/spec entries and let 02–04 replace them.** Prefer the latter:
      one mechanical commit, then three feature commits. Placeholders must be honest (a real
      one-line sentence naming the event, not `TODO`), because a forgotten placeholder ships as
      user-visible text.
- [ ] `ui-console`: `npm run build && npm test` clean.
- [ ] `ui-browser`: `npm run build` clean against the freshly built `sc-console` (the
      `file:../ui-console` dependency resolves `dist/core/`, so **rebuild `ui-console` first**).
- [ ] `ui-console/docs/design/08-drift-alarm.md`'s closing paragraph extended with this run:
      48/83/96 → 65/115/118, naming M10.2–M10.5 and M11.1–M11.6, and the un-alarmed
      frame/enum/catalog reconciliation done alongside.
