/**
 * The card picked on `hud/research/ResearchCardPicker.tsx` for a special Research order's
 * `TECH_CARD_TO_HAND` (sc-boardgame/ui-browser#90). Local UI state only: nothing is submitted until
 * the Commands bar's Confirm.
 */
import { create } from 'zustand'

export interface SpecialResearchPickStore {
  picked: number | null
  /** Picks `card`, or un-picks it when it is already the pick. */
  toggle: (card: number) => void
  clear: () => void
}

export const useSpecialResearchPickStore = create<SpecialResearchPickStore>((set) => ({
  picked: null,
  toggle: (card) => set((s) => ({ picked: s.picked === card ? null : card })),
  clear: () => set((s) => (s.picked === null ? s : { picked: null })),
}))
