/**
 * combatPairDraftStore — the client-local buffer for turn 1's atomic `PairSkirmish` gesture.
 *
 * This store is that first half's only home: one entry per padded viewport row the player has
 * aimed at so far, each holding whichever of `attackerUnit`/`defenderUnit` has landed on that
 * row.
 */
import { create } from 'zustand'

import type { CombatSkirmish } from '../../state/combatTypes'

/** One padded front-line row's local aim — never a board fact. */
export interface CombatPairDraftRow {
  attackerUnit: string | null
  defenderUnit: string | null
}

export interface CombatPairDraftState {
  /**
   * One entry per padded row touched so far, in row order. A row below the highest one ever
   * `place`d is `{ attackerUnit: null, defenderUnit: null }` if neither half has landed there
   * yet — `place` pads with empty rows up to its target index, it never leaves a gap.
   */
  rows: CombatPairDraftRow[]
  /**
   * Aim `unitId` at `row`'s `side` half, overwriting whatever that row's `side` currently holds.
   * The OTHER side of the row is left exactly as it was.
   */
  place: (row: number, unitId: string, side: 'ATTACKER' | 'DEFENDER') => void
  /** Remove `unitId` from wherever it is currently drafted (at most one row, at most one side) — the
   *  drag-out gesture for a unit whose pairing was only ever local, never submitted. A no-op, with no
   *  new `rows` reference, when `unitId` is not drafted anywhere (the same no-op-when-unchanged
   *  discipline `combatDragStore.setHoveredSlotId` documents). */
  remove: (unitId: string) => void
  /**
   * Move `row`'s draft to `target` (swapping with whatever `target` held), so a row about to be
   * submitted sits where the server will put it. `PairSkirmish` APPENDS a skirmish (the row
   * index is not on the wire), so the confirmed pair lands at {@link confirmedRowCount}, not at
   * the padded row the player happened to complete first.
   */
  moveRow: (row: number, target: number) => void
  /** Reconcile with a fresh frame instead of wiping (issue #104) — see {@link reconcileDraftRows}.
   *  `CombatDragContext.tsx` calls this on every `useCombatReseedEpoch()` change. */
  reconcile: (skirmishes: CombatSkirmish[], unitIds: ReadonlySet<string>) => void
  /**
   * Full reset, back to the hoisted empty array — for a frame that has left
   * `ESTABLISH_SKIRMISHES` (or closed the battle), where no draft can survive.
   */
  clear: () => void
}

/** Hoisted so `clear` — and the initial state — always hand back the same reference. */
const EMPTY_ROWS: CombatPairDraftRow[] = []

function emptyRow(): CombatPairDraftRow {
  return { attackerUnit: null, defenderUnit: null }
}

export const useCombatPairDraftStore = create<CombatPairDraftState>((set, get) => ({
  rows: EMPTY_ROWS,

  place: (row, unitId, side) => {
    // Strip `unitId` from wherever else it currently sits FIRST — a plain `.map` over every
    // existing row, never mutated in place. Harmless when `unitId` is not drafted anywhere yet:
    // every row comes back with the same two values, just a new object (still consistent with
    // `rows` itself always being a fresh reference on write).
    const stripped = get().rows.map((r) => ({
      attackerUnit: r.attackerUnit === unitId ? null : r.attackerUnit,
      defenderUnit: r.defenderUnit === unitId ? null : r.defenderUnit,
    }))
    while (stripped.length <= row) stripped.push(emptyRow())
    const current = stripped[row]!
    stripped[row] =
      side === 'ATTACKER'
        ? { attackerUnit: unitId, defenderUnit: current.defenderUnit }
        : { attackerUnit: current.attackerUnit, defenderUnit: unitId }
    set({ rows: stripped })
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

  moveRow: (row, target) => {
    if (row === target) return
    const next = get().rows.slice()
    while (next.length <= Math.max(row, target)) next.push(emptyRow())
    const moved = next[row]!
    next[row] = next[target]!
    next[target] = moved
    set({ rows: next })
  },

  reconcile: (skirmishes, unitIds) => {
    const current = get().rows
    const next = reconcileDraftRows(current, skirmishes, unitIds)
    if (next !== current) set({ rows: next })
  },

  clear: () => set({ rows: EMPTY_ROWS }),
}))

/**
 * How many leading rows of a projected `skirmishes` list are real, server-confirmed pairs. The live
 * projection pads the list with fully-empty rows after the real ones (`projectBattle.ts`'s padding
 * note), so this is the index of the first fully-empty row — where the next `PairSkirmish` lands.
 */
export function confirmedRowCount(skirmishes: CombatSkirmish[]): number {
  const firstEmpty = skirmishes.findIndex(
    (sk) => sk.attackerUnit === null && sk.defenderUnit === null,
  )
  return firstEmpty === -1 ? skirmishes.length : firstEmpty
}

/**
 * The draft as it should stand after a fresh frame (issue #104: "it is still not possible to
 * first place all frontline units of the first player and then the frontline units of the second
 * player").
 */
export function reconcileDraftRows(
  rows: CombatPairDraftRow[],
  skirmishes: CombatSkirmish[],
  unitIds: ReadonlySet<string>,
): CombatPairDraftRow[] {
  if (rows.length === 0) return rows
  const confirmedRows = confirmedRowCount(skirmishes)
  const confirmed = new Set<string>()
  for (const sk of skirmishes) {
    if (sk.attackerUnit !== null) confirmed.add(sk.attackerUnit)
    if (sk.defenderUnit !== null) confirmed.add(sk.defenderUnit)
  }
  const keep = (id: string | null): string | null =>
    id !== null && unitIds.has(id) && !confirmed.has(id) ? id : null
  const next = rows.map((r) => ({
    attackerUnit: keep(r.attackerUnit),
    defenderUnit: keep(r.defenderUnit),
  }))

  const sides = ['attackerUnit', 'defenderUnit'] as const
  for (const side of sides) {
    for (let row = 0; row < next.length; row++) {
      const id = next[row]![side]
      if (id === null) continue
      const occupied = row < skirmishes.length && skirmishes[row]![side] !== null
      if (!occupied) continue
      next[row]![side] = null
      let target = confirmedRows
      while (target < next.length && next[target]![side] !== null) target++
      while (next.length <= target) next.push(emptyRow())
      next[target]![side] = id
    }
  }

  while (
    next.length > 0 &&
    next[next.length - 1]!.attackerUnit === null &&
    next[next.length - 1]!.defenderUnit === null
  ) {
    next.pop()
  }
  if (next.length === 0) return EMPTY_ROWS
  const unchanged =
    next.length === rows.length &&
    next.every(
      (r, i) =>
        r.attackerUnit === rows[i]!.attackerUnit && r.defenderUnit === rows[i]!.defenderUnit,
    )
  return unchanged ? rows : next
}

/**
 * Every unit id currently drafted, either half — a pure read, no store dependency of its own
 * beyond the `rows` snapshot the caller already holds (so it memoizes cleanly off the SAME
 * dependency a `useCombatPairDraftStore((s) => s.rows)` selector already gives a component).
 */
export function draftedUnitIds(rows: CombatPairDraftRow[]): Set<string> {
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.attackerUnit !== null) ids.add(row.attackerUnit)
    if (row.defenderUnit !== null) ids.add(row.defenderUnit)
  }
  return ids
}
