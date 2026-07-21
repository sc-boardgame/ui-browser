/**
 * buildDragStore — the one bit of reactive state a live BuildUnit DOM→scene drag needs for area
 * highlighting (hookup Phase 3, M4, doc 04 §4.1 / doc 03 §3.5): which `unitDefId` (if any) is
 * currently being dragged from `BuildableUnits`. `AreaMarkers` (scene) reads it via
 * `liveReact.useBuildDropHighlight` to ring-highlight areas the bridge says are legal for that
 * unit type — independent of the scene-native `useUiStore.drag`/`useDragToken` machinery (a DOM
 * drag never touches that store; see `buildDrop.ts`'s header for why the two systems are kept
 * separate rather than made to share one).
 *
 * Deliberately a single scalar, not a full drag-state slice: this milestone's ONE DOM→scene drop
 * doesn't need more (no live position, no per-frame anything — the release hit-test is a single
 * one-shot raycast in `buildDrop.ts`). Simplification documented, not an oversight.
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
