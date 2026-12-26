import { combatLayoutInput } from '../../state/combatModel'
import { isPhoneSizedViewport } from '../common/phoneViewport'
import { focusSlots } from './combatFocusLayout'
import type { CombatStage } from './combatFocusLayout'
import { useCombatFocusStore } from './combatFocusStore'
import { getCombatPanX } from './combatPan'
import { COMBAT_SNAP_RADIUS, combatGroundPoint, combatSlots } from './combatSceneLayout'
import type { CombatPairDraftRow } from './combatPairDraftStore'
import type { CombatSlotTable, CombatState } from './combatTypes'

/** The least width a skirmish's plate needs beside its neighbours, gap included. */
export const PLATE_ROOM_PX = 236
/** With more rows than this the units get too small to tell apart, whatever the screen. */
export const MAX_ROWS_AT_ONCE = 4

/**
 * Whether the battle shows one skirmish at a time and the others as a list: always on a phone, and
 * wherever they would no longer fit side by side at a size worth looking at.
 */
export function combatShowsOneSkirmish(
  viewportWidthPx: number,
  viewportHeightPx: number,
  rowCount: number,
): boolean {
  if (rowCount === 0) return false
  return (
    isPhoneSizedViewport(viewportWidthPx, viewportHeightPx) ||
    rowCount > MAX_ROWS_AT_ONCE ||
    rowCount * PLATE_ROOM_PX > viewportWidthPx
  )
}

/** The skirmish on show, or null while all of them are. */
export function focusedCombatRow(rowCount: number, wanted: number): number | null {
  if (typeof window === 'undefined') return null
  if (!combatShowsOneSkirmish(window.innerWidth, window.innerHeight, rowCount)) return null
  return Math.min(Math.max(wanted, 0), rowCount - 1)
}

/** The field as it is drawn: every skirmish, or the one on show fitted to the free part of the window. */
export function combatField(
  state: CombatState,
  wanted: number,
  stage: CombatStage | null,
  aspect: number,
): CombatSlotTable {
  const layout = combatLayoutInput(state)
  const row = focusedCombatRow(layout.rowCount, wanted)
  if (row === null) return combatSlots(layout, aspect)
  const cards = state.step !== 'ESTABLISH_SKIRMISHES' && state.step !== 'ASSIGN_SUPPORT'
  return focusSlots(layout, row, cards, window.innerWidth, window.innerHeight, stage)
}

export function currentCombatField(state: CombatState, aspect: number): CombatSlotTable {
  const { row, stage } = useCombatFocusStore.getState()
  return combatField(state, row, stage, aspect)
}

/** With one skirmish on show there is nothing next to it to hit by mistake. */
const FOCUS_SNAP_RADIUS = 1.6
export const combatSnapRadius = (table: CombatSlotTable): number =>
  table.focus ? FOCUS_SNAP_RADIUS : COMBAT_SNAP_RADIUS

/** The point of the ground under a pixel of the field's canvas. */
export function combatGroundAt(
  table: CombatSlotTable,
  xPx: number,
  yPx: number,
  width: number,
  height: number,
): [number, number, number] {
  const [dx, dy] = table.focus?.shift ?? [0, 0]
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  return combatGroundPoint(
    (xPx - dx) / w,
    (yPx - dy) / h,
    w / h,
    getCombatPanX(),
    table.distance,
    table.focus?.aimZ,
  )
}

/** What the battle is waiting for, by skirmish. */
export interface CombatRowNeeds {
  /** Rows with a unit the player has to choose. */
  choices: readonly number[]
  /** Rows without the player's standard card. */
  cardless: readonly number[]
  drafts: readonly CombatPairDraftRow[]
}

const unpairedRows = (state: CombatState, drafts: readonly CombatPairDraftRow[]): number[] =>
  state.skirmishes.flatMap((sk, row) =>
    (sk.attackerUnit ?? drafts[row]?.attackerUnit) && (sk.defenderUnit ?? drafts[row]?.defenderUnit)
      ? []
      : [row],
  )

/** The skirmishes that want attention next, first one first. Empty when any will do. */
export function combatRowsDue(state: CombatState, needs: CombatRowNeeds): readonly number[] {
  if (needs.choices.length > 0) return needs.choices
  if (state.pending?.['@kind'] === 'SkirmishResolution') return [state.pending.skirmishIndex]
  switch (state.step) {
    case 'ESTABLISH_SKIRMISHES':
      return unpairedRows(state, needs.drafts)
    case 'PLACE_COMBAT_CARDS':
      return needs.cardless
    case 'RESOLVE_SKIRMISHES':
      return state.resolvedRows.slice(-1)
    default:
      return []
  }
}
