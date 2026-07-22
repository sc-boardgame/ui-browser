/**
 * debugStore — CLIENT-ONLY, non-state-changing debug helper storage for the Console panel's
 * Debug tab ("Place units on an area"). This store is deliberately SEPARATE from `gameStore`:
 * `gameStore` is server-owned (seeded by `EngineProvider`/live wiring on every view refresh —
 * see `src/live/liveWiring.ts`), and anything placed there would be wiped the next time a live
 * view re-seed happens. Debug units must survive that re-seed, so they live here instead, in a
 * store nothing else ever seeds/reads:
 *   - no `seed()`-style bulk-replace action (only additive/targeted actions below),
 *   - never touched by `src/live/**` or any command/projection code,
 *   - never read by any rules-engine command builder — purely a scene-overlay render source
 *     (`DebugUnitTokens`, rendered alongside `UnitGroupTokens` in `Planet.tsx`).
 *
 * This keeps the feature honestly "UI-only": nothing here can ever be mistaken for real game
 * state, and nothing here is ever transmitted anywhere.
 *
 * `id` generation deliberately avoids `Math.random()`/`crypto.randomUUID()` (a plain
 * incrementing counter, mirroring the deterministic-id style already used elsewhere in this
 * codebase, e.g. `fixtures/*`'s stable string ids) so placements are reproducible/testable.
 */
import { create } from 'zustand'
import type { Race } from '../engine/types'

export interface DebugUnit {
  id: string
  planetId: string
  areaIndex: number
  unitDefId: string
  race: Race
  color: string
}

export interface DebugStoreState {
  units: DebugUnit[]
  /** Adds one debug unit and returns its generated id. */
  addDebugUnit: (unit: Omit<DebugUnit, 'id'>) => string
  removeDebugUnit: (id: string) => void
  clearDebugUnits: () => void
}

let nextDebugUnitSeq = 0

/** Deterministic, unique-per-call id — no `Math.random()`, so placements stay reproducible. */
function generateDebugUnitId(): string {
  nextDebugUnitSeq += 1
  return `debug-unit-${nextDebugUnitSeq}`
}

export const useDebugStore = create<DebugStoreState>((set) => ({
  units: [],

  addDebugUnit: (unit) => {
    const id = generateDebugUnitId()
    set((state) => ({ units: [...state.units, { ...unit, id }] }))
    return id
  },

  removeDebugUnit: (id) =>
    set((state) => ({ units: state.units.filter((u) => u.id !== id) })),

  clearDebugUnits: () => set({ units: [] }),
}))
