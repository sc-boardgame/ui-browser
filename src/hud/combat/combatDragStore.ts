import { create } from 'zustand'
import type { CombatDragPayload } from './combatTypes'

/** What is being dragged, and what was picked with a tap to be placed with a second tap. The live
 *  pointer position is not here (see `combatDragPointer.ts`): it changes too often for a render. */
export interface CombatDragState {
  dragging: boolean
  payload: CombatDragPayload | null
  hoveredSlotId: string | null
  picked: CombatDragPayload | null
  begin: (payload: CombatDragPayload) => void
  setHoveredSlotId: (id: string | null) => void
  end: () => void
  /** Picks the piece; picking the same one again puts it back. */
  pick: (payload: CombatDragPayload) => void
  clearPick: () => void
}

export function pickKey(payload: CombatDragPayload): string {
  return payload.kind === 'combatUnit' ? `unit:${payload.unitId}` : `card:${payload.cardId}`
}

export const useCombatDragStore = create<CombatDragState>((set, get) => ({
  dragging: false,
  payload: null,
  hoveredSlotId: null,
  picked: null,
  begin: (payload) => set({ dragging: true, payload, hoveredSlotId: null }),
  setHoveredSlotId: (id) => {
    if (get().hoveredSlotId === id) return
    set({ hoveredSlotId: id })
  },
  end: () => set({ dragging: false, payload: null, hoveredSlotId: null }),
  pick: (payload) => {
    const { picked } = get()
    set({ picked: picked && pickKey(picked) === pickKey(payload) ? null : payload })
  },
  clearPick: () => {
    if (get().picked) set({ picked: null })
  },
}))
