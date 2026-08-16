/**
 * combatModel — PURE combat-model maths (Iteration 8 part one, doc 06 §2, doc 01 §4; Iteration 8
 * wave 2, doc 09 §3 / doc 10 F.1).
 *
 * Implemented by milestone **A.1** (part one) and extended by **F.1** (wave 2). F.1 owns this file
 * and `combatModel.test.ts` beside it this wave; no other milestone edits either.
 *
 * ## What this module is for
 *
 * Two jobs from part one, plus a consolidation pass, plus wave 2's phase model:
 *
 *  1. **The one bridge between the engine's side axis and the screen's** (README D3). The engine
 *     says ATTACKER/DEFENDER; the viewport says viewer/opponent and lays everything out in those
 *     terms alone. `viewerBattleSide` is the ONLY place the two vocabularies meet, which is what
 *     makes "the current player is always on the right" true whether the viewer attacks or defends.
 *     `playerIdForSide` is the generalized, two-sided form of the same bridge — see its own header.
 *  2. **The derived quantities the prototype computes client-side** (README D4, amended in wave 2 —
 *     doc 09 §4.2). `skirmishCount` was the original "one derived quantity"; wave 2 adds
 *     `actingBattleSide` and three completeness predicates (`arrangementComplete`,
 *     `supportAssignmentComplete`, `cardPlacementComplete`), each a port of the engine's own source
 *     with a `rulesEngine` file+line citation beside it. **A port without a citation is a
 *     rulebook** — do not add a fifth without one.
 *  3. **`combatLayoutInput`** — derives `CombatLayoutInput` (rowCount + per-side supporter counts)
 *     from a `CombatState`, added in the consolidation pass. Three call sites (`CombatViewport.tsx`,
 *     `CombatDragGhost.tsx`, `CombatDragContext.tsx`) had each re-derived it independently, and a
 *     fourth copy had to live in `combatHalfExtent.test.ts` just to exercise it — the tell that it
 *     belongs beside `supportersBySide`, which it is built from, rather than in any one consumer.
 *     It does NOT live in `combatSceneLayout.ts`: that module's own header states its import budget
 *     as "nothing but its own types and `cardGeometry.ts`'s `CARD_ASPECT` — no THREE, no React, no
 *     store", and a `CombatState` reader would break that on both counts.
 *  4. **Wave 2 — the phase model.** `actingBattleSide`/`actingSide` resolve `step` + `awaiting`
 *     (+ `pending`) into "who acts now" (doc 09 §3.1); `canAct` folds in the hot-seat seam (doc 09
 *     §2.4); `canDragUnit`/`canDropUnitOn` are doc 09 §3.3's unit gate table, as pure predicates —
 *     `combatDrop.ts` (F.4) consumes them and does not re-derive the table.
 *
 * > **CORRECTION (hot-seat defect pass) — the phase model answers ONE of two questions.** The
 * > maintainer reported the combat UI *"switches sometimes when it's not supposed to and sometimes
 * > it doesn't switch when it's supposed to"*. `actingBattleSide` covered only four of the engine's
 * > nine `BattleStep`s and was wrong at three of them; its full nine-step table, every row cited to
 * > `rulesEngine`, now lives in its own header, together with the split it exists on one side of:
 * > **"whose turn is it to advance the flow"** (this module — a scalar; what the mock hot seat runs
 * > on, since there is no server) versus **"may I issue this particular command right now"** (the
 * > server's `legal` list — a set, per command, and routinely true for *both* sides at once during
 * > step 7). Read that table before adding any consumer of `canAct`.
 *  5. **The interaction-gating pass — `isSpectator`.** The maintainer ask *"the combat UI should also
 *     be accessible by players not participating in the battle; they should not be able to interact
 *     with anything"*. `isSpectator` is the ONE predicate that answers "is this viewer a
 *     participant" (a thin, named wrapper on `viewerBattleSide(s) === null`); `canAct` now consults
 *     it directly (see its own comment), and every interaction surface either calls `canAct`/
 *     `canDragUnit`/`canDropUnitOn` (which now refuse a spectator for free) or, where no such call
 *     already existed (`CombatCommands.tsx`'s Confirm button), calls `isSpectator` itself. Rendering
 *     is untouched — a spectator still watches the real board, just cannot touch it.
 *
 * > **CORRECTION (wave 2, F.1).** Doc 10's F.1 row says `supportersBySide`/`combatLayoutInput`
 * > "gain null guards for the widened front-line fields." On inspection neither function reads
 * > `CombatSkirmish.attackerUnit`/`.defenderUnit` at all — both operate purely on
 * > `supportingUnits[]` (a list, never null) and `s.skirmishes.length`. There is nothing to guard;
 * > adding a defensive check for a field that is never read would be dead code. The functions that
 * > DO read the widened fields this wave — `arrangementComplete` and `canDropUnitOn` — carry their
 * > own null handling, below. `supportersBySide`/`combatLayoutInput` are left byte-identical.
 *
 * Lives in `state/` rather than `hud/combat/` for the repo's established store-in-`state`/
 * component-in-`hud` split (`confirmStore.ts`'s header states it): `live/**` may not import
 * `hud/**`, so part two's frame observer must be able to reach this without an import edge into the
 * render tree. The *types* it speaks are `hud/combat/combatTypes.ts`'s, imported type-only (except
 * `COMBAT_HOTSEAT`, a real runtime value `canAct` reads).
 */
import { COMBAT_HOTSEAT } from '../hud/combat/combatTypes'
import type {
  CombatBattleSide,
  CombatLayoutInput,
  CombatSide,
  CombatSlot,
  CombatState,
  CombatUnit,
} from '../hud/combat/combatTypes'

/**
 * Which battle side the viewer is on — the single bridge between the engine's attacker/defender
 * axis and the viewport's left/right one (README D3).
 *
 * Returns `null` for a **spectator**: a viewer who is neither `attacker` nor `defender`, which is
 * reachable in a >2-player game watching someone else's battle. The prototype's fixture never
 * produces it, but every consumer must handle it — **a spectator sees the attacker on the right**,
 * an arbitrary-but-stable choice made once, here, rather than crashing or flipping frame to frame
 * (doc 06 §2).
 */
export function viewerBattleSide(s: CombatState): CombatBattleSide | null {
  if (s.viewer === s.attacker) return 'ATTACKER'
  if (s.viewer === s.defender) return 'DEFENDER'
  return null
}

/**
 * **THE spectator predicate** — the one place "is this viewer a participant in this battle" is
 * decided (README D3: the two side vocabularies meet in this file, and this is the corollary they
 * both need). A spectator is a viewer who is neither `attacker` nor `defender`; `viewerBattleSide`
 * already computes that exact distinction, so this is a one-line named wrapper around it rather than
 * a second derivation — `isSpectator(s) === (viewerBattleSide(s) === null)`, always.
 *
 * Every interaction surface (`CombatStagingArea`, `CombatUnitSlots`, `CombatCommands`,
 * `CombatSkirmishClickTargets`) must route its "am I allowed to act" question through this predicate
 * (directly, or transitively via `canAct`, which now consults it — see `canAct`'s own comment) rather
 * than re-deriving "is `s.viewer` a participant" locally. Four independent copies of that question is
 * exactly the shape this repo has already had to consolidate once (`playerIdForSide`'s own header).
 *
 * A spectator may still *watch*: this predicate gates interaction only. Rendering (units, staging
 * contents, card backs) is unaffected — `sideOfUnit`'s spectator rule already makes the board render
 * sanely (attacker on the right) independent of this function.
 */
export function isSpectator(s: CombatState): boolean {
  return viewerBattleSide(s) === null
}

/**
 * Which SCREEN side a unit belongs to. Right (`+X`) is always the viewer (README D3, doc 03 §1).
 *
 * Compares the unit's `owner` against `attacker`/`defender` and folds that through
 * `viewerBattleSide`, so the spectator rule above applies here too. An unknown unit id is a
 * programming error in the prototype (every id comes from the same fixture) — A.1 decides whether
 * that throws or degrades, and pins the choice in a test.
 */
export function sideOfUnit(s: CombatState, unitId: string): CombatSide {
  const unit = s.units[unitId]
  if (!unit) {
    throw new Error(`combatModel.sideOfUnit: unknown unit id "${unitId}"`)
  }
  let unitBattleSide: CombatBattleSide
  if (unit.owner === s.attacker) {
    unitBattleSide = 'ATTACKER'
  } else if (unit.owner === s.defender) {
    unitBattleSide = 'DEFENDER'
  } else {
    throw new Error(
      `combatModel.sideOfUnit: unit "${unitId}" owner "${unit.owner}" is neither attacker nor defender`,
    )
  }
  // A spectator (viewerBattleSide === null) sees the ATTACKER on the right (doc 06 §2).
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER'
  return unitBattleSide === rightBattleSide ? 'viewer' : 'opponent'
}

/**
 * Which PlayerId occupies a given SCREEN `side` — the generalized, two-sided counterpart to
 * `sideOfUnit` (README D3), consolidated from three call sites that each re-derived the
 * opponent-only special case locally (`CombatHands.tsx`'s `opponentPlayerId`, copied verbatim into
 * `CombatHeader.tsx`, then generalized to both sides in `CombatModulesStrip.tsx`'s
 * `playerIdForSide`). This is that generalized form, moved here now that A.1's "no player-id
 * resolver" gap is the thing being fixed.
 *
 * Built from the exact same `viewerBattleSide(s) ?? 'ATTACKER'` spectator fallback `sideOfUnit`
 * uses, so the two agree by construction: for any unit `u`, `playerIdForSide(s, sideOfUnit(s,
 * u.id)) === u.owner`. A divergence between "which side is this unit on" and "which player is on
 * this side" would be a real bug — `combatModel.test.ts` pins the agreement directly.
 */
export function playerIdForSide(s: CombatState, side: CombatSide): string {
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER' // spectator: attacker on the right (doc 06 §2)
  const wantsAttacker = side === 'viewer' ? rightBattleSide === 'ATTACKER' : rightBattleSide === 'DEFENDER'
  return wantsAttacker ? s.attacker : s.defender
}

/**
 * `CBT-BG-050` / `KEY-BG-080` / `KEY-BG-100` — ported from
 * `rulesEngine/src/main/java/engine/query/BattleQuery.java`'s `frontLineEligibleCount` (~line 120):
 *
 * ```java
 * long nonAssistCount = all.stream().filter(id -> !hasAssist(catalog, id)).count();
 * if (nonAssistCount > 0) return (int) nonAssistCount;   // KEY-BG-080
 * return all.isEmpty() ? 0 : 1;                          // KEY-BG-100
 * ```
 *
 * i.e. a side's non-Assist unit count, or `1` if EVERY one of its units has Assist, or `0` if it
 * has no units at all. Keep the rule ids in the ported comment — that citation is why this is a
 * port and not a client-side rulebook (README D4).
 */
export function frontLineEligibleCount(units: CombatUnit[]): number {
  const nonAssistCount = units.filter((u) => !u.assist).length
  if (nonAssistCount > 0) return nonAssistCount // KEY-BG-080
  return units.length === 0 ? 0 : 1 // KEY-BG-100
}

/**
 * The number of skirmish rows a battle has — `min(eligible(attacker), eligible(defender))`, from
 * `BattleQuery.arrangementComplete` (~line 136). `KEY-BG-100`'s all-Assist exception falls out of
 * the `min` automatically; `BattleQuery`'s own comment makes that point and this port keeps it.
 *
 * Doc 01 §4's five-row table is the minimum test set: symmetric 3v3 → 3; asymmetric 5v3 → 3;
 * all-Assist 4 v 3 → 1; both all-Assist 2 v 5 → 1; empty side 0 v 3 → **0**. The last row is why
 * the viewport must render a zero-skirmish battle without throwing (doc 03 §3.4).
 */
export function skirmishCount(attackerUnits: CombatUnit[], defenderUnits: CombatUnit[]): number {
  return Math.min(frontLineEligibleCount(attackerUnits), frontLineEligibleCount(defenderUnits))
}

/**
 * Splits `CombatSkirmish.supportingUnits` — which is ONE FLAT LIST holding both sides' supporters,
 * exactly as the engine has it (doc 01 §2's shape trap) — by screen side, for the row `row`.
 *
 * The split is by `CombatUnit.owner`, through `sideOfUnit`. Do **not** "fix" the store to hold two
 * lists: keeping the flat field is what makes doc 06 §1's "part two is a projection swap" true.
 *
 * ⚠ Allocates. If this is ever called from a zustand selector rather than a `useMemo`, it is the
 * same crash-class defect doc 08 §5.1 describes for `selectStaging` — a fresh object per
 * `getSnapshot`. It is a plain function on purpose.
 */
export function supportersBySide(
  s: CombatState,
  row: number,
): Record<CombatSide, CombatUnit[]> {
  const skirmish = s.skirmishes[row]
  const result: Record<CombatSide, CombatUnit[]> = { viewer: [], opponent: [] }
  if (!skirmish) return result
  for (const unitId of skirmish.supportingUnits) {
    const unit = s.units[unitId]
    if (!unit) {
      throw new Error(`combatModel.supportersBySide: unknown unit id "${unitId}"`)
    }
    result[sideOfUnit(s, unitId)].push(unit)
  }
  return result
}

/** The two screen sides `CombatLayoutInput.supportCounts` is keyed on (README D3). */
const LAYOUT_SIDES: readonly CombatSide[] = ['viewer', 'opponent']

/**
 * Doc 03 §3's `CombatLayoutInput` (rowCount plus each side's supporter count per row), derived from
 * a `CombatState` via `supportersBySide` above — consolidated here after three components
 * (`CombatViewport.tsx`, `CombatDragGhost.tsx`, `CombatDragContext.tsx`) each independently
 * re-derived this same loop, and `combatHalfExtent.test.ts` had to mirror it a fourth time just to
 * exercise it. That last fact was the tell: production logic a test has to reimplement to test
 * wants a shared home.
 *
 * ⚠ Allocates (it calls the allocating `supportersBySide` once per row) — call from a `useMemo` or
 * at a discrete event (a `pointerup` handler reading `getState()`), never from a zustand selector,
 * for the same H3/doc 08 §5.1 reason `supportersBySide`'s own header states.
 */
export function combatLayoutInput(s: CombatState): CombatLayoutInput {
  const rowCount = s.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(s, row)
    for (const side of LAYOUT_SIDES) supportCounts[side].push(bySide[side].length)
  }
  return { rowCount, supportCounts }
}

// =================================================================================================
// Wave 2 (doc 09 §3 / doc 10 F.1) — the phase model
// =================================================================================================

/**
 * Which SCREEN side an owner (a PlayerId) occupies, degrading to `null` for an owner that is
 * neither `attacker` nor `defender` instead of throwing (`sideOfUnit` above throws for the
 * equivalent case — see the divergence note on `canDragUnit` below for why the gate predicates
 * choose differently). Internal only: this is the same README-D3 bridge `sideOfUnit`/
 * `playerIdForSide` already use, reused for a degrade-safe caller — NOT a fifth derived quantity.
 */
function screenSideOfOwner(s: CombatState, owner: string): CombatSide | null {
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER' // spectator: attacker on the right (doc 06 §2)
  if (owner === s.attacker) return rightBattleSide === 'ATTACKER' ? 'viewer' : 'opponent'
  if (owner === s.defender) return rightBattleSide === 'DEFENDER' ? 'viewer' : 'opponent'
  return null
}

/**
 * **Is a skirmish currently mid-resolution?** Internal to the phase model — the one fact that turns
 * `RESOLVE_SKIRMISHES` from "the attacker's turn" into "nobody's turn, a decision is owed".
 *
 * `frame.pending` is `Optional<PendingBattleDecision>` with exactly two variants
 * (`PendingBattleDecision.java:24` — `permits SkirmishResolution, Retreat`); this reads the
 * `SkirmishResolution` one, which the engine sets the moment `ResolveSkirmish` opens a row and
 * clears when every sub-decision of that row is answered. It is a **field read, not a rule** — no
 * facet is interpreted here, precisely because interpreting them is the *command* question this
 * module deliberately does not answer (see `actingBattleSide`'s header, "the two questions").
 *
 * Optional/absent (`pending === undefined`, every mock fixture — `combatStore.ts` never assigns the
 * field) reads as "nothing pending", which is what keeps the mock hot seat byte-identical.
 */
function skirmishResolutionPending(s: CombatState): boolean {
  return s.pending?.['@kind'] === 'SkirmishResolution'
}

/**
 * Doc 09 §3.1 — **whose turn is it to advance the flow**, on the engine's own ATTACKER/DEFENDER
 * axis. A **port** of the engine's own per-step actor checks (README D4 amended, doc 09 §4.2).
 *
 * ## ⚠⚠ The two questions — this function answers only the first
 *
 * > **CORRECTION (hot-seat defect pass).** The maintainer reported that the combat UI *"switches
 * > sometimes when it's not supposed to and sometimes it doesn't switch when it's supposed to"*.
 * > The investigation found that **three separate milestones had each independently routed around
 * > this function** — `CombatChoiceOverlay.tsx` gates on `isSpectator` rather than `canAct`,
 * > `CombatCommands.tsx` read `CombatState.awaiting` directly for step 2, and `combatDrop.ts`'s
 * > `combatCardPlacementSide` reads `pending.awaitingCancelReplacement` explicitly *"never on
 * > `actingSide`"*. Three consumers bypassing one helper is the tell that the helper was modelling
 * > the wrong thing. It was — but only half wrong, and the half matters:
 * >
 * > | | **"Whose turn is it to advance the flow?"** | **"May I issue *this* command right now?"** |
 * > |---|---|---|
 * > | Shape | one side, or nobody — a scalar | a **set**, per command; both sides at once is normal |
 * > | Answered by | `step` + `awaiting` + `pending`, i.e. **this function** | the server's `legal` list, per command |
 * > | Where it binds | steps 2, 4, 5, 6, the open of 7, and 9 | the pending facets of 7, all of 8 |
 * > | Who needs it | the **mock hot seat** (there is no server), the status line, the turn-scoped drag/drop gates | every chooser, every replacement, every splash casualty |
 * >
 * > The split is real, and it is why the three bypasses exist. **Two of them are correct and stay**
 * > (they ask the command question, which this function structurally cannot answer — a
 * > `CombatBattleSide | null` cannot say "both sides owe a cloak withdrawal", and
 * > `PendingBattleDecision.java:14-22` says that state is routine). What was actually *broken* is
 * > that this function got the **turn** question wrong at three of the nine steps, and those are
 * > fixed below: steps 2 and 9 returned `null` where a single side genuinely owes the flow ("doesn't
 * > switch when it's supposed to"), and step 7 returned `ATTACKER` unconditionally, including while
 * > the engine itself refuses every `ResolveSkirmish` because a decision is open ("switches when
 * > it's not supposed to").
 *
 * ## The nine steps, every row cited to `rulesEngine` HEAD
 *
 * `BattleStep.java:10-26` declares exactly nine, in this order. Paths below are
 * `rulesEngine/src/main/java/engine/`.
 *
 * | # | `BattleStep` | Who the ENGINE lets act | This function |
 * |---|---|---|---|
 * | 1 | `PLACE_ORDER_TOKEN` | **nobody** — transient. `BattleApplier.java:45-47` pushes the frame at this step and `reduce/decider/BattleDecider.java:109` advances out of it in the *same* event list; no decider guards on it. | `null` |
 * | 2 | `START_OF_BATTLE_ABILITIES` | **one side at a time, attacker then defender**, via `awaiting`. All five step-2 deciders route through `currentAwaitedStep` (`BattleDecider.java:127`, `:179`, `:238`, `:262`, `:307`). | `s.awaiting` ✅ **fixed** |
 * | 3 | `DRAW_COMBAT_CARDS` | **nobody** — transient. `drawCombatCardsForBattle` (`:454`) emits both draws and `BattleStepAdvanced(ESTABLISH_SKIRMISHES)` (`:472`) in one list. | `null` |
 * | 4 | `ESTABLISH_SKIRMISHES` | **ATTACKER only**, compared against `frame.attacker()` directly — `decidePairSkirmish` `:611`, `decideUnpairSkirmish` `:674`, `decideConfirmArrangement` `:702`. `awaiting` is **stale** here (see below). | `'ATTACKER'` |
 * | 5 | `ASSIGN_SUPPORT` | **attacker, then defender**, via `awaiting` — `:722-723`, `:757-758`, `:782-783`, opened `:711`, flipped `:796`, closed `:802-805`. | `s.awaiting` |
 * | 6 | `PLACE_COMBAT_CARDS` | **first placer, then the other**, via `awaiting`; first = `frame.mustPlayCardsFirstFaceUp().orElse(ATTACKER)` (`:802`, mirrored at `:1150-1154`). | `s.awaiting` |
 * | 7 | `RESOLVE_SKIRMISHES` | **ATTACKER to open a row — but only while no row is open.** `decideResolveSkirmish` `:1184` compares `frame.attacker()`, and `:1190` refuses outright when `frame.resolvingSkirmish().isPresent()` (`LegalCommandGenerator.java:1476` withholds it identically). While a row *is* open the actor is per-command and may be **both** sides — `awaitingTargetChoice` `:1271`, `awaitingCancelReplacement` `:2687`, `awaitingCloakWithdrawal` `:2461`, `awaitingEndOfDestroyChoice` `:2132-2135`. `awaiting` is **stale** here. | `'ATTACKER'`, or `null` while a `SkirmishResolution` is pending ✅ **fixed** |
 * | 8 | `RESOLVE_SPLASH_DAMAGE` | **whichever player the next splash entry affects** — `decideChooseSplashCasualty` `:580-581`, `BattleQuery.affectedPlayer`. Not `awaiting`, not `attacker`; a per-command question with no turn behind it. | `null`, **deliberately** — see below |
 * | 9 | `RESOLVE_RETREATS` | **the side named by `pendingRetreat()`** — `decideRetreat` `:2366-2367` resolves `pending.side()` to a `PlayerId` and compares. A scalar, and it is on the frame. | `pending.side` ✅ **fixed** |
 *
 * **Why step 8 stays `null` and is not a fourth fix.** The actor there is `BattleQuery
 * .affectedPlayer(frame, nextSplashEntry)`, which walks the battle-scoped `triggeredSplash` queue in
 * priority order and attributes an entry back through `Skirmish.splashTriggeredBy`. Porting that
 * would be a fifth derived quantity — and this module's own header rule is *"a port without a
 * citation is a rulebook"*, whose point is that ports are cheap only when they are one-liners over
 * fields. It is not one, it has no turn semantics to fold into a `CombatBattleSide | null`, and the
 * only consumer that needs it (`CombatChoiceOverlay.tsx`) already asks `legal`, which is the
 * authoritative answer in the only mode where step 8 is reachable at all. **Left as the command
 * question**, on purpose, and pinned by a test that says so.
 *
 * ### ⚠⚠ Why `awaiting` is NOT read at steps 4 and 7 — unchanged, and still load-bearing
 *
 * `applyBattleStepAdvanced` (`BattleApplier.java:57-59`) advances `step` and never clears
 * `awaiting` (`Frame.withStep`, `Frame.java:385-389`, copies it verbatim; there is no
 * `withAwaiting(empty())` call anywhere in `src/main/java`), and **no** `Event.BattleSideAwaited` is
 * ever emitted on entry to `ESTABLISH_SKIRMISHES` or `RESOLVE_SKIRMISHES` — the complete emission
 * list is `BattleDecider.java:110, 398, 711, 796, 805, 1154`, none of which is on those two paths.
 * So the stored field is **stale** throughout both steps (left over from whatever step last set it),
 * and the engine gets away with it only because those two steps' own commands never read it.
 * `EXAMPLE_BATTLE` (F.3) deliberately ships the stale `awaiting: 'DEFENDER'` at
 * `ESTABLISH_SKIRMISHES` as a live negative control — see `combatModel.test.ts`'s "stale awaiting"
 * describe block, which pins that a naive `return s.awaiting` disagrees on exactly 2 of the 6 turns.
 *
 * **Step 2 is the mirror image and the reason it was wrong.** `awaiting` is *fresh* there: both
 * emissions that can set it during step 2 are on step 2's own path (`:110` opens the battle awaiting
 * the ATTACKER; `:398` hands to the DEFENDER when the attacker acts), and `closeStartOfBattleTurn`
 * only leaves the step on the defender's act (`:402`). Returning `null` there — as the `default:`
 * arm used to — modelled a two-sided handover as "nobody is acting", which is exactly the
 * *"doesn't switch when it's supposed to"* half of the report.
 *
 * Returns `null` when no side owes the flow: the two transient steps, step 8, an unopened step 9,
 * and step 7 while a decision is pending.
 */
export function actingBattleSide(s: CombatState): CombatBattleSide | null {
  switch (s.step) {
    case 'PLACE_ORDER_TOKEN':
      return null // transient — BattleApplier.java:45-47 in, BattleDecider.java:109 straight out
    case 'START_OF_BATTLE_ABILITIES':
      // FRESH here, unlike steps 4/7: both emissions are on this step's own path (BattleDecider
      // .java:110 opens awaiting ATTACKER, :398 hands to DEFENDER), and every step-2 decider gates
      // through currentAwaitedStep (:127, :179, :238, :262, :307).
      return s.awaiting
    case 'DRAW_COMBAT_CARDS':
      return null // transient — BattleDecider.java:454-472 draws and advances in one event list
    case 'ESTABLISH_SKIRMISHES':
      return 'ATTACKER' // BattleDecider.java:611 / :674 / :702 — frame.attacker(), not awaiting
    case 'ASSIGN_SUPPORT':
    case 'PLACE_COMBAT_CARDS':
      return s.awaiting // BattleDecider.java:2623-2641 — currentAwaitedStep reads awaiting here
    case 'RESOLVE_SKIRMISHES':
      // BattleDecider.java:1184 — frame.attacker(), not awaiting — but ONLY while no row is open:
      // :1190 refuses ResolveSkirmish outright when frame.resolvingSkirmish().isPresent(), and
      // LegalCommandGenerator.java:1476 withholds it for the same reason. While a row IS open the
      // outstanding decisions are per-command and can be owed by BOTH sides at once
      // (PendingBattleDecision.java:14-22) — no scalar can say that, so this says "nobody's turn"
      // and the affordances for those decisions ask `legal` instead.
      return skirmishResolutionPending(s) ? null : 'ATTACKER'
    case 'RESOLVE_SPLASH_DAMAGE':
      // Deliberately null: the actor is BattleQuery.affectedPlayer (BattleDecider.java:580-581), a
      // per-command question with no turn behind it. See this function's header for why it is not
      // ported here.
      return null
    case 'RESOLVE_RETREATS': {
      // BattleDecider.java:2366-2367 — pendingRetreat().side() resolved to a PlayerId. A field
      // read, and a genuine scalar turn: exactly one side owes the retreat. `null` before the
      // obligation exists (BattleDecider.java:513-515 auto-concludes an empty one).
      const pending = s.pending
      return pending && pending['@kind'] === 'Retreat' ? pending.side : null
    }
  }
}

/**
 * The same answer on the SCREEN axis (README D3) — folds `actingBattleSide` through the same
 * `viewerBattleSide(s) ?? 'ATTACKER'` spectator rule `sideOfUnit`/`playerIdForSide` already use, so
 * all three agree by construction (doc 09 §3.1). `null` when no side acts.
 *
 * Inherits `actingBattleSide`'s scope exactly: this is the **turn** question. A surface whose
 * affordance answers a *pending* decision (a chooser, a Cancel-replacement, a splash casualty) must
 * not gate on this — see that function's "the two questions" table.
 */
export function actingSide(s: CombatState): CombatSide | null {
  const battleSide = actingBattleSide(s)
  if (battleSide === null) return null
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER'
  return battleSide === rightBattleSide ? 'viewer' : 'opponent'
}

/**
 * The hot-seat seam (doc 09 §2.4), verbatim — `COMBAT_HOTSEAT`'s only reader. `side` may act right
 * now iff it is the currently acting screen side AND (the prototype is in hot-seat mode OR `side`
 * is the viewer).
 *
 * > **PART-TWO DELETE (doc 09 §4.3, item 1).** Flip `COMBAT_HOTSEAT` to `false` and delete the
 * > `|| side === 'viewer'` branch; gate on the local seat instead.
 *
 * > **CORRECTION (interaction-gating pass) — the `|| side === 'viewer'` branch silently assumed a
 * > participant.** `CombatSide`'s `'viewer'` label means "whichever screen side the real viewer
 * > would occupy if they were a participant" (`sideOfUnit`'s own spectator fallback: attacker on the
 * > right). For an actual participant those coincide, so the shortcut was safe. For a **spectator**
 * > (`isSpectator(s)`, above) they do not: `actingSide` can still resolve to `'viewer'` (whenever the
 * > ATTACKER — the spectator's arbitrary right-hand side — is acting), and the old body returned
 * > `true` for that case with `COMBAT_HOTSEAT` off, i.e. a non-participant could act. Fixed by
 * > refusing outright for a spectator before the hot-seat/viewer shortcut is even consulted — this is
 * > the ONE place that fix belongs, since every interaction surface in `hud/combat/**` either calls
 * > `canAct` directly or reaches it transitively through `canDragUnit`/`canDropUnitOn` (both of which
 * > already gate on `canAct(s, actingSide(s))` internally). No downstream file needed its own check.
 * > Verified inert for the mock-mode hot seat: there the local viewer is always seeded as a real
 * > participant (`EXAMPLE_BATTLE`'s defender), so `isSpectator` is `false` and this branch never
 * > fires — `COMBAT_HOTSEAT || side === 'viewer'` runs exactly as before.
 *
 * > **CORRECTION (hot-seat defect pass) — what `actingBattleSide`'s three new arms buy this
 * > function, and what they deliberately do not.** `canAct` is now *correct* at two more steps for
 * > free: **step 2** (both sides pass in turn, `awaiting` is fresh) and **step 9** (the retreating
 * > side is named on the frame). A consumer that owes an affordance at either may now gate on
 * > `canAct` rather than reading `CombatState.awaiting`/`pending.side` itself.
 * >
 * > It is still **not** the gate for a *pending-decision* affordance — steps 7-with-a-row-open and
 * > 8. `canAct` short-circuits on `actingSide(s) !== side`, and `actingBattleSide` now answers
 * > `null` for both (before this pass step 7 answered `'ATTACKER'`, which was worse: it *granted*
 * > the wrong seat rather than merely withholding). Those affordances ask the server's `legal` list
 * > and gate locally on `isSpectator` alone — `CombatChoiceOverlay.tsx` and `CombatRetreatPrompt`
 * > [retreat task: now `CombatRetreatNotice.tsx`, which kept exactly this gate while losing the
 * > button that used to sit beside it] `CombatRetreatPrompt
 * > .tsx` both do exactly that, and both are correct. See `actingBattleSide`'s "the two questions".
 */
export function canAct(s: CombatState, side: CombatSide): boolean {
  if (actingSide(s) !== side) return false
  if (isSpectator(s)) return false
  return COMBAT_HOTSEAT || side === 'viewer'
}

/**
 * `BattleQuery.arrangementComplete`, `~130-140` — every row's `attackerUnit` AND `defenderUnit`
 * non-null. In the prototype the row count is fixed at open time from `skirmishCount(...)` (doc 09
 * §1.5), so *"as many rows as the engine allows"* is true by construction and this reduces to
 * *"every row is fully paired"*. Vacuously `true` for a zero-row battle, matching the engine's own
 * `frame.skirmishes().size() === Math.min(...)` when both counts are 0.
 */
export function arrangementComplete(s: CombatState): boolean {
  return s.skirmishes.every((sk) => sk.attackerUnit !== null && sk.defenderUnit !== null)
}

/**
 * `BattleQuery.supportAssignmentComplete`, `:206-208`, verbatim:
 * `return unassignedSupportCandidates(state, frame, controller).isEmpty();` — i.e. that
 * `battleSide`'s staging area is empty. `staging` is keyed on the SCREEN axis, so this is the one
 * new caller of the `screenSideOfOwner` bridge above (the only field this function reads).
 */
export function supportAssignmentComplete(s: CombatState, battleSide: CombatBattleSide): boolean {
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER'
  const screenSide: CombatSide = battleSide === rightBattleSide ? 'viewer' : 'opponent'
  return s.staging[screenSide].length === 0
}

/**
 * `BattleQuery.cardPlacementComplete`, `:237-244` — every skirmish has that `battleSide`'s
 * `standard` card. The reinforcement slot is never required (`CBT-BG-130` is real and the server
 * owns it — README D4 amended, doc 09 §3.3's notes). Unlike `supportAssignmentComplete`, this reads
 * a field already keyed on the engine's own axis (`attackerCards`/`defenderCards`), so no side
 * bridge is needed.
 */
export function cardPlacementComplete(s: CombatState, battleSide: CombatBattleSide): boolean {
  const cardsField = battleSide === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
  return s.skirmishes.every((sk) => sk[cardsField].standard !== null)
}

/**
 * Doc 09 §3.3's gate table, unit-drag half — **which units are offered as drag sources right now**.
 * This is the D4-amended "the phase decides which gesture is offered" half of the table (not an
 * engine port; no citation needed for the table shape itself), except where it must respect a real
 * engine rule: `ASSIGN_SUPPORT` restricts to units the acting side itself owns
 * (`BattleDecider.java:729` — `decideAssignSupport` refuses when
 * `!entity.id().owner().equals(assign.player())`; there is no attacker-proposes/defender-rearranges
 * mechanic, doc 09 §1.3).
 *
 * `combatDrop.ts` (F.4) is the only consumer; no component may re-derive this.
 *
 * ⚠ **Diverges from `sideOfUnit`/`supportersBySide` on unknown input.** Those throw on a dangling
 * unit id (a programming error in the prototype, since every id comes from the fixture). This
 * predicate instead **degrades to `false`**: it answers "should the UI offer this as a drag
 * source", and a missing/dangling id is a reason to say no, not a reason to crash the viewport mid
 * -render. Same choice for `canDropUnitOn` below.
 */
export function canDragUnit(s: CombatState, unitId: string): boolean {
  const unit = s.units[unitId]
  if (!unit) return false
  const unitSide = screenSideOfOwner(s, unit.owner)
  if (unitSide === null) return false
  const acting = actingSide(s)
  if (acting === null || !canAct(s, acting)) return false

  switch (s.step) {
    case 'ESTABLISH_SKIRMISHES':
      // Both staging panels, plus a placed front-line unit on EITHER side (UnpairSkirmish) — the
      // attacker arranges both sides' front lines (doc 09 §1.3 turn 1).
      if (s.staging[unitSide].includes(unitId)) return true
      return s.skirmishes.some((sk) => sk.attackerUnit === unitId || sk.defenderUnit === unitId)
    case 'ASSIGN_SUPPORT':
      // The acting side's own staging panel, or its own already-placed support unit — never the
      // other side's, per BattleDecider.java:729 above.
      if (unitSide !== acting) return false
      if (s.staging[unitSide].includes(unitId)) return true
      return s.skirmishes.some((sk) => sk.supportingUnits.includes(unitId))
    default:
      // PLACE_COMBAT_CARDS / RESOLVE_SKIRMISHES / anything else: no unit drag sources at all (doc
      // 09 §3.3's table — those steps are not about units).
      return false
  }
}

/**
 * Doc 09 §3.3's gate table, unit-drop half — **whether `slot` is a legal release point for
 * `unitId` right now**. Companion to `canDragUnit`; `combatDrop.ts` (F.4) filters the real slot
 * table with this rather than re-deriving the table.
 *
 * Degrades to `false` on a dangling `unitId` — see `canDragUnit`'s header for why this diverges
 * from `sideOfUnit`'s throw.
 */
export function canDropUnitOn(s: CombatState, unitId: string, slot: CombatSlot): boolean {
  const unit = s.units[unitId]
  if (!unit) return false
  const unitSide = screenSideOfOwner(s, unit.owner)
  if (unitSide === null) return false
  const acting = actingSide(s)
  if (acting === null || !canAct(s, acting)) return false

  switch (s.step) {
    case 'ESTABLISH_SKIRMISHES': {
      // Empty frontline slots on the dragged unit's OWN owner's side — never the opponent's half,
      // in any phase (doc 09 §3.3's notes).
      if (slot.kind !== 'frontline' || slot.side !== unitSide) return false
      const sk = s.skirmishes[slot.row]
      if (!sk) return false
      const field = unit.owner === s.attacker ? 'attackerUnit' : 'defenderUnit'
      return sk[field] === null
    }
    case 'ASSIGN_SUPPORT':
      // The prospective support slot, one per row, on the acting side's own half only.
      if (unitSide !== acting) return false
      return slot.kind === 'support' && slot.side === acting && slot.row < s.skirmishes.length
    default:
      return false
  }
}
