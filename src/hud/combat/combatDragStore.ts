/**
 * combatDragStore — the combat drag's DISCRETE state (doc 04 §3).
 *
 * ⚠ **Wave-0 SKELETON.** The state fields are real (so the scene renders "no drag in flight" from
 * the first commit); every action body is `throw new Error('not implemented: D.1')`. Milestone
 * **D.1** owns this file and `combatDragStore.test.ts` beside it.
 *
 * Lives in `hud/combat/` rather than `state/`, unlike `state/combatStore.ts`, and the split is
 * deliberate (doc 06 §1.2): this is **transient gesture state with exactly one consumer subtree**,
 * whereas the battle store must be openable from `live/**` without an import edge into `hud/**`.
 *
 * ⚠ `setHoveredSlotId` **must be a no-op when unchanged** — it is called on every `pointermove`, and
 * returning a fresh state object each time re-renders the whole row tree at pointer frequency. Same
 * guard `SetupStaging.tsx`'s header describes.
 */
import { create } from 'zustand'
import type { CombatDragPayload } from './combatTypes'

export interface CombatDragState {
  /** One flip per gesture. */
  dragging: boolean
  /** The in-flight payload, or `null`. */
  payload: CombatDragPayload | null
  /** `CombatSlot.id` of the slot the pointer is currently over, or `null`. */
  hoveredSlotId: string | null

  begin: (payload: CombatDragPayload) => void
  /** No-op when `id` equals the current value — see this file's header. */
  setHoveredSlotId: (id: string | null) => void
  /** Clear everything. Called on release, on `pointercancel`, and on unmount. */
  end: () => void
}

export const useCombatDragStore = create<CombatDragState>(() => ({
  dragging: false,
  payload: null,
  hoveredSlotId: null,

  begin: () => {
    throw new Error('not implemented: D.1')
  },
  setHoveredSlotId: () => {
    throw new Error('not implemented: D.1')
  },
  end: () => {
    throw new Error('not implemented: D.1')
  },
}))
