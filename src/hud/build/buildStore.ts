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
  /** Which of the local race's three building tracks (tabs) is selected in the building modal. */
  selectedTrackIndex: number
  /** The free-placement cart: everything dragged into the parking space, with normalized (x,y). */
  items: PlacedItem[]

  openOverlay: () => void
  closeOverlay: () => void
  selectTrack: (index: number) => void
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
  ) => void
  removeItem: (id: string) => void
  /** [Iteration 4, item 5] Put a captured item back with its ORIGINAL id and position — the
   *  rollback when a parking→map placement's `BuildUnit` is rejected (doc 04 §5.3). */
  restoreItem: (item: PlacedItem) => void
  moveItem: (id: string, x: number, y: number) => void
  /** Empty the cart (leaves the modal open) — the parking space's "clear" affordance. */
  clearItems: () => void
}

export const useBuildStore = create<BuildStore>((set) => ({
  open: false,
  selectedTrackIndex: 0,
  items: [],

  // Opening always resets the tab to the first track for a predictable initial view; the cart is
  // deliberately NOT cleared on open, so a player can reopen and keep composing.
  openOverlay: () => set({ open: true, selectedTrackIndex: 0 }),
  closeOverlay: () => set({ open: false }),
  selectTrack: (index) => set({ selectedTrackIndex: index }),

  addItem: (kind, unitDefId, x, y, buildingDefId, moduleDefId, technologyId) =>
    set((s) => ({
      items: addPlacedItemRespectingSingleSlot(s.items, {
        id: nextPlacedItemId(),
        kind,
        unitDefId,
        buildingDefId,
        moduleDefId,
        technologyId,
        x,
        y,
      }),
    })),
  removeItem: (id) => set((s) => ({ items: removePlacedItem(s.items, id) })),
  restoreItem: (item) => set((s) => ({ items: restorePlacedItem(s.items, item) })),
  moveItem: (id, x, y) => set((s) => ({ items: movePlacedItem(s.items, id, x, y) })),
  clearItems: () => set({ items: [] }),
}))
