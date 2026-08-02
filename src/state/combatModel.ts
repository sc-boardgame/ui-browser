/**
 * combatModel — PURE combat-model maths (Iteration 8 part one, doc 06 §2, doc 01 §4).
 *
 * ⚠ **Wave-0 SKELETON.** Every function body below is `throw new Error('not implemented: A.1')`.
 * Milestone **A.1** owns this file and `combatModel.test.ts` beside it; no other milestone edits
 * either. The signatures are the contract — change one only if implementing proves it wrong, and
 * say so in the commit message (doc 08 §2).
 *
 * ## What this module is for
 *
 * Two jobs, and deliberately nothing else:
 *
 *  1. **The one bridge between the engine's side axis and the screen's** (README D3). The engine
 *     says ATTACKER/DEFENDER; the viewport says viewer/opponent and lays everything out in those
 *     terms alone. `viewerBattleSide` is the ONLY place the two vocabularies meet, which is what
 *     makes "the current player is always on the right" true whether the viewer attacks or defends.
 *  2. **The one rule the prototype derives client-side** (README D4): the skirmish count, ported
 *     from `rulesEngine .../query/BattleQuery.java` with the engine source cited beside it. The ask
 *     names it explicitly (*"the amount of skirmish zones needed can be automatically
 *     calculated"*); nothing else here is a rulebook.
 *
 * Lives in `state/` rather than `hud/combat/` for the repo's established store-in-`state`/
 * component-in-`hud` split (`confirmStore.ts`'s header states it): `live/**` may not import
 * `hud/**`, so part two's frame observer must be able to reach this without an import edge into the
 * render tree. The *types* it speaks are `hud/combat/combatTypes.ts`'s, imported type-only.
 */
import type {
  CombatBattleSide,
  CombatSide,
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
export function viewerBattleSide(_s: CombatState): CombatBattleSide | null {
  throw new Error('not implemented: A.1')
}

/**
 * Which SCREEN side a unit belongs to. Right (`+X`) is always the viewer (README D3, doc 03 §1).
 *
 * Compares the unit's `owner` against `attacker`/`defender` and folds that through
 * `viewerBattleSide`, so the spectator rule above applies here too. An unknown unit id is a
 * programming error in the prototype (every id comes from the same fixture) — A.1 decides whether
 * that throws or degrades, and pins the choice in a test.
 */
export function sideOfUnit(_s: CombatState, _unitId: string): CombatSide {
  throw new Error('not implemented: A.1')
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
export function frontLineEligibleCount(_units: CombatUnit[]): number {
  throw new Error('not implemented: A.1')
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
export function skirmishCount(_attackerUnits: CombatUnit[], _defenderUnits: CombatUnit[]): number {
  throw new Error('not implemented: A.1')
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
  _s: CombatState,
  _row: number,
): Record<CombatSide, CombatUnit[]> {
  throw new Error('not implemented: A.1')
}
