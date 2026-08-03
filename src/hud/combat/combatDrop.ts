/**
 * combatDrop — PURE: which slots are candidates, and what a release does (doc 09 §3.3's gate table;
 * doc 10 F.4).
 *
 * Implemented by milestone **D.2** (part one) and rewritten for the phased flow by **F.4** (wave 2).
 * F.4 owns this file and `combatDrop.test.ts` beside it this wave; no other milestone edits either.
 *
 * ## What changed this wave
 *
 * Part one had exactly one gesture (drag a unit onto a prospective support slot) and no phases.
 * Wave 2's item 1 adds a phase machine (`state/combatModel.ts`, F.1) that gates *which* gesture is
 * offered at all, so both exported functions now take the `CombatState` as an extra parameter and
 * consult F.1's ported predicates rather than re-deriving anything:
 *
 *  - `candidateSlotsFor` gains a **third parameter**, `state: CombatState` (doc 10 F.4's own words).
 *    Its body is doc 09 §3.3's gate table, filtered through `canDropUnitOn`/`actingSide`/`canAct` —
 *    this file never re-derives F.1's gate table, it consumes it.
 *  - `resolveCombatRelease` also gains a `state: CombatState` parameter (not named explicitly by doc
 *    10, but required by the table below: distinguishing a `ESTABLISH_SKIRMISHES` miss from an
 *    `ASSIGN_SUPPORT` one needs the phase, and a release only ever has a `slot | null`, never the
 *    state, otherwise). K.1 (`CombatDragContext.tsx`) and K.3 (`CombatDragGhost.tsx`,
 *    `CombatSlotHighlights.tsx`) are the three call sites; both changes are additive parameters, so
 *    K.1/K.3 add one argument each rather than restructure anything.
 *
 * ⚠ **This intentionally breaks `CombatDragContext.tsx`'s, `CombatDragGhost.tsx`'s and
 * `CombatSlotHighlights.tsx`'s calls to both functions until K.1 (wave 4) and K.3 (wave 5) land** —
 * doc 10 §4.2's own cross-milestone-hazards table names exactly this for `candidateSlotsFor` ("F.4
 * lands it; K.1/K.3 consume it") and the same reasoning applies to `resolveCombatRelease`. Those
 * three files are not owned by F.4 and are not touched here; `npx tsc` will show 2-arg-call errors in
 * them until their owning milestones land. That is the documented shape of this wave's dependency
 * graph, not a defect in this commit.
 *
 * ## No legality, only layout (README D4, amended in wave 2 — doc 09 §4.2)
 *
 * Still true: no client-side rulebook decides whether a *particular* drop is allowed (a third
 * supporter in one row still works; any attacker unit may pair against any defender unit). What is
 * new is that **the phase decides which gesture is offered at all** — during `PLACE_COMBAT_CARDS`
 * there are no unit-drag candidates, because the step is not about units. That is a layout property
 * ("what the surface offers"), not a verdict on whether a particular drop is legal, and it is why
 * `candidateSlotsFor` reads `state.step` — see doc 09 §4.2 for the full argument.
 *
 * ## The front-line drag-origin type gap (doc 10 §2.1's CORRECTION, G.1) — closed WITHOUT a type
 * ## change or an edit to `CombatUnitSlots.tsx`
 *
 * `CombatUnitDragPayload.from` has no `{ kind: 'frontline' }` variant (`combatTypes.ts` is frozen
 * this wave outside a documented amendment), so `CombatUnitSlots.tsx` (G.1, not owned here) stopgaps
 * a front-line-origin drag as `{ kind: 'staging' }` — indistinguishable, at the type level, from a
 * genuine staging-origin drag. G.1's own CORRECTION says "full correctness lands with F.4."
 *
 * **Decision: no `combatTypes.ts` change, no `CombatUnitSlots.tsx` edit needed.** The fix is to branch
 * the MISS resolution on **`state.step`**, not on `payload.from.kind`. During `ESTABLISH_SKIRMISHES`,
 * a `combatUnit` miss ALWAYS resolves to `{ kind: 'unpair', unitId }`, regardless of `from`.
 * `combatStore.unpairSkirmish` is a referentially-unchanged no-op for a unit that is not currently
 * paired (`fromRow === -1`) — exactly the genuine-staging-origin case — and moves a genuinely-paired
 * front-line unit back to its own staging panel otherwise — exactly doc 09 §3.3's stated
 * `ESTABLISH_SKIRMISHES` row ("a placed front-line unit, back to its own staging panel
 * (`UnpairSkirmish`)"). The store's own idempotency absorbs the type-level ambiguity, so there is
 * nothing for a `{ kind: 'frontline' }` variant to add. If `combatTypes.ts` is ever widened for other
 * reasons, this file does not need the new arm.
 *
 * A HIT never needed the distinction either: `combatStore.pairSkirmish` re-derives the unit's current
 * position from `state` itself (staging vs. another row), so dropping a placed front-line unit onto
 * another empty front-line slot moves it correctly regardless of what `from` said.
 *
 * `nearestSlot` and `COMBAT_SNAP_RADIUS` deliberately live in `combatSceneLayout.ts` beside the
 * table they search, not here: one module owns the geometry (doc 04 §7). This file imports that
 * module's geometry constants/helpers rather than re-deriving them, for the same reason.
 *
 * ## Iteration 9, milestone **B.1** — the gate becomes a parameter (doc 01 §C.3)
 *
 * `canDropUnitOn` (`state/combatModel.ts`) was, until now, imported and called directly by
 * `candidateSlotsFor` — a client-side gate hard-wired into an otherwise pure layout function. In
 * live mode the SERVER owns legality (`legal`), so this file must not decide it. `candidateSlotsFor`
 * now takes a fourth parameter, `gate: CombatDropGate` (`(unitId, slot) => boolean`), and calls
 * `gate(...)` everywhere it used to call `canDropUnitOn(state, ...)` directly. `resolveCombatRelease`
 * is untouched — it never called `canDropUnitOn` itself.
 *
 * This is a pure extraction, not a behaviour change: the precedent is `src/live/sceneDrop.ts` being
 * pulled out of `src/live/buildDrop.ts` with `buildDrop.test.ts` passing unmodified (that file's own
 * header). Here the analogous proof is `combatDrop.test.ts` passing with every case unmodified except
 * for one added argument — `(u, s) => canDropUnitOn(state, u, s)`, mock mode's gate, byte-identical
 * to the old hard-wired call. Live mode will pass a `legal`-backed predicate instead (B.2/B.3,
 * `liveGestures.ts`'s `combatAcceptsUnitDrop`) — see `CombatDropGate`'s own doc comment below.
 *
 * The three call sites (`CombatDragContext.tsx`, `CombatDragGhost.tsx`, `CombatSlotHighlights.tsx`)
 * each gained the same one-line argument, passing mock mode's gate — B.2/B.3 replace that argument
 * with the live gate; this milestone does not restructure any of the three call sites otherwise.
 */
import {
  FRONTLINE_X,
  rowZ,
  sideSign,
  SUPPORT_PITCH,
  UNIT_SLOT_HALF,
} from './combatSceneLayout'
import { actingSide, canAct } from '../../state/combatModel'
import type { CombatDragPayload, CombatSlot, CombatSlotTable, CombatState } from './combatTypes'
import type { CardId } from '../../engine/types'

/**
 * [Iteration 9, milestone **B.1** — doc 01 §C.3] Whether `unitId` may be dropped on `slot` at all.
 * Mock mode passes `(u, s) => canDropUnitOn(state, u, s)` — `state/combatModel.ts`'s gate table,
 * byte-identical to this file's pre-B.1 hard-wired behaviour. Live mode passes a `legal`-backed
 * predicate instead (`src/live/liveGestures.ts`'s `combatAcceptsUnitDrop`, wave B.2/B.3): in live
 * mode the server owns legality, so this file must not import `combatModel.ts` directly — it takes
 * the verdict as a parameter and stays a pure geometry/layout function, exactly as the header above
 * already says of `candidateSlotsFor` as a whole ("no client-side rulebook … only layout").
 */
export type CombatDropGate = (unitId: string, slot: CombatSlot) => boolean

/**
 * What a release resolves to. Still not a legality check (README D4 as amended, doc 09 §4.2) — every
 * kind below is a straight port of doc 09 §3.3's gesture table, never a rules verdict.
 */
export type CombatRelease =
  /** A unit HIT during `ESTABLISH_SKIRMISHES`: pair `unitId` onto `row`'s own-owner front line
   *  (`combatStore.pairSkirmish`). Same-row no-op is `pairSkirmish`'s own job, not this file's — see
   *  the header. */
  | { kind: 'pair'; unitId: string; row: number }
  /** A unit MISS during `ESTABLISH_SKIRMISHES`, unconditionally (`combatStore.unpairSkirmish`) — see
   *  the header's "front-line drag-origin type gap" section for why this does not need `from.kind`. */
  | { kind: 'unpair'; unitId: string }
  /** A unit HIT over a candidate, in any OTHER phase that offers unit candidates (today: only
   *  `ASSIGN_SUPPORT`). If `from.kind === 'support'` the unit leaves its old row in the SAME store
   *  update — never remove-then-add as two. Kept as the pre-wave-2 name (`assign`, not `pair`) since
   *  it still maps to `combatStore.assignSupport`, a different action from `pairSkirmish`. */
  | { kind: 'assign'; unitId: string; row: number }
  /** A unit MISS outside `ESTABLISH_SKIRMISHES`, having started from a support slot → back to the
   *  staging area (`combatStore.unassignSupport`). */
  | { kind: 'unassign'; unitId: string }
  /** A card HIT during `PLACE_COMBAT_CARDS`: place `cardId` into `row`'s acting-side `slot`
   *  (`combatStore.placeCombatCard`). */
  | { kind: 'placeCard'; cardId: CardId; row: number; slot: 'standard' | 'reinforcement' }
  /** A card MISS having started from an already-placed slot → back to the acting side's hand
   *  (`combatStore.unplaceCombatCard`). A card dragged from the HAND that misses has nowhere to
   *  "return" from (it never left the hand) — that case resolves to `none` below. */
  | { kind: 'returnCard'; row: number; slot: 'standard' | 'reinforcement' }
  /** Released anywhere else. **Silent, no toast**: a miss here means "you released over empty
   *  ground", which is not information — the candidate outlines already showed where the drops were
   *  (doc 04 §6's original reasoning, unchanged). Also the result of re-dropping onto the row/slot a
   *  unit or card is already in — a **no-op**, not a remove-and-re-add (that de-duplication is each
   *  store action's own job, not this file's — see the header). */
  | { kind: 'none' }

/** One prospective `support` slot for `row`, on `side` — the position ONE PAST whatever `side`
 *  already has there, read off the real table (never re-derived from a separate count). Not part of
 *  `table.slots` itself (only OCCUPIED support positions are, doc 03 §3) — this is speculative, the
 *  same shape D.2 originally built for the viewer-only case, generalised to whichever side is
 *  currently acting. */
function prospectiveSupportSlot(table: CombatSlotTable, row: number, side: CombatSlot['side']): CombatSlot {
  const existing = table.slots.filter(
    (s) => s.row === row && s.side === side && s.kind === 'support',
  ).length
  const sign = sideSign(side)
  return {
    id: `sk${row}-${side}-support-${existing}`,
    row,
    side,
    kind: 'support',
    index: existing,
    position: [sign * (FRONTLINE_X + SUPPORT_PITCH * (existing + 1)), 0, rowZ(row, table.rowCount)],
    half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF],
  }
}

/**
 * The slots a given payload may be dropped on — the search space for `nearestSlot`, filtered
 * *before* the distance test. Doc 09 §3.3's gate table, as one function:
 *
 * | `state.step` | `payload.kind` | Candidates |
 * |---|---|---|
 * | `ESTABLISH_SKIRMISHES` | `combatUnit` | empty `frontline` slots on the dragged unit's own owner's side (`gate` filters `table.slots` directly — the table always carries one frontline slot per row per side, occupied or not, doc 03 §3) |
 * | `ASSIGN_SUPPORT` | `combatUnit` | one prospective `support` slot per row, on the CURRENTLY ACTING side (never the dragged unit's own side directly — `gate`'s own ownership check is what actually restricts this to the acting side's units, so a defensive miscall here still degrades to `[]` rather than leaking a candidate to the wrong owner) |
 * | `PLACE_COMBAT_CARDS` | `combatCard` | the acting side's `standardCard` **and** `reinforcementCard` slots, every row |
 * | anything else | either | `[]` |
 *
 * Total: `rowCount === 0` and an unknown unit id both degrade to `[]` without throwing — mock mode's
 * `gate` (`canDropUnitOn`, F.1) already has that contract, and this function adds none of its own
 * that could regress it. [Iteration 9, **B.1**, doc 01 §C.3] `gate` is a plain `(unitId, slot) =>
 * boolean` predicate, supplied by the caller rather than hard-wired: mock mode passes
 * `(u, s) => canDropUnitOn(state, u, s)` (byte-identical to this function's pre-B.1 behaviour —
 * every existing `combatDrop.test.ts` case still passes, now by explicitly threading that closure
 * through); live mode will pass a `legal`-backed predicate instead (B.2/B.3), since in live mode the
 * server owns legality and a gate returning `false` must yield no candidates regardless of what the
 * geometry above would otherwise offer.
 */
export function candidateSlotsFor(
  payload: CombatDragPayload,
  table: CombatSlotTable,
  state: CombatState,
  gate: CombatDropGate,
): CombatSlot[] {
  if (payload.kind === 'combatCard') {
    if (state.step !== 'PLACE_COMBAT_CARDS') return []
    const acting = actingSide(state)
    if (acting === null || !canAct(state, acting)) return []
    return table.slots.filter(
      (slot) =>
        (slot.kind === 'standardCard' || slot.kind === 'reinforcementCard') && slot.side === acting,
    )
  }

  // payload.kind === 'combatUnit'
  switch (state.step) {
    case 'ESTABLISH_SKIRMISHES':
      return table.slots.filter((slot) => slot.kind === 'frontline' && gate(payload.unitId, slot))

    case 'ASSIGN_SUPPORT': {
      const acting = actingSide(state)
      if (acting === null) return []
      const candidates: CombatSlot[] = []
      for (let row = 0; row < table.rowCount; row++) {
        const prospective = prospectiveSupportSlot(table, row, acting)
        if (gate(payload.unitId, prospective)) candidates.push(prospective)
      }
      return candidates
    }

    default:
      // PLACE_COMBAT_CARDS / RESOLVE_SKIRMISHES / anything else: a combatUnit payload has nowhere
      // to land — those steps are not about units (doc 09 §3.3's table).
      return []
  }
}

/**
 * Doc 09 §3.3's release table, as one pure decision. `slot` is `nearestSlot`'s answer (`null` = a
 * miss). See this file's header for the full argument behind each branch, in particular the
 * `ESTABLISH_SKIRMISHES`-miss-is-always-`unpair` decision that closes the `from.kind` type gap.
 */
export function resolveCombatRelease(
  payload: CombatDragPayload,
  slot: CombatSlot | null,
  state: CombatState,
): CombatRelease {
  if (payload.kind === 'combatCard') {
    if (slot !== null) {
      const cardSlot: 'standard' | 'reinforcement' =
        slot.kind === 'standardCard' ? 'standard' : 'reinforcement'
      return { kind: 'placeCard', cardId: payload.cardId, row: slot.row, slot: cardSlot }
    }
    // A miss. A card dragged from an already-placed slot returns to the hand; one dragged straight
    // from the hand simply never left it, so there is nothing to undo.
    if (payload.from.kind === 'slot') {
      return { kind: 'returnCard', row: payload.from.row, slot: payload.from.slot }
    }
    return { kind: 'none' }
  }

  // payload.kind === 'combatUnit'
  if (slot !== null) {
    // A hit during ESTABLISH_SKIRMISHES pairs the front line; `combatStore.pairSkirmish` re-derives
    // the unit's CURRENT position from `state` itself, so this needs no `from` at all (see header).
    if (state.step === 'ESTABLISH_SKIRMISHES') {
      return { kind: 'pair', unitId: payload.unitId, row: slot.row }
    }
    // Any other phase offering unit candidates today (ASSIGN_SUPPORT) keeps the pre-wave-2 shape:
    // `combatStore.assignSupport` already does the remove-then-add / same-row no-op in one update.
    return { kind: 'assign', unitId: payload.unitId, row: slot.row }
  }

  // A miss. During ESTABLISH_SKIRMISHES this is UNCONDITIONALLY an unpair attempt — see the header's
  // "front-line drag-origin type gap" section for why `combatStore.unpairSkirmish`'s own no-op
  // absorbs the case where the drag actually started from staging (never paired -> no-op).
  if (state.step === 'ESTABLISH_SKIRMISHES') {
    return { kind: 'unpair', unitId: payload.unitId }
  }
  // Outside that step, where the drag STARTED decides the fallback (unchanged from part one): a
  // support-origin miss returns to staging; anything else (staging-origin, or a phase with no
  // candidates at all) is a silent no-op.
  if (payload.from.kind === 'support') return { kind: 'unassign', unitId: payload.unitId }
  return { kind: 'none' }
}
