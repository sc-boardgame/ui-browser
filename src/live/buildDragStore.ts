/**
 * buildDragStore — the one bit of reactive state a live BuildUnit DOM→scene drag needs for area
 * highlighting: which `unitDefId` (if any) is currently being dragged from `BuildableUnits`.
 * `AreaMarkers` (scene) reads it via `liveReact.useBuildDropHighlight` to ring-highlight areas
 * the bridge says are legal for that unit type — independent of the scene-native
 * `useUiStore.drag`/`useDragToken` machinery.
 */
import { create } from 'zustand'

export interface BuildDragStore {
  /** The unitDefId being dragged, or null when no build-tile drag is in progress. */
  activeUnitDefId: string | null
  setActive: (unitDefId: string | null) => void
}

export const useBuildDragStore = create<BuildDragStore>((set) => ({
  activeUnitDefId: null,
  setActive: (unitDefId) => set({ activeUnitDefId: unitDefId }),
}))
