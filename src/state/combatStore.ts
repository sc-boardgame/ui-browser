/**
 * combatStore — the combat viewport's client-local, WIRE-SHAPED state (Iteration 8 part one,
 * doc 06 §1; README D1).
 *
 * ⚠ **Wave-0 SKELETON.** The state fields below are real (so the viewport can mount and render
 * `null` from the very first commit), but every **action** and **selector** body is
 * `throw new Error('not implemented: A.2')`. Milestone **A.2** owns this file and
 * `combatStore.test.ts` beside it; no other milestone edits either.
 *
 * ## Why wire-shaped
 *
 * This is the decision that determines whether iteration 8 part two is a **projection swap** or a
 * **rewrite**. Shaped like the wire, part two is:
 *
 * ```ts
 * // live/projection/projectBattle.ts — NOT written this iteration
 * useCombatStore.getState().openCombat(projectBattle(frame, view, viewer))
 * ```
 *
 * …and nothing in `src/hud/combat/**` changes. Shaped like the SCREEN (`leftUnits`, `rightUnits`,
 * `rows[].leftCard`), every renderer has to be re-plumbed. See `hud/combat/combatTypes.ts` for the
 * field-by-field mirror and its three deliberate deviations.
 *
 * ## Why `state/` and not `hud/combat/`
 *
 * The repo's established store-in-`state`/component-in-`hud` split (`confirmStore.ts`'s header
 * states it): a store in `state/` can be opened from anywhere without an import edge into
 * `hud/**`. The debug trigger (doc 06 §4) and, later, `live/**`'s frame observer both need exactly
 * that — `live/**` may not import `hud/**` (`live/importBoundary.test.ts` rule 2).
 *
 * `hud/combat/combatDragStore.ts` is the deliberate contrast: transient gesture state with exactly
 * one consumer subtree, so it stays in `hud/combat/`.
 *
 * ## ⚠ The one defect this file is most likely to ship (doc 08 §5.1 / H3)
 *
 * ```ts
 * // WRONG — a fresh array per getSnapshot; React 19 + zustand 5 will loop or blank the page
 * export const selectStaging = (s, side) => s.staging[side].map((id) => s.units[id])
 * ```
 *
 * That is the exact shape of Iteration 7's blank-page defect — a crash-class failure the entire
 * unit suite could not see. Either memoize on the id array's identity, or have components subscribe
 * to the raw `string[]` (a stable reference, since the store replaces it only on a real change) and
 * resolve units in a `useMemo`. **A.2 must land a test that calls the selector twice against an
 * unchanged store and asserts REFERENTIAL EQUALITY of the result.**
 */
import { create } from 'zustand'
import type { CardId } from '../engine/types'
import type { CombatSide, CombatState, CombatUnit } from '../hud/combat/combatTypes'

/** Shared empty arrays/objects for `EMPTY_COMBAT_STATE`, hoisted to module scope so the closed
 *  store's snapshot is referentially stable forever — the H3 discipline, applied from line one. */
const NO_IDS: string[] = []
const NO_SKIRMISHES: CombatState['skirmishes'] = []
const NO_CARDS: CardId[] = []
const NO_UNITS: CombatState['units'] = {}
const NO_MODULES: CombatState['modules'] = { viewer: [], opponent: [] }
const NO_STAGING: CombatState['staging'] = { viewer: NO_IDS, opponent: NO_IDS }
const NO_HANDS: CombatState['hands'] = { viewer: NO_CARDS, opponentCount: 0 }

/** The closed, empty battle the store starts in. `open: false`, so `<CombatViewport/>` — which is
 *  mounted unconditionally (doc 02 §5) — renders `null` until the debug menu seeds a fixture. */
export const EMPTY_COMBAT_STATE: CombatState = {
  open: false,
  step: 'ASSIGN_SUPPORT',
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
}

/**
 * The store's actions. Deliberately few — the prototype's only mutation is the drag (doc 04 §6);
 * there is no `pairSkirmish`, no `placeCard`, no `resolve`. Those are part two.
 *
 * `assignSupport`/`unassignSupport` are named after the **engine commands** they will eventually
 * submit (`Command.AssignSupport`/`UnassignSupport`, doc 01 §3), not after the gesture — so the
 * hookup diff reads as "this action now also submits".
 */
export interface CombatActions {
  /**
   * Seed + show. Named `openCombat` rather than doc 06 §1.1's `open` because `CombatState` already
   * carries an `open: boolean` and a flat zustand store cannot hold both — doc 06 §4's own TopBar
   * snippet already calls it `openCombat(EXAMPLE_BATTLE)`.
   */
  openCombat: (state: CombatState) => void
  /** `open = false`. **Nothing else is cleared** — reopening the debug battle should show it as
   *  the player left it, which is also the cheapest way to eyeball that a drag really mutated the
   *  store (doc 06 §1.1). */
  close: () => void
  /**
   * Append `unitId` to `skirmishes[row].supportingUnits`, removing it from `staging` **or** from
   * its previous row — **one update, never two** (doc 04 §6). Dropping onto the row a unit is
   * already in is a **no-op**: the state must come back referentially unchanged, not
   * remove-then-re-add.
   */
  assignSupport: (unitId: string, row: number) => void
  /** Back to `staging[side of owner]`. Same one-update rule. */
  unassignSupport: (unitId: string) => void
}

export type CombatStore = CombatState & CombatActions

export const useCombatStore = create<CombatStore>(() => ({
  ...EMPTY_COMBAT_STATE,

  openCombat: () => {
    throw new Error('not implemented: A.2')
  },
  close: () => {
    throw new Error('not implemented: A.2')
  },
  assignSupport: () => {
    throw new Error('not implemented: A.2')
  },
  unassignSupport: () => {
    throw new Error('not implemented: A.2')
  },
}))

/**
 * The viewer's or opponent's staging-area contents, resolved to units.
 *
 * A **selector**, not a raw field read, because in part two `staging` stops being stored and
 * becomes derived ("every unit of mine in the contested area that is neither a front-line unit nor
 * an assigned supporter" — `BattleQuery.unassignedSupportCandidates`'s exact definition). Writing
 * it as a selector now means part two changes this body and not its callers.
 *
 * ⚠ **Must not allocate per call.** See this file's header — this is H3, the single most likely
 * crash in the iteration.
 */
export function selectStaging(_s: CombatState, _side: CombatSide): CombatUnit[] {
  throw new Error('not implemented: A.2')
}

/** The viewer's hand card ids. Same selector-not-field-read reasoning, and the same no-allocation
 *  rule, as `selectStaging` (doc 06 §1: *"Same for `hands`"*). */
export function selectHand(_s: CombatState): CardId[] {
  throw new Error('not implemented: A.2')
}
