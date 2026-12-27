import { createContext, useContext } from 'react'
import type { CombatRelease } from './combatDrop'
import type { CombatDragPayload } from './combatTypes'

export interface CombatDragApi {
  /** Begin a combat drag from a press at the given client coordinates. A press that never travels
   *  counts as a tap: it runs `onClick`, or without one picks the piece (`combatDragStore.ts`'s
   *  `picked`). */
  startDrag: (
    payload: CombatDragPayload,
    clientX: number,
    clientY: number,
    onClick?: () => void,
  ) => void
  /** Carry out a placement without a drag, for the buttons on the skirmish board. */
  release: (release: CombatRelease) => void
}

export const CombatDragContext = createContext<CombatDragApi | null>(null)

/** The drag controller, or one that does nothing outside a provider. */
export function useCombatDrag(): CombatDragApi {
  return useContext(CombatDragContext) ?? { startDrag: () => {}, release: () => {} }
}
