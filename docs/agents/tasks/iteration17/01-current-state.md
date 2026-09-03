# 01 — Current state

Everything here was read out of the branch and out of a freshly exported schema-65 catalog
(`cd ../rulesEngine && ./gradlew catalogExport`), not estimated.

## 1. The wire, as it stands

| Surface | Count | Where the client mirror lives |
|---|---|---|
| `Command` | 99 (+33) | `sc-console`'s `model/commands.ts`, `commands/catalogOfCommands.ts` |
| `RedactedEvent` / raw `Event` | 173 (+56) | `model/events.ts`, `format/event.ts` |
| `Rejection` | 191 (+61) | `model/rejections.ts`, `format/rejection.ts` |
| Catalog schema | 65 (was 36) | `model/catalog.ts`, `catalogIndex.ts` |

Guarded by `sc-console`'s `model/wireManifest.test.ts`, which diffs the hand-written rosters against
the engine's own reflection-generated `rulesEngine/docs/data/wire-manifest.json`. If it is green,
the rosters are exact.

## 2. Shape changes to things that already existed

These are the ones that bite, because a reader that ignores them compiles and is silently wrong.

| Was | Is | Consequence here |
|---|---|---|
| `payment: MapEntry<ResourceCardId, number>[]` | `Payment { workers, tokens }` | The only breaking inbound change. Use `workersOnly()` / `NO_PAYMENT` from `sc-console/core`; never hand-build the object. |
| `Unit.planet` + `Unit.areaIndex` | `Unit.location`, a sealed `UnitLocation` | A unit can be held **off-board on a Leadership card**. `unitArea()` narrows; it returns `undefined` for those. |
| `GameOverFrame.kind: VictoryKind` | `GameOverFrame.resolution: VictoryResolution` | Carries *why* — thresholds, crossers, tiebreaker. `format/victory.ts` renders it. |
| `PendingSkirmishResolution.awaitingEndOfDestroyChoice` | one `awaitingAbilityChoice: AbilityPause` slot + `awaitingRechargeChoice` | Step 7 now parks on one slot tagged by keyword. |
| (inferred) "cards are revealed" | `Skirmish.cardsRevealed` | The old client-side inference was a proxy and went wrong for a revealed skirmish parked on a non-target-choice barrier. Read the flag. |
| `PlanetDef.areaCount` / `conquestPointValues` / `unitLimitPerArea` | `PlanetDef.areas: AreaDef[]` | `AreaDef` also carries `restriction` and `strategic`. |
| `BuildingDef.unlocksUnit` | `unlocksUnits: string[]` | A Brood War building can unlock more than one unit. |
| seven top-level per-faction scalars | `factionSheets` / `broodWarFactionSheets` | `combatCardHandLimit` and `moduleSpaceLimit` are keyed by **faction** now, not race. |

New on `Player`: `resourceTokens`, `chosenLeadershipCards`, `leadershipCardsInPlayArea`,
`specialOrderPool`. New on `GameState`: `installations`, `guardTokens`. New frames: `DefendFrame`,
`HeroRetaliationFrame`. `RegroupingFrame` gained **nine** pending rosters; `ExecutionFrame` gained
the D12 order-reveal reaction roster.

## 3. Seams that compile and deliberately render nothing

Each of these is a decision, not an oversight. Undoing one without replacing it with a real surface
is a regression, so read the reason before you touch it.

| Seam | What it does today | Source |
|---|---|---|
| **Star order slot** | `OrderType.STAR` projects as a `build` order slot, for want of marker art. | `src/live/projection/projectView.ts`, `ORDER_TYPE_TO_KIND` |
| **Area restrictions** | Every area projects `unitCategory: 'all'`, although `AreaDef.restriction` is now real (`UNIT-BW-015`). | `src/live/projection/projectView.ts`, the `areas` map |
| **Off-board units** | A unit held on a Leadership card is **omitted** from the map's unit groups rather than given an invented position. | `src/live/projection/projectView.ts`, the unit-group loop |
| **Module-space cap** | The live chip is keyed by race; the engine's cap is per faction. The projection reconciles a race's two factions and **omits** the entry when they disagree. | `src/live/projection/projectCatalog.ts`, `projectModuleSpaceLimit` |
| **Step 7 pauses** | `awaitingEndOfDestroyChoice` is kept as the **derived** `FORCED_DESTROY` view of the new slot, so every existing combat reader keeps its exact old meaning — including the ability-owner-is-not-the-actor trap. The raw pause is carried alongside so the other three kinds are not dropped. | `src/live/projection/projectBattle.ts`, `projectPending`; `src/state/combatTypes.ts` |
| **The 33 new commands** | All classified as excluded from the commands bar, each naming the surface it will need. | `src/live/commandsArea.ts`, `EXCLUDED_COMMAND_TYPES` |
| **Setup step** | `CHOOSE_STAGE_I_LEADERSHIP_CARDS` is owned by the Setup picker, which renders the Stage I roster (real card scans) and commits `ChooseLeadershipCard`; the staging panel itself has no entry for the step. | `src/hud/setup/FactionPicker.tsx`, `src/live/setupLeadership.ts` |
| **Module tracks** | `MODULE_TYPES` is a fixed list of the base game's three; `DEFENSIVE`/`ASSIST`/`OFFENSIVE` never render. | `src/live/projection/projectView.ts` |

## 4. What a Brood War game looks like on the map today

Playable through the console panel; on the map, a player would see units move and battles resolve,
and would see the game **stop** with no explanation at each of: any of the nine Regrouping rosters, the D12 order-reveal reaction window, and the Brood War
combat pauses. `src/console/contextBanner.ts` renders the *why* for all of these correctly — so the
console panel is the escape hatch until the surfaces exist.
