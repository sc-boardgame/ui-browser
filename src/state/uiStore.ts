/**
 * uiStore — local view/interaction state only (see docs .../02-tech-architecture.md §3).
 * `gameStore` is server-owned data; this store is everything about how the local
 * client is currently looking at / interacting with it.
 *
 * Keep transient PER-FRAME values (live drag screen position, camera damping targets)
 * OUT of this store — those belong in refs inside the Scene agent's components, applied
 * imperatively in `useFrame` (see docs .../02-tech-architecture.md §2). This store only
 * holds discrete, low-frequency values with normal reactive setters.
 *
 * `focusTarget` is typed as a plain `{ x, z }` (not `THREE.Vector3`) so this file has no
 * runtime dependency on `three` — the Scene agent's CameraRig converts it
 * (`new THREE.Vector3(t.x, 0, t.z)`) when consuming it. This is a deliberate choice
 * (see the two options noted in the Foundation agent's task); documented here so both
 * downstream agents rely on the same convention instead of re-deciding it.
 */
import { create } from 'zustand'
import type { CardId, PlanetId } from '../engine/types'

export type DragKind = 'unitGroup' | 'order' | 'card'

export interface DragState {
  entityId: string
  kind: DragKind
  fromPlanet: PlanetId | null
}

export type DropTargetId = string

/**
 * Mirrors the shape sketched in docs .../04-main-viewport.md §5.3
 * (`src/scene/dnd/types.ts`, owned by the Scene agent). Kept three-independent here
 * (`worldAnchor` as a plain `{x,y,z}`) for the same reason as `focusTarget` above — the
 * Scene agent may define a richer `DropTarget` (with `THREE.Vector3`) in its own
 * `src/scene/dnd/types.ts` and adapt when registering here.
 */
export interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: { x: number; y: number; z: number }
  /** Prototype: always true for compatible kinds. */
  accepts: (payload: { kind: DragKind; id: string }) => boolean
  /** Mutate gameStore (+ future: dispatch command). */
  onDrop: (payload: { kind: DragKind; id: string; from?: DropTargetId }) => void
}

export interface UiStoreState {
  // --- camera / focus ---
  /** Set on planet click (see 04-main-viewport.md §6.5); null = no pending focus. */
  focusTarget: { x: number; z: number } | null
  setFocusTarget: (target: { x: number; z: number } | null) => void

  // --- cards ---
  hoveredCardId: CardId | null
  setHoveredCardId: (id: CardId | null) => void
  enlargedCardId: CardId | null
  setEnlargedCardId: (id: CardId | null) => void
  /** Collapsed (default) vs. open (fanned into the z-40 pop layer) hand state. */
  handOpen: boolean
  setHandOpen: (open: boolean) => void

  // --- selection ---
  selectedEntityId: string | null
  setSelectedEntityId: (id: string | null) => void

  // --- drag (see 04-main-viewport.md §5.2) ---
  drag: DragState | null
  setDrag: (drag: DragState | null) => void

  // --- drop-target registry (see 04-main-viewport.md §5.3) ---
  dropTargets: Record<DropTargetId, DropTarget>
  registerDropTarget: (target: DropTarget) => void
  unregisterDropTarget: (id: DropTargetId) => void
}

export const useUiStore = create<UiStoreState>((set) => ({
  focusTarget: null,
  setFocusTarget: (target) => set({ focusTarget: target }),

  hoveredCardId: null,
  setHoveredCardId: (id) => set({ hoveredCardId: id }),
  enlargedCardId: null,
  setEnlargedCardId: (id) => set({ enlargedCardId: id }),
  handOpen: false,
  setHandOpen: (open) => set({ handOpen: open }),

  selectedEntityId: null,
  setSelectedEntityId: (id) => set({ selectedEntityId: id }),

  drag: null,
  setDrag: (drag) => set({ drag }),

  dropTargets: {},
  registerDropTarget: (target) =>
    set((state) => ({ dropTargets: { ...state.dropTargets, [target.id]: target } })),
  unregisterDropTarget: (id) =>
    set((state) => {
      const next = { ...state.dropTargets }
      delete next[id]
      return { dropTargets: next }
    }),
}))
