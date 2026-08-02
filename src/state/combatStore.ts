/**
 * combatStore — the combat viewport's client-local, WIRE-SHAPED state (Iteration 8 part one,
 * doc 06 §1; README D1).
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
 * `rows[].leftCard`), every renderer has to be re-plumbed. `CombatState` mirrors the wire's
 * `BattleFrame`/`Skirmish` field-for-field with exactly three deliberate deviations — `open`
 * (client-local), `viewer` (not on `BattleFrame`; `PlayerView.player` has it), and `units`/
 * `staging`/`hands`/`modules` (prototype fixtures, not yet on any frame). See
 * `hud/combat/combatTypes.ts` for the full field-by-field mirror and its comments — this file adds
 * no state shape of its own, only behaviour.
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
 * ## D4 — nothing here enforces a rule
 *
 * `assignSupport` permits everything: a third supporter into a row works, an unknown unit id is
 * accepted. There is no server to ask in the prototype, so the client asks nothing. The only
 * invariant this file itself maintains is bookkeeping, not rules: a unit moves from wherever it
 * currently sits (staging or a support row) to wherever it is told to go, in one update.
 *
 * ## The H3 contract — read this before writing a consumer (doc 08 §5.1)
 *
 * Iteration 7 shipped a zustand selector that returned a fresh array per `getSnapshot`, which
 * produced a blank page on every load — the entire unit suite could not see it because nothing in
 * that suite ever called the selector twice against an unchanged store and compared references.
 *
 * `selectStaging(state, side)` resolves `state.staging[side]` (an id array) to `CombatUnit[]`,
 * memoized in a `WeakMap` keyed on that id array's OWN identity. `staging[side]` is only ever
 * replaced — never mutated in place — by `assignSupport`/`unassignSupport`/`openCombat`, so:
 *
 *   - Two calls against an unchanged store return the exact same `CombatUnit[]` reference.
 *   - A call after a real change (the id array was replaced) recomputes exactly once and caches
 *     the new result under the new array's identity.
 *
 * **The contract for every consumer (B.6/C.3/D.2 and beyond): call `selectStaging(state, side)`
 * from inside a zustand selector callback**, e.g. `useCombatStore((s) => selectStaging(s, 'viewer'))`.
 * Never write the inline `s.staging[side].map((id) => s.units[id])` shape yourself — that
 * reallocates on every `getSnapshot` and is the exact defect this contract exists to prevent.
 * `selectHand` needs no such memoization: `hands.viewer` is already a `CardId[]` stored directly
 * (no id-to-object resolution happens), so returning it verbatim is already allocation-free and
 * already referentially stable — `selectHand` is a plain field read, on purpose, not a coincidence.
 */
import { create } from 'zustand'
import type { CardId } from '../engine/types'
import type { CombatSide, CombatState, CombatUnit } from '../hud/combat/combatTypes'
import { sideOfUnit } from './combatModel'

/** Shared empty arrays/objects for `EMPTY_COMBAT_STATE`, hoisted to module scope so the closed
 *  store's snapshot is referentially stable forever — the H3 discipline, applied from line one. */
const NO_IDS: string[] = []
/** [Wave 2, W2.0 skeleton] `resolvedRows`' hoisted empty — the same H3 discipline as its siblings.
 *  **F.2 owns this file**; W2.0 lands only this one field, because `CombatState.resolvedRows` is
 *  required and the green bar must pass on the skeleton alone (doc 10 §1's CORRECTION). */
const NO_ROWS: number[] = []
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
  resolvedRows: NO_ROWS,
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
   *
   * Replaces the ENTIRE state (every `CombatState` field, `open` forced `true` regardless of what
   * the fixture set) in one `set` — a full reseed, not a merge. A caller that wants "just show the
   * board as it was" should call `useCombatStore.setState({ open: true })` directly rather than
   * `openCombat` again, since `openCombat` is a reseed by contract; see this file's own report for
   * the tension with the live-verification script's reopen step, which is E.2's call to resolve at
   * the debug-menu callsite, not this action's.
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
  /** Back to `staging[side of owner]`. Same one-update rule. A unit that is not currently a
   *  supporter anywhere (already in staging, or an unknown id) is a no-op. */
  unassignSupport: (unitId: string) => void
}

export type CombatStore = CombatState & CombatActions

/** `staging[side]` id array identity -> its resolved `CombatUnit[]`. See this file's header (the
 *  H3 contract) for why keying on the id array's OWN identity — not `(state, side)` — is what makes
 *  this safe: the id array is only ever replaced, never mutated, so its identity alone tells us
 *  whether the resolved units could have changed. */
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
}))

/**
 * The viewer's or opponent's staging-area contents, resolved to units.
 *
 * A **selector**, not a raw field read, because in part two `staging` stops being stored and
 * becomes derived ("every unit of mine in the contested area that is neither a front-line unit nor
 * an assigned supporter" — `BattleQuery.unassignedSupportCandidates`'s exact definition). Writing
 * it as a selector now means part two changes this body and not its callers.
 *
 * ⚠ **Must not allocate per call, and doesn't.** See this file's header for the full H3 contract:
 * memoized on `state.staging[side]`'s own array identity, so two calls against an unchanged store
 * return the exact same array reference.
 */
export function selectStaging(s: CombatState, side: CombatSide): CombatUnit[] {
  const ids = s.staging[side]
  const cached = stagingResolutionCache.get(ids)
  if (cached) return cached
  const resolved = ids.map((id) => s.units[id])
  stagingResolutionCache.set(ids, resolved)
  return resolved
}

/** The viewer's hand card ids. Same selector-not-field-read reasoning as `selectStaging` (doc 06
 *  §1: *"Same for `hands`"*) — but no memoization is needed: `hands.viewer` is already a
 *  `CardId[]`, stored directly with no per-id resolution, so a verbatim field read is already
 *  allocation-free and already referentially stable across calls against an unchanged store. */
export function selectHand(s: CombatState): CardId[] {
  return s.hands.viewer
}
