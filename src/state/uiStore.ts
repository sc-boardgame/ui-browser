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

/** [Iteration 3, A5] Mirrors `src/scene/dnd/types.ts`'s `DragKind` — kept in sync manually
 *  since this file is deliberately three-independent (see the module header).
 *  'buildUnit' (hookup Phase 3, M4, doc 03 §3.5): the ONE DOM->scene drop this phase adds — a
 *  `BuildableUnits` tile dragged onto a planet area. Never carried by `DragState` (that's a
 *  scene-native drag concept; the DOM drag lives entirely in `hud/bottom/BuildableUnits.tsx` +
 *  `live/buildDrop.ts`), only by the `{kind,id}` payload shape `DropTarget.accepts`/`onDrop` see.
 *  'base' (Iteration 6, Stream C, doc 04 §3.3): the planet's `BaseMarker` token, draggable in live
 *  mode only. UNLIKE 'buildUnit' it IS carried by `DragState` — a scene-native drag started by
 *  `BaseMarker.tsx`'s pointer-down, exactly like 'unitGroup' — for `LiftBase`.
 *  'setupPlanet' / 'setupBase' / 'setupZAxis' / 'setupUnit' / 'setupTransport' (Iteration 7,
 *  Stream B, doc 03 §2): the Setup staging area's five DOM->scene drops. 'buildUnit'-shaped, not
 *  carried by `DragState` — the DOM drag lives in `hud/setup/SetupStaging.tsx`. All five added
 *  together (this milestone, B.2) though only 'setupPlanet'/'setupBase' have a producing drag yet
 *  — see `scene/dnd/types.ts`'s own copy of this note for the full story.
 *  'grantedUnit' (Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`): an
 *  Event card's unit gift, dragged out of `hud/event/EventCardStaging.tsx` onto a planet area.
 *  'buildUnit'-shaped — never carried by `DragState`; only ever a `DropTarget.accepts`/`onDrop`
 *  payload kind. Its `id` is the opaque `"<uiCardId>:<optionIndex>"` token minted by
 *  `live/liveGestures.ts`'s `grantedUnitDropId` — the same "encode what the payload needs into the
 *  one string `id` field" convention 'setupUnit' already uses for its roster index.
 *  'grantedTransport' (Iteration 12, M9, doc `.../iteration12/07-implementation-seams.md` §5): the
 *  transport-gift sibling of 'grantedUnit' one command over — an Event card's `GainTransportsChoice`
 *  gift, dragged out of the SAME `EventCardStaging.tsx` onto a route snappoint instead of a planet
 *  area. 'buildUnit'-shaped in every respect: never carried by `DragState`, only ever a
 *  `DropTarget.accepts`/`onDrop` payload kind on `scene/map/RouteMarkers.tsx`'s `RouteDropTarget`.
 *  **Not** `'setupTransport'` reused or widened — hazard H12 (doc 07 §5): that kind's own accept
 *  function is gated on an active Setup draft and must never fire outside Setup. */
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
  /** [Iteration 3, A5] Origin route snappoint's DropTargetId for a 'routeMarker' drag
   *  (== the route's own RouteSnap-style id, e.g. `route-<a>-<b>` — see routes.ts /
   *  RouteMarkerToken.tsx's header comment for the full contract). Null/undefined for
   *  other drag kinds. */
  fromRoute?: string | null
  /** [Iter. 6, A1] For a 'unitGroup' drag: WHICH member of the group is being dragged — an
   *  index into `ProjectionIndex.unitsByGroup`'s member list for `entityId`. Set only in LIVE
   *  mode (mock has no per-unit command and must keep its whole-group move/hide behaviour,
   *  doc 02 §2.3). */
  memberIndex?: number
  /** [Iter. 6, A1+A2 — docs .../iteration6/02-mobilize-drag.md §2.2b/§3.2.1] The AREA a
   *  'unitGroup' drag STARTED in, within `fromPlanet`. `useDragToken`'s illegal-drop-miss
   *  branch needs this to tell a drop back onto the unit's own starting area (a cancel) from a
   *  genuinely illegal drop (an error) — `fromPlanet` alone can't express that distinction,
   *  because area drop-target ids are `${planetId}#area${index}`, not the bare planet id
   *  `fromPlanet` carries. Set by A1 in `UnitGroupTokens.tsx` at pointer-down, for 'unitGroup'
   *  drags in BOTH modes; unlike `memberIndex` it is NOT live-gated, because it describes the
   *  gesture rather than the command. Inert in mock, which never reaches A2's branch, and
   *  `undefined` for every other drag kind. */
  fromAreaIndex?: number
  /** [Iter. 6, F — docs .../iteration6/08-destroy-targeting.md §4.1] The press-time screen
   *  (`clientX`, `clientY`) of a 'unitGroup' drag's ORIGINATING pointer-down, set by
   *  `UnitGroupTokens.tsx`. `useDragToken`'s pointer-up reads it to tell a plain CLICK (release
   *  within `isClickNotDrag`'s threshold of this point — open the destroy chooser) from a
   *  genuine drag MISS (further away — the honest illegal-drop toast, doc 02 §3.2) — the
   *  three-way split doc 08 §4.1 describes. Set in BOTH modes (harmless in mock: the click
   *  branch's handler is itself live-gated, so mock stays byte-identical); `undefined` for every
   *  other drag kind, which never reads it. */
  pressScreen?: { x: number; y: number }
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
  /** [Iter. 4, item 5 — docs .../iteration4/04 §5.1] For AREA targets: which planet/area this
   *  target is, so a resolver (`live/buildDrop.ts`'s `resolveBuildPlacementTarget`) can report the
   *  destination WITHOUT parsing `id`. Target ids (`${planetId}#area${index}`) are deliberately not
   *  delimiter-safe — see `commandBridge.ts`'s `sourceUiPlanetOf` for the same reasoning. Optional:
   *  non-area targets (route snappoints) leave them unset. */
  planetId?: string
  areaIndex?: number
  /** [Iteration 4 follow-up — parking→map transport placement, docs .../iteration4/04 §8] For
   *  ROUTE targets (`RouteMarkers.tsx`): the ui route/snap id (`route-<a>-<b>` or
   *  `zaxis-<planet>-<direction>`), mirroring `planetId`/`areaIndex` above for area targets — so
   *  `live/buildDrop.ts`'s `resolveTransportPlacementTarget` can report a destination without
   *  parsing `id`. Optional — non-route targets leave it unset. */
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
    /** [Iter. 6, A1] Mirrors `DragState.memberIndex` — see that field's doc comment above. */
    memberIndex?: number
    /** [Iter. 6, A1] Mirrors `DragState.fromAreaIndex` — see that field's doc comment above. */
    fromAreaIndex?: number
  }) => void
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
  /** Iteration 2 (docs .../iteration2/03-cards-and-hand.md §3.3, reworked): the hand
   * card the user explicitly CLICKED, if any. Unlike `enlargedCardId` (transient,
   * hover/focus-driven, shared by every `<Card>` instance app-wide), this is a
   * persistent selection that only changes on click — set null to clear. Kept as a
   * separate field so clicking a hand card doesn't get clobbered by hovering some
   * other card elsewhere (event-in-play, discard) and vice versa. */
  selectedCardId: CardId | null
  setSelectedCardId: (id: CardId | null) => void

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

  // --- resource detail modal (Iteration 4, item 1 — docs .../iteration4/01 §2) ---
  /** [Iter. 4, item 1] Whether the resource detail modal is open. Lifted out of
   *  ResourceSummaryPanel's local state so the build overlay can open it too — the build
   *  overlay's payment staging (see docs .../iteration4/03) happens INSIDE that modal, so the
   *  two are opened together. */
  resourceModalOpen: boolean
  /** True when the CURRENT open was initiated by the build overlay rather than by the user
   *  clicking the compact panel. Closing the build overlay closes the resource modal only in
   *  that case, so a modal the user opened themselves survives the build overlay closing. */
  resourceModalOpenedByBuild: boolean
  /** `'user'` (default) — a direct click on the compact panel; ownership becomes user-owned.
   *  `'build'` — the build overlay's mount effect; ownership becomes build-owned ONLY if the
   *  modal was closed (an already-open, user-owned modal is left alone — see docs .../iteration4/01
   *  §2's transition table, which is the full spec for this trio of actions). */
  openResourceModal: (source?: 'user' | 'build') => void
  closeResourceModal: () => void
  /** Close only if `resourceModalOpenedByBuild` — the build overlay's unmount path. */
  closeResourceModalIfBuildOwned: () => void

  // --- build overlay handoff (Iteration 11, M5 — `.../iteration11/03-resolution-kinds/
  //     10-purchaseTechnology.md`) ---
  /** A monotonically increasing PULSE, bumped once per user-initiated request to open the Build
   *  overlay from a surface that may never import `hud/build/buildStore` directly —
   *  `live/hud/EventCardOptionsRow.tsx` (`live/**` never imports `hud/**`,
   *  `src/live/importBoundary.test.ts` rule 2), after the player selects a card whose plan is
   *  `{kind:'handoff', target:'overlayTechnology'}`. `hud/build/BuildOverlay.tsx` — already
   *  mounted unconditionally — watches this counter and calls its own `openOverlay()` on every
   *  change, mirroring that same component's `prevPageRef` comparison shape. A counter rather than
   *  a boolean so a request can never be silently missed between renders.
   *
   *  **This field never selects a PAGE.** `legal`/the wire view still decide that — the Technology
   *  page the request lands on renders because `useCardFundedTechnologiesOnOffer()` is non-empty
   *  and `page === null` (`BuildingModal.tsx`'s `cardFundedPage`), exactly as it already does for a
   *  player who opens the overlay themselves. `overlayPageForFrame` is untouched by this field. */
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
  requestBuildOverlayOpen: () => set((state) => ({ buildOverlayOpenRequest: state.buildOverlayOpenRequest + 1 })),
}))
