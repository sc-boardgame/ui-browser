/**
 * gameStore — the PlayerView-shaped snapshot the whole app renders from.
 * Treat as SERVER-OWNED (see docs .../02-tech-architecture.md §3): seeded once by
 * `seed()` at bootstrap (EngineProvider calls engineClient.getView()/getCatalog()),
 * and — for the prototype only — optimistically mutated by `moveUnitGroup` / (iteration 3)
 * `moveRouteMarker` on drag, each with a `// TODO: reconcile with server events` marker.
 * Do not scatter game state
 * into component `useState`; add narrow selectors instead (e.g.
 * `useGameStore(s => s.players)`) so consumers only re-render on relevant changes.
 */
import { create } from 'zustand'
import type {
  Catalog,
  PlanetId,
  PlayerSummary,
  PlayerView,
  Phase,
  LocalPlayerState,
  PlanetState,
  RouteMarkerState,
  Stage,
} from '../engine/types'

const emptyCatalog: Catalog = {
  units: {},
  cards: {},
  cardBackArt: '',
  planetsMeta: {},
  resourceHeaders: { crystal: '', gas: '' },
  buildTracks: { terran: [], protoss: [], zerg: [] },
  raceBuildCosts: {
    terran: {
      worker: { crystal: 0, gas: 0 },
      transport: { crystal: 0, gas: 0 },
      base: { crystal: 0, gas: 0 },
    },
    protoss: {
      worker: { crystal: 0, gas: 0 },
      transport: { crystal: 0, gas: 0 },
      base: { crystal: 0, gas: 0 },
    },
    zerg: {
      worker: { crystal: 0, gas: 0 },
      transport: { crystal: 0, gas: 0 },
      base: { crystal: 0, gas: 0 },
    },
  },
  buildings: {},
  modules: {},
}

const emptyLocalPlayer: LocalPlayerState = {
  buildableUnits: [],
  moduleSlots: [],
  resourceCards: [],
  hand: [],
  eventCardsInPlay: [],
  playAreaTechnologies: [],
  drawCount: 0,
  discardCount: 0,
  workers: { available: 0, unavailable: 0 },
  resourceSummary: { crystal: { value: 0, workers: 0 }, gas: { value: 0, workers: 0 } },
  buildingLevels: {},
}

export interface GameStoreState {
  // --- PlayerView-shaped snapshot (empty/defaults until seed() runs) ---
  phase: Phase
  round: number
  /** See `PlayerView.eventDeckStage` (ui-browser#139). */
  eventDeckStage: Stage | null
  /** See `PlayerView.leadershipChoiceDue` (ui-browser#139). */
  leadershipChoiceDue: Stage | null
  localPlayerId: PlayerView['localPlayerId'] | null
  players: PlayerSummary[]
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][]
  localPlayer: LocalPlayerState
  catalog: Catalog
  /** [Iteration 3, A5/B3] Placeholder route markers — see engine/types.ts's
   *  `RouteMarkerState` header comment for the shared A5/B3 data-path rationale. Defaults
   *  to `[]` when the view doesn't seed any (optional field). */
  routeMarkers: RouteMarkerState[]
  /**
   * [Free-drop] Client-side-only optimistic "last drop point" per unit group, keyed by
   * `UnitGroup.id`. Set by `moveUnitGroup` when its caller (`AreaMarkers.tsx`'s mock drop
   * path) supplies one — the planet-LOCAL {x,z} point (same frame as `AreaSnap.local`) the
   * player actually released the token at, NOT just the area's centroid. `UnitGroupTokens`
   * uses it (converted to an offset from the group's current area centroid) as that group's
   * layout SEED/anchor, biasing `relaxUnitLayout` to keep it near the drop point while any
   * units it now overlaps yield. Never reconciled with a server — a group with no entry here
   * (never freely dropped, or a server re-seed) falls back to the ordinary size-aware
   * auto-seed. TODO: reconcile with server events — this is a prototype-only client concept,
   * same discipline as `moveUnitGroup`/`moveRouteMarker` themselves.
   */
  unitFreePositions: Record<string, { x: number; z: number }>
  /** True once EngineProvider has seeded the store from engineClient. */
  ready: boolean

  // --- actions ---
  /** Called once at bootstrap by EngineProvider with the mock/real view + catalog. */
  seed: (view: PlayerView, catalog: Catalog) => void
  /**
   * Optimistic local move of a unit-group token from one planet AREA to another, called by
   * the Scene agent's per-area drag-drop on a valid drop. Moves the group to `toPlanetId`
   * AND sets its `areaIndex = toAreaIndex`. Handles the same-planet area→area move
   * (`fromPlanetId === toPlanetId`, only `areaIndex` changes) in place — the group is never
   * dropped/lost. Mutates `planets`, and — when `dropLocal` is supplied — `unitFreePositions`
   * (see that field's own doc comment).
   * TODO: reconcile with server events — this is a prototype-only optimistic update;
   * a real client would instead dispatch a command and apply the resulting event(s).
   */
  moveUnitGroup: (
    unitGroupId: string,
    fromPlanetId: PlanetId,
    toPlanetId: PlanetId,
    toAreaIndex: number,
    /** [Free-drop] The actual drop point, planet-local (target planet's frame). Omit for a
     *  plain re-center-on-area move (e.g. existing callers/tests that don't model a real
     *  drop point). */
    dropLocal?: { x: number; z: number },
  ) => void
  /**
   * [Iteration 3, A5/B3] Optimistic local move of a placeholder route marker onto a
   * different route snappoint (`toRouteId`, == that route's own DropTargetId), called by a
   * route drop target's `onDrop`. Same prototype-only pattern as `moveUnitGroup`.
   * TODO: reconcile with server events.
   */
  moveRouteMarker: (markerId: string, toRouteId: string) => void
  /**
   * Optimistic local move of `delta` workers between the worker pool and a resource card,
   * called by the resource modal's worker DnD (03 §4.4). `delta > 0` places workers from
   * the pool ONTO the card (available -> unavailable, workersPlaced +delta, summary.workers
   * +delta); `delta < 0` returns them to the pool (the reverse). The move is clamped so no
   * number goes negative — placing is capped by `workers.available`, returning is capped by
   * this card's `workersPlaced` (and never drives `workers.unavailable` below 0). This is a
   * display convenience for the prototype, NOT a rulebook.
   * TODO: reconcile with server events — a real client dispatches a command and applies the
   * resulting event(s) instead of mutating the snapshot here.
   */
  placeWorkerOnResource: (resourceId: string, delta: number) => void
}

export const useGameStore = create<GameStoreState>((set) => ({
  phase: 'EXECUTION',
  round: 0,
  eventDeckStage: null,
  leadershipChoiceDue: null,
  localPlayerId: null,
  players: [],
  planets: [],
  connections: [],
  localPlayer: emptyLocalPlayer,
  catalog: emptyCatalog,
  routeMarkers: [],
  unitFreePositions: {},
  ready: false,

  seed: (view, catalog) =>
    set({
      phase: view.phase,
      round: view.round,
      eventDeckStage: view.eventDeckStage ?? null,
      leadershipChoiceDue: view.leadershipChoiceDue ?? null,
      localPlayerId: view.localPlayerId,
      players: view.players,
      planets: view.planets,
      connections: view.connections,
      localPlayer: view.localPlayer,
      routeMarkers: view.routeMarkers ?? [],
      // A fresh server-seeded view invalidates any client-only free-drop positions from
      // before — group ids from a new/reloaded view have no relationship to the old ones.
      unitFreePositions: {},
      catalog,
      ready: true,
    }),

  moveUnitGroup: (unitGroupId, fromPlanetId, toPlanetId, toAreaIndex, dropLocal) =>
    set((state) => {
      const fromPlanet = state.planets.find((p) => p.id === fromPlanetId)
      const group = fromPlanet?.unitGroups.find((g) => g.id === unitGroupId)
      if (!fromPlanet || !group) return state

      // The group with its new per-area assignment; a fresh object so we never mutate the
      // existing snapshot in place. TODO: reconcile with server events.
      const moved = { ...group, areaIndex: toAreaIndex }

      // [Free-drop] Record the actual drop point (planet-local, target planet's frame) as
      // this group's layout anchor when the caller supplied one; leave any existing entry
      // untouched otherwise (e.g. a programmatic area reassignment with no real drop point).
      const unitFreePositions = dropLocal
        ? { ...state.unitFreePositions, [unitGroupId]: dropLocal }
        : state.unitFreePositions

      // Same-planet area→area move: only the group's areaIndex changes; keep it on this
      // planet (do not drop/re-add across a filter+append, which would lose it if
      // from===to were handled by the cross-planet branches below in the wrong order).
      if (fromPlanetId === toPlanetId) {
        const planets = state.planets.map((planet) =>
          planet.id === fromPlanetId
            ? {
                ...planet,
                unitGroups: planet.unitGroups.map((g) => (g.id === unitGroupId ? moved : g)),
              }
            : planet,
        )
        return { planets, unitFreePositions }
      }

      // Cross-planet move: remove from source, append (with updated areaIndex) to target.
      const planets = state.planets.map((planet) => {
        if (planet.id === fromPlanetId) {
          return { ...planet, unitGroups: planet.unitGroups.filter((g) => g.id !== unitGroupId) }
        }
        if (planet.id === toPlanetId) {
          return { ...planet, unitGroups: [...planet.unitGroups, moved] }
        }
        return planet
      })
      return { planets, unitFreePositions }
    }),

  moveRouteMarker: (markerId, toRouteId) =>
    set((state) => ({
      // TODO: reconcile with server events — prototype-only optimistic update.
      routeMarkers: state.routeMarkers.map((m) =>
        m.id === markerId ? { ...m, routeId: toRouteId } : m,
      ),
    })),

  placeWorkerOnResource: (resourceId, delta) =>
    set((state) => {
      const local = state.localPlayer
      const card = local.resourceCards.find((c) => c.id === resourceId)
      if (!card || delta === 0) return state

      // Clamp the requested move to what the pool / card can actually supply, so the
      // optimistic numbers never go negative. `applied` keeps `delta`'s sign.
      // TODO: reconcile with server events — this is a prototype-only optimistic update.
      const applied =
        delta > 0
          ? Math.min(delta, local.workers.available) // placing: capped by the free pool
          : -Math.min(-delta, card.workersPlaced, local.workers.unavailable) // returning: capped by on-card + committed
      if (applied === 0) return state

      const resourceCards = local.resourceCards.map((c) =>
        c.id === resourceId ? { ...c, workersPlaced: c.workersPlaced + applied } : c,
      )
      const workers = {
        available: local.workers.available - applied,
        unavailable: local.workers.unavailable + applied,
      }
      const typeSummary = local.resourceSummary[card.type]
      const resourceSummary = {
        ...local.resourceSummary,
        [card.type]: { ...typeSummary, workers: typeSummary.workers + applied },
      }

      return { localPlayer: { ...local, resourceCards, workers, resourceSummary } }
    }),
}))
