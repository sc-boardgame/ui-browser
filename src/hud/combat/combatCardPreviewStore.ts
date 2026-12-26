/**
 * combatCardPreviewStore — the prominent card display's DISCRETE state. Owns this file and
 * `combatCardPreviewStore.test.ts` beside it.
 *
 * Lives in `hud/combat/` rather than on `state/combatStore.ts` — the deliberate contrast that
 * store's own header draws: *transient interaction state with exactly one consumer subtree stays
 * in `hud/combat/`*, and `combatDragStore.ts` is the precedent (a hover is not a battle fact).
 */
import { create } from 'zustand'
import type { CardId } from '../../engine/types'
import type { CombatCardPreviewState, CombatSide } from './combatTypes'

export const useCombatCardPreviewStore = create<CombatCardPreviewState>((set, get) => ({
  hovered: { viewer: null, opponent: null },
  locked: { viewer: null, opponent: null },

  setHovered: (side, id) => {
    if (get().hovered[side] === id) return
    set((state) => ({ hovered: { ...state.hovered, [side]: id } }))
  },

  toggleLocked: (side, id) => {
    const current = get().locked[side]
    const next = current === id ? null : id
    if (next === current) return
    set((state) => ({ locked: { ...state.locked, [side]: next } }))
  },

  dismiss: (side) => {
    const state = get()
    // Same no-op-when-unchanged discipline as the two setters above, over both slots at once:
    // dismissing a side that is already closed must not notify.
    if (state.locked[side] === null && state.hovered[side] === null) return
    set((s) => ({
      locked: { ...s.locked, [side]: null },
      hovered: { ...s.hovered, [side]: null },
    }))
  },
}))

/**
 * `locked` wins over `hovered`, per side. Clearing the lock falls back to `hovered`, never
 * straight to `null`.
 */
export function selectPreview(s: CombatCardPreviewState, side: CombatSide): CardId | null {
  return s.locked[side] ?? s.hovered[side]
}
