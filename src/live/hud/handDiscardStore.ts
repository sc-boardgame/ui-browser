/**
 * handDiscardStore — which hand cards the player has picked for the Regrouping **Step 9** discard,
 * and nothing else. A tiny live-local zustand slice on `eventCardPlayStore.ts`'s exact shape (read
 * that file's header, and `retreatPickerStore.ts`'s before it, for the long-form argument about why
 * a live-only surface gets its own store rather than reusing `state/confirmStore`).
 *
 * ## Why a store rather than component-local `useState`
 *
 * The same reason `eventCardPlayStore` gives: this selection has **two** readers that must agree —
 * `hud/bottom/CardHand.tsx` (which cards render marked) and `live/hud/CommandsArea.tsx`'s
 * `DiscardHandCardsRow` (the X in *"Discard X/Y selected cards"*, and whether it is enabled). Those
 * two components are not in an ancestor/descendant relationship, so component state would mean two
 * copies of the answer.
 *
 * ## Why NOT `uiStore.selectedCardId`
 *
 * `eventCardPlayStore`'s own argument, one surface over: `uiStore.selectedCardId` is the combat
 * hand's *enlarge* cursor — one card, and a completely different decision. A discard is a SET, it
 * can hold several cards at once, and picking a card for the pile is not the same act as looking at
 * it up close. Sharing the field would make those two decisions clobber each other. This is a third
 * independent selection cursor for a third independent purpose, pinned by
 * `CardHand.discard.test.tsx`'s own named test.
 *
 * ## What this store deliberately does not know
 *
 * Whether a discard is owed, how many cards it is, or whether an id is still in the hand. All three
 * are server facts and live in the pure `../handDiscard.ts`, which prunes stale ids on every read —
 * so this store may hold an id the hand no longer contains without that ever being wrong on screen.
 * Its lifetime (clear on a successful submit, clear when the step closes) is likewise the
 * caller's: `liveGestures.submitHandDiscard` and `CardHand.tsx`'s own effect, mirroring
 * `eventCardPlayStore`'s "the RESET is the component's job; the FLAG is the store's".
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
