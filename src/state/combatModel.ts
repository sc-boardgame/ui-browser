/** combatModel — PURE combat-model maths. */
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
 * axis and the viewport's left/right one.
 *
 * The prototype's fixture never produces it, but every consumer must handle it — **a spectator
 * sees the attacker on the right**, an arbitrary-but-stable choice made once, here, rather than
 * crashing or flipping frame to frame.
 */
export function viewerBattleSide(s: CombatState): CombatBattleSide | null {
  if (s.viewer === s.attacker) return 'ATTACKER'
  if (s.viewer === s.defender) return 'DEFENDER'
  return null
}

/**
 * **THE spectator predicate** — the one place "is this viewer a participant in this battle" is
 * decided. A spectator is a viewer who is neither `attacker` nor `defender`; `viewerBattleSide`
 * already computes that exact distinction, so this is a one-line named wrapper around it rather
 * than a second derivation — `isSpectator(s) === (viewerBattleSide(s) === null)`, always.
 */
export function isSpectator(s: CombatState): boolean {
  return viewerBattleSide(s) === null
}

/** Which SCREEN side a unit belongs to. Right (`+X`) is always the viewer. */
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
  // A spectator (viewerBattleSide === null) sees the ATTACKER on the right.
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER'
  return unitBattleSide === rightBattleSide ? 'viewer' : 'opponent'
}

/**
 * Which PlayerId occupies a given SCREEN `side` — the generalized, two-sided counterpart to
 * `sideOfUnit`, consolidated from three call sites that each re-derived the opponent-only
 * special case locally (`CombatHands.tsx`'s `opponentPlayerId`, copied verbatim into
 * `CombatHeader.tsx`, then generalized to both sides in `CombatModulesStrip.tsx`'s
 * `playerIdForSide`).
 */
export function playerIdForSide(s: CombatState, side: CombatSide): string {
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER' // spectator: attacker on the right
  const wantsAttacker =
    side === 'viewer' ? rightBattleSide === 'ATTACKER' : rightBattleSide === 'DEFENDER'
  return wantsAttacker ? s.attacker : s.defender
}

/**
 * `CBT-BG-050` / `KEY-BG-080` / `KEY-BG-100` — ported from
 * `rulesEngine/src/main/java/engine/query/BattleQuery.java`'s `frontLineEligibleCount` (~line
 * 120).
 *
 * ```java long nonAssistCount = all.stream.filter(id -> !hasAssist(catalog, id)).count; if
 * (nonAssistCount > 0) return (int) nonAssistCount; // KEY-BG-080
 * return all.isEmpty() ? 0 : 1;                          // KEY-BG-100
 */
export function frontLineEligibleCount(units: CombatUnit[]): number {
  const nonAssistCount = units.filter((u) => !u.assist).length
  if (nonAssistCount > 0) return nonAssistCount // KEY-BG-080
  return units.length === 0 ? 0 : 1 // KEY-BG-100
}

/**
 * The number of skirmish rows a battle has — `min(eligible(attacker), eligible(defender))`, from
 * `BattleQuery.arrangementComplete` (~line 136). `KEY-BG-100`'s all-Assist exception falls out
 * of the `min` automatically; `BattleQuery`'s own comment makes that point and this port keeps
 * it.
 */
export function skirmishCount(attackerUnits: CombatUnit[], defenderUnits: CombatUnit[]): number {
  return Math.min(frontLineEligibleCount(attackerUnits), frontLineEligibleCount(defenderUnits))
}

/**
 * Splits `CombatSkirmish.supportingUnits` — which is ONE FLAT LIST holding both sides'
 * supporters, exactly as the engine has it — by screen side, for the row `row`.
 *
 * ⚠ Allocates.
 */
export function supportersBySide(s: CombatState, row: number): Record<CombatSide, CombatUnit[]> {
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

/** The two screen sides `CombatLayoutInput.supportCounts` is keyed on. */
const LAYOUT_SIDES: readonly CombatSide[] = ['viewer', 'opponent']

/**
 * Doc 03 §3's `CombatLayoutInput` (rowCount plus each side's supporter count per row), derived
 * from a `CombatState` via `supportersBySide` above — consolidated here after three components
 * (`CombatViewport.tsx`, `CombatDragGhost.tsx`, `CombatDragContext.tsx`) each independently
 * re-derived this same loop, and `combatHalfExtent.test.ts` had to mirror it a fourth time just
 * to exercise it.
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
// Wave 2 — the phase model
// =================================================================================================

/**
 * Which SCREEN side an owner (a PlayerId) occupies, degrading to `null` for an owner that is
 * neither `attacker` nor `defender` instead of throwing.
 */
function screenSideOfOwner(s: CombatState, owner: string): CombatSide | null {
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER' // spectator: attacker on the right
  if (owner === s.attacker) return rightBattleSide === 'ATTACKER' ? 'viewer' : 'opponent'
  if (owner === s.defender) return rightBattleSide === 'DEFENDER' ? 'viewer' : 'opponent'
  return null
}

/**
 * **Is a skirmish currently mid-resolution?** Internal to the phase model — the one fact that
 * turns `RESOLVE_SKIRMISHES` from "the attacker's turn" into "nobody's turn, a decision is
 * owed".
 */
function skirmishResolutionPending(s: Pick<CombatState, 'pending'>): boolean {
  return s.pending?.['@kind'] === 'SkirmishResolution'
}

/**
 * Doc 09 §3.1 — **whose turn is it to advance the flow**, on the engine's own ATTACKER/DEFENDER
 * axis. A **port** of the engine's own per-step actor checks.
 */
export function actingBattleSide(
  s: Pick<CombatState, 'step' | 'awaiting' | 'pending'>,
): CombatBattleSide | null {
  switch (s.step) {
    case 'PLACE_ORDER_TOKEN':
      return null // transient — BattleApplier.java:45-47 in, BattleDecider.java:109 straight out
    case 'START_OF_BATTLE_ABILITIES':
      // FRESH here, unlike steps 4/7: both emissions are on this step's own path (BattleDecider
      // .java:110 opens awaiting ATTACKER, :398 hands to DEFENDER), and every step-2 decider gates
      // through currentAwaitedStep (:127, :179, :238, :262, :307).
      // `awaiting` keeps naming the ability's owner while the other side picks the unit it loses.
      if (s.pending?.['@kind'] === 'StartOfBattleForcedDestroy')
        return s.pending.abilityOwner === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'
      return s.awaiting
    case 'DRAW_COMBAT_CARDS':
      return null // transient — BattleDecider.java:454-472 draws and advances in one event list
    case 'ESTABLISH_SKIRMISHES':
      return 'ATTACKER' // BattleDecider.java:611 / :674 / :702 — frame.attacker(), not awaiting
    case 'ASSIGN_SUPPORT':
    case 'PLACE_COMBAT_CARDS':
      return s.awaiting // BattleDecider.java:2623-2641 — currentAwaitedStep reads awaiting here
    case 'RESOLVE_SKIRMISHES':
      // BattleDecider.java:1184 — frame.attacker, not awaiting — but ONLY while no row is
      // open::1190 refuses ResolveSkirmish outright when frame.resolvingSkirmish.isPresent, and
      // LegalCommandGenerator.java:1476 withholds it for the same reason.
      return skirmishResolutionPending(s) ? null : 'ATTACKER'
    case 'RESOLVE_SPLASH_DAMAGE':
      // Deliberately null: the actor is BattleQuery.affectedPlayer (BattleDecider.java:580-581),
      // a per-command question with no turn behind it.
      return null
    case 'RESOLVE_RETREATS': {
      // BattleDecider.java:2366-2367 — pendingRetreat().side() resolved to a PlayerId. A field
      // read, and a genuine scalar turn: exactly one side owes the retreat. `null` before the
      // obligation exists (BattleDecider.java:513-515 auto-concludes an empty one).
      const pending = s.pending
      if (pending?.['@kind'] === 'InstallationSwapOffer') return pending.holder
      return pending?.['@kind'] === 'Retreat' || pending?.['@kind'] === 'ExcessUnitLoss'
        ? pending.side
        : null
    }
  }
}

/**
 * The same answer on the SCREEN axis — folds `actingBattleSide` through the same
 * `viewerBattleSide(s) ?? 'ATTACKER'` spectator rule `sideOfUnit`/`playerIdForSide` already use,
 * so all three agree by construction.
 */
export function actingSide(s: CombatState): CombatSide | null {
  const battleSide = actingBattleSide(s)
  if (battleSide === null) return null
  const rightBattleSide = viewerBattleSide(s) ?? 'ATTACKER'
  return battleSide === rightBattleSide ? 'viewer' : 'opponent'
}

/**
 * The hot-seat seam, verbatim — `COMBAT_HOTSEAT`'s only reader. `side` may act right now iff it
 * is the currently acting screen side AND (the prototype is in hot-seat mode OR `side` is the
 * viewer).
 */
export function canAct(s: CombatState, side: CombatSide): boolean {
  if (actingSide(s) !== side) return false
  if (isSpectator(s)) return false
  return COMBAT_HOTSEAT || side === 'viewer'
}

/**
 * `BattleQuery.arrangementComplete`, `~130-140` — every row's `attackerUnit` AND `defenderUnit`
 * non-null. In the prototype the row count is fixed at open time from `skirmishCount(...)`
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
 * `standard` card. The reinforcement slot is never required. A card played from the deck stays
 * hidden from its owner too, so only `standardFromDeck` shows that it is there.
 */
export function cardPlacementComplete(s: CombatState, battleSide: CombatBattleSide): boolean {
  const cardsField = battleSide === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
  return s.skirmishes.every(
    (sk) => sk[cardsField].standard !== null || sk[cardsField].standardFromDeck,
  )
}

/**
 * Doc 09 §3.3's gate table, unit-drag half — **which units are offered as drag sources right
 * now**.
 *
 * ⚠ **Diverges from `sideOfUnit`/`supportersBySide` on unknown input.**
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
      // attacker arranges both sides' front lines.
      if (s.staging[unitSide].includes(unitId)) return true
      return s.skirmishes.some((sk) => sk.attackerUnit === unitId || sk.defenderUnit === unitId)
    case 'ASSIGN_SUPPORT':
      // The acting side's own staging panel, or its own already-placed support unit — never the
      // other side's, per BattleDecider.java:729 above.
      if (unitSide !== acting) return false
      if (s.staging[unitSide].includes(unitId)) return true
      return s.skirmishes.some((sk) => sk.supportingUnits.includes(unitId))
    default:
      // PLACE_COMBAT_CARDS / RESOLVE_SKIRMISHES / anything else: no unit drag sources at all.
      return false
  }
}

/**
 * Doc 09 §3.3's gate table, unit-drop half — **whether `slot` is a legal release point for
 * `unitId` right now**.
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
      // Empty frontline slots on the dragged unit's OWN owner's side — never the opponent's
      // half, in any phase.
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
