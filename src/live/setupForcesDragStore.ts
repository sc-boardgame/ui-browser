/**
 * setupForcesDragStore — the one bit of reactive state a live starting-forces DOM→scene drag needs
 * for area/route highlighting (Iteration 7, Stream C, doc 05 §4), mirroring `buildDragStore.ts`'s
 * shape and reason exactly: a DOM drag started from `hud/setup/SetupStaging.tsx` never touches
 * `useUiStore.drag`/`useDragToken` (the scene-native token-drag orchestrator), so `AreaMarkers.tsx`/
 * `RouteMarkers.tsx` need a SEPARATE, small, reactive signal to know "something is being dragged,
 * highlight what would accept it" while the drag is in progress.
 *
 * Deliberately a single discriminated scalar, not a full drag-state slice — this gesture's ONE
 * DOM→scene drop per tile needs no live position (the release hit-test is a single one-shot
 * raycast, `live/sceneDrop.ts`) and no per-frame anything.
 */
import { create } from 'zustand'

export type SetupForcesDrag =
  | { kind: 'unit'; rosterIndex: number }
  | { kind: 'transport' }
  | null

export interface SetupForcesDragStore {
  active: SetupForcesDrag
  setActive: (drag: SetupForcesDrag) => void
}

export const useSetupForcesDragStore = create<SetupForcesDragStore>((set) => ({
  active: null,
  setActive: (drag) => set({ active: drag }),
}))
