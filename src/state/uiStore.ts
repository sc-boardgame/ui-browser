/**
 * uiStore — local view/interaction state only. `gameStore` is server-owned data; this store is
 * everything about how the local client is currently looking at / interacting with it.
 *
 * This store only holds discrete, low-frequency values with normal reactive setters.
 *
 * This is a deliberate choice (see the two options noted in the Foundation agent's task);
 * documented here so both downstream agents rely on the same convention instead of re-deciding
 * it.
 */
import { create } from 'zustand'
import type { CardId, PlanetId } from '../engine/types'

/**
 * Mirrors `src/scene/dnd/types.ts`'s `DragKind` — kept in sync manually since this file is
 * deliberately three-independent. 'buildUnit': the ONE DOM->scene drop this phase adds — a
 * `BuildableUnits` tile dragged onto a planet area.
 */
export type DragKind =
  | 'unitGroup'
  | 'order'
  | 'card'
  | 'routeMarker'
  | 'buildUnit'
  | 'base'
  | 'setupPlanet'
  | 'setupBase'
  | 'setupZAxis'
  | 'setupUnit'
  | 'setupTransport'
  | 'grantedUnit'
  | 'grantedTransport'
  | 'heldUnits'
  // [#100] A Brood War installation token from `hud/installation/InstallationStaging.tsx` — see
  // `scene/dnd/types.ts`'s own copy of this note.
  | 'installation'
  | 'hero'
  // The owed conquest-point token — see `scene/dnd/types.ts`'s own copy of this note.
  | 'conquestPointToken'
  // The Defend token — see `scene/dnd/types.ts`'s own copy of this note.
  | 'defendOrder'

export interface DragState {
  entityId: string
  kind: DragKind
  /** Origin planet for a 'unitGroup' drag (null for other kinds). */
  fromPlanet: PlanetId | null
  /**
   * Origin route snappoint's DropTargetId for a 'routeMarker' drag. Null/undefined for other
   * drag kinds.
   */
  fromRoute?: string | null
  /**
   * For a 'unitGroup' drag: WHICH member of the group is being dragged — an index into
   * `ProjectionIndex.unitsByGroup`'s member list for `entityId`. Set only in LIVE mode.
   */
  memberIndex?: number
  /** The AREA a 'unitGroup' drag STARTED in, within `fromPlanet`. */
  fromAreaIndex?: number
  /**
   * The press-time screen (`clientX`, `clientY`) of a 'unitGroup' drag's ORIGINATING
   * pointer-down, set by `UnitGroupTokens.tsx`.
   */
  pressScreen?: { x: number; y: number }
}

export type DropTargetId = string

/**
 * Mirrors the shape sketched in docs.../04-main-viewport.md §5.3 (`src/scene/dnd/types.ts`,
 * owned by the Scene agent).
 */
export interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: { x: number; y: number; z: number }
  /**
   * For AREA targets: which planet/area this target is, so a resolver (`live/buildDrop.ts`'s
   * `resolveBuildPlacementTarget`) can report the destination WITHOUT parsing `id`. Target ids
   * (`${planetId}#area${index}`) are deliberately not delimiter-safe — see `commandBridge.ts`'s
   * `sourceUiPlanetOf` for the same reasoning.
   */
  planetId?: string
  areaIndex?: number
  /**
   * For ROUTE targets (`RouteMarkers.tsx`): the ui route/snap id (`route-<a>-<b>` or
   * `zaxis-<planet>-<direction>`), mirroring `planetId`/`areaIndex` above for area targets — so
   * `live/buildDrop.ts`'s `resolveTransportPlacementTarget` can report a destination without
   * parsing `id`. Optional — non-route targets leave it unset.
   */
  routeId?: string
  /** Prototype: always true for compatible kinds. */
  accepts: (payload: { kind: DragKind; id: string }) => boolean
  /** Mutate gameStore (+ future: dispatch command). `groundPos` (free-drop, see
   *  `scene/dnd/types.ts`'s `DragPayload`) is the world-space point the token was released at,
   *  when known. */
  onDrop: (payload: {
    kind: DragKind
    id: string
    from?: DropTargetId
    groundPos?: { x: number; z: number }
    /** Mirrors `DragState.memberIndex` — see that field's doc comment above. */
    memberIndex?: number
    /** Mirrors `DragState.fromAreaIndex` — see that field's doc comment above. */
    fromAreaIndex?: number
  }) => void
}

export interface UiStoreState {
  // --- camera / focus ---
  /** Set on planet click; null = no pending focus. */
  focusTarget: { x: number; z: number } | null
  setFocusTarget: (target: { x: number; z: number } | null) => void

  // --- cards ---
  hoveredCardId: CardId | null
  setHoveredCardId: (id: CardId | null) => void
  enlargedCardId: CardId | null
  setEnlargedCardId: (id: CardId | null) => void
  /**
   * the hand card the user explicitly CLICKED, if any. Unlike `enlargedCardId` (transient,
   * hover/focus-driven, shared by every `<Card>` instance app-wide), this is a persistent
   * selection that only changes on click — set null to clear.
   */
  selectedCardId: CardId | null
  setSelectedCardId: (id: CardId | null) => void

  // --- selection ---
  selectedEntityId: string | null
  setSelectedEntityId: (id: string | null) => void

  // drag ---
  drag: DragState | null
  setDrag: (drag: DragState | null) => void

  // drop-target registry ---
  dropTargets: Record<DropTargetId, DropTarget>
  registerDropTarget: (target: DropTarget) => void
  unregisterDropTarget: (id: DropTargetId) => void

  // resource detail modal ---
  /**
   * Whether the resource detail modal is open. Lifted out of ResourceSummaryPanel's local state
   * so the build overlay can open it too — the build overlay's payment staging happens INSIDE
   * that modal, so the two are opened together.
   */
  resourceModalOpen: boolean
  /** True when the CURRENT open was initiated by the build overlay rather than by the user
   *  clicking the compact panel. Closing the build overlay closes the resource modal only in
   *  that case, so a modal the user opened themselves survives the build overlay closing. */
  resourceModalOpenedByBuild: boolean
  /**
   * `'user'` (default) — a direct click on the compact panel; ownership becomes user-owned.
   * `'build'` — the build overlay's mount effect; ownership becomes build-owned ONLY if the
   * modal was closed.
   */
  openResourceModal: (source?: 'user' | 'build') => void
  closeResourceModal: () => void
  /** Close only if `resourceModalOpenedByBuild` — the build overlay's unmount path. */
  closeResourceModalIfBuildOwned: () => void

  // build overlay handoff ---
  /**
   * A monotonically increasing PULSE, bumped once per user-initiated request to open the Build
   * overlay from a surface that may never import `hud/build/buildStore` directly —
   * `live/hud/EventCardOptionsRow.tsx` (`live/**` never imports `hud/**`,
   * `src/live/importBoundary.test.ts` rule 2), after the player selects a card whose plan is
   * `{kind:'handoff', target:'overlayTechnology'}`.
   */
  buildOverlayOpenRequest: number
  requestBuildOverlayOpen: () => void
}

export const useUiStore = create<UiStoreState>((set) => ({
  focusTarget: null,
  setFocusTarget: (target) => set({ focusTarget: target }),

  hoveredCardId: null,
  setHoveredCardId: (id) => set({ hoveredCardId: id }),
  enlargedCardId: null,
  setEnlargedCardId: (id) => set({ enlargedCardId: id }),
  selectedCardId: null,
  setSelectedCardId: (id) => set({ selectedCardId: id }),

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

  resourceModalOpen: false,
  resourceModalOpenedByBuild: false,
  openResourceModal: (source = 'user') =>
    set((state) => {
      if (source === 'user') return { resourceModalOpen: true, resourceModalOpenedByBuild: false }
      // source === 'build': if already open, ownership is left exactly as it is — a
      // user-opened modal must not be silently reassigned to the build overlay.
      if (state.resourceModalOpen) return { resourceModalOpen: true }
      return { resourceModalOpen: true, resourceModalOpenedByBuild: true }
    }),
  closeResourceModal: () => set({ resourceModalOpen: false, resourceModalOpenedByBuild: false }),
  closeResourceModalIfBuildOwned: () =>
    set((state) =>
      state.resourceModalOpenedByBuild
        ? { resourceModalOpen: false, resourceModalOpenedByBuild: false }
        : { resourceModalOpenedByBuild: false },
    ),

  buildOverlayOpenRequest: 0,
  requestBuildOverlayOpen: () =>
    set((state) => ({ buildOverlayOpenRequest: state.buildOverlayOpenRequest + 1 })),
}))
