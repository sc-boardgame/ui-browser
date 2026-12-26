/**
 * handDiscardStore — which hand cards the player has picked for the Regrouping **Step 9**
 * discard, and nothing else. A tiny live-local zustand slice on `eventCardPlayStore.ts`'s exact
 * shape.
 */
import { create } from 'zustand'
import type { CardId } from '../../engine/types'

export interface HandDiscardStore {
  /** The picked cards. A `Set` because the order a player clicks in carries no meaning — the
   *  submitted `cards` array is ordered by the HAND, in `handDiscardState`. */
  selected: ReadonlySet<CardId>
  /** Adds `id`, or removes it when already picked — the whole gesture, so no caller needs its own
   *  `has(id) ? … : …` branch. */
  toggle: (id: CardId) => void
  /** Drops every pick — a successful submit, or the step closing. */
  clear: () => void
}

export const useHandDiscardStore = create<HandDiscardStore>((set) => ({
  selected: new Set<CardId>(),
  toggle: (id) =>
    set((s) => {
      const next = new Set(s.selected)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { selected: next }
    }),
  // Guarded so a clear on an already-empty selection keeps the SAME Set identity: this store is
  // read by a subscribing component on every re-seed-driven render, and a fresh empty Set each time
  // would re-render the whole hand for nothing.
  clear: () => set((s) => (s.selected.size === 0 ? s : { selected: new Set<CardId>() })),
}))
