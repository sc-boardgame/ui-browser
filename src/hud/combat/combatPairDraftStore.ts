/**
 * combatPairDraftStore — the client-local buffer for turn 1's atomic `PairSkirmish` gesture
 * (Iteration 9, milestone **B.2**; doc 01 §B.3).
 *
 * `Command.PairSkirmish(player, order, attackerUnit, defenderUnit)` names **both** front-line
 * halves and creates the whole `Skirmish` row in one command — there is no half-pair command, and
 * README E2's no-optimism rule means there is no local `CombatState` mutation to park the first half
 * in either (doc 02 §4.4: *"there is no optimistic state and therefore no reconciliation"*). This
 * store is that first half's only home: one entry per padded viewport row the player has aimed at so
 * far (doc 01 §A.4's padding), each holding whichever of `attackerUnit`/`defenderUnit` has landed on
 * that row.
 *
 * ## Why this is not optimism
 *
 * It never claims a board fact. `CombatState` is never written from here — `hud/combat/
 * CombatDragContext.tsx`'s live release branch is this store's ONLY writer, and it never calls a
 * `combatStore` action while doing so. A drafted unit renders as *held*, the exact status
 * `state/startingForcesStore.ts`'s `draft` already carries for an in-progress `PlaceStartingForces`
 * (that file's own header: *"a starting-forces assignment is genuinely client-local until Confirm
 * sends it"*) — this store is that same shape at N = 2 halves instead of a whole roster.
 *
 * ## Where it lives, and why `live/**` cannot clear it directly
 *
 * `hud/combat/`, not `state/` — `combatDragStore.ts`'s own precedent (`state/combatStore.ts`'s
 * header: *"transient interaction state with exactly one consumer subtree stays in `hud/combat/`"*).
 * Nothing in `live/**` reads or writes this store: `live/**` may not import `hud/**`
 * (`src/live/importBoundary.test.ts`), which is exactly why `live/liveGestures.ts` exposes a reseed
 * EPOCH (`noteCombatReseed`/`combatReseedEpoch`/`subscribeCombatReseed`) instead of calling
 * `clear()` on this store itself. `CombatDragContext.tsx` watches `useCombatReseedEpoch()`
 * (`live/liveReact.ts`) and calls `clear()` on **every** change — unconditionally, never on a diff,
 * never on a guess about which pairing landed (doc 01 §B.3: *"the load-bearing part"*; doc 02 §4.4
 * rule 3). That is also what keeps a **contradicting** frame (the server paired a row differently
 * than the local aim) from leaving any residue: the reseed always overwrites `CombatState` wholesale
 * (hookup guide §2.4) and always bumps the epoch first, so the draft that named the old aim is gone
 * by the time the new frame renders, regardless of whether the aim and the frame agree.
 *
 * ## The H3 contract (doc 08 §5.1; doc 02 §4.3's hazard table)
 *
 * `rows` is only ever REPLACED, never mutated in place, and `clear()` restores the exact same
 * hoisted `EMPTY_ROWS` reference every time — `state/combatStore.ts:86-102`'s discipline
 * (`NO_IDS`/`NO_ROWS`/etc., hoisted to module scope so a closed store's snapshot is referentially
 * stable forever), applied here from line one. A store that was never drafted into, or that was just
 * cleared, hands back the identical array reference on every read.
 */
import { create } from 'zustand'

/** One padded front-line row's local aim — never a board fact (see this file's header). */
export interface CombatPairDraftRow {
  attackerUnit: string | null
  defenderUnit: string | null
}

export interface CombatPairDraftState {
  /** One entry per padded row touched so far, in row order (doc 01 §A.4/§B.3). A row below the
   *  highest one ever `place`d is `{ attackerUnit: null, defenderUnit: null }` if neither half has
   *  landed there yet — `place` pads with empty rows up to its target index, it never leaves a gap. */
  rows: CombatPairDraftRow[]
  /** Aim `unitId` at `row`'s `side` half, overwriting whatever that row's `side` currently holds.
   *  The OTHER side of the row is left exactly as it was. */
  place: (row: number, unitId: string, side: 'ATTACKER' | 'DEFENDER') => void
  /** Remove `unitId` from wherever it is currently drafted (at most one row, at most one side) — the
   *  drag-out gesture for a unit whose pairing was only ever local, never submitted. A no-op, with no
   *  new `rows` reference, when `unitId` is not drafted anywhere (the same no-op-when-unchanged
   *  discipline `combatDragStore.setHoveredSlotId` documents). */
  remove: (unitId: string) => void
  /** Full reset, back to the hoisted empty array (see this file's header). `CombatDragContext.tsx`
   *  calls this on every `useCombatReseedEpoch()` change — the store's ONLY clear trigger. */
  clear: () => void
}

/** Hoisted so `clear()` — and the initial state — always hand back the same reference (H3). */
const EMPTY_ROWS: CombatPairDraftRow[] = []

function emptyRow(): CombatPairDraftRow {
  return { attackerUnit: null, defenderUnit: null }
}

export const useCombatPairDraftStore = create<CombatPairDraftState>((set, get) => ({
  rows: EMPTY_ROWS,

  place: (row, unitId, side) => {
    const next = get().rows.slice()
    while (next.length <= row) next.push(emptyRow())
    const current = next[row]!
    next[row] =
      side === 'ATTACKER'
        ? { attackerUnit: unitId, defenderUnit: current.defenderUnit }
        : { attackerUnit: current.attackerUnit, defenderUnit: unitId }
    set({ rows: next })
  },

  remove: (unitId) => {
    const current = get().rows
    let changed = false
    const next = current.map((row) => {
      if (row.attackerUnit !== unitId && row.defenderUnit !== unitId) return row
      changed = true
      return {
        attackerUnit: row.attackerUnit === unitId ? null : row.attackerUnit,
        defenderUnit: row.defenderUnit === unitId ? null : row.defenderUnit,
      }
    })
    if (changed) set({ rows: next })
  },

  clear: () => set({ rows: EMPTY_ROWS }),
}))
