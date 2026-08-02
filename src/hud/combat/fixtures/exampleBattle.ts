/**
 * exampleBattle — the hand-authored `CombatState` the debug menu opens (doc 06 §3).
 *
 * Milestone **E.1** owns this file and `exampleBattle.test.ts` beside it.
 *
 * ⚠ **E.1 is on the critical path for Wave 3, not an afterthought** (doc 08 §4): B.5 (unit slots)
 * and C.2 (card slots) have nothing to render without it.
 *
 * ## Why it lives here and not in `src/engine/fixtures/`
 *
 * `engine/fixtures/` is the shape `MockEngineClient` serves and `gameStore.seed()` consumes; adding
 * a battle to it would change mock-mode behaviour for **every existing surface**. This fixture is
 * read by exactly one thing: the debug trigger.
 *
 * ## What `EXAMPLE_BATTLE` contains (doc 06 §3.1) — sized to exercise the layout, not to look tidy
 *
 * | | Viewer (right, DEFENDER) | Opponent (left, ATTACKER) |
 * |---|---|---|
 * | Faction | Arcturus Mengsk / terran (matches the mock local player) | Aldaris / protoss (a real seeded opponent — see the CORRECTION below) |
 * | Units in the area | **5** (marine ×2, firebat, siegetank, wraith) | **3** (zealot ×2, dragoon) |
 * | ⇒ skirmishes | `min(5, 3)` = **3** — computed by `skirmishCount()`, **never hard-coded** | |
 * | Front line | 3 (one per row) | 3 (one per row) |
 * | Leftover units | **2**: one pre-placed as a row-1 supporter, one left in staging | **0** (forced — see CORRECTION below) |
 * | Cards placed | rows 0 and 1: standard + reinforcement, viewer side. Row 2: **standard only** on the viewer's side, **nothing** empty-outline for the missing reinforcement. Opponent cards are `null` on **every** row (see the honesty-rule note below) | |
 * | Hand | 5 real `CardId`s from the mock catalog's 0–6 combat range | count 4 (backs only) |
 * | Modules | 1 (`SUPPLY`) | 2 (`AIR_SUPPORT`, `RESEARCH_AND_DEVELOPMENT`) |
 *
 * Why each choice:
 *  - **5 v 3** is the canonical asymmetric shape (`CBT-BG-050`: the larger side always has the
 *    leftovers) — it is what the drag gesture is *for*, and it makes the derived skirmish count
 *    non-obvious enough that a hard-coded `3` would be visibly wrong.
 *  - **A pre-placed supporter** (row 1) proves `supportersBySide` really splits the flat list, and
 *    that a support slot renders something even before any drag happens.
 *  - **Row 2's asymmetric card state** is the only way to see all three card states (doc 05 §3) on
 *    one screen: a face-up viewer standard card, an empty viewer reinforcement outline, and an
 *    honestly-ambiguous opponent side (rendered as backs).
 *  - **Opponent card placements are `null` on every row, not just row 2.** This is not a shortcut —
 *    it is the honest shape doc 01 §5 describes: the engine redacts an opponent's placed cards
 *    before they ever reach `PlayerView`, so a real `BattleFrame` would show `null` there regardless
 *    of whether a card is actually placed. `CombatCardSlots` (C.2) must render the opponent side as
 *    card BACKS unconditionally — never an empty outline — which is exactly what makes row 2 read as
 *    "nothing" no differently from rows 0/1 on that side. Inventing fake opponent CardIds here would
 *    be a *dishonest* fixture, the opposite of doc 05 §3's rule.
 *  - **Different races per side** exercises `unitModelFor`'s race-keyed model resolution and
 *    per-owner colour — and would catch the class of bug that made a dragged unit render its race's
 *    *default* model (a real post-Iteration-4 defect, `docs/design/summarization.md`).
 *  - **The viewer is the DEFENDER**, deliberately. The obvious fixture makes the viewer the
 *    attacker; making them the defender is what actually tests README D3's claim that the screen
 *    never changes handedness. `exampleBattle.test.ts` asserts every viewer unit resolves to
 *    `sideOfUnit() === 'viewer'` while `state.viewer === state.defender` — README D3's real test.
 *  - `step` sits at `ASSIGN_SUPPORT` — the only point at which every visual element the ask names is
 *    simultaneously present (doc 01 §1): rows already paired, cards already on the table, and
 *    support still draggable. `awaiting: 'DEFENDER'` because the viewer (the defender here) is the
 *    side the prototype lets you interact with.
 *
 * > **CORRECTION (E.1).** Doc 06 §3.1's table and doc 07 §7 step 3 both describe this fixture as
 * > having, simultaneously, (a) the viewer (5 units) with 2 leftover units sitting in staging, ready
 * > to drag, **and** (b) "the opponent's pre-placed supporter". Both cannot be true at once, and this
 * > is not a fixture-authoring oversight — it is forced by `skirmishCount`'s own arithmetic
 * > (`state/combatModel.ts`, A.1, already shipped): `rowCount = min(eligible(attacker),
 * > eligible(defender))`, and a side's front line always consumes exactly `rowCount` of its own
 * > units. **The side whose eligible count equals `rowCount` (the smaller side) therefore always has
 * > zero leftover units** — it is a strict mathematical consequence of `min`, not a modelling choice,
 * > and no set of fixture numbers can put a positive leftover on both sides at once (verified by
 * > exhaustive case reasoning, not just this instance). In the 5 v 3 shape the doc itself specifies,
 * > the opponent (3 units, matching `rowCount`) is *always* the side forced to zero leftover.
 * >
 * > E.1 keeps the viewer's leftover (doc 07 §7 step 5 — "drag a unit out of the right staging
 * > area" — is the prototype's single most central affordance and the only one of the two that live
 * > script step actually exercises) and drops the opponent-side leftover. The supporter proving
 * > `supportersBySide` splits the flat list correctly is pre-placed on the **viewer's** side (row 1)
 * > instead. Doc 07 §7 step 3's "opponent's pre-placed supporter... on the left" will not be
 * > observable when that script is run against this fixture; everything else in that script holds.
 * > This is not part of E.1's actual acceptance table (doc 07 §3), which never mentions an opponent
 * > supporter — only doc 06 §3.1's descriptive table and doc 07 §7's narrative script do.
 *
 * > **CORRECTION (E.1, follow-up — the opponent player id).** The opponent was originally
 * > `'tassadar'`, a real leader slug (`state/factions.ts`) that is nonetheless **not** seeded in
 * > `engine/fixtures/playerView.ts`'s mock `players` list. B.6 and B.2 found the consequence live:
 * > `CombatStagingArea`'s colour resolve and `CombatHeader`'s name resolve both go through
 * > `owner -> gameStore.players.find(...)`, so an unseeded id degrades on every opponent tile
 * > (`raceColor(unit.race)` instead of a real per-player colour, and the raw id string `"tassadar"`
 * > instead of a display name) — correct, intentional fallback behaviour (doc 02 §2.2's own
 * > CORRECTION documents it), but not what a reviewer should see driving the one demo this iteration
 * > ships (doc 07 §9's definition of done: "real unit models and real card art"). The opponent is
 * > now **`'aldaris'`** — `ALDARIS` in `engine/fixtures/playerView.ts` (protoss, `colorIndex: 1`,
 * > `heroArt: '/assets/heroes/aldaris.png'`), a real seeded `PlayerSummary`. Protoss was kept (no
 * > unit/race changes needed) specifically so this swap costs one constant, not a reshuffle of the
 * > unit roster. The degrade paths above are unchanged and still correct — they are simply no longer
 * > what this fixture exercises by default.
 *
 * `exampleBattle.test.ts` asserts the invariants the RULES impose, which is cheap and catches a
 * fixture that would produce an *almost* right layout: `skirmishes.length === skirmishCount(...)`;
 * every unit appears **exactly once** across staging + front line + supporters (`CBT-BG-070`); every
 * `CardId` resolves in the mock catalog; viewer units land at positive x.
 */
import { cardId } from '../../../engine/types'
import type { CombatState } from '../combatTypes'

const VIEWER = 'arcturusmengsk' // matches the mock local player (engine/fixtures/playerView.ts)
const OPPONENT = 'aldaris' // a REAL seeded opponent (`ALDARIS` in engine/fixtures/playerView.ts's
// mock `players` list, protoss, colorIndex 1) — not an unseeded leader slug. See this file's
// "follow-up" CORRECTION above for why that distinction matters: an id absent from `players`
// degrades every opponent tile's colour/name in the live prototype, which is not what the one
// demo this iteration ships should exercise by default.

/** The default debug battle. `combatPanLimit === 0` for it (asserted in the test, guarded on
 *  A.3) — the whole battlefield fits, so no pan rail is shown. */
export const EXAMPLE_BATTLE: CombatState = {
  open: true,
  step: 'ASSIGN_SUPPORT',
  awaiting: 'DEFENDER',
  planetId: 'tarsonis',
  areaIndex: 0, // header displays "Area 1" (doc 02 §4: display = areaIndex + 1)
  attacker: OPPONENT,
  defender: VIEWER,
  viewer: VIEWER, // DEVIATION: the viewer is the DEFENDER — README D3's real test

  units: {
    'v-marine-1': { id: 'v-marine-1', owner: VIEWER, unitDefId: 'marine', race: 'terran', assist: false },
    'v-marine-2': { id: 'v-marine-2', owner: VIEWER, unitDefId: 'marine', race: 'terran', assist: false },
    'v-firebat-1': { id: 'v-firebat-1', owner: VIEWER, unitDefId: 'firebat', race: 'terran', assist: false },
    'v-siegetank-1': {
      id: 'v-siegetank-1',
      owner: VIEWER,
      unitDefId: 'siegetank',
      race: 'terran',
      assist: false,
    },
    'v-wraith-1': { id: 'v-wraith-1', owner: VIEWER, unitDefId: 'wraith', race: 'terran', assist: false },
    'o-zealot-1': { id: 'o-zealot-1', owner: OPPONENT, unitDefId: 'zealot', race: 'protoss', assist: false },
    'o-zealot-2': { id: 'o-zealot-2', owner: OPPONENT, unitDefId: 'zealot', race: 'protoss', assist: false },
    'o-dragoon-1': {
      id: 'o-dragoon-1',
      owner: OPPONENT,
      unitDefId: 'dragoon',
      race: 'protoss',
      assist: false,
    },
  },

  // Leftover viewer units: one pre-placed as a supporter (row 1, below), one left here to drag
  // (doc 07 §7 step 5). Opponent has none — see the CORRECTION above.
  staging: { viewer: ['v-wraith-1'], opponent: [] },

  skirmishes: [
    {
      attackerUnit: 'o-zealot-1',
      defenderUnit: 'v-marine-1',
      supportingUnits: [],
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      defenderCards: {
        standard: cardId(0),
        reinforcement: cardId(1),
        standardFromDeck: false,
        faceUp: true,
      },
    },
    {
      attackerUnit: 'o-zealot-2',
      defenderUnit: 'v-marine-2',
      // The pre-placed supporter proving `supportersBySide` splits the flat list (see the
      // CORRECTION above for why this sits on the viewer's side rather than the opponent's).
      supportingUnits: ['v-siegetank-1'],
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      defenderCards: {
        standard: cardId(2),
        reinforcement: cardId(3),
        standardFromDeck: false,
        faceUp: true,
      },
    },
    {
      attackerUnit: 'o-dragoon-1',
      defenderUnit: 'v-firebat-1',
      supportingUnits: [],
      // Opponent: null/null -> always renders as backs (the honesty rule, doc 05 §3).
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      // Viewer: a face-up standard card and a genuinely-missing (empty outline) reinforcement.
      defenderCards: {
        standard: cardId(4),
        reinforcement: null,
        standardFromDeck: false,
        faceUp: true,
      },
    },
  ],

  hands: { viewer: [0, 2, 4, 5, 6].map(cardId), opponentCount: 4 },

  modules: {
    viewer: [{ race: 'terran', type: 'SUPPLY' }],
    opponent: [
      { race: 'protoss', type: 'AIR_SUPPORT' },
      { race: 'protoss', type: 'RESEARCH_AND_DEVELOPMENT' },
    ],
  },

  // [Wave 2, W2.0 skeleton] `CombatState.resolvedRows` is required. **F.3 owns this file** and
  // rebuilds both fixtures to the START of a battle (doc 10 §2.1's F.3); W2.0 lands only this field,
  // because the green bar must pass on the skeleton alone (doc 10 §1's CORRECTION).
  resolvedRows: [],
}

/**
 * A second fixture with **eight** supporters stacked in one viewer row (row 0). Its only purpose is
 * to make the x-axis pan (doc 03 §5) reachable without hand-editing a fixture mid-review:
 * `combatPanLimit > 0` for it (asserted in the test, guarded on A.3, and derived rather than
 * hardcoded — see the CORRECTION below) and `=== 0` for `EXAMPLE_BATTLE`. The debug menu offers
 * both.
 *
 * This is the "rare event" the ask names, and **an affordance that can't be demonstrated will be
 * shipped broken.**
 *
 * Same viewer/opponent identity and 3-row shape as `EXAMPLE_BATTLE` (3 v 3 front line, so
 * `skirmishCount` is still 3 — only the support count changes); every viewer unit beyond the 3
 * front-liners is pre-placed as a row-0 supporter, so staging is empty and the wide row is visible
 * immediately on open, with nothing to hand-drag first.
 *
 * > **CORRECTION (E.1, follow-up — the supporter count, after A.3's camera-fit retune).** This
 * > fixture originally stacked 4 supporters, which was comfortably past doc 03 §5.1's then-measured
 * > 16:9 crossover of 3. A.3's live-smoke retune (`combatSceneLayout.ts`'s header, "SECOND PASS")
 * > backed the camera off from `COMBAT_CAMERA_DISTANCE_BASE` 7.2 to 9.6 to stop the near row
 * > clipping under the modules band — a deliberate, documented, and correct fix — but a camera 33%
 * > further away sees proportionally more ground, and the same doc 03 §5.1 comment now states the
 * > crossover moved to **6**. 4 supporters legitimately stopped panning (`combatPanLimit === 0`),
 * > which is not a fixture bug, just a fixture that was no longer wide enough.
 * >
 * > Widened to **8** — comfortably past 6 with margin, not flush against it, so the next tuning
 * > pass (doc 07 §8 R1 names more retunes as expected) is unlikely to silently swallow this
 * > fixture's purpose again. `exampleBattle.test.ts` no longer hardcodes "8" or "6" as the reason
 * > this passes: it derives the live crossover via `combatSlots`/`combatPanLimit` (the same
 * > `findPanCrossover` technique `combatHalfExtent.test.ts`'s D.4 suite uses) and asserts this
 * > fixture's widest row sits past it with margin, so a future retune fails loudly with a clear
 * > message instead of silently going green on a fixture that no longer demonstrates anything.
 */
export const EXAMPLE_BATTLE_WIDE: CombatState = {
  ...EXAMPLE_BATTLE,
  units: {
    'v-marine-1': { id: 'v-marine-1', owner: VIEWER, unitDefId: 'marine', race: 'terran', assist: false },
    'v-marine-2': { id: 'v-marine-2', owner: VIEWER, unitDefId: 'marine', race: 'terran', assist: false },
    'v-firebat-1': { id: 'v-firebat-1', owner: VIEWER, unitDefId: 'firebat', race: 'terran', assist: false },
    'v-siegetank-1': {
      id: 'v-siegetank-1',
      owner: VIEWER,
      unitDefId: 'siegetank',
      race: 'terran',
      assist: false,
    },
    'v-wraith-1': { id: 'v-wraith-1', owner: VIEWER, unitDefId: 'wraith', race: 'terran', assist: false },
    'v-goliath-1': {
      id: 'v-goliath-1',
      owner: VIEWER,
      unitDefId: 'goliath',
      race: 'terran',
      assist: false,
    },
    'v-ghost-1': { id: 'v-ghost-1', owner: VIEWER, unitDefId: 'ghost', race: 'terran', assist: false },
    // Four more real terran ids (verified in engine/fixtures/catalog.ts's buildTracks AND
    // scene/map/tokens/unitModels.ts's UNIT_MODEL_DEFS, same as every other unitDefId in this file)
    // added so the widest row reaches 8 supporters — see the CORRECTION above.
    'v-vulture-1': {
      id: 'v-vulture-1',
      owner: VIEWER,
      unitDefId: 'vulture',
      race: 'terran',
      assist: false,
    },
    'v-medic-1': { id: 'v-medic-1', owner: VIEWER, unitDefId: 'medic', race: 'terran', assist: false },
    'v-sciencevessel-1': {
      id: 'v-sciencevessel-1',
      owner: VIEWER,
      unitDefId: 'sciencevessel',
      race: 'terran',
      assist: false,
    },
    'v-valkyrie-1': {
      id: 'v-valkyrie-1',
      owner: VIEWER,
      unitDefId: 'valkyrie',
      race: 'terran',
      assist: false,
    },
    'o-zealot-1': { id: 'o-zealot-1', owner: OPPONENT, unitDefId: 'zealot', race: 'protoss', assist: false },
    'o-zealot-2': { id: 'o-zealot-2', owner: OPPONENT, unitDefId: 'zealot', race: 'protoss', assist: false },
    'o-dragoon-1': {
      id: 'o-dragoon-1',
      owner: OPPONENT,
      unitDefId: 'dragoon',
      race: 'protoss',
      assist: false,
    },
  },
  staging: { viewer: [], opponent: [] },
  skirmishes: [
    {
      attackerUnit: 'o-zealot-1',
      defenderUnit: 'v-marine-1',
      // Eight supporters stacked in this one row — the whole point of this fixture (widened from 4
      // after A.3's camera-fit retune moved the 16:9 pan crossover from 3 to 6 — see the
      // CORRECTION above).
      supportingUnits: [
        'v-siegetank-1',
        'v-wraith-1',
        'v-goliath-1',
        'v-ghost-1',
        'v-vulture-1',
        'v-medic-1',
        'v-sciencevessel-1',
        'v-valkyrie-1',
      ],
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      defenderCards: {
        standard: cardId(0),
        reinforcement: cardId(1),
        standardFromDeck: false,
        faceUp: true,
      },
    },
    {
      attackerUnit: 'o-zealot-2',
      defenderUnit: 'v-marine-2',
      supportingUnits: [],
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      defenderCards: {
        standard: cardId(2),
        reinforcement: cardId(3),
        standardFromDeck: false,
        faceUp: true,
      },
    },
    {
      attackerUnit: 'o-dragoon-1',
      defenderUnit: 'v-firebat-1',
      supportingUnits: [],
      attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
      defenderCards: {
        standard: cardId(4),
        reinforcement: cardId(5),
        standardFromDeck: false,
        faceUp: true,
      },
    },
  ],

  // [Wave 2, W2.0 skeleton] See `EXAMPLE_BATTLE`'s own note above — F.3 owns this file.
  resolvedRows: [],
}
