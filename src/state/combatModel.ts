/**
 * combatModel — PURE combat-model maths (Iteration 8 part one, doc 06 §2, doc 01 §4).
 *
 * Implemented by milestone **A.1**. Milestone A.1 owns this file and `combatModel.test.ts` beside
 * it; no other milestone edits either.
 *
 * ## What this module is for
 *
 * Two jobs, plus one consolidation pass (post-playtest) that folds in a third:
 *
 *  1. **The one bridge between the engine's side axis and the screen's** (README D3). The engine
 *     says ATTACKER/DEFENDER; the viewport says viewer/opponent and lays everything out in those
 *     terms alone. `viewerBattleSide` is the ONLY place the two vocabularies meet, which is what
 *     makes "the current player is always on the right" true whether the viewer attacks or defends.
 *     `playerIdForSide` is the generalized, two-sided form of the same bridge — see its own header.
 *  2. **The one rule the prototype derives client-side** (README D4): the skirmish count, ported
 *     from `rulesEngine .../query/BattleQuery.java` with the engine source cited beside it. The ask
 *     names it explicitly (*"the amount of skirmish zones needed can be automatically
 *     calculated"*); nothing else here is a rulebook.
 *  3. **`combatLayoutInput`** — derives `CombatLayoutInput` (rowCount + per-side supporter counts)
 *     from a `CombatState`, added in the consolidation pass. Three call sites (`CombatViewport.tsx`,
 *     `CombatDragGhost.tsx`, `CombatDragContext.tsx`) had each re-derived it independently, and a
 *     fourth copy had to live in `combatHalfExtent.test.ts` just to exercise it — the tell that it
 *     belongs beside `supportersBySide`, which it is built from, rather than in any one consumer.
 *     It does NOT live in `combatSceneLayout.ts`: that module's own header states its import budget
 *     as "nothing but its own types and `cardGeometry.ts`'s `CARD_ASPECT` — no THREE, no React, no
 *     store", and a `CombatState` reader would break that on both counts.
 *
 * Lives in `state/` rather than `hud/combat/` for the repo's established store-in-`state`/
 * component-in-`hud` split (`confirmStore.ts`'s header states it): `live/**` may not import
 * `hud/**`, so part two's frame observer must be able to reach this without an import edge into the
 * render tree. The *types* it speaks are `hud/combat/combatTypes.ts`'s, imported type-only.
 */
import type {
  CombatBattleSide,
  CombatLayoutInput,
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
export function viewerBattleSide(s: CombatState): CombatBattleSide | null {
  if (s.viewer === s.attacker) return 'ATTACKER'
  if (s.viewer === s.defender) return 'DEFENDER'
  return null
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
