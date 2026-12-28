/** Whose discard pile is open, if any. Kept here so that any part of the HUD can open it. */
import { create } from 'zustand'
import type { PlayerId } from '../engine/types'
import { usePlayerCardStore } from './playerCardStore'
import { useUiStore } from './uiStore'

interface DiscardPileState {
  openPlayerId: PlayerId | null
  openPile: (id: PlayerId) => void
  closePile: () => void
}

export const useDiscardPileStore = create<DiscardPileState>((set) => ({
  openPlayerId: null,
  openPile: (id) => {
    // Both would lie over the pile.
    usePlayerCardStore.getState().closeLargeCard()
    useUiStore.getState().setEnlargedCardId(null)
    set({ openPlayerId: id })
  },
  closePile: () => set({ openPlayerId: null }),
}))
