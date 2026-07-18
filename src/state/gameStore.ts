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
   * Optimistic local move of a unit-group token from one planet to another, called by
   * the Scene agent's drag-drop on a valid drop. Mutates `planets` only.
   * TODO: reconcile with server events — this is a prototype-only optimistic update;
   * a real client would instead dispatch a command and apply the resulting event(s).
   */
  moveUnitGroup: (unitGroupId: string, fromPlanetId: PlanetId, toPlanetId: PlanetId) => void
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

  moveUnitGroup: (unitGroupId, fromPlanetId, toPlanetId) =>
    set((state) => {
      const fromPlanet = state.planets.find((p) => p.id === fromPlanetId)
      const group = fromPlanet?.unitGroups.find((g) => g.id === unitGroupId)
      if (!fromPlanet || !group) return state

      const planets = state.planets.map((planet) => {
        if (planet.id === fromPlanetId) {
          return { ...planet, unitGroups: planet.unitGroups.filter((g) => g.id !== unitGroupId) }
        }
        if (planet.id === toPlanetId) {
          return { ...planet, unitGroups: [...planet.unitGroups, group] }
        }
        return planet
      })
      return { planets }
    }),
}))
