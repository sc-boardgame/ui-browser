/**
 * retreatPickerStore — the request state (and the one pure selection→command function) behind the
 * in-HUD retreat picker (Iteration 6, Stream B, docs .../iteration6/03-retreat-drag.md §1.1).
 *
 * WHY THIS EXISTS AT ALL. `Retreat` declares `editable: ['unitList']`, so
 * `commandTypeNeedsConfirm('Retreat')` is `true` and the established path — `submitAndReport` →
 * `openConfirmFor` → `consoleStore.pendingConfirm` → `ConfirmSend` → the console's `RetreatEditor`
 * — would have cost this stream ZERO new code. That path is ruled out by the maintainer decision
 * recorded in README §5, decision 5: *"the console should not be required anymore in a finished
 * game."* `openConfirmFor` opens the console panel, so a map gesture routed through it is exactly
 * the console redirect the directive forbids.
 *
 * WHY THIS IS NOT "A SECOND EDITOR" (README §4's scope guard). The rules logic is not duplicated:
 * both this picker and the console's `RetreatEditor` are thin drivers over the SAME two pure
 * `sc-console/core` functions, `retreatUnitChoices` (which units may go) and `withRetreatUnits`
 * (how the choice becomes a command). `RetreatEditor.tsx` is ~60 lines of which almost all is JSX;
 * what is reproduced here is that JSX, on a surface `live/**` is allowed to mount, not the logic.
 * Precedent: `ResolutionEditor`'s `InlinePaymentStep` reuses `PaymentEditor`'s pure core functions
 * rather than the component, for the same reason. **A second SURFACE, not a second
 * implementation** — if a future change needs new retreat rules, they belong in core, where both
 * surfaces read them.
 *
 * WHY A STORE RATHER THAN `state/confirmStore`. `requestConfirm()` resolves a boolean over a
 * title/detail dialog; a retreat needs a checkbox list whose selection IS the answer, which that
 * store deliberately knows nothing about (see its header — "no command types, nothing
 * destroy-specific"). It also renders through `hud/common/ConfirmModal`, and `live/**` may not
 * import `hud/**` (`live/importBoundary.test.ts` rule 2) — the same constraint that made
 * `CommandChooser` re-implement its own popover. So this follows `chooserStore`'s shape instead:
 * a tiny live-local zustand slice + a `live/hud` component, both inside the boundary.
 *
 * One request at a time (a battle offers one retreat), and closing without confirming submits
 * NOTHING — a cancelled retreat leaves the board untouched and the command still legal.
 */
import { create } from 'zustand'
import { idKey, withRetreatUnits } from 'sc-console/core'
import type { Retreat, UnitChoice, UnitId } from 'sc-console/core'

export interface RetreatPickerStore {
  /** The collapsed representative `Retreat` the drop resolved to — null when nothing is pending.
   *  Its `units` field is the server's canonical preselection and is about to be overwritten by
   *  the player's choice; every OTHER field (`order`, `route`, `destAreaIndex`) is what the drop
   *  actually named and is never touched. */
  pending: Retreat | null
  open: (cmd: Retreat) => void
  close: () => void
}

export const useRetreatPickerStore = create<RetreatPickerStore>((set) => ({
  pending: null,
  open: (cmd) => set({ pending: cmd }),
  close: () => set({ pending: null }),
}))

/**
 * The `Retreat` a picker selection names — produced by core's own `withRetreatUnits`, NEVER by
 * hand-assembling the command's field list.
 *
 * That distinction is the whole point of doc 03 §1.1's "second surface, not second implementation"
 * and is pinned by this module's test: the returned command is the server-offered candidate with
 * exactly one field substituted, so `order` (an opaque, unconstructable `OrderId` — doc 01 §4.1),
 * `route` and `destAreaIndex` are carried through verbatim and cannot drift.
 *
 * Units come out in `choices` order, which is `retreatUnitChoices`' own order — and that order is
 * load-bearing, not cosmetic: the engine destroys units beyond the destination's capacity **in the
 * client-supplied order** (doc 01 §4.4.3, `BattleDecider.java:2427-2436`), so the list is a
 * PRIORITY list. `RetreatPicker` says so on screen.
 */
export function retreatForSelection(
  cmd: Retreat,
  choices: readonly UnitChoice[],
  selected: ReadonlySet<string>,
): Retreat {
  const units: UnitId[] = choices.filter((c) => selected.has(idKey(c.value))).map((c) => c.value)
  return withRetreatUnits(cmd, units)
}

/** The keys `retreatUnitChoices` preselected (the server's canonical unit list) — the picker's
 *  initial selection state. Kept here, beside `retreatForSelection`, so the round trip
 *  choices → selection → command is testable without rendering anything. */
export function initialRetreatSelection(choices: readonly UnitChoice[]): Set<string> {
  return new Set(choices.filter((c) => c.checked).map((c) => idKey(c.value)))
}
