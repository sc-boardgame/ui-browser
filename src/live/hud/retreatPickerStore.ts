/**
 * retreatPickerStore — the request state (and the one pure selection→command function) behind
 * the in-HUD retreat picker.
 *
 * WHY THIS IS NOT "A SECOND EDITOR".
 *
 * `requestConfirm` resolves a boolean over a title/detail dialog; a retreat needs a checkbox
 * list whose selection IS the answer, which that store deliberately knows nothing about.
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
