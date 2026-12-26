/**
 * A store in `state/` with its component in `hud/` is the split this codebase already uses for
 * exactly this shape (`state/confirmStore.ts` + `hud/common/ConfirmModal.tsx`), and for the same
 * reason: it lets a caller OPEN the surface without importing the component, so `hud/**` and
 * `live/**` can both reach it without an import-boundary violation.
 */
import { create } from 'zustand'
import type { PlayerId } from '../engine/types'

export interface PlayerCardState {
  /** The player whose card is enlarged, or `null` when the large view is closed. */
  enlargedPlayerId: PlayerId | null
  /** Open the large view on `id`. Opening a different card while one is open just switches. */
  openLargeCard: (id: PlayerId) => void
  closeLargeCard: () => void
  /** Open `id`, or close if that same card is already open — the press-again-to-close behaviour the
   *  local card's Inventory toggle established, applied to the same gesture on an opponent's card so
   *  the two do not disagree about what a second press means. */
  toggleLargeCard: (id: PlayerId) => void
}

export const usePlayerCardStore = create<PlayerCardState>((set, get) => ({
  enlargedPlayerId: null,
  openLargeCard: (id) => set({ enlargedPlayerId: id }),
  closeLargeCard: () => set({ enlargedPlayerId: null }),
  toggleLargeCard: (id) => set({ enlargedPlayerId: get().enlargedPlayerId === id ? null : id }),
}))
