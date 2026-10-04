/**
 * Drop-target abstraction (doc 04 §5.3). Deliberately source-agnostic so a FUTURE
 * DOM->Canvas card drop (§5.4) can feed the SAME `onDrop` path — the drag controller
 * only ever sees `DropTarget`s, never who created the payload.
 *
 * NOTE on the two `DropTarget` shapes: `uiStore.ts` (frozen) defines a three-independent
 * `DropTarget` whose `worldAnchor` is a plain `{x,y,z}`. This file is the Scene-side
 * richer view where `worldAnchor` is a `THREE.Vector3`. Registration adapts between them
 * (see `dnd/registry.ts`).
 */
import type * as THREE from 'three'

/** [Iteration 3, A5] 'routeMarker' — the draggable placeholder route marker (see
 *  RouteMarkerToken.tsx's header comment for the full shared contract Stream B reuses).
 *  'buildUnit' (hookup Phase 3, M4, doc 03 §3.5) — the ONE DOM->scene drop this phase adds: a
 *  `BuildableUnits` tile dragged onto a planet area. Unlike the other kinds it never flows through
 *  `useUiStore.drag`/`useDragToken` (that's the scene-native token-drag orchestrator; the DOM drag
 *  lives in `hud/bottom/BuildableUnits.tsx` + `live/buildDrop.ts`) — it only ever appears as an
 *  `AreaDropTarget.accepts`/`onDrop` payload kind, mirrored in `state/uiStore.ts`'s `DragKind`.
 *  'base' (Iteration 6, Stream C, doc 04 §3.3) — the planet's `BaseMarker` token, draggable in
 *  live mode only (`LiftBase`). A scene-native drag like 'unitGroup', so it DOES flow through
 *  `useUiStore.drag`/`useDragToken`; `AreaMarkers.tsx`'s `accepts`/`onDrop` branch on it exactly
 *  as they already do for 'buildUnit', routing to `matchLiftBase` instead of `matchUnitDrop`'s
 *  `UNIT_DROP_MATCHERS`.
 *
 *  [Iteration 7, Stream B, doc 03 §2] The five 'setup*' kinds are the Setup staging area's DOM->
 *  scene drops (planet, base token, z-axis end, starting unit, transport) — 'buildUnit'-shaped:
 *  they never flow through `useUiStore.drag`/`useDragToken` either (the DOM drag lives in
 *  `hud/setup/SetupStaging.tsx`, resolved on release via `live/sceneDrop.ts`'s
 *  `resolveSceneDropTarget`, doc 03 §2's extraction), only ever appearing as a `DropTarget.
 *  accepts`/`onDrop` payload kind. All five are added in ONE commit (this milestone, B.2) even
 *  though only 'setupPlanet'/'setupBase' have a producing drag yet — 'setupZAxis' (doc 04, B.7)
 *  and 'setupUnit'/'setupTransport' (doc 05, C) are filled in later, so no later milestone needs
 *  to touch this union again.
 *
 *  [Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] 'grantedUnit' —
 *  the seventh DOM→scene drop: an Event card's unit gift, dragged out of
 *  `hud/event/EventCardStaging.tsx` onto a planet area, submitting ONE `PlayEventCard` carrying a
 *  `GainUnitsChoice`. 'buildUnit'-shaped in every respect: never flows through
 *  `useUiStore.drag`/`useDragToken`, resolved on release via `live/sceneDrop.ts`'s
 *  `resolveSceneDropTarget`, and `AreaMarkers.tsx` branches on it in `accepts`/`onDrop` exactly as
 *  it already does for 'buildUnit'/'setupUnit'. Hookup guide §3.7's "reconsider the extraction at a
 *  third DOM→scene drop" question was settled at six (`14-setup-phase.md:179-209` — "the shared
 *  part is the search, never the commit") and nothing here reopens it: this drop reuses the shared
 *  search verbatim and adds only its own commit half.
 *
 *  [Iteration 12, M9, doc `.../iteration12/07-implementation-seams.md` §5] 'grantedTransport' — the
 *  eighth: `GainTransportsChoice`'s own gift (Invasion Preparation, or Emergency Rerouting's "gain"
 *  branch once chosen), dragged out of the SAME `EventCardStaging.tsx` onto a route snappoint
 *  instead of a planet area. 'grantedUnit'-shaped in every respect but the target: resolved via the
 *  SAME `resolveSceneDropTarget`, and `RouteMarkers.tsx`'s `RouteDropTarget` branches on it in
 *  `accepts`/`onDrop` exactly as it already does for 'setupTransport' — but as its OWN branch, never
 *  by widening 'setupTransport''s (hazard H12: that kind's accept function is gated on an active
 *  Setup draft and must stay Setup-only). */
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
  // [sc-boardgame/ui-browser#100] A Brood War installation token (Cerebrate Doggath's, The
  // Overmind's, Warp Gate's), dragged out of `hud/installation/InstallationStaging.tsx` onto a planet
  // area — `PlaceInstallation`. 'heldUnits'-shaped: resolved via `resolveSceneDropTarget`, only ever
  // a `DropTarget.accepts`/`onDrop` payload kind on `AreaMarkers`. `id` is unused (the engine owes at
  // most one installation at a time, so the drop names no token).
  | 'installation'
  | 'hero'
  // The sibling of 'installation', same shape and same resolution path: a Tactical Mastery
  // conquest-point token (`PlaceConquestPointToken`) dragged out of
  // `hud/staging/ConquestPointTokenStaging.tsx`. `id` is unused (the tokens are interchangeable).
  | 'conquestPointToken'
  // The Brood War Defend order (BW6), from `hud/staging/DefendOrderStaging.tsx`: the Defend token
  // (`UseDefendOrder` into the drop area). `id` is unused.
  | 'defendOrder'

export type DropTargetId = string

export interface DragPayload {
  kind: DragKind
  id: string
  from?: DropTargetId
  /** [Free-drop] World-space ground position the token was released at (from
   *  `useDragToken`'s live `groundRef`), when known. Carried through so a 'unitGroup' drop's
   *  `onDrop` (see `AreaMarkers.tsx`) can place the group at the actual drop POINT within the
   *  target area instead of just re-centering it on the area's centroid. Undefined for drag
   *  kinds/paths that don't need it (e.g. the live-mode command path, which never reads it). */
  groundPos?: { x: number; z: number }
  /** [Iter. 6, A1] Mirrors `state/uiStore.ts`'s `DragState.memberIndex` — see that field's doc
   *  comment. Kept in sync by hand, same as `DragKind` (this file's header note). */
  memberIndex?: number
  /** [Iter. 6, A1] Mirrors `state/uiStore.ts`'s `DragState.fromAreaIndex` — see that field's doc
   *  comment. */
  fromAreaIndex?: number
}

export interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: THREE.Vector3
  /** [Iteration 4, item 5] Descriptive destination fields, mirrored into `state/uiStore.ts`'s
   *  `DropTarget` by `dnd/registry.ts` — see that store's doc comment for the full rationale (a
   *  resolver must be able to report planet+area without parsing the non-delimiter-safe `id`). */
  planetId?: string
  areaIndex?: number
  /** [Iteration 4 follow-up — parking→map transport placement, docs .../iteration4/04 §8] For
   *  ROUTE targets (`RouteMarkers.tsx`'s per-snappoint `DropTarget`, both normal routes and z-axis
   *  connectors): the ui route/snap id (`route-<a>-<b>` or `zaxis-<planet>-<direction>`), so
   *  `live/buildDrop.ts`'s `resolveTransportPlacementTarget` can report a destination without
   *  parsing `id`, mirroring `planetId`/`areaIndex` above for area targets. Optional — non-route
   *  targets (planet areas) leave it unset; a target never sets both this and `planetId`. */
  routeId?: string
  /** Prototype: true for any compatible kind. */
  accepts(payload: DragPayload): boolean
  /** Commit the drop: mutate gameStore (+ future: dispatch a command). */
  onDrop(payload: DragPayload): void
}
