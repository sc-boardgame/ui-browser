import { create } from 'zustand'
import type { CombatStage } from './combatFocusLayout'

export interface CombatFocusState {
  /** The skirmish the player looks at while only one is on show. */
  row: number
  /** The part of the window the field has to itself, measured. */
  stage: CombatStage | null
  show: (row: number) => void
  setStage: (stage: CombatStage | null) => void
}

export const useCombatFocusStore = create<CombatFocusState>((set, get) => ({
  row: 0,
  stage: null,
  show: (row) => {
    if (get().row !== row) set({ row })
  },
  setStage: (stage) => {
    const now = get().stage
    const same =
      now === stage ||
      (now !== null &&
        stage !== null &&
        now.x === stage.x &&
        now.y === stage.y &&
        now.width === stage.width &&
        now.height === stage.height)
    if (!same) set({ stage })
  },
}))
