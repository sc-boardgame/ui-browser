/**
 * eventCardPlayStore — the event-card tray's own selection + show/hide state, on
 * `retreatPickerStore.ts`'s shape: a tiny live-local zustand slice, colocated with its
 * component, inside the `live/` boundary. This store is the same argument one command over.
 *
 * WHY `selectedCardId` IS NOT `uiStore.selectedCardId`.
 *
 * `select(id)` toggles: selecting the already-selected card deselects it — the same "click again
 * to close" gesture `CardHand.tsx`'s own `clickCard` drives — so callers never need their own
 * `selectedCardId === id ? null: id` branch.
 */
import { create } from 'zustand'
import type { CardId } from '../../engine/types'

export interface EventCardPlayStore {
  /**
   * The tray's own selected card, or `null` when nothing is selected. Independent of
   * `uiStore.selectedCardId` (the combat hand's own field).
   */
  selectedCardId: CardId | null
  /** R5's show/hide flag. Reset to `false` on every closed→open phase transition by
   *  `EventCardTray.tsx`'s own effect (a lifecycle concern, not this store's — see header). */
  trayHidden: boolean
  /** Selects `id`; selecting the already-selected id deselects it instead (see header). */
  select: (id: CardId) => void
  /** Clears the selection outright — click-away, or the phase closing. */
  clearSelection: () => void
  setHidden: (hidden: boolean) => void
}

export const useEventCardPlayStore = create<EventCardPlayStore>((set) => ({
  selectedCardId: null,
  trayHidden: false,
  select: (id) => set((s) => ({ selectedCardId: s.selectedCardId === id ? null : id })),
  clearSelection: () => set({ selectedCardId: null }),
  setHidden: (hidden) => set({ trayHidden: hidden }),
}))
