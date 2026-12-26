/** combatStore — the combat viewport's client-local, WIRE-SHAPED state. */
import { create } from 'zustand'
import type { CardId } from '../engine/types'
import { COMBAT_STEP6_FIRST_PLACER } from '../hud/combat/combatTypes'
import type {
  CombatBattleSide,
  CombatSide,
  CombatState,
  CombatUnit,
} from '../hud/combat/combatTypes'
import { actingBattleSide, sideOfUnit } from './combatModel'

/**
 * Shared empty arrays/objects for `EMPTY_COMBAT_STATE`, hoisted to module scope so the closed
 * store's snapshot is referentially stable forever — the H3 discipline, applied from line one.
 */
const NO_IDS: string[] = []
/** `resolvedRows`' hoisted empty — the same H3 discipline as its siblings. */
const NO_ROWS: number[] = []
const NO_SKIRMISHES: CombatState['skirmishes'] = []
const NO_CARDS: CardId[] = []
const NO_UNITS: CombatState['units'] = {}
const NO_MODULES: CombatState['modules'] = { viewer: [], opponent: [] }
const NO_STAGING: CombatState['staging'] = { viewer: NO_IDS, opponent: NO_IDS }
const NO_HANDS: CombatState['hands'] = { viewer: NO_CARDS, opponentCount: 0 }

/**
 * The closed, empty battle the store starts in. `open: false`, so `<CombatViewport/>` — which is
 * mounted unconditionally — renders `null` until the debug menu seeds a fixture.
 */
export const EMPTY_COMBAT_STATE: CombatState = {
  open: false,
  // A battle now opens with nothing placed: `ESTABLISH_SKIRMISHES` is the first of the four
  // steps the viewport builds.
  step: 'ESTABLISH_SKIRMISHES',
  awaiting: null,
  planetId: '',
  areaIndex: 0,
  attacker: '',
  defender: '',
  skirmishes: NO_SKIRMISHES,
  viewer: '',
  units: NO_UNITS,
  staging: NO_STAGING,
  hands: NO_HANDS,
  modules: NO_MODULES,
  resolvedRows: NO_ROWS,
}

/** The store's actions. */
export interface CombatActions {
  /** Seed + show. */
  openCombat: (state: CombatState) => void
  /**
   * `open = false`. **Nothing else is cleared** — reopening the debug battle should show it as
   * the player left it, which is also the cheapest way to eyeball that a drag really mutated the
   * store.
   */
  close: () => void
  /**
   * Append `unitId` to `skirmishes[row].supportingUnits`, removing it from `staging` **or** from
   * its previous row — **one update, never two**. Dropping onto the row a unit is already in is
   * a **no-op**: the state must come back referentially unchanged, not remove-then-re-add.
   */
  assignSupport: (unitId: string, row: number) => void
  /** Back to `staging[side of owner]`. Same one-update rule. A unit that is not currently a
   *  supporter anywhere (already in staging, or an unknown id) is a no-op. */
  unassignSupport: (unitId: string) => void

  // ===============================================================================================
  // Wave 2 — the phase actions
  // ===============================================================================================

  /**
   * `ESTABLISH_SKIRMISHES`: pairs `unitId` into `skirmishes[row]`'s front line on **its own
   * owner's** side — `attackerUnit` when `unit.owner === attacker`, `defenderUnit` otherwise.
   */
  pairSkirmish: (unitId: string, row: number) => void
  /**
   * The inverse of `pairSkirmish` — `Command.UnpairSkirmish`'s client-side half: returns a placed
   * front-line unit to its owner's staging panel. A unit that is not currently paired anywhere
   * (already in staging, or an unknown id) is a referentially-unchanged no-op.
   */
  unpairSkirmish: (unitId: string) => void
  /**
   * `PLACE_COMBAT_CARDS`: places `cardId` into `skirmishes[row]`'s `slot` on the **currently
   * acting** side's own card placement — `attackerCards` or `defenderCards`, resolved via
   * `actingBattleSide(state)` (F.1).
   */
  placeCombatCard: (cardId: CardId, row: number, slot: 'standard' | 'reinforcement') => void
  /**
   * The inverse of `placeCombatCard`. Clears `skirmishes[row]`'s `slot` on the acting side's own
   * placement, in one update.
   */
  unplaceCombatCard: (row: number, slot: 'standard' | 'reinforcement') => void
  /**
   * Doc 09 §3.4's four-command table (`ConfirmArrangement` / `ConfirmSupport` ×2 /
   * `ConfirmCardPlacement` ×2), folded into one action keyed on `step` (+ `awaiting` where the
   * engine itself reads it, per `actingBattleSide`'s own citations). See this file's own report
   * / the implementation below for the transition table with its `BattleDecider.java` line per
   * row.
   */
  confirmPhase: () => void
  /**
   * `RESOLVE_SKIRMISHES`: marks `row` resolved and nothing more — appends `row` to
   * `resolvedRows` (DEVIATION 4, prototype-only) and flips `faceUp` to `true` on **both** of
   * that row's card placements, so the row renders in the visibly-spent state doc 09 §3.5
   * describes.
   */
  resolveSkirmish: (row: number) => void
}

export type CombatStore = CombatState & CombatActions

/** `staging[side]` id array identity -> its resolved `CombatUnit[]`. */
const stagingResolutionCache = new WeakMap<string[], CombatUnit[]>()

export const useCombatStore = create<CombatStore>((set) => ({
  ...EMPTY_COMBAT_STATE,

  openCombat: (state) => set({ ...state, open: true }),

  close: () => set({ open: false }),

  assignSupport: (unitId, row) =>
    set((state) => {
      let fromStagingSide: CombatSide | null = null
      if (state.staging.viewer.includes(unitId)) fromStagingSide = 'viewer'
      else if (state.staging.opponent.includes(unitId)) fromStagingSide = 'opponent'

      let fromRow = -1
      if (fromStagingSide === null) {
        fromRow = state.skirmishes.findIndex((sk) => sk.supportingUnits.includes(unitId))
      }

      // Already in the target row (from a support row, not staging): no-op, referentially
      // unchanged. Returning `state` itself (not a copy) lets zustand's own `Object.is` check skip
      // notifying subscribers entirely — see combatStore.test.ts's zero-call assertion.
      if (fromRow === row) return state

      const nextStaging = fromStagingSide
        ? {
            ...state.staging,
            [fromStagingSide]: state.staging[fromStagingSide].filter((id) => id !== unitId),
          }
        : state.staging

      const nextSkirmishes = state.skirmishes.map((sk, i) => {
        if (i === row) return { ...sk, supportingUnits: [...sk.supportingUnits, unitId] }
        if (i === fromRow) {
          return { ...sk, supportingUnits: sk.supportingUnits.filter((id) => id !== unitId) }
        }
        return sk
      })

      return { staging: nextStaging, skirmishes: nextSkirmishes }
    }),

  unassignSupport: (unitId) =>
    set((state) => {
      const fromRow = state.skirmishes.findIndex((sk) => sk.supportingUnits.includes(unitId))
      // Not currently a placed supporter (already in staging, or unknown): no-op.
      if (fromRow === -1) return state

      const side = sideOfUnit(state, unitId)
      const nextSkirmishes = state.skirmishes.map((sk, i) =>
        i === fromRow
          ? { ...sk, supportingUnits: sk.supportingUnits.filter((id) => id !== unitId) }
          : sk,
      )
      const nextStaging = {
        ...state.staging,
        [side]: [...state.staging[side], unitId],
      }

      return { skirmishes: nextSkirmishes, staging: nextStaging }
    }),

  // =============================================================================================
  // Wave 2 — the phase actions.

  pairSkirmish: (unitId, row) =>
    set((state) => {
      const unit = state.units[unitId]
      const targetSk = state.skirmishes[row]
      if (!unit || !targetSk) return state // unknown unit / out-of-range row: no-op

      const field: 'attackerUnit' | 'defenderUnit' =
        unit.owner === state.attacker ? 'attackerUnit' : 'defenderUnit'

      // Already paired at this exact row/side: referentially-unchanged no-op.
      if (targetSk[field] === unitId) return state

      const screenSide = sideOfUnit(state, unitId)
      const fromStagingSide = state.staging[screenSide].includes(unitId) ? screenSide : null
      const fromRow =
        fromStagingSide === null ? state.skirmishes.findIndex((sk) => sk[field] === unitId) : -1

      // A different unit already sits in the target row/side: it is displaced back to ITS OWN
      // owner's staging panel, in this same update (never a separate remove-then-add).
      const displacedId = targetSk[field]
      const displacedSide = displacedId ? sideOfUnit(state, displacedId) : null

      const nextSkirmishes = state.skirmishes.map((sk, i) => {
        if (i === row) return { ...sk, [field]: unitId }
        if (i === fromRow) return { ...sk, [field]: null }
        return sk
      })

      let nextStaging = state.staging
      if (fromStagingSide !== null || displacedId !== null) {
        nextStaging = { ...state.staging }
        if (fromStagingSide !== null) {
          nextStaging[fromStagingSide] = nextStaging[fromStagingSide].filter((id) => id !== unitId)
        }
        if (displacedId !== null && displacedSide !== null) {
          nextStaging[displacedSide] = [...nextStaging[displacedSide], displacedId]
        }
      }

      return { skirmishes: nextSkirmishes, staging: nextStaging }
    }),

  unpairSkirmish: (unitId) =>
    set((state) => {
      const unit = state.units[unitId]
      if (!unit) return state

      const field: 'attackerUnit' | 'defenderUnit' =
        unit.owner === state.attacker ? 'attackerUnit' : 'defenderUnit'
      const fromRow = state.skirmishes.findIndex((sk) => sk[field] === unitId)
      // Not currently paired anywhere: no-op.
      if (fromRow === -1) return state

      const screenSide = sideOfUnit(state, unitId)
      const nextSkirmishes = state.skirmishes.map((sk, i) =>
        i === fromRow ? { ...sk, [field]: null } : sk,
      )
      const nextStaging = {
        ...state.staging,
        [screenSide]: [...state.staging[screenSide], unitId],
      }

      return { skirmishes: nextSkirmishes, staging: nextStaging }
    }),

  placeCombatCard: (cardId, row, slot) =>
    set((state) => {
      const targetSk = state.skirmishes[row]
      const battleSide = actingBattleSide(state)
      if (!targetSk || battleSide === null) return state

      const cardsField = battleSide === 'ATTACKER' ? 'attackerCards' : 'defenderCards'

      // Already placed at this exact row/slot: referentially-unchanged no-op.
      if (targetSk[cardsField][slot] === cardId) return state

      // Find where the card currently sits, if anywhere already placed (a placed card is
      // re-draggable — `CombatCardDragPayload.from`'s `{ kind: 'slot' }` arm).
      let fromRow = -1
      let fromSlot: 'standard' | 'reinforcement' | null = null
      for (let i = 0; i < state.skirmishes.length; i++) {
        const placement = state.skirmishes[i][cardsField]
        if (placement.standard === cardId) {
          fromRow = i
          fromSlot = 'standard'
          break
        }
        if (placement.reinforcement === cardId) {
          fromRow = i
          fromSlot = 'reinforcement'
          break
        }
      }

      const nextSkirmishes = state.skirmishes.map((sk, i) => {
        const isTarget = i === row
        const isSource = i === fromRow
        if (!isTarget && !isSource) return sk
        let placement = sk[cardsField]
        // A different card already sitting in the target slot is simply overwritten — see the
        // `placeCombatCard` doc comment for why there is nowhere wire-shaped to send it back to.
        if (isSource && fromSlot) placement = { ...placement, [fromSlot]: null }
        if (isTarget) placement = { ...placement, [slot]: cardId }
        return { ...sk, [cardsField]: placement }
      })

      // The only hand this store carries any more is `hands.viewer` — if the card isn't there,
      // it came from another slot, so `nextHands` is left untouched.
      let nextHands = state.hands
      if (state.hands.viewer.includes(cardId)) {
        nextHands = { ...state.hands, viewer: state.hands.viewer.filter((id) => id !== cardId) }
      }

      return { skirmishes: nextSkirmishes, hands: nextHands }
    }),

  unplaceCombatCard: (row, slot) =>
    set((state) => {
      const sk = state.skirmishes[row]
      const battleSide = actingBattleSide(state)
      if (!sk || battleSide === null) return state

      const cardsField = battleSide === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
      const cardId = sk[cardsField][slot]
      if (cardId === null) return state // nothing there: no-op

      const nextSkirmishes = state.skirmishes.map((s, i) =>
        i === row ? { ...s, [cardsField]: { ...s[cardsField], [slot]: null } } : s,
      )

      // The viewer's own card returns to `hands.viewer`; the opponent's battle side has no hand
      // array to return to any more (see this action's own doc comment) — the slot still clears,
      // `hands` is simply left untouched.
      const rightBattleSide = state.viewer === state.attacker ? 'ATTACKER' : 'DEFENDER'
      let nextHands = state.hands
      if (battleSide === rightBattleSide) {
        nextHands = { ...state.hands, viewer: [...state.hands.viewer, cardId] }
      }

      return { skirmishes: nextSkirmishes, hands: nextHands }
    }),

  confirmPhase: () =>
    set((state) => {
      switch (state.step) {
        case 'ESTABLISH_SKIRMISHES':
          // ConfirmArrangement — BattleDecider.java:710-711.
          return { step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' as CombatBattleSide }

        case 'ASSIGN_SUPPORT':
          if (state.awaiting === 'ATTACKER') {
            // ConfirmSupport, attacker's half — BattleDecider.java:796.
            return { awaiting: 'DEFENDER' as CombatBattleSide }
          }
          if (state.awaiting === 'DEFENDER') {
            // ConfirmSupport, defender's half — closes the step. BattleDecider.java:802-805.
            return { step: 'PLACE_COMBAT_CARDS', awaiting: COMBAT_STEP6_FIRST_PLACER }
          }
          return state // awaiting is null: nothing to confirm

        case 'PLACE_COMBAT_CARDS': {
          if (state.awaiting === null) return state
          if (state.awaiting === COMBAT_STEP6_FIRST_PLACER) {
            // ConfirmCardPlacement, first placer — BattleDecider.java:1154.
            const other: CombatBattleSide =
              COMBAT_STEP6_FIRST_PLACER === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'
            return { awaiting: other }
          }
          // ConfirmCardPlacement, second placer — closes the step. BattleDecider.java:1157-1158.
          return { step: 'RESOLVE_SKIRMISHES' }
        }

        default:
          // RESOLVE_SKIRMISHES (no Confirm command there) and anything else: no-op.
          return state
      }
    }),

  resolveSkirmish: (row) =>
    set((state) => {
      if (row < 0 || row >= state.skirmishes.length) return state
      if (state.resolvedRows.includes(row)) return state // already resolved: idempotent no-op

      const nextSkirmishes = state.skirmishes.map((sk, i) =>
        i === row
          ? {
              ...sk,
              attackerCards: { ...sk.attackerCards, faceUp: true },
              defenderCards: { ...sk.defenderCards, faceUp: true },
            }
          : sk,
      )

      return { resolvedRows: [...state.resolvedRows, row], skirmishes: nextSkirmishes }
    }),
}))

/**
 * The viewer's or opponent's staging-area contents, resolved to units.
 *
 * A **selector**, not a raw field read, because in part two `staging` stops being stored and
 * becomes derived ("every unit of mine in the contested area that is neither a front-line unit
 * nor an assigned supporter" — `BattleQuery.unassignedSupportCandidates`'s exact definition).
 */
export function selectStaging(s: CombatState, side: CombatSide): CombatUnit[] {
  const ids = s.staging[side]
  const cached = stagingResolutionCache.get(ids)
  if (cached) return cached
  const resolved = ids.map((id) => s.units[id])
  stagingResolutionCache.set(ids, resolved)
  return resolved
}

/**
 * The viewer's hand card ids. Same selector-not-field-read reasoning as `selectStaging` — but no
 * memoization is needed: `hands.viewer` is already a `CardId[]`, stored directly with no per-id
 * resolution, so a verbatim field read is already allocation-free and already referentially
 * stable across calls against an unchanged store.
 */
export function selectHand(s: CombatState): CardId[] {
  return s.hands.viewer
}
