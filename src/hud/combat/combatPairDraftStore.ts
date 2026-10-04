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
 *
 * > **CORRECTION (iteration 8, live-defect pass) — this store was correct; nothing ever READ it.**
 * > B.2 shipped `place`/`remove`/`clear` and the reseed-clear wiring exactly as designed, and the
 * > maintainer-reported defect ("the skirmish pairing is not behaving correctly... we don't want to
 * > fire the command on drop but rather on drop when an opposite unit is already placed") is NOT a
 * > timing bug in `CombatDragContext.tsx`'s release branch — that already places the first half here
 * > and submits only once the second half lands, matching the ask exactly. The actual defect: no
 * > component ever subscribed to `useCombatPairDraftStore`, so the first drop wrote here and the
 * > player saw **nothing happen** — no unit at the target row, still one sitting in staging — which
 * > reads exactly like "the pairing isn't behaving." Doc 01 §B.3's own description ("a drafted unit
 * > renders as *held* — it leaves the staging panel and appears on its target row, visibly
 * > provisional") and doc 02 §4.7's B.4 acceptance line ("a drafted unit renders held, not in the
 * > panel") both describe a render this repo never built. This pass adds it:
 * > `CombatUnitSlots.tsx` renders each drafted half at its slot-table position, `PENDING_OPACITY`
 * > translucent (the repo's established provisional band, `PendingUnitTokens.tsx`/
 * > `SetupCarriedPiece.tsx`/`CombatSlotHighlights.tsx`), through the same `UnitModel`/
 * > `PlacedUnitGroup` reuse `placedUnits` already uses (H4) — never a placeholder — and skips a
 * > (row, side) whose CONFIRMED half is already non-null, which is what keeps the reseed that
 * > confirms a pairing from briefly rendering the same unit twice (see that file's own comment).
 * > `CombatStagingArea.tsx` filters a drafted unit out of its origin panel via {@link
 * > draftedUnitIds} below, closing "not in the panel." Neither file's OWNING milestone in the
 * > original plan (B.4, doc 02 §4.1's file-ownership table) ever actually shipped this half of its
 * > own row — this pass finishes it.
 * >
 * > **`place`'s bidirectional-move fix, below, is a second, smaller defect this same pass found**
 * > once the draft became visible: re-aiming an already-drafted unit at a second row used to leave a
 * > stale duplicate half behind at the first (harmless while invisible; a real double-render once
 * > rendered). See `place`'s own doc comment.
 *
 * > **CORRECTION (issue #104) — a reseed no longer clears this store unconditionally.** While the
 * > battle is still in `ESTABLISH_SKIRMISHES`, `CombatDragContext.tsx` calls {@link
 * > reconcileDraftRows} (via `reconcile`) instead, which drops only what the new frame settled, so
 * > the rest of a half-built arrangement survives each confirmed pair. `clear()` remains for any
 * > frame past that step.
 */
import { create } from 'zustand'

import type { CombatSkirmish } from '../../state/combatTypes'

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
  /**
   * Aim `unitId` at `row`'s `side` half, overwriting whatever that row's `side` currently holds. The
   * OTHER side of the row is left exactly as it was.
   *
   * **Bidirectional move, in the SAME update** (iteration 8 live-defect pass — the render pass that
   * first made a drafted unit visible surfaced this): `unitId` is first cleared from every OTHER
   * row/side it might already occupy, exactly the discipline `combatStore.pairSkirmish`
   * (`combatDrop.ts`'s own header) already documents for the confirmed store — *"re-derives the
   * unit's CURRENT position from state itself... moves it correctly regardless of what `from`
   * said"*. Without this, re-aiming a unit that was already drafted at row 0 onto row 1 left a STALE
   * duplicate half behind at row 0 — invisible before this pass (nothing rendered the draft at all,
   * `CombatDragContext.tsx`'s header/`CombatUnitSlots.tsx`'s new provisional render), but a real
   * double-render once the draft became visible. A first-time placement (`unitId` not drafted
   * anywhere yet) pays for a no-op scan and behaves exactly as before.
   */
  place: (row: number, unitId: string, side: 'ATTACKER' | 'DEFENDER') => void
  /** Remove `unitId` from wherever it is currently drafted (at most one row, at most one side) — the
   *  drag-out gesture for a unit whose pairing was only ever local, never submitted. A no-op, with no
   *  new `rows` reference, when `unitId` is not drafted anywhere (the same no-op-when-unchanged
   *  discipline `combatDragStore.setHoveredSlotId` documents). */
  remove: (unitId: string) => void
  /**
   * Move `row`'s draft to `target` (swapping with whatever `target` held), so a row about to be
   * submitted sits where the server will put it. `PairSkirmish` APPENDS a skirmish (the row index
   * is not on the wire), so the confirmed pair lands at {@link confirmedRowCount}, not at the
   * padded row the player happened to complete first. A no-op, with no new `rows` reference, when
   * `row === target`.
   */
  moveRow: (row: number, target: number) => void
  /** Reconcile with a fresh frame instead of wiping (issue #104) — see {@link reconcileDraftRows}.
   *  `CombatDragContext.tsx` calls this on every `useCombatReseedEpoch()` change. */
  reconcile: (skirmishes: CombatSkirmish[], unitIds: ReadonlySet<string>) => void
  /** Full reset, back to the hoisted empty array (see this file's header) — for a frame that has
   *  left `ESTABLISH_SKIRMISHES` (or closed the battle), where no draft can survive. */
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
    // Strip `unitId` from wherever else it currently sits FIRST (see this action's own doc comment)
    // — a plain `.map()` over every existing row, never mutated in place (H3). Harmless when
    // `unitId` is not drafted anywhere yet: every row comes back with the same two values, just a
    // new object (still consistent with `rows` itself always being a fresh reference on write).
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
 * The draft as it should stand after a fresh frame (issue #104: "it is still not possible to first
 * place all frontline units of the first player and then the frontline units of the second
 * player"). The store used to be wiped on EVERY accepted frame, so the first completed pair's frame
 * threw away every other row's drafted half — placing all of the attacker's units first and then
 * the defender's could never work past the first pair. Now a frame only removes what it actually
 * settles:
 *
 *  - a half whose unit is now confirmed in some skirmish (the pair that just landed), or that is no
 *    longer in the battle at all, is dropped;
 *  - a half left on a row the server has since filled on that side (a pair landed somewhere the
 *    local aim did not expect) moves to the first row past the confirmed ones that is free on its
 *    side, so it stays visible and droppable rather than hiding under a confirmed unit.
 *
 * Returns `rows` itself (same reference) when nothing changes, and {@link EMPTY_ROWS} when nothing
 * is left drafted (H3).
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
 * Every unit id currently drafted, either half — a pure read, no store dependency of its own beyond
 * the `rows` snapshot the caller already holds (so it memoizes cleanly off the SAME dependency a
 * `useCombatPairDraftStore((s) => s.rows)` selector already gives a component).
 *
 * Two consumers (iteration 8 live-defect pass, closing doc 01 §B.3's own "leaves the staging panel"
 * claim, which nothing had implemented): `CombatStagingArea.tsx` filters a staging tile out when its
 * unit is drafted (the "not in the panel" half of "a drafted unit renders held, not in the panel",
 * doc 02 §4.7's B.4 acceptance line); `CombatUnitSlots.tsx` does not need this — it already knows
 * exactly which (row, side) each drafted unit occupies from `rows` directly.
 */
export function draftedUnitIds(rows: CombatPairDraftRow[]): Set<string> {
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.attackerUnit !== null) ids.add(row.attackerUnit)
    if (row.defenderUnit !== null) ids.add(row.defenderUnit)
  }
  return ids
}
