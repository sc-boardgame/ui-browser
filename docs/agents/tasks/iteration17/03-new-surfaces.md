# 03 — The genuinely new surfaces

Nine features. Each needs something that does not exist yet — this is the half of the ask that was
explicitly *not* to be started during the wire catch-up.

Keep this file and `src/live/commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` table in agreement: that
table names, per command, the surface listed here, and a drift alarm fails the build if a command
appears in neither table.

---

## 1. Leadership cards (engine BW3, BW10) — the largest piece

A simultaneous **secret** commit, at two different points in the round:

- Setup step `CHOOSE_STAGE_I_LEADERSHIP_CARDS` (`SET-BW-075`), between assembling the Event deck and
  drawing planets — it sits there because two Stage I cards change how planets are drawn and placed;
- Regrouping step `CHOOSE_LEADERSHIP_CARDS` (`REGR-BW-107`), between retrieving workers and gaining
  conquest points, for Stage II and III.

Each faction has exactly 3 Stage I, 2 Stage II and 2 Stage III cards.

**Needs:**
- a card picker showing printed card text. The choice is not meaningful from a name — these are
  paragraph-long effects, and the console's one-line label is the current stand-in;
- an honest "waiting on others" state. **`PendingLeadershipChoice.committed` is redacted**: it
  carries only your own entry until the whole roster has committed. Read `awaiting`, never
  `committed.length` — a one-entry `committed` does not mean you are the only one who has chosen, it
  means you cannot see the others. This is the single easiest thing to get wrong here;
- a play-area row for `Player.leadershipCardsInPlayArea` (the subset whose effects are live) and
  `Player.chosenLeadershipCards` (everything committed so far);
- Emperor Arcturus I's extra resolution — choose starting planets, reassign the first player —
  committed **together with** the card, not after it (`ChooseLeadershipCard.resolution`).

**Commands:** `ChooseLeadershipCard`, plus the card-specific ones below.

**Card-held units** (Covert Operations, Conclave Fleet): `BuildUnitOntoLeadershipCard`,
`MoveUnitsFromLeadershipCard`, `UseConclaveFleetReaction` — see §6.

**Regrouping effects:** `ChooseRegroupingResourceTokens` (Endless Hunger, Orbital Platform) and
`UndepleteResourceCards` (Riches Of Aiur). Note the latter's decline convention: an **empty set**,
not a sibling `Decline…` command. A picker that treats "nothing selected" as "can't submit" strands
the player.

**The remaining Stage II and the Stage III cards (engine BW10.11–BW11):**
`BuildFreeWorker`/`BuildFreeTransport` (Make Do With Little — Build overlay),
`PlaceConquestPointToken` (Tactical Mastery — area click; `GameState.conquestPointTokens` also needs
a board marker), `RotateOrderStack`/`DeclineOrderStackRotation` (Khala Devotee — order-stack click at
the end of Planning, `PlanningFrame.pendingOrderStackRotationChoices`), `DeclineBonusOrderPlacement`
(The Will Of The Conclave, `PlanningFrame.doubleOrderPlacers`), `PlaceFreeLeadershipUnit` (Scorched
Earth Policy, `RegroupingFrame.pendingFreeUnitPlacement`), `ChoosePsiDisruptorPlanet`/
`RetreatFromPsiDisruptor` (`RegroupingFrame.pendingPsiDisruptor`), `UseReturnToAiur`/
`UseUltimateSacrifice` (`RegroupingFrame.pendingLeadershipCardResolutions`). Armed cards
(`Player.armedLeadershipCards`) and `GameState.transportImmunity` are public and want a play-area
indicator.

**Done for Tactical Mastery (board-tokens follow-up to #100):** `PlaceConquestPointToken` is a
staging-tile drag or a tap on a lit area (`hud/staging/ConquestPointTokenStaging.tsx`, showing the
"×N" still owed — derived like the engine's `conquestPointTokensOwed`), and
`PlanetState.conquestPointTokens` is projected and drawn beside the base
(`scene/map/tokens/BoardTokenMarkers.tsx`) with the shared red "1" coin
(`main/shared/marker/planetary/conquestpoint.jpg`). The per-leader `marker/special/conquest.jpg`
scans are the conquest-TRACK markers (emblem / "+15"), not this token.

**Brood War Event cards (engine BW11):** `UseDesperateMeasures` and `UseSubtlePlanning` each name a
play-area Event card and belong on the event-card tray. Encrypted Data Chip / Xel'Naga Artifact,
Fortified Position and Inspiring Leadership resolve through `PlayEventCard`; the live tray degrades
them to the console's resolution editor, which has a form for each.

---

## 2. Heroes (engine BW10)

**Good news first: no new models are needed.** All seven hero cards grant a figure that is an
existing unit type, and every one already has a model:

| Faction | Stage II card | Figure | Extra |
|---|---|---|---|
| RAYNOR | Jim Raynor | `terran_vulture` | — |
| MENGSK | The Norad II | `terran_battlecruiser` | searches the Combat deck |
| KERRIGAN | Sarah Kerrigan | `zerg_infested_terran` | free research: Psionic Storm and Cloaking |
| OVERMIND | Torrasque | `zerg_ultralisk` | respawns at end of Regrouping |
| TASSADAR | Zeratul | `protoss_dark_templar` | — |
| TASSADAR | Gantrithor | `protoss_carrier` | on-destruction retaliation |
| ALDARIS | Fenix | `protoss_dragoon` | — |

(Tassadar is the one faction whose *both* Stage II cards are heroes.)

**Note:** `public/assets/heroes/` is the six **faction leader portraits**, used by
`HERO_ART_BY_FACTION` for player cards. It is not Brood War hero art and must not be reused for it.

**Needs:** a hero badge/token rendered *under* the existing unit model — the printed text is "place a
<unit> with a hero token underneath it", so the marker is the new art, not the figure. Plus prompts
for: placement (`PlaceHero`), respawn (`RespawnHero` / `DeclineHeroRespawn`, Torrasque only),
retaliation (`ChooseHeroRetaliationTarget` / `DeclineHeroRetaliation`, Gantrithor only), free
research (`ResearchFreeHeroTechnology` / `DeclineFreeHeroTechnology`, Kerrigan only), Combat-deck
search (`SearchCombatDeck`, Mengsk only), and a start-of-battle ability
(`UseHeroStartOfBattleAbility`).

Two details that are easy to miss:
- `HERO-BW-050` — if the player has no unbuilt figure of that type left, placement **destroys one of
  their own in-play units** to free the piece (`destroyedForFigure`). That is a second choice inside
  the placement gesture, not a separate command.
- `SearchCombatDeck` reads the player's own Combat-card draw pile, which the engine hides even from
  its owner **except** while the search is pending. Do not cache the pile; read it from the view at
  the moment the prompt is open.

`Unit.heroFrom` names the Leadership card the figure belongs to, so the badge can be labelled.

---

## 3. Board installations (engine BW4)

`GameState.installations` — four types: Overmind, Warp Gate, Cerebrate, Infested Command Center.

**Needs:** area markers (the `markers/` tree has no installation folder yet); a placement gesture,
which is an area click exactly like `PlaceBase` (`PlaceInstallation` — mandatory, no decline
exists); and the Warp Gate's end-of-Regrouping relocation prompt (`UseWarpGateRelocation` /
`DeclineWarpGateRelocation`).

`InstallationId` is `{owner, type, index}` where `type` is the def id, so a marker can pick art from
`type` directly.

**Done for placement and rendering (sc-boardgame/ui-browser#100):** `PlanetState.installations` is
projected, `scene/map/tokens/InstallationMarker.tsx` draws each token on its area
(`markers/installations/`, art per type via `installationMarkerAssets.ts`), and `PlaceInstallation`
is a staging-tile drag or a tap on a lit area (`hud/installation/InstallationStaging.tsx`), at Setup
and Regrouping alike. The Warp Gate relocation prompt is still open.

---

## 4. Guard tokens and the Defend order (engine BW6)

`GameState.guardTokens` needs area markers.

**The Defend order is the only sub-flow that opens during the PLANNING phase.** `Frame.DefendFrame`
is pushed by `UseDefendOrder` and holds a Move Units sub-step; a client that assumes "a sub-frame
means we are executing an order" will mislabel it. It also does *not* advance
`PlanningFrame.pending` — the player keeps their turn for the whole Defend sequence, and
`PassDefendMoveUnits` is what finally consumes it.

**Needs:** a Planning-phase Defend affordance (an area click, gated on
`PlanningFrame.usedDefendOrderThisPhase` and on the shared 12-token supply,
`Catalog.guardTokenComponentLimit`); the `DefendFrame` Move Units sub-step on the map
(`MoveUnitForDefend` / `TransportUnitForDefend` — note neither carries a destination, because the
destination *is* the chosen area); and, in combat, spending a placed token for the health bonus
(`UseGuardToken`, gated by `BattleFrame.guardTokenHealthBonus`).

**Done for rendering only (board-tokens follow-up to #100):** `PlanetState.guardTokens` is projected
and each token drawn below its area's base (`scene/map/tokens/GuardTokenMarker.tsx`, the shared
`main/shared/marker/special/guardtoken.jpg` cut along its printed hexagon). Placement stays with the
Defend order, which still has no Planning affordance.

**Done (Defend order surface):** a planet click's chooser offers "Defend order"; picking it puts up
the leader's Defend token (`hud/staging/DefendOrderStaging.tsx`), and dragging it onto one of that
planet's lit areas (or tapping one) submits `UseDefendOrder`; units
dragged into the defended area submit `MoveUnitForDefend`/`TransportUnitForDefend`; the panel's
"Done" (automatic once no unit can move in) submits `PassDefendMoveUnits`, which puts the guard token
on the defended area. Fortified Position's Defend order (Regrouping) gets the same panel, since both read the open `DefendFrame`. Spending
a token in battle (`UseGuardToken`) is still the combat bar's job.

---

## 5. Resource tokens (engine BW2)

`Player.resourceTokens` is a mineral/gas count spendable as part of **any** payment (`RES-BW-105`):
each token shaves one resource of its type off the cost before workers pay the remainder.

`sc-console`'s payment editor already edits both halves (`incToken`/`decToken`/`tokenBudget`), and
`paymentTotals` scores a token as one resource of its own type — so the console path is complete.

**Needs:** a token row in the **build overlay's** staging planner. `buildPayment.ts`'s
`stagedToPaymentWire` deliberately never auto-spends a token (spending one is a player's choice, not
something to plan away), so it emits `tokens: []` and the overlay currently gives the player no way
to say otherwise.

---

## 6. Off-board unit holding areas (engine BW3, Decision D11)

`Unit.location` is a sealed union. Covert Operations and Conclave Fleet hold built units **off the
board, on the card itself** (`HeldOnLeadershipCard`).

`unitArea()` returns `undefined` for those, and `projectView` omits them from the map's unit groups
rather than inventing a position — see [`01`](./01-current-state.md) §3.

**Needs:** somewhere to draw them — most naturally a slot on the Leadership card row from §1 — plus
the gestures that move them on and off: `BuildUnitOntoLeadershipCard` (a build destination that is
not an area), `MoveUnitsFromLeadershipCard` (during your own Mobilize order) and
`UseConclaveFleetReaction` (a reaction to *any* player's Mobilize reveal, into one of your own
bases).

---

## 7. The Star order (engine BW5, Decision D13)

`OrderType.STAR`, granted only by the Stage I card *The Sons Of Korhal* (Mengsk).

It currently projects as a `build` order slot for want of marker art. Its two **execution-time**
choices have no affordance outside the console: `starEffectiveType` (which ordinary type it resolves
as — mandatory, `BUILD`/`MOBILIZE`/`RESEARCH`, never `STAR`) and `starTreatAsSpecial` (whether it
additionally counts as special, orthogonal to `order.special`, which is always `false` for a Star
order because no gold Star token exists).

**Needs:** a Star order marker, and a two-part prompt at `ExecuteOrder` time.

---

## 8. Per-area unit restrictions and strategic areas (engine BW1)

`AreaDef` gained two fields the base game never uses:
- `restriction` — `GROUND_ONLY` / `FLYING_ONLY` (`UNIT-BW-015`). The map projects every area as
  `unitCategory: 'all'`; there is no affordance, so an illegal drop is only refused server-side.
- `strategic` — an ordinary order placed here executes as a **special** order (`SPO-BW-037`). Worth
  showing on the area, because it changes what placing an order there means.

---

## 9. The new combat pauses (engine BW8, BW9, BW10)

The Step 7 skirmish pipeline now parks on **one** tagged `AbilityPause` slot rather than a field per
keyword. `projectBattle` carries the raw pause through and derives the old
`awaitingEndOfDestroyChoice` from `kind === 'FORCED_DESTROY'`, so every existing reader is unaffected
(see [`01`](./01-current-state.md) §3).

**The combat overlay has no prompt for:**

| Pause / command | Keyword |
|---|---|
| `AbilityPause.kind === 'PRE_VALUE_FORCED_DESTROY'` | Feedback — a forced destroy timed before values are computed |
| `AbilityPause.kind === 'SPAWN_BROODLING'` | the opposing side chooses the casualty |
| `AbilityPause.kind === 'COLLATERAL_DAMAGE'` | `ChooseCollateralDamageTarget` — base / installation / all workers |
| `awaitingRechargeChoice` | `UseRecharge` / `DeclineRecharge` (`KEY-BW-270`) |
| — | `UseDefensiveModule` — swap two of your own units between skirmishes, once per battle |
| — | `UseInfestCommandCenterSwap` / `DeclineInfestCommandCenterSwap` |
| — | `ChooseForcedDestroyTarget`, `ChooseStartOfBattleForcedDestroyTarget` |
| — | `UseHeroStartOfBattleAbility` |

So a Brood War battle can stop somewhere the overlay cannot explain. Until these exist the console
panel is the way through, and `src/console/contextBanner.ts` already names the pause correctly
(`labelAbilityPause`).

**The ability-owner trap still applies**, and is now one indirection deeper: `AbilityPause.side` is
the ability **owner's** side; for `FORCED_DESTROY` and `SPAWN_BROODLING` the player who must choose
is that side's *opponent*. Derive the actor from whichever seat the candidate commands are legal
for, never from the pause's own `side`. `combatTypes.ts` documents this at length on the derived
field; the same warning now applies to the raw one.

**Mind Control on the map (board-tokens follow-up to #100):** a unit with `Unit.mindControlledBy`
set is split into its own unit group (`UnitGroup.mindControlledBy`) and drawn with the CONTROLLER's
mind-control marker beside the figure (`UnitGroupTokens.tsx`; Aldaris' or Tassadar's
`marker/special/mindcontrol.jpg`). It keeps its owner's colour — the marker is what says who
controls it, as on the physical board.

---

## 10. Not a gap, but adjacent

`GameOverFrame.resolution` carries *why* the game ended — thresholds, crossers, and which tiebreaker
decided it. `sc-console`'s `format/victory.ts` renders it, and the console panel and event feed both
use it. The live game-over screen could show the same explanation and currently does not. Small and
self-contained; fold it into whichever milestone touches that screen.
