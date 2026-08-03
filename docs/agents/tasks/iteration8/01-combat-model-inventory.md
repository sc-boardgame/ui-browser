# 01 — What combat actually is: the measured ground truth

Everything here was read out of the sibling repos at plan time. **File and line references are to
`../rulesEngine/` and `../ui-console/` as checked out beside this repo.** Nothing in this document
is designed; it is all measured, so that doc 02–06's design has something real to be faithful to.

Read this before the others. In particular §2 (the shape) and §4 (the skirmish count) are what the
prototype's store and layout are built to mirror.

---

## 1. The rulebook, in one screen

From `rulesEngine/docs/plans/m8-combat-core-plan.md` (the verbatim base-game rule inventory) and
`rulesEngine/docs/rules.md`:

- **`CBT-BG-010`** A battle occurs when the active player mobilizes units into an area containing
  enemy units. The active player is the **attacker**; the other is the **defender**. *There are
  exactly two sides. Combat is 1v1 by rule, which is why the viewport can hard-code two.*
- **`CBT-BG-020`** A battle is one or more **skirmishes**, each resolved by playing Combat cards.
- **`CBT-BG-040`** To establish skirmishes, the attacker collects **all** units in the contested area
  (both sides') and arranges them into skirmishes, each pairing **one attacking unit against one
  defending unit**. → *one row = one pairing = the ask's "each row is a skirmish".*
- **`CBT-BG-050`** The attacker must make **as many skirmishes as possible**, so the number of
  skirmishes equals the number of units on the **smaller side** (modulo Assist). → *this is the
  ask's "the amount of skirmish zones needed can be automatically calculated"; see §4.*
- **`CBT-BG-060`** Units paired into a skirmish are **front-line units**; leftover unpaired units are
  **supporting units**. → *the ask's "reinforcement/support units". The engine's word is
  **supporting**; the Figma's label reads "Reinforcement Unit". This plan uses **support unit**
  throughout and never "reinforcement unit" — "reinforcement" is reserved for the **card** type
  (`CBT-BG-110`), which is a genuinely different thing sitting in a different slot.*
- **`CBT-BG-070`** Every unit in a battle participates, as a front-line or a supporting unit.
- **`CBT-BG-080`/`090`** A supporting unit adds its printed support value to the **friendly**
  front-line unit in the skirmish it is assigned to. Its **controller** chooses which skirmish —
  any skirmish, and several may share one. → *this is exactly the ask's drag gesture: the player
  drags his own leftover units into whichever skirmish row he likes.*
- **`CBT-BG-100`** Normally only **one** player has supporting units (the bigger side); the sole
  exception is the Assist keyword.
- **`CBT-BG-110`** A Combat deck holds two card types: **standard** and **reinforcement**.
- **`CBT-BG-120`** Each player plays **exactly one standard** Combat card face-down to each skirmish.
- **`CBT-BG-130`** A **reinforcement** card may only be played *together with* a standard card in the
  same skirmish; never alone. → *two card slots per side per skirmish — the ask's "one combat card
  and behind that one reinforcement card", and the Figma's two card rectangles per side per row.*

The nine-step sequence (`BTL-BG-010`), which is `BattleStep`'s enum order verbatim:

| # | `BattleStep` | Rule | Prototype relevance |
|---|---|---|---|
| 1 | `PLACE_ORDER_TOKEN` | `BTL-BG-020` | none (no order token in the viewport) |
| 2 | `START_OF_BATTLE_ABILITIES` | `BTL-BG-030` | none |
| 3 | `DRAW_COMBAT_CARDS` | `BTL-BG-040` | none (hands are fixture-seeded) |
| 4 | `ESTABLISH_SKIRMISHES` | `BTL-BG-050`, `CBT-BG-040/050` | **the front-line pairing — the rows exist because of this step** |
| 5 | `ASSIGN_SUPPORT` | `BTL-BG-060`, `CBT-BG-080…100` | **the prototype's drag gesture** |
| 6 | `PLACE_COMBAT_CARDS` | `BTL-BG-070/080/120` | the card slots the prototype renders filled |
| 7 | `RESOLVE_SKIRMISHES` | `BTL-BG-130…200` | out of scope |
| 8 | `RESOLVE_SPLASH_DAMAGE` | `BTL-BG-240` | out of scope |
| 9 | `RESOLVE_RETREATS` | `BTL-BG-250…320` | out of scope (a retreat gesture already exists on the map — `live/hud/RetreatPicker.tsx`) |

**The prototype's fixture sits at step 5/6.** That is the only step at which every visual element the
ask names is simultaneously present: rows already paired (step 4 done), support units still loose in
the staging area (step 5 open), cards already on the table (step 6 shown as done, so the slots are
not empty rectangles).

---

## 2. The shape: `Frame.BattleFrame` and `Skirmish`

**Engine:** `rulesEngine/src/main/java/engine/state/Frame.java` (the `BattleFrame` record,
~line 352) and `engine/state/Skirmish.java`.

**Wire mirror, which is what a client actually sees:**
`ui-console/src/core/model/view.ts` — `interface BattleFrame` (~line 216) and `interface Skirmish`
(~line 146). This is the shape doc 06's store copies.

```ts
// ui-console/src/core/model/view.ts (measured, trimmed to what the prototype mirrors)
interface BattleFrame {
  '@kind': 'BattleFrame'
  step: BattleStep                 // the nine-value enum above
  awaiting: BattleSide | null      // which side owes the current step's input
  order: OrderId
  planet: PlanetId
  areaIndex: number                // -> the header title "Combat - Tarsonis Area 2"
  attacker: PlayerId
  defender: PlayerId
  skirmishes: Skirmish[]           // -> one row each, in array order
  pending: PendingBattleDecision | null
  battleWideDetector: BattleSide[]
  triggeredSplash: TriggeredSplash[]
  battleWideBonus: MapEntry<BattleSide, unknown>[]
  mustPlayCardsFirstFaceUp: BattleSide | null
}

interface Skirmish {
  attackerUnit: UnitId             // -> the attacker's front-line slot
  defenderUnit: UnitId             // -> the defender's front-line slot
  supportingUnits: UnitId[]        // BOTH sides in ONE flat list — see the note below
  attackerCards: CardPlacement
  defenderCards: CardPlacement
  splashTriggeredBy: BattleSide[]
}

interface CardPlacement {
  standard: CardId | null          // -> the inner card slot  (CBT-BG-120)
  reinforcement: CardId | null     // -> the outer card slot  (CBT-BG-130)
  standardFromDeck: boolean        // BTL-BG-080
  faceUp: boolean                  // M11.1 Advanced Reconnaissance / Parasite
}
```

> **CORRECTION (Wave-0 skeleton, iteration 8 — `CardPlacement.faceUp` is NOT on the wire).**
> Re-measured against `../ui-console/src/core/model/view.ts:135` with that checkout on `main`
> (H1-clean). The wire's `CardPlacement` has **exactly three** fields:
>
> ```ts
> export interface CardPlacement {
>   standard: CardId | null
>   reinforcement: CardId | null
>   standardFromDeck: boolean
> }
> ```
>
> There is no `faceUp`, and §5's "**`CardPlacement.faceUp`, which is never redacted**" bullet is
> therefore also wrong. The face-up concept exists one level up, on `BattleFrame` as
> `mustPlayCardsFirstFaceUp: BattleSide | null` (M11.1 — the side an Event card has constrained to
> reveal first), which is a *different* thing: a battle-wide constraint, not a per-placement flag.
>
> **What the prototype does about it.** Doc 05 §3's three-state card face is still the right design
> and the prototype must render all three states, so `faceUp` is kept on
> `hud/combat/combatTypes.ts`'s `CombatCardPlacement` as a **fixture field** — flagged there exactly
> the way `CombatUnit.assist` is (§4's box), and set by hand in `exampleBattle.ts`. **Part two must
> either derive it (from `mustPlayCardsFirstFaceUp` plus the resolution step) or get a real field
> added upstream**; it is the second projection gap this feature has, and the only one this
> correction adds to §4's count of one.
>
> Two smaller drifts found in the same read, neither of which changes any design:
> `BattleFrame` also carries `pendingAdaptiveDraw: AdaptiveStrategyDraw | null` (M11.2), absent from
> §2's trimmed listing; and the wire field this plan calls `planetId` is spelled `planet` on
> `BattleFrame` (doc 06 §1 renames it deliberately — same value, a `PlanetId` as a bare string).

**The one shape trap, and it matters for layout.** `Skirmish.supportingUnits` is a **single flat
list holding both sides' supporters**, not two lists. `Skirmish.java`'s own header explains why: the
only rule that cares which side a supporter belongs to is `CBT-BG-080`'s *"the **friendly** front-line
unit"*, which is answerable at read time by comparing the supporter's controller against
`attackerUnit`/`defenderUnit`'s — and the Assist exception (`CBT-BG-100`) needs exactly this
unsplit shape to represent both sides supporting one skirmish.

The viewport needs the split, because a supporter renders on its owner's side of the row. So there
is exactly one pure function that performs it:

```ts
// state/combatModel.ts
export function supportersBySide(sk: Skirmish, units: CombatUnitIndex): Record<CombatSide, UnitId[]>
```

Do **not** change the store's field to two lists. Keeping the flat field is what makes doc 06 §1's
"the later hookup is a projection swap" true, and `supportersBySide` is a three-line pure function
with its own colocated test.

`UnitId` carries its own `owner` (`UnitId.owner`, mirrored client-side — see the post-Iteration-6
`unitOwner()` note in `docs/design/summarization.md`), so the split needs no extra lookup table in
the live case. In the prototype the fixture's `UnitId`s carry `owner` for the same reason.

---

## 3. The 25 battle commands — none of which the prototype sends

**Source:** `rulesEngine/src/main/java/engine/command/Command.java`, and its wire mirror
`ui-console/src/core/model/commands.ts` (~lines 259–320).

Recorded here so the hookup iteration has its target list, and so no prototype milestone reaches for
one by accident (README D4).

| Step | Command | Payload | Would be driven by |
|---|---|---|---|
| 4 | `PairSkirmish` | `order, attackerUnit, defenderUnit` | dragging one unit onto an opposing one |
| 4 | `UnpairSkirmish` | `order, skirmishIndex` | dragging a front-line unit back out |
| 4 | `ConfirmArrangement` | `order` | a Confirm button |
| 5 | `AssignSupport` | `order, supportingUnit, skirmishIndex` | **the prototype's drag gesture** |
| 5 | `UnassignSupport` | `order, supportingUnit` | dragging a supporter back to staging |
| 5 | `ConfirmSupport` | `order` | a Confirm button |
| 6 | `PlaceStandardCard` | `order, skirmishIndex, card` | dragging a hand card to the inner slot |
| 6 | `PlaceReinforcementCard` | `order, skirmishIndex, card` | dragging a hand card to the outer slot |
| 6 | `PlaceCombatCardFromDeck` | `order, skirmishIndex` | clicking the deck |
| 6 | `UnplaceCombatCard` | `order, skirmishIndex, slot` (`STANDARD`\|`REINFORCEMENT`) | dragging a placed card back |
| 6 | `ConfirmCardPlacement` | `order` | a Confirm button |
| 7 | `ResolveSkirmish` | `order, skirmishIndex` | clicking a row |
| 7 | `ChooseSkirmishTarget` | `order, skirmishIndex, target` | a chooser popover |
| 7 | `ChooseEndOfDestroyUnitsCasualty` | `order, skirmishIndex, target` | a chooser popover |
| 7 | `WithdrawCloakedUnit` / `DeclineCloakWithdrawal` | `order, skirmishIndex[, destAreaIndex]` | a confirm dialog |
| 2 | `UseStartOfBattleAbility` / `UseConsume` / `PassStartOfBattleAbilities` / `UseEventCardStartOfBattleAbility` | various | step-2 UI |
| 8 | `ChooseSplashCasualty` | `order, target` | a chooser popover |
| 9 | `Retreat` | `order, units, route?, destAreaIndex` | **already exists on the map** (`live/hud/RetreatPicker.tsx`, Iteration 6 Stream A) |
| 9 | `UseRetreatEventCard` | `order, card, destAreaIndex` | step-9 UI |
| — | `UseAdaptiveStrategy` / `ChooseAdaptiveStrategyCard` | `order, skirmishIndex, …` | M11.2 event card |
| — | `DiscardCombatCards` | `cards` | hand-limit trim |

**Note for the hookup iteration, recorded now while it is fresh:** every one of these carries
`order: OrderId` — the Mobilize order that opened the battle, which `BattleFrame.order` supplies. A
future `live/combatGestures.ts` reads it off the frame; it is not a new lookup.

> **CORRECTION (a later task, closing the `awaitingCloakWithdrawal` chooser gap).** Row 7's
> `WithdrawCloakedUnit` / `DeclineCloakWithdrawal` entry predicted *"a confirm dialog"* — that is not
> what shipped, and reading the engine directly (rather than the field name) is why: neither command
> carries a `unit` field. `WithdrawCloakedUnit` carries only `order, skirmishIndex, destAreaIndex`
> (`ui-console/src/core/model/commands.ts:351-355`) — the endangered unit is named by the SERVER
> (`pending.awaitingCloakWithdrawal[side]`), and the player answers with a **destination area**, the
> same shape `Retreat` (row 9) already has, not a unit and not a yes/no confirm. It shipped as a
> HUD prompt (`hud/combat/CombatCloakWithdrawalPrompt.tsx`) that arms a click-an-area pick on the map
> (`scene/map/CloakWithdrawalDestinationMarkers.tsx`) plus a plain Decline button for
> `DeclineCloakWithdrawal` (which genuinely has no payload to choose and IS a one-click action) —
> reusing the map-pick mechanism `Retreat`'s own Iteration 10 R.1/R.2/R.3 work built, per the
> maintainer's explicit precedent on that command (*"'Choose where to retreat' should open the map
> instead of selectable buttons"*). Also worth recording here: `awaitingCloakWithdrawal`'s key names
> the ACTOR directly (verified against `BattleDecider.java:1503-1519`/`:349-353`/`:2465-2482`) — it
> does **not** share the owner-vs-actor inversion `awaitingEndOfDestroyChoice` (the sibling facet)
> has, so no side-flipping logic was needed or added.

---

## 4. Deriving the skirmish count — the ask's "see rulesEngine"

**Source:** `rulesEngine/src/main/java/engine/query/BattleQuery.java`, `frontLineEligibleCount`
(~line 120) and `arrangementComplete` (~line 136):

```java
private static int frontLineEligibleCount(state, catalog, frame, controller) {
    List<UnitId> all = unitsInContestedArea(state, frame, controller);
    long nonAssistCount = all.stream().filter(id -> !hasAssist(catalog, id)).count();
    if (nonAssistCount > 0) return (int) nonAssistCount;   // KEY-BG-080
    return all.isEmpty() ? 0 : 1;                          // KEY-BG-100
}

public static boolean arrangementComplete(state, catalog, frame) {
    return frame.skirmishes().size()
        == Math.min(frontLineEligibleCount(..., frame.attacker()),
                    frontLineEligibleCount(..., frame.defender()));
}
```

So the count is **`min(eligible(attacker), eligible(defender))`**, where a side's eligible count is
its non-Assist unit count, or `1` if *every* one of its units has Assist (and `0` if it has none at
all). `KEY-BG-100`'s all-Assist exception falls out of the `min` automatically — `BattleQuery`'s own
comment makes that point explicitly, and the prototype's port keeps the comment.

**The prototype ports this as one pure function**, in `state/combatModel.ts`:

```ts
/** CBT-BG-050 / KEY-BG-080 / KEY-BG-100 — ported verbatim from
 *  rulesEngine .../query/BattleQuery.java's frontLineEligibleCount + arrangementComplete.
 *  The ONLY rule this prototype derives client-side (README D4). */
export function frontLineEligibleCount(units: CombatUnit[]): number
export function skirmishCount(attackerUnits: CombatUnit[], defenderUnits: CombatUnit[]): number
```

`CombatUnit` carries an `assist: boolean`.

> **Measured gap, recorded for part two.** `UnitDef.assist: boolean` **does** exist upstream —
> `ui-console/src/core/model/catalog.ts:114`, added with schemaVersion 35 as *"the actual
> discriminator for the five units"* that print Assist (see `docs/design/summarization.md`'s
> post-Iteration-6 wire-mirror paragraph). It is **not** mapped into this repo's own projected
> catalog: neither `src/engine/types.ts` nor `src/live/projection/projectCatalog.ts` carries it
> today (grepped at plan time — zero hits for `assist` anywhere under `src/`).
>
> The **prototype** does not care: `assist` is a plain field on the fixture's `CombatUnit`
> (doc 06 §1), set `false` everywhere, and the `KEY-BG-100` branch is covered by unit tests alone —
> no Assist unit ever needs to be on screen.
>
> **Part two will need one additive line in `projectCatalog.ts`** to map it through. That is the
> only projection gap this whole feature has (contrast Iteration 7, which had six). It is named
> here so it is discovered now rather than mid-hookup.

> **CORRECTION (Wave-0 skeleton, iteration 8 — the grep claim is stale; the conclusion is not).**
> Doc 08 §7's verify row for this box reads *"`grep -rn assist src/` — expected: **no hits**. If
> there are hits, the gap closed upstream."* Re-run at Wave 0: there **are** hits, and the gap has
> **not** closed. `src/live/projection/unitDefSpaces.test.ts:45` and
> `src/live/projection/projectCatalog.test.ts:330` construct **wire-shaped** `UnitDef` literals that
> include `assist: false` — they are fixtures typed against `sc-console/core`, not this repo's
> projection. The substantive claim holds, re-verified directly: `grep -n assist src/engine/types.ts
> src/live/projection/projectCatalog.ts` returns **nothing**. So the box stands as written; only its
> parenthetical grep recipe was too broad. Use the two-file grep above instead.
>
> (Also above, and not a correction: `CombatCardPlacement.faceUp` is a **second** fixture field of
> the same kind — see the CORRECTION in §2. This box's "only projection gap this whole feature has"
> is now two.)

Test file: `state/combatModel.test.ts`. Cases, at minimum:

| Case | attacker | defender | expected |
|---|---|---|---|
| symmetric | 3 non-assist | 3 non-assist | 3 |
| asymmetric (the interesting one — 2 supporters left over) | 5 non-assist | 3 non-assist | 3 |
| all-assist side | 4 all-assist | 3 non-assist | 1 |
| both all-assist | 2 all-assist | 5 all-assist | 1 |
| empty side | 0 | 3 | 0 |

The last row is why the viewport must render a zero-skirmish battle without throwing (doc 03 §3.4).

---

## 5. What the wire already gives a client, and what it doesn't

**Already there, needing no upstream work:**

- The full `BattleFrame`, projected onto `PlayerView.state.flow.stack`, reachable with
  `findFrame(view, 'BattleFrame')` (`ui-console/src/core/model/view.ts`).
- Per-skirmish card placements, **already viewer-redacted** by the engine
  (`engine.view.PlayerView.of`'s `withoutHiddenBattleCards`, which redacts only `skirmishes`). The
  console's own `format/battle.ts` documents the consequence precisely: for a side you don't
  control, `standard: null` is ambiguous between *not yet placed* and *placed but hidden*. **The
  viewport inherits this ambiguity and must render it honestly** — a hidden slot shows a card
  **back**, never an empty slot (doc 05 §3).
- ~~`CardPlacement.faceUp`, which is never redacted — face-up-ness is not itself a secret.~~
  **Wrong — see §2's CORRECTION. There is no such wire field.** The prototype carries `faceUp` as a
  fixture field; part two must derive it or get it added upstream.
- `BattleFrame.awaiting`, the side that owes the current step's input.

**Not there:** one field, and the prototype does not need it — `UnitDef.assist`, which is on the
**wire** (`sc-console/core`) but not mapped into this repo's projected catalog. See §4's box.

Every *other* field the ask's layout needs is already projected. That is a genuinely unusual position
for this repo (contrast Iteration 7, half of which was projection plumbing) and it is worth stating:
**iteration 8 part two will need zero upstream `rulesEngine` changes for layout**, and exactly one
additive line in this repo's own `projectCatalog.ts`. It will need more only for combat-card art coverage
beyond what `live/projection/cardArtManifest.ts` already verifies — and that manifest already
covers all 6 leaders × 18 combat-card designs (see `projectCatalog.ts`'s `combatCardArtById`).

---

## 6. What the console already renders, and why the viewport is not it

`ui-console/src/core/format/battle.ts` (`buildBattle`) is the existing combat UI: a step banner, a
seven-column aligned text table (`#`, attacker, defender, support, cards A, cards D, splash), a
pending-decision footer and a splash footer. This repo surfaces it as the console panel's `battle`
screen (`src/console/screenList.ts:22`, `screenBuilders.ts:58`, auto-selected by
`screenSelection.ts:33` whenever the top frame is a `BattleFrame`).

It is **read-only**; every battle *command* goes through the console's generic `DoMenu`. That is
precisely the maintainer directive iteration 6 was built around — *"the console should not be
required anymore in a finished game"* — applied to the last subsystem that still requires it.

**The console screen stays exactly as it is.** It is not deleted, not redirected, not modified by
this iteration. It remains the debugging ground-truth view, the same way the console's `overview`
screens survived every map feature that superseded them.

---

## 7. Assets that already exist for this (checked on disk)

| Asset | Path | Count |
|---|---|---|
| Combat card faces, mock | `public/assets/cards/combat/0.jpg … 6.jpg` | 7 |
| Combat card faces, per leader | `public/assets/cards/combat/<leader>/1.jpg … 18.jpg` | 6 × 18 |
| Card backs, per leader | `public/assets/cards/back/<leader>.{jpg,png}` | 6 |
| Generic card back | `public/assets/cards/back/genericcardbg.jpg` | 1 |
| Unit models | `public/assets/models/units/*.obj` | 35 (full roster) |
| Module marker fronts | `public/assets/markers/modules/<leader>/*-front.png` | 3 per leader |

Nothing new needs to be sourced or committed. The combat-card art resolution path is already built
and verified both ways (`live/projection/cardArtManifest.ts` + its exhaustiveness test); the mock
fixture catalog already assigns `art: '/assets/cards/combat/<id>.jpg'` for ids 0–6
(`src/engine/fixtures/catalog.ts:77`), which is exactly what the prototype's fixture hand reuses.

The **background** is the one asset that does not exist, and it is deferred by the ask itself
(README D5).
