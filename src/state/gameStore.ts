/**
 * gameStore — the PlayerView-shaped snapshot the whole app renders from.
 * Treat as SERVER-OWNED (see docs .../02-tech-architecture.md §3): seeded once by
 * `seed()` at bootstrap (EngineProvider calls engineClient.getView()/getCatalog()),
 * and — for the prototype only — optimistically mutated by `moveUnitGroup` on drag,
 * with a `// TODO: reconcile with server events` marker. Do not scatter game state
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
} from '../engine/types'

const emptyCatalog: Catalog = {
  units: {},
  cards: {},
  cardBackArt: '',
  planetsMeta: {},
  resourceHeaders: { crystal: '', gas: '' },
}

const emptyLocalPlayer: LocalPlayerState = {
  buildableUnits: [],
  moduleSlots: [],
  resourceCards: [],
  hand: [],
  eventCardsInPlay: [],
  drawCount: 0,
  discardCount: 0,
}

export interface GameStoreState {
  // --- PlayerView-shaped snapshot (empty/defaults until seed() runs) ---
  phase: Phase
  round: number
  localPlayerId: PlayerView['localPlayerId'] | null
  players: PlayerSummary[]
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][]
  localPlayer: LocalPlayerState
  catalog: Catalog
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
   * dropped/lost. Mutates `planets` only.
   * TODO: reconcile with server events — this is a prototype-only optimistic update;
   * a real client would instead dispatch a command and apply the resulting event(s).
   */
  moveUnitGroup: (
    unitGroupId: string,
    fromPlanetId: PlanetId,
    toPlanetId: PlanetId,
    toAreaIndex: number,
  ) => void
}

export const useGameStore = create<GameStoreState>((set) => ({
  phase: 'EXECUTION',
  round: 0,
  localPlayerId: null,
  players: [],
  planets: [],
  connections: [],
  localPlayer: emptyLocalPlayer,
  catalog: emptyCatalog,
  ready: false,

  seed: (view, catalog) =>
    set({
      phase: view.phase,
      round: view.round,
      localPlayerId: view.localPlayerId,
      players: view.players,
      planets: view.planets,
      connections: view.connections,
      localPlayer: view.localPlayer,
      catalog,
      ready: true,
    }),

  moveUnitGroup: (unitGroupId, fromPlanetId, toPlanetId, toAreaIndex) =>
    set((state) => {
      const fromPlanet = state.planets.find((p) => p.id === fromPlanetId)
      const group = fromPlanet?.unitGroups.find((g) => g.id === unitGroupId)
      if (!fromPlanet || !group) return state

      // The group with its new per-area assignment; a fresh object so we never mutate the
      // existing snapshot in place. TODO: reconcile with server events.
      const moved = { ...group, areaIndex: toAreaIndex }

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
        return { planets }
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
      return { planets }
    }),
}))
