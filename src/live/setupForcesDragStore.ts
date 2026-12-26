/**
 * setupForcesDragStore — the one bit of reactive state a live starting-forces DOM→scene drag
 * needs for area/route highlighting, mirroring `buildDragStore.ts`'s shape and reason exactly: a
 * DOM drag started from `hud/setup/SetupStaging.tsx` never touches
 * `useUiStore.drag`/`useDragToken` (the scene-native token-drag orchestrator), so
 * `AreaMarkers.tsx`/ `RouteMarkers.tsx` need a SEPARATE, small, reactive signal to know
 * "something is being dragged, highlight what would accept it" while the drag is in progress.
 */
import { create } from 'zustand'

export type SetupForcesDrag = { kind: 'unit'; rosterIndex: number } | { kind: 'transport' } | null

export interface SetupForcesDragStore {
  active: SetupForcesDrag
  setActive: (drag: SetupForcesDrag) => void
}

export const useSetupForcesDragStore = create<SetupForcesDragStore>((set) => ({
  active: null,
  setActive: (drag) => set({ active: drag }),
}))
