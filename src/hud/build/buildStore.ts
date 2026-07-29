/**
 * buildStore — the reactive state for the client-only build-command PROTOTYPE (the coordinated
 * building + parking-space modals). This is a SELF-CONTAINED prototype cart: it never touches the
 * real game store, never emits a command, and nothing here is sent to the server (scope guard from
 * the feature brief). Precedent: `src/live/buildDragStore.ts` — a small, focused zustand slice.
 *
 * The pure cart logic (immutable add/remove/move, id generation, cost projection) lives in
 * `buildComposition.ts` and is unit-tested there; this store is the thin reactive wrapper that
 * threads those pure functions through zustand `set`, exactly the split `ResourceModal` uses
 * between `resourceLayout.ts` and its component.
 */
import { create } from 'zustand'
import type { Race } from '../../engine/types'
import {
  addPlacedItemRespectingSingleSlot,
  movePlacedItem,
  nextPlacedItemId,
  removePlacedItem,
  restorePlacedItem,
} from './buildComposition'
import type { PlacedItem, PlacedItemKind } from './buildComposition'
import type { ModuleType } from './moduleMarkerIcons'

export interface BuildStore {
  /** Whether the coordinated building + parking-space modals are open. */
  open: boolean
  /** The free-placement cart: everything dragged into the staging, with normalized (x,y). */
  items: PlacedItem[]

  openOverlay: () => void
  closeOverlay: () => void
  /** Place a new item at a normalized parking position (id generated here via the module counter).
   *  `buildingDefId`/`moduleDefId` (Iteration 5, Stream 8 part C) and `technologyId` (Iteration 6,
   *  doc 10 §4) are additive trailing params — only ever set for their own `kind`, mirroring
   *  `PlacedItem`'s per-kind optional fields.
   *
   *  A `kind: 'technology'` item REPLACES any technology already parked rather than appending — the
   *  single-slot rule (`addPlacedItemRespectingSingleSlot`, doc 10 §3.3), applied here so every
   *  caller gets it without having to know about it. Every other kind still appends. */
  addItem: (
    kind: PlacedItemKind,
    unitDefId: string | undefined,
    x: number,
    y: number,
    buildingDefId?: string,
    moduleDefId?: { race: Race; type: ModuleType },
    technologyId?: string,
    technologyCardId?: number,
  ) => void
  removeItem: (id: string) => void
  /** [Iteration 4, item 5] Put a captured item back with its ORIGINAL id and position — the
   *  rollback when a parking→map placement's `BuildUnit` is rejected (doc 04 §5.3). */
  restoreItem: (item: PlacedItem) => void
  moveItem: (id: string, x: number, y: number) => void
  /** Empty the cart (leaves the modal open) — the staging's "clear" affordance. */
  clearItems: () => void
}

export const useBuildStore = create<BuildStore>((set) => ({
  open: false,
  items: [],

  // The cart is deliberately NOT cleared on open, so a player can reopen and keep composing.
  //
  // [Iteration 6, Stream J3 — doc `.../iteration6/12-inventory-overlay.md` §3.2] `selectedTrackIndex`
  // / `selectTrack` used to live here (and `openOverlay` used to reset the former to 0, "for a
  // predictable initial view"). The Inventory's Units page shows ALL three tracks at once now, so
  // there is no selection to keep — the fields are REMOVED rather than left dormant, deliberately,
  // so there is no orphan page state for a later reader to wire a tab strip back onto. This is one
  // of the Iteration-5 reversals recorded in `13-build-modal.md` §13.21.
  openOverlay: () => set({ open: true }),
  closeOverlay: () => set({ open: false }),

  addItem: (kind, unitDefId, x, y, buildingDefId, moduleDefId, technologyId, technologyCardId) =>
    set((s) => ({
      items: addPlacedItemRespectingSingleSlot(s.items, {
        id: nextPlacedItemId(),
        kind,
        unitDefId,
        buildingDefId,
        moduleDefId,
        technologyId,
        technologyCardId,
        x,
        y,
      }),
    })),
  removeItem: (id) => set((s) => ({ items: removePlacedItem(s.items, id) })),
  restoreItem: (item) => set((s) => ({ items: restorePlacedItem(s.items, item) })),
  moveItem: (id, x, y) => set((s) => ({ items: movePlacedItem(s.items, id, x, y) })),
  clearItems: () => set({ items: [] }),
}))
