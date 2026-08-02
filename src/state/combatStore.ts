/**
 * combatStore — the combat viewport's client-local, WIRE-SHAPED state (Iteration 8 part one,
 * doc 06 §1; README D1; extended in wave 2 by **F.2**, doc 09 §3.4 / doc 10 F.2).
 *
 * ## Wave 2 — the phase actions (F.2)
 *
 * F.2 owns this file (+ `combatStore.test.ts` beside it) and adds the six actions that advance the
 * phased flow doc 09 §3 designs: `pairSkirmish`/`unpairSkirmish` (the front-line half of item 1,
 * doc 09 §3.2's atomic-`PairSkirmish`-split-in-two), `placeCombatCard`/`unplaceCombatCard` (step 6),
 * `confirmPhase` (doc 09 §3.4's four-command table, folded into one action keyed on `step` +
 * `awaiting`), and `resolveSkirmish` (doc 09 §3.5's resolve gesture, and nothing behind it). See each
 * action's own doc comment for its citation and the `report` this milestone filed for the full
 * transition table.
 *
 * `EMPTY_COMBAT_STATE.step` is now `'ESTABLISH_SKIRMISHES'` (doc 10's F.2 row) — a battle starts
 * with nothing placed, matching item 1's *"no units or combat cards should be placed by default"*.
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
 *
 * [Wave 2, K.2] `selectOpponentHand` is `hands.opponent`'s counterpart (DEVIATION 5, `combatTypes.ts`
 * — the hot-seat-only card ids the opponent's drag source needs), same plain-field-read reasoning,
 * `?? NO_CARDS` rather than `?? []` so the fallback for an omitted field is exactly as referentially
 * stable as a populated one.
 */
import { create } from 'zustand'
import type { CardId } from '../engine/types'
import { COMBAT_STEP6_FIRST_PLACER } from '../hud/combat/combatTypes'
import type { CombatBattleSide, CombatSide, CombatState, CombatUnit } from '../hud/combat/combatTypes'
import { actingBattleSide, sideOfUnit } from './combatModel'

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
/** [Wave 2, K.2] `hands.opponent`'s hoisted empty — same H3 discipline as its siblings. Always
 *  populated (even though the field itself is optional) so a store built from `EMPTY_COMBAT_STATE`
 *  never forces `selectOpponentHand` through its own `?? []` fallback. See `combatTypes.ts`'s
 *  `hands` field for the full DEVIATION 5 argument. */
const NO_HANDS: CombatState['hands'] = { viewer: NO_CARDS, opponentCount: 0, opponent: NO_CARDS }

/** The closed, empty battle the store starts in. `open: false`, so `<CombatViewport/>` — which is
 *  mounted unconditionally (doc 02 §5) — renders `null` until the debug menu seeds a fixture. */
export const EMPTY_COMBAT_STATE: CombatState = {
  open: false,
  // [Wave 2, F.2] Was 'ASSIGN_SUPPORT'. A battle now opens with nothing placed (doc 09 §3.2,
  // doc 10's F.2 row): `ESTABLISH_SKIRMISHES` is the first of the four steps the viewport builds.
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

/**
 * The store's actions.
 *
 * > **CORRECTION (wave 2, F.2).** Part one's header said *"deliberately few … there is no
 * > `pairSkirmish`, no `placeCard`, no `resolve`. Those are part two."* Doc 09 §3 brings the phased
 * > flow into THIS prototype (still with no server behind it — README D6 is unchanged), so those
 * > three now exist here, alongside `unpairSkirmish`, `unplaceCombatCard` and `confirmPhase`. What
 * > was true and remains true: every action is named after the **engine command** it will eventually
 * > submit (`Command.PairSkirmish`/`UnpairSkirmish`/`AssignSupport`/`UnassignSupport`/
 * > `PlaceStandardCard`+`PlaceReinforcementCard` (folded into one `placeCombatCard`, see its own
 * > comment)/`ConfirmArrangement`+`ConfirmSupport`+`ConfirmCardPlacement` (folded into
 * > `confirmPhase`)/`ResolveSkirmish`, doc 01 §3), not after the gesture — so the hookup diff reads
 * > as "this action now also submits". And D4 still holds: none of these validate anything beyond
 * > "where does this id currently sit" — see `confirmPhase`'s own comment for the explicit argument
 * > that permitting an incomplete confirm is the D4-consistent choice.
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

  // ===============================================================================================
  // Wave 2 (doc 09 §3 / doc 10 F.2) — the phase actions
  // ===============================================================================================

  /**
   * `ESTABLISH_SKIRMISHES` (turn 1, doc 09 §1.3): pairs `unitId` into `skirmishes[row]`'s front line
   * on **its own owner's** side — `attackerUnit` when `unit.owner === attacker`, `defenderUnit`
   * otherwise. This is the client-side half of the engine's atomic `Command.PairSkirmish(order,
   * attackerUnit, defenderUnit)` (`Command.java:600`): the gesture is necessarily one unit at a
   * time, so a row is briefly half-paired, which is exactly what `CombatSkirmish.attackerUnit`/
   * `.defenderUnit`'s wave-2 widening to `string | null` represents (doc 09 §3.2).
   *
   * Moves `unitId` from wherever it currently sits — its owner's staging panel, or another row's
   * front line on the same field — to `row`, in **one** update (this file's standing one-update
   * rule). If `row`'s own-side slot already holds a **different** unit, that unit is displaced back
   * to **its own owner's** staging panel, in the same update — never a separate remove-then-add.
   * Dropping a unit onto the row/side it already occupies is a no-op: the state comes back
   * referentially unchanged (`toBe`).
   */
  pairSkirmish: (unitId: string, row: number) => void
  /**
   * The inverse of `pairSkirmish` — `Command.UnpairSkirmish`'s client-side half: returns a placed
   * front-line unit to its owner's staging panel. A unit that is not currently paired anywhere
   * (already in staging, or an unknown id) is a referentially-unchanged no-op.
   */
  unpairSkirmish: (unitId: string) => void
  /**
   * `PLACE_COMBAT_CARDS` (turns 4-5, doc 09 §1.3): places `cardId` into `skirmishes[row]`'s `slot`
   * on the **currently acting** side's own card placement — `attackerCards` or `defenderCards`,
   * resolved via `actingBattleSide(state)` (F.1). Folds the engine's `Command.PlaceStandardCard`
   * and `PlaceReinforcementCard` into one action parameterised by `slot`, since both are the same
   * bookkeeping move with a different target field.
   *
   * This action does not itself check `step` or which side is acting beyond reading
   * `actingBattleSide` to pick the target field — same trust model `assignSupport` already has
   * (doc 09 §3.3/§4.2: the phase decides which gesture is *offered*, via `combatDrop.ts`'s
   * `candidateSlotsFor`; this store never re-derives that legality).
   *
   * Removes `cardId` from wherever it currently sits first — the acting side's own hand
   * (`hands.viewer` **or**, under the wave-2 hot seat, `hands.opponent` — see `combatTypes.ts`'s
   * `hands` field, DEVIATION 5), or another slot it was already placed in (a placed card is
   * re-draggable, `CombatCardDragPayload.from`'s `{ kind: 'slot' }` arm) — in the SAME update, the
   * same bidirectional-move discipline `assignSupport` already has for units. A card that lands on a
   * slot already holding a **different** card simply replaces it: D4 enforces nothing, and unlike a
   * displaced front-line unit there is no wire-shaped place to put THAT overwritten card back — this
   * is a separate, still-open gap from the source-hand one DEVIATION 5 closed (there is no `from`
   * information for the card being overwritten, on either side, by design). Dropping the same card
   * onto the slot it already occupies is a no-op (`toBe`).
   */
  placeCombatCard: (cardId: CardId, row: number, slot: 'standard' | 'reinforcement') => void
  /**
   * The inverse of `placeCombatCard`. Clears `skirmishes[row]`'s `slot` on the acting side's own
   * placement, in one update. An empty slot is a no-op (`toBe`).
   *
   * [Wave 2, K.2] Returns the card to whichever hand it came from: `hands.viewer` when the acting
   * battle side is the viewer's own, `hands.opponent` (DEVIATION 5, `combatTypes.ts`) otherwise —
   * when that array exists. If it doesn't (a pre-wave-2 or non-hot-seat `CombatState` that never
   * populated it), the slot is still cleared but there is no opponent hand array to return the id
   * to — the pre-K.2 behaviour, preserved as the degrade rather than a throw.
   */
  unplaceCombatCard: (row: number, slot: 'standard' | 'reinforcement') => void
  /**
   * Doc 09 §3.4's four-command table (`ConfirmArrangement` / `ConfirmSupport` ×2 /
   * `ConfirmCardPlacement` ×2), folded into one action keyed on `step` (+ `awaiting` where the
   * engine itself reads it, per `actingBattleSide`'s own citations). See this file's own report /
   * the implementation below for the transition table with its `BattleDecider.java` line per row.
   *
   * **Permits confirming an incomplete phase** — the D4-as-amended choice, deliberately: blocking on
   * "you haven't placed everything" would be this client re-implementing a check the real
   * `decideConfirmArrangement`/`decideConfirmSupport`/`decideConfirmCardPlacement` already own
   * server-side. `arrangementComplete`/`supportAssignmentComplete`/`cardPlacementComplete`
   * (`state/combatModel.ts`, F.1) exist precisely so the UI *can* decline to OFFER the gesture
   * (disable the Confirm button with a reason, doc 10 J.1) without this store adjudicating
   * anything — the same split `assignSupport`'s existing "permits a third supporter" test already
   * establishes. `confirmPhase` never validates; it only transitions.
   *
   * A no-op (referentially unchanged, `toBe`) from `RESOLVE_SKIRMISHES` and from any step outside
   * the four this viewport builds — there is no Confirm command there.
   */
  confirmPhase: () => void
  /**
   * `RESOLVE_SKIRMISHES` (turn 6, doc 09 §3.5): marks `row` resolved and nothing more — appends
   * `row` to `resolvedRows` (DEVIATION 4, prototype-only) and flips `faceUp` to `true` on **both**
   * of that row's card placements, so the row renders in the visibly-spent state doc 09 §3.5
   * describes. Does **not** change `step`; does **not** compare, decide a winner, destroy a unit,
   * or submit anything — doc 09 §3.5's hard scope boundary.
   *
   * Idempotent: resolving an already-resolved row is a referentially-unchanged no-op (`toBe`). An
   * out-of-range `row` is also a no-op.
   */
  resolveSkirmish: (row: number) => void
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

  // =============================================================================================
  // Wave 2 (doc 09 §3 / doc 10 F.2) — the phase actions. See each action's doc comment above
  // (the `CombatActions` interface) for the full argument; comments here are the citations only.
  // =============================================================================================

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

      // [Wave 2, K.2] The source hand is symmetric: `hands.viewer` by identity, or — under the hot
      // seat — `hands.opponent` (DEVIATION 5) by identity too. Whichever one currently contains the
      // card loses it; the other is left untouched (`toBe` on the unaffected array, since only one
      // property of `nextHands` ever changes).
      let nextHands = state.hands
      if (state.hands.viewer.includes(cardId)) {
        nextHands = { ...state.hands, viewer: state.hands.viewer.filter((id) => id !== cardId) }
      } else if (state.hands.opponent?.includes(cardId)) {
        nextHands = { ...state.hands, opponent: state.hands.opponent.filter((id) => id !== cardId) }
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

      // [Wave 2, K.2] The viewer's own card returns to `hands.viewer`; the opponent's returns to
      // `hands.opponent` (DEVIATION 5) when that array exists — see this action's doc comment for
      // the degrade when it doesn't.
      const rightBattleSide = state.viewer === state.attacker ? 'ATTACKER' : 'DEFENDER'
      let nextHands = state.hands
      if (battleSide === rightBattleSide) {
        nextHands = { ...state.hands, viewer: [...state.hands.viewer, cardId] }
      } else if (state.hands.opponent) {
        nextHands = { ...state.hands, opponent: [...state.hands.opponent, cardId] }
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
          // The engine emits no BattleSideAwaited here, so `awaiting` is left STALE on purpose —
          // the faithful mirror (doc 09 §1.2/§3.4). Do not "tidy" it to `null`.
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

/** [Wave 2, K.2] `hands.opponent`'s DEVIATION-5 card ids (`combatTypes.ts`), for `CombatHands.tsx`'s
 *  hot-seat drag source — NEVER for anything that decides what to paint (the opponent cluster
 *  always renders `opponentCount` `<CardBack>`s regardless of this selector's result; see
 *  `CombatHands.tsx`'s own header for the honesty argument).
 *
 *  Same allocation-free reasoning as `selectHand`: `hands.opponent` is already a `CardId[]` when
 *  present, so a verbatim read is already referentially stable. The `?? NO_CARDS` fallback (the same
 *  hoisted empty array `NO_HANDS` uses, never a fresh `[]`) keeps that true even for a `CombatState`
 *  that omits the optional field entirely — two calls against an unchanged store return the exact
 *  same reference either way. */
export function selectOpponentHand(s: CombatState): CardId[] {
  return s.hands.opponent ?? NO_CARDS
}
