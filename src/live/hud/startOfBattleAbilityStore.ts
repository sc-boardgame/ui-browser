/**
 * startOfBattleAbilityStore — the combat step-2 card surface's own selection + show/hide state,
 * on `eventCardPlayStore.ts`'s shape exactly.
 */
import { create } from 'zustand'

export interface StartOfBattleAbilityStore {
  /** The selected offer's structural key (`StartOfBattleOffer.key`), or `null`. */
  selectedKey: string | null
  /**
   * The maintainer's *"option to hide the shown cards"*, modelled on `EventCardTray`'s R5
   * toggle. Reset to `false` on every empty→non-empty offer transition by the component's own
   * effect.
   */
  hidden: boolean
  /** Selects `key`; selecting the already-selected key deselects it instead (see header). */
  select: (key: string) => void
  /** Clears the selection outright — the Cancel button, and the component's stale-offer effect. */
  clearSelection: () => void
  setHidden: (hidden: boolean) => void
  /** Retreat card only (ui-browser#97): the destination area the player picked, or `null` until
   *  they pick one. Reset whenever the selection changes. */
  retreatDest: number | null
  /** Retreat card only: the survivor order as unit keys, or `null` for the engine's default. */
  retreatOrder: string[] | null
  setRetreatDest: (areaIndex: number | null) => void
  setRetreatOrder: (order: string[] | null) => void
}

export const useStartOfBattleAbilityStore = create<StartOfBattleAbilityStore>((set) => ({
  selectedKey: null,
  hidden: false,
  select: (key) =>
    set((s) => ({
      selectedKey: s.selectedKey === key ? null : key,
      retreatDest: null,
      retreatOrder: null,
    })),
  clearSelection: () => set({ selectedKey: null, retreatDest: null, retreatOrder: null }),
  setHidden: (hidden) => set({ hidden }),
  retreatDest: null,
  retreatOrder: null,
  setRetreatDest: (retreatDest) => set({ retreatDest }),
  setRetreatOrder: (retreatOrder) => set({ retreatOrder }),
}))
