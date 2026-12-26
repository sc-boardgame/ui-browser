/**
 * Drop-target abstraction. Deliberately source-agnostic so a FUTURE DOM->Canvas card drop can
 * feed the SAME `onDrop` path — the drag controller only ever sees `DropTarget`s, never who
 * created the payload.
 */
import type * as THREE from 'three'

/**
 * 'routeMarker' — the draggable placeholder route marker. 'buildUnit' — the ONE DOM->scene drop
 * this phase adds: a `BuildableUnits` tile dragged onto a planet area.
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
  // [sc-boardgame/ui-browser#100] A Brood War installation token (Cerebrate Doggath's, The
  // Overmind's, Warp Gate's), dragged out of `hud/installation/InstallationStaging.tsx` onto a
  // planet area — `PlaceInstallation`. 'heldUnits'-shaped: resolved via
  // `resolveSceneDropTarget`, only ever a `DropTarget.accepts`/`onDrop` payload kind on
  // `AreaMarkers`.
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
  /**
   * [Free-drop] World-space ground position the token was released at (from `useDragToken`'s
   * live `groundRef`), when known. Carried through so a 'unitGroup' drop's `onDrop` (see
   * `AreaMarkers.tsx`) can place the group at the actual drop POINT within the target area
   * instead of just re-centering it on the area's centroid.
   */
  groundPos?: { x: number; z: number }
  /**
   * Mirrors `state/uiStore.ts`'s `DragState.memberIndex`. Kept in sync by hand, same as
   * `DragKind`.
   */
  memberIndex?: number
  /** Mirrors `state/uiStore.ts`'s `DragState.fromAreaIndex`. */
  fromAreaIndex?: number
}

export interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: THREE.Vector3
  /**
   * Descriptive destination fields, mirrored into `state/uiStore.ts`'s `DropTarget` by
   * `dnd/registry.ts` — see that store's doc comment for the full rationale (a resolver must be
   * able to report planet+area without parsing the non-delimiter-safe `id`).
   */
  planetId?: string
  areaIndex?: number
  /**
   * For ROUTE targets (`RouteMarkers.tsx`'s per-snappoint `DropTarget`, both normal routes and
   * z-axis connectors): the ui route/snap id (`route-<a>-<b>` or `zaxis-<planet>-<direction>`),
   * so `live/buildDrop.ts`'s `resolveTransportPlacementTarget` can report a destination without
   * parsing `id`, mirroring `planetId`/`areaIndex` above for area targets.
   */
  routeId?: string
  /** Prototype: true for any compatible kind. */
  accepts(payload: DragPayload): boolean
  /** Commit the drop: mutate gameStore (+ future: dispatch a command). */
  onDrop(payload: DragPayload): void
}
