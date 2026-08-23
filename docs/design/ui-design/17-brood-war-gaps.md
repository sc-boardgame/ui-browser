# 17 — Brood War: what the live UI still does not have

**Status:** written 2026-08-23, alongside the `iteration17` wire catch-up to rulesEngine
`0e05081` (Brood War milestones BW1–BW10).

The wire catch-up is complete in all three client layers: the server serves the new engine, the
`sc-console` core speaks every new command / event / rejection / view field, and this repo compiles
and passes its full suite against them. **The browser console panel can already drive a full Brood
War game** — it is `COMMAND_SPECS`-driven, so all 33 new commands have a spec, a label, an editor
and a confirmation line.

What is missing is the *live map and HUD*. This document is the work list.

Its companion is `src/live/commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` table, which names the
surface each of the 33 new commands will need. That table is enforced by a drift alarm; this
document is the prose behind it.

---

## 1. What already works under Brood War

Worth stating first, because it is more than it looks:

| Thing | Status |
| --- | --- |
| The 8 Brood War units (Corsair, Dark Archon, Dark Templar, Medic, Valkyrie, Devourer, Infested Terran, Lurker) | **Done** — models present in `public/assets/models/units/`, all eight already in `unitModels.ts`'s registry with heights. They render on the map like any other unit. |
| The 2 unit overlays (Archon, Scourge — Brood War reprints their stats) | **Done** — `CatalogIndex` applies `broodWarUnitOverlays` when constructed with `{ broodWar: true }`. |
| Event cards | **Done** — `eventCardArtManifest.ts` already covers every one of the catalog's 70 event cards. |
| The 3 new module types (Defensive, Assist, Offensive) | **Data only** — they reach the catalog projection and the module-count chip; no art. |
| Every new command, event and rejection | **Console only** — see above. |

## 2. Missing: art and manifests

These are "a new thing of an existing type", and the source scans exist in `assets/!New/`. Each
needs the same hand-verification the existing manifests document in their own headers — opening the
images and matching them to catalog entries — so none of it is safely scriptable.

- **Brood War combat cards.** The catalog adds 4–7 `Standard` and 0–2 `Reinforcement` designs per
  faction. `cardArtManifest.ts` maps art by ORDINAL within a leader's folder and explicitly scopes
  itself to the base game's 18, calling files 19–20 out of scope. Source: `assets/!New/Cards
  processed/<Leader Colour>/Combat/`.
- **Brood War technology cards.** 10–12 new designs per faction. `projectCatalog` resolves
  technology art per printed COPY, not per design name, so each new copy needs its own entry.
  Source: `assets/!New/Cards processed/<Leader Colour>/Tech/`.
- **The 6 Brood War planets** (Avernus Station, Erebus Station, Gehenna Station, Hydrax, Moria,
  Paladino Belt). Art exists at `assets/!New/Planets/BW/`, and `erebusstation.jpg` is already in
  `public/assets/planets/`. Each also needs a `PLANET_MANIFEST` entry (area count, connector
  directions, area polygons) and a `planetIdMap.ts` entry — the manifest is hand-authored map data,
  not just an image.
- **The 8 Brood War buildings** and the **9 Brood War module variants** — building-track art and
  module markers.
- **The 42 Leadership cards** (18 Stage I, 12 Stage II, 12 Stage III). Source: `assets/!New/Cards
  processed/<Leader Colour>/Leadership/`.

## 3. Missing: genuinely new UI features

These are not "more of an existing thing" — each needs a surface that does not exist yet.

### 3.1 Leadership cards (engine BW3, BW10)
The largest piece. A simultaneous **secret** commit at a new Setup step
(`CHOOSE_STAGE_I_LEADERSHIP_CARDS`) and a new Regrouping step (`CHOOSE_LEADERSHIP_CARDS`), from a
pool scoped to your faction and the stage being resolved. Needs:
- a card picker showing printed card text, since the choice is not meaningful from a name alone;
- an honest "waiting on N others" state. `PendingLeadershipChoice.committed` is **redacted**: it
  carries only your own entry until the whole roster has committed, so the UI must read `awaiting`,
  never `committed.length`;
- a play-area row for `Player.leadershipCardsInPlayArea` — the cards whose effects are live;
- Emperor Arcturus I's extra resolution (choose starting planets, reassign the first player), which
  is committed together with the card.

### 3.2 Heroes (engine BW10)
`Player`'s hero figure is an ordinary unit carrying `heroFrom` (the Stage II card that granted it).
Needs: a hero marker distinct from the plain unit model (`public/assets/heroes/` has per-faction
portraits already); placement, respawn, retaliation and free-research prompts; and the
destroy-one-of-your-own-units-to-free-the-figure case (`HERO-BW-050`).

### 3.3 Board installations (engine BW4)
`GameState.installations` — Overmind, Warp Gate, Cerebrate, Infested Command Center. Needs area
markers, a placement gesture (an area click, like `PlaceBase`), and the Warp Gate's
end-of-Regrouping relocation prompt.

### 3.4 Guard tokens and the Defend order (engine BW6)
`GameState.guardTokens` needs area markers. The Defend order is the only sub-flow that opens during
the **Planning** phase — `Frame.DefendFrame` — so it needs its own Planning affordance rather than
riding the Execution overlays, and `PlanningFrame.usedDefendOrderThisPhase` gates it once per phase.

### 3.5 Resource tokens (engine BW2)
`Player.resourceTokens` is a mineral/gas count spendable as part of any payment. The `sc-console`
payment editor already edits both halves; the **build overlay's** worker-staging planner
(`buildPayment.ts`) deliberately never auto-spends a token, because spending one is a choice. The
overlay needs a token row for the player to make it.

### 3.6 Off-board unit holding areas (engine BW3, Decision D11)
`Unit.location` is a sealed union: Covert Operations and Conclave Fleet hold built units **off the
board, on the card**. `unitArea()` returns `undefined` for those, and `projectView` currently omits
them from the map's unit groups rather than inventing a position. They need somewhere to be drawn.

### 3.7 The Star order (engine BW5, Decision D13)
`OrderType.STAR`, granted only by *The Sons Of Korhal*. It currently projects as a `build` order
slot for want of marker art, and its two execution-time choices (`starEffectiveType`,
`starTreatAsSpecial`) have no affordance outside the console.

### 3.8 Per-area unit restrictions and strategic areas (engine BW1)
`AreaDef` gained `restriction` (`GROUND_ONLY`/`FLYING_ONLY`, `UNIT-BW-015`) and `strategic`
(`SPO-BW-037`). `projectView` still projects every area as `unitCategory: 'all'`; the scene has no
affordance for either.

### 3.9 The new combat pauses (engine BW8, BW9, BW10)
The Step 7 skirmish pipeline now parks on one tagged `AbilityPause` slot rather than a field per
keyword. `projectBattle` carries the raw pause through, and keeps `awaitingEndOfDestroyChoice` as
the derived `FORCED_DESTROY` view so every existing combat reader is unaffected — but the combat
overlay has **no prompt** for the other three kinds (`PRE_VALUE_FORCED_DESTROY`, `SPAWN_BROODLING`,
`COLLATERAL_DAMAGE`), nor for Recharge, the Defensive module swap, Infest Command Center, or a
hero's start-of-battle ability. A Brood War battle can therefore stop somewhere the overlay cannot
explain. Until those prompts exist, the console panel is the way through.

## 4. One thing that is not a gap

`GameOverFrame.resolution` replaced the bare `kind: VictoryKind` and now carries WHY the game ended
— thresholds, crossers, and which tiebreaker decided it. `sc-console`'s `format/victory.ts` renders
it, and the console panel and event feed both use it. The live game-over screen could show the same
explanation and currently does not; it is a small, self-contained improvement rather than a
blocker.
