/**
 * exampleBattle — the hand-authored `CombatState` the debug menu opens (doc 06 §3), rebuilt to the
 * **start** of a battle for Iteration 8 wave 2's item 1 (doc 09 §0's ask, verbatim: *"No units or
 * combat cards should be placed by default, all units should be in the staging areas."*).
 *
 * Milestone **F.3** owns this file and `exampleBattle.test.ts` beside it this wave (part one's owner
 * was E.1 — see the wave-2 CORRECTION below for what changed and why).
 *
 * ## Why it lives here and not in `src/engine/fixtures/`
 *
 * `engine/fixtures/` is the shape `MockEngineClient` serves and `gameStore.seed()` consumes; adding
 * a battle to it would change mock-mode behaviour for **every existing surface**. This fixture is
 * read by exactly one thing: the debug trigger.
 *
 * ## What `EXAMPLE_BATTLE` contains now — the opening of turn 1, not a mid-battle snapshot
 *
 * | | Viewer (right, DEFENDER) | Opponent (left, ATTACKER) |
 * |---|---|---|
 * | Faction | Arcturus Mengsk / terran (matches the mock local player) | Aldaris / protoss (a real seeded opponent — see the CORRECTION below) |
 * | Units in the area | **5** (marine ×2, firebat, siegetank, wraith) — **all five** sit in `staging.viewer` | **3** (zealot ×2, dragoon) — **all three** sit in `staging.opponent` |
 * | ⇒ skirmishes | `min(5, 3)` = **3** rows, computed by `skirmishCount()`, **never hard-coded** | |
 * | Front line | **empty in every row** — `attackerUnit`/`defenderUnit` both `null` (doc 09 §3.2's widened type) | |
 * | Supporters | **none placed** — `supportingUnits: []` on every row | |
 * | Cards placed | **none anywhere** — every placement is `{ standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }` | |
 * | Hand | 5 real `CardId`s from the mock catalog's 0–6 combat range (something to drag once step 6 opens) | count 4 (backs only) — no real ids any more, see the CORRECTION below |
 * | Modules | 1 (`AIR_SUPPORT`) | 1 (`AIR_SUPPORT`) — item 8 (doc 10 §2.8) filters the combat strip to air support only, so this fixture stops seeding module types G.4's filter will never show |
 * | `step` / `awaiting` | `ESTABLISH_SKIRMISHES` / **`DEFENDER` — deliberately STALE**, see below | |
 * | `resolvedRows` | `[]` | |
 *
 * Why each choice:
 *  - **5 v 3** is the canonical asymmetric shape (`CBT-BG-050`: the larger side always has the
 *    leftovers) — it is what the drag gesture is *for*, and it makes the derived skirmish count
 *    non-obvious enough that a hard-coded `3` would be visibly wrong.
 *  - **Different races per side** exercises `unitModelFor`'s race-keyed model resolution and
 *    per-owner colour — and would catch the class of bug that made a dragged unit render its race's
 *    *default* model (a real post-Iteration-4 defect, `docs/design/summarization.md`).
 *  - **The viewer is the DEFENDER**, deliberately. The obvious fixture makes the viewer the
 *    attacker; making them the defender is what actually tests README D3's claim that the screen
 *    never changes handedness. `exampleBattle.test.ts` asserts every viewer unit resolves to
 *    `sideOfUnit() === 'viewer'` while `state.viewer === state.defender` — README D3's real test.
 *    Under wave 2's hot seat (doc 09 §2.3) this also puts the previously-untested LEFT panel on the
 *    critical path of turn 1: turn 1 (`ESTABLISH_SKIRMISHES`) is driven by the ATTACKER, who sits on
 *    the left here.
 *
 * ### ⚠⚠ The deliberately stale `awaiting` — a live negative control (doc 09 §1.2)
 *
 * The engine never emits `Event.BattleSideAwaited` on entry to `ESTABLISH_SKIRMISHES` (nor to
 * `RESOLVE_SKIRMISHES`), so `BattleFrame.awaiting` is left over from whatever earlier step last set
 * it, and names the **wrong** side throughout both steps (doc 09 §1.2, `state/combatModel.ts`'s
 * `actingBattleSide` header). This fixture ships exactly that stale value — `'DEFENDER'` — rather
 * than the "obviously correct" `'ATTACKER'`, so it is a **live negative control**: any code path that
 * reads `state.awaiting` directly instead of going through `actingBattleSide(s)`/`actingSide(s)` gets
 * the WRONG actor from this very fixture, not only from `combatModel.test.ts`'s synthetic cases.
 * `exampleBattle.test.ts`'s `'the fixture's own stale awaiting does not fool actingBattleSide/actingSide'`
 * test is that control: it asserts `actingBattleSide(EXAMPLE_BATTLE) === 'ATTACKER'` and
 * `actingSide(EXAMPLE_BATTLE) === 'opponent'` **despite** `EXAMPLE_BATTLE.awaiting === 'DEFENDER'`.
 *
 * > **CORRECTION (wave 2, F.3).** This file previously (part one, milestone E.1) shipped a
 * > MID-BATTLE snapshot: front lines already paired in all three rows, one supporter pre-placed
 * > (row 1), three rows of cards on the viewer's side showing all three card-face states, and
 * > `step: 'ASSIGN_SUPPORT'`. Item 1 (doc 09 §0) asks for the opposite — nothing placed, every unit
 * > in staging, `step` at the flow's start (`ESTABLISH_SKIRMISHES`) — so both fixtures below are
 * > rebuilt accordingly. The two follow-up CORRECTION blocks under this one (E.1's "leftover
 * > units"/opponent-zero-leftover tension and row 2's three-card-state narrative) describe a fixture
 * > shape this file **no longer ships**; they are kept as history for anyone reading the git log, not
 * > as current behaviour — the shape they describe simply cannot exist any more, because nothing is
 * > placed at open. `modules` is also narrowed to `AIR_SUPPORT` only, matching item 8's filter
 * > (doc 10 §2.8, G.4): the other two module types this fixture used to seed (`SUPPLY`,
 * > `RESEARCH_AND_DEVELOPMENT`) are G.4's own hand-built test state's job to exercise, not this
 * > shared debug fixture's — G.4's filter will never render them from here anyway.
 * >
 * > **What "wide" means now (`EXAMPLE_BATTLE_WIDE`).** The pre-wave-2 wide fixture proved its point
 * > by shipping 8 supporters *already stacked* in row 0 at open. That is no longer legal under item
 * > 1 — nothing may be placed at open, wide fixture included — so at rest `EXAMPLE_BATTLE_WIDE`'s
 * > `combatPanLimit` is **0**, same as the narrow fixture's, because neither has anything placed yet.
 * > "Wide" is now a property of the fixture's ROSTER (its viewer roster is 11 units vs the narrow
 * > fixture's 5 — 3 front-line-eligible plus 8 leftover, once arranged) rather than of its resting
 * > state. `exampleBattle.test.ts` proves the roster still
 * > earns the name by constructing a test-local "arranged" variant — every staged unit paired/stacked
 * > exactly as the old at-rest fixture had them — and asserting `combatPanLimit > 0` on THAT, while
 * > the same construction applied to `EXAMPLE_BATTLE`'s narrower roster stays at `0`. See that test
 * > file's `arrangedForWidthTest` for the construction and its own header for why it builds the
 * > placed `CombatState` directly rather than driving it through `combatStore`'s actions: F.2 (which
 * > owns `pairSkirmish`/`confirmPhase`/the rest of the store's new phase actions) had not landed as
 * > of this milestone, and even once it has, driving a geometry probe through six confirm-gated turns
 * > of store actions would make a one-property assertion depend on five other milestones' code.
 *
 * > **CORRECTION (wave 2, K.2, HISTORICAL — reversed by the maintainer-requirement CORRECTION
 * > directly below) — `hands.opponentCount` alone left turn 4 undriveable; `hands.opponent` closed
 * > the gap.** F.2's own report flagged this: turn 4 (`PLACE_COMBAT_CARDS`, doc 09 §1.3) is opened by
 * > whoever `COMBAT_STEP6_FIRST_PLACER` (`'ATTACKER'`) names, and this fixture makes the OPPONENT the
 * > attacker — so under the hot seat, the very first card-placement turn belonged to a side this file
 * > used to represent as a bare count, with nothing to drag. `EXAMPLE_BATTLE.hands` used to also
 * > carry `opponent: CardId[]` for exactly that hot-seat drag source. Kept here, in the past tense,
 * > only so a future reader understands why the field ever existed.
 * >
 * > **CORRECTION (this task — maintainer requirement): `hands.opponent` is DELETED, and turn 4 is
 * > simply undriveable from THIS client again — correctly so.** *"The current player is always on
 * > the right side — therefore we only need to be able to drag and drop cards from the right hand."*
 * > There is no more hot seat to serve: a real second client, on its own turn, drives its own
 * > `PLACE_COMBAT_CARDS`. `EXAMPLE_BATTLE.hands` is back to `{ viewer, opponentCount }` only —
 * > `CombatHands.tsx` renders the opponent cluster as exactly `opponentCount` `<CardBack>`s, as it
 * > always has, and now never offers it as a drag source either, in any mode or phase.
 *
 * > **CORRECTION (this task — mock-mode step 6 was hard-deadlocked; `EXAMPLE_BATTLE_ATTACKER_VIEW`
 * > below unblocks it).** The CORRECTION directly above closes DEVIATION 5 correctly, but it has a
 * > side effect nobody had traced through: `PLACE_COMBAT_CARDS` opens with
 * > `awaiting: COMBAT_STEP6_FIRST_PLACER` (`'ATTACKER'`, `combatStore.ts:501`), and `EXAMPLE_BATTLE`
 * > makes the viewer the DEFENDER (by design — see the wave-2 CORRECTION above). So the very first
 * > card-placement turn belongs to `actingSide(state) === 'opponent'`, and `CombatHands.tsx` (this
 * > task's other correction, Part 1) never offers the opponent cluster as a drag source, in any mode
 * > or phase — only the screen-right ("viewer") cluster drags. Result: nothing in the fixture is
 * > draggable at step 6, `cardPlacementComplete(state, 'ATTACKER')` can never become true, and the
 * > maintainer could not test card placement AT ALL in mock mode. This was not a bug in either
 * > correction — `EXAMPLE_BATTLE` staying defender-viewer is what proves README D3 (see the wave-2
 * > CORRECTION above), and "only the right hand drags" is the maintainer's own explicit rule — it was
 * > a gap between the two: nothing let a reviewer drive the ATTACKER's half of step 6 from this
 * > client.
 * >
 * > The fix is **not** to touch `EXAMPLE_BATTLE`: `README D3`'s only test is a viewer-as-defender
 * > battle, and reversing it would delete the one fixture that catches a handedness regression. Nor
 * > is it to resurrect `hands.opponent`/a hot seat (the correction directly above is correct: a real
 * > second client drives its own turn). Instead, `EXAMPLE_BATTLE_ATTACKER_VIEW` below is a THIRD debug
 * > menu item — "Open combat view (as attacker)" — that opens the identical battle with the viewer
 * > sitting in the attacker's seat instead, so a reviewer can drive either half of step 6 from this
 * > one client by picking the appropriate menu item. See that export's own doc comment for exactly
 * > what has to flip and why, and `TopBar.tsx`'s header for the third menu item.
 *
 * > **CORRECTION (E.1, historical — superseded by the wave-2 CORRECTION above; the tension it
 * > describes can no longer arise because nothing is pre-placed).** Doc 06 §3.1's table and doc 07
 * > §7 step 3 both described this fixture as having, simultaneously, (a) the viewer (5 units) with 2
 * > leftover units sitting in staging, ready to drag, **and** (b) "the opponent's pre-placed
 * > supporter". Both could not be true at once, and that was not a fixture-authoring oversight — it
 * > was forced by `skirmishCount`'s own arithmetic (`state/combatModel.ts`, A.1): `rowCount =
 * > min(eligible(attacker), eligible(defender))`, and a side's front line always consumed exactly
 * > `rowCount` of its own units, so **the side whose eligible count equalled `rowCount` (the smaller
 * > side) always had zero leftover units**. E.1 kept the viewer's leftover and pre-placed the proving
 * > supporter on the viewer's side (row 1) instead of the opponent's. None of this is observable any
 * > more: nothing is pre-placed on either side today.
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
 * every unit appears **exactly once** across staging (front line + supporters are always empty at
 * open, so today that reduces to "every declared unit is in staging exactly once", but the test still
 * checks all three buckets so it keeps failing loudly if that ever stops being true); every `CardId`
 * resolves in the mock catalog; viewer units land at positive x; and `actingBattleSide`/`actingSide`
 * resolve correctly despite the fixture's own stale `awaiting`.
 */
import { cardId } from '../../../engine/types'
import type { CombatState } from '../combatTypes'

const VIEWER = 'arcturusmengsk' // matches the mock local player (engine/fixtures/playerView.ts)
const OPPONENT = 'aldaris' // a REAL seeded opponent (`ALDARIS` in engine/fixtures/playerView.ts's
// mock `players` list, protoss, colorIndex 1) — not an unseeded leader slug. See this file's
// "follow-up" CORRECTION above for why that distinction matters: an id absent from `players`
// degrades every opponent tile's colour/name in the live prototype, which is not what the one
// demo this iteration ships should exercise by default.

/** Three fully-empty skirmish rows — `skirmishCount(attackerUnits, defenderUnits) === 3` for both
 *  fixtures below (5v3 and 11v3 both floor to `min(_, 3)`). Shared so the two fixtures cannot
 *  silently drift out of sync on row shape. */
function emptyRow() {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
    defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
  }
}

/** The default debug battle. Nothing placed (item 1, doc 09 §0): every unit sits in its owner's
 *  staging area, every row is empty, no cards are on the table. `combatPanLimit === 0` for it at
 *  open (asserted in the test, guarded on A.3) — so does `EXAMPLE_BATTLE_WIDE`'s, for the same
 *  reason (nothing is placed yet on either fixture); see this file's wave-2 CORRECTION above for
 *  what "wide" means now that neither fixture starts panned. */
export const EXAMPLE_BATTLE: CombatState = {
  open: true,
  step: 'ESTABLISH_SKIRMISHES',
  // Deliberately STALE (doc 09 §1.2) — see the header's negative-control note. `ATTACKER` is the
  // side that actually acts; do not "fix" this to the correct value.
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

  // Item 1: every unit starts in its owner's staging area, nothing pre-placed on either side.
  staging: {
    viewer: ['v-marine-1', 'v-marine-2', 'v-firebat-1', 'v-siegetank-1', 'v-wraith-1'],
    opponent: ['o-zealot-1', 'o-zealot-2', 'o-dragoon-1'],
  },

  skirmishes: [emptyRow(), emptyRow(), emptyRow()],

  // `opponentCount` only — see this file's CORRECTION above: `hands.opponent` (DEVIATION 5) is
  // deleted, so turn 4 opening on the OPPONENT here is simply undriveable from this client, which is
  // now correct (a real second client would drive its own turn).
  hands: { viewer: [0, 2, 4, 5, 6].map(cardId), opponentCount: 4 },

  modules: {
    // Item 8 (doc 10 §2.8): the combat strip shows AIR_SUPPORT only, so this fixture stops seeding
    // module types G.4's own filter will never render from here.
    viewer: [{ race: 'terran', type: 'AIR_SUPPORT' }],
    opponent: [{ race: 'protoss', type: 'AIR_SUPPORT' }],
  },

  resolvedRows: [],
}

/**
 * A second fixture whose ROSTER carries **eight more viewer units** than `EXAMPLE_BATTLE`'s, so that
 * once they are arranged the battlefield is wide enough to pan (doc 03 §5) — see the wave-2
 * CORRECTION on this file's header for why that claim is now about the roster rather than about this
 * object's resting state. Nothing is placed here either: `staging.viewer` carries all 11 viewer
 * units, `staging.opponent` all 3 opponent units, every row is empty, exactly like `EXAMPLE_BATTLE`.
 * The debug menu offers both.
 *
 * This is the "rare event" the ask names, and **an affordance that can't be demonstrated will be
 * shipped broken** — `exampleBattle.test.ts` demonstrates it by constructing a test-local "arranged"
 * variant (`arrangedForWidthTest`) rather than by pre-placing anything here.
 *
 * Same viewer/opponent identity and 3-row shape as `EXAMPLE_BATTLE` (3 v 3 front line once arranged,
 * so `skirmishCount` is still 3 — only the roster size changes).
 *
 * > **CORRECTION (E.1, historical — the supporter count, after A.3's camera-fit retune).** This
 * > fixture originally stacked 4 supporters at rest, which was comfortably past doc 03 §5.1's
 * > then-measured 16:9 crossover of 3. A.3's live-smoke retune (`combatSceneLayout.ts`'s header,
 * > "SECOND PASS") backed the camera off from `COMBAT_CAMERA_DISTANCE_BASE` 7.2 to 9.6, which moved
 * > the crossover to **6** (same doc 03 §5.1 comment). The roster was widened to **8** extra viewer
 * > units, comfortably past 6 with margin — still true today, now proven by the arranged-variant test
 * > described in the wave-2 CORRECTION above instead of by anything pre-placed in this object.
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
    // added so the arranged roster reaches 8 extra supporters — see the CORRECTION above.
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

  // Item 1: nothing placed here either — all 11 viewer units + all 3 opponent units start staged.
  staging: {
    viewer: [
      'v-marine-1',
      'v-marine-2',
      'v-firebat-1',
      'v-siegetank-1',
      'v-wraith-1',
      'v-goliath-1',
      'v-ghost-1',
      'v-vulture-1',
      'v-medic-1',
      'v-sciencevessel-1',
      'v-valkyrie-1',
    ],
    opponent: ['o-zealot-1', 'o-zealot-2', 'o-dragoon-1'],
  },

  skirmishes: [emptyRow(), emptyRow(), emptyRow()],

  resolvedRows: [],
}

/**
 * `EXAMPLE_BATTLE_ATTACKER_VIEW` — `EXAMPLE_BATTLE`, with the viewer moved to the ATTACKER's seat
 * (`OPPONENT`, i.e. Aldaris/protoss) instead of the DEFENDER's (`VIEWER`, i.e. Arcturus
 * Mengsk/terran). This is the third debug menu item ("Open combat view (as attacker)",
 * `hud/top/TopBar.tsx`) that this task adds to unblock mock-mode step 6 — see this file's own
 * CORRECTION above for the full diagnosis of the deadlock it fixes.
 *
 * Derived from `EXAMPLE_BATTLE` by spreading it and overriding **only** the fields that are keyed on
 * the SCREEN axis (`CombatSide` — `viewer`/`opponent`) rather than on the battle axis
 * (`CombatBattleSide` — `ATTACKER`/`DEFENDER`, `combatModel.ts`'s `viewerBattleSide` header). Moving
 * `viewer` from the defender's player id to the attacker's flips what `sideOfUnit`/`playerIdForSide`
 * compute for every unit and every screen-keyed field, so anything keyed by `CombatSide` has to flip
 * WITH it or the fixture becomes internally inconsistent (a unit rendered on one screen side with its
 * staging tile still sitting under the other side's cluster). `attacker`, `defender`, `units`,
 * `skirmishes`, `resolvedRows`, `step`, `awaiting`, `planetId`, `areaIndex` and `open` are BATTLE-axis
 * or battle-independent — none of them mention `viewer`/`opponent` — so they carry over unchanged;
 * `exampleBattle.test.ts` pins that this and `EXAMPLE_BATTLE` still agree on all of those.
 *
 * What actually has to flip, and why:
 *
 *  - **`viewer`** → `OPPONENT`. The one field that names the seat change; everything else below is a
 *    consequence of this one line, not an independent choice.
 *  - **`staging`** → `{ viewer: EXAMPLE_BATTLE.staging.opponent, opponent: EXAMPLE_BATTLE.staging.viewer }`.
 *    `staging` is `Record<CombatSide, string[]>` (screen-keyed, `combatTypes.ts`), not
 *    `Record<CombatBattleSide, ...>` — the marine/firebat/siegetank/wraith roster (owned by `VIEWER`,
 *    now the DEFENDER-on-the-left) must live under `staging.opponent` once the viewer flips, and the
 *    zealot/dragoon roster (owned by `OPPONENT`, now the ATTACKER-on-the-right) must live under
 *    `staging.viewer`. Getting this wrong would not throw — `sideOfUnit` never consults `staging` —
 *    but it would silently desync the staging clusters from the units actually rendered there, which
 *    is exactly the "almost right" failure mode `exampleBattle.test.ts`'s "every declared unit sits
 *    in its owner's staging area" check (computed via `sideOfUnit`, not copied from the source
 *    fixture) exists to catch. Both arrays are the SAME array objects `EXAMPLE_BATTLE` holds, not
 *    copies — `EXAMPLE_BATTLE_WIDE`'s own `hands`/`modules` inheritance above already established that
 *    sharing is safe here: every mutating store action (`assignSupport` et al.) replaces the array
 *    rather than mutating it in place, so `EXAMPLE_BATTLE`'s own staging arrays are never touched by
 *    play against this fixture.
 *  - **`modules`** → same swap, same reason (`Record<CombatSide, ModuleRef[]>`). This also happens to
 *    keep each screen side's module racially consistent with the units standing there:
 *    `EXAMPLE_BATTLE.modules.opponent` is the protoss `AIR_SUPPORT` entry, which lands under
 *    `.viewer` here — the same side the protoss zealots/dragoon now render on.
 *  - **`hands`** → the field the maintainer's ask specifically flagged: *"`hands.viewer` must be the
 *    attacker's hand, not the defender's — otherwise the viewer holds cards they don't own."*
 *    `EXAMPLE_BATTLE.hands` is `{ viewer: CardId[]; opponentCount: number }`
 *    (`combatTypes.ts:540`) — there is no `hands.opponent` to copy across any more (deleted by this
 *    same task's other correction, above). So the defender's 5 real `CardId`s
 *    (`EXAMPLE_BATTLE.hands.viewer`) become the new `opponentCount` — correctly reduced to a bare
 *    count, since a real second client would own the defender's actual hand contents once the viewer
 *    is no longer the defender — and the attacker's hand, previously only a count
 *    (`EXAMPLE_BATTLE.hands.opponentCount === 4`), needs REAL `CardId`s invented for it, honestly:
 *    the source fixture never carried them (that is exactly what DEVIATION 5's removal deleted), so
 *    they cannot be "derived" from anything already in the file. Four ids are picked from the same
 *    0-6 combat range `EXAMPLE_BATTLE.hands.viewer` draws from (`mockCatalog.cards`,
 *    `engine/fixtures/catalog.ts`'s `COMBAT_CARD_NAMES`) — `[1, 3, 0, 6]`, one card the defender's
 *    hand never uses (`1`/Firebat Sweep) plus three it does, since nothing in this prototype's mock
 *    catalog treats card ids as scarce across two different players' hands. The count carries over
 *    from `EXAMPLE_BATTLE.hands.opponentCount` (`.length` of the array below), not a second hardcoded
 *    `4`, so the two cannot drift.
 *
 * `exampleBattle.test.ts`'s `EXAMPLE_BATTLE_ATTACKER_VIEW` block proves the result is internally
 * consistent (every referenced unit resolves, every `CardId` resolves in the mock catalog, every unit
 * lands on the staging side `sideOfUnit` says it should) and that it genuinely unblocks step 6:
 * constructing a `PLACE_COMBAT_CARDS`/`COMBAT_STEP6_FIRST_PLACER`-awaiting variant of this fixture
 * and running it through `combatDrop.ts`'s already-exported `combatCardPlacementSide` returns
 * `'viewer'` — a real drag source — where the same construction on `EXAMPLE_BATTLE` itself returns
 * `'opponent'`, i.e. nothing to drag, pinning the deadlock this fixture exists to route around.
 */
export const EXAMPLE_BATTLE_ATTACKER_VIEW: CombatState = {
  ...EXAMPLE_BATTLE,
  viewer: OPPONENT, // the ATTACKER's player id — was VIEWER (the DEFENDER's) in EXAMPLE_BATTLE
  staging: { viewer: EXAMPLE_BATTLE.staging.opponent, opponent: EXAMPLE_BATTLE.staging.viewer },
  modules: { viewer: EXAMPLE_BATTLE.modules.opponent, opponent: EXAMPLE_BATTLE.modules.viewer },
  hands: {
    // Real ids invented for the attacker's hand (see the doc comment above for why they can't be
    // derived) — count matches EXAMPLE_BATTLE.hands.opponentCount, not a second hardcoded 4.
    viewer: [1, 3, 0, 6].map(cardId),
    // The defender's hand is now hidden behind a count only, like every non-viewer hand — matches
    // EXAMPLE_BATTLE.hands.viewer's length, not a second hardcoded 5.
    opponentCount: EXAMPLE_BATTLE.hands.viewer.length,
  },
}
