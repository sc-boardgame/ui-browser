/**
 * startOfBattleAbilityStore — the combat step-2 card surface's own selection + show/hide state,
 * on `eventCardPlayStore.ts`'s shape exactly (read that file's header first; every argument it
 * makes applies here one step over).
 *
 * ## Why a store rather than component-local `useState`
 *
 * Two independent readers need the SAME answer, not two copies that can drift:
 *  - `hud/combat/CombatStartOfBattleAbilities.tsx` — which tile is outlined, and whether the row
 *    renders at all;
 *  - `hud/combat/CombatCommands.tsx` — whether the button area shows **Pass** (nothing selected) or
 *    **Confirm + Cancel** (a tile is selected), and which command Confirm submits.
 *
 * That is the identical split `eventCardPlayStore` was created for (the tray and its options row),
 * and it is why `CommandsArea.tsx`'s own single-reader `expanded` flag stays component-local while
 * this does not.
 *
 * ## Why the cursor is a KEY, not a `CardId`
 *
 * A tile is one legal COMMAND, not one card (`live/startOfBattleAbilities.ts`'s header) — a Consume
 * technology offering *"destroy a worker"* and *"destroy Zergling a3"* renders as two tiles of the
 * same card. A `CardId` cursor could not tell those two apart, so the cursor is the offer's own
 * structural key, which is stable across a reseed that re-offers the same thing.
 *
 * `select(key)` toggles: selecting the already-selected key deselects it — the same
 * click-again-to-close gesture `CardHand.tsx`/`eventCardPlayStore` already drive — so no caller
 * needs its own `selected === key ? null : key` branch.
 *
 * ## Lifetime is the component's job, never this store's
 *
 * `hidden` resetting on a fresh offer set, and the selection being dropped when its offer is
 * withdrawn, are both `CombatStartOfBattleAbilities.tsx`'s own effects. Same split
 * `eventCardPlayStore` documents (the RESET is the component's, the FLAG is the store's) and same
 * reason: this module holds no policy and reads nothing.
 */
import { create } from 'zustand'

export interface StartOfBattleAbilityStore {
  /** The selected offer's structural key (`StartOfBattleOffer.key`), or `null`. */
  selectedKey: string | null
  /** The maintainer's *"option to hide the shown cards"*, modelled on `EventCardTray`'s R5 toggle.
   *  Reset to `false` on every empty→non-empty offer transition by the component's own effect. */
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
