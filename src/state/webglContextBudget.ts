/**
 * webglContextBudget — how many mini-tile WebGL contexts may be alive at once, and who gets
 * them.
 */
import { create } from 'zustand'

/** The budget when nothing is known about the device — every engine that does not implement
 *  `navigator.deviceMemory`, which is every WebKit browser. Chosen to leave headroom under the
 *  ~16-context ceiling for the app's own long-lived canvases (the map, the build overlay's parking
 *  canvas, the combat battlefield) rather than to be the largest number that "usually works". */
export const DEFAULT_TILE_CONTEXT_BUDGET = 12

/** The budget for a device that reports `deviceMemory <= LOW_MEMORY_GIB`. Sized so that the total
 *  including this app's long-lived canvases stays near the "~8 simultaneous contexts" line the
 *  original plan worked to. */
export const LOW_MEMORY_TILE_CONTEXT_BUDGET = 6

/** At or below this reported `deviceMemory` (GiB), start on the smaller budget. */
export const LOW_MEMORY_GIB = 4

/** The budget never backs off below this. Two tiles with models is a degraded page; zero is a
 *  broken one, and a device that cannot afford two contexts cannot run the map either. */
export const MIN_TILE_CONTEXT_BUDGET = 2

/** `navigator.deviceMemory` is not in `lib.dom.d.ts` — a narrow local shape, matching how
 *  `platform/mobilePwa.ts` reads `navigator.standalone`, rather than casting to `any`. */
interface NavigatorWithDeviceMemory {
  deviceMemory?: number
}

/**
 * The starting budget for a reported `deviceMemory` (GiB), or `undefined` where the engine does
 * not implement the property. PURE — the probe itself is `readDeviceMemory` below.
 */
export function initialTileContextBudget(deviceMemoryGib: number | undefined): number {
  if (deviceMemoryGib === undefined || !(deviceMemoryGib > 0)) return DEFAULT_TILE_CONTEXT_BUDGET
  return deviceMemoryGib <= LOW_MEMORY_GIB
    ? LOW_MEMORY_TILE_CONTEXT_BUDGET
    : DEFAULT_TILE_CONTEXT_BUDGET
}

/** Reads the live capability. Separate from the pure function above so a test drives the rule
 *  without touching a global, and so a runtime with no `navigator` at all is answered honestly. */
export function readDeviceMemory(): number | undefined {
  if (typeof navigator === 'undefined') return undefined
  return (navigator as NavigatorWithDeviceMemory).deviceMemory
}

/**
 * The budget after a context loss was observed while `grantedCount` tiles held slots. PURE.
 *
 * Backs off below whichever is smaller — the level that just failed, or the current budget — so a
 * loss always tightens and never merely restates the cap. Clamped at `MIN_TILE_CONTEXT_BUDGET`.
 */
export function budgetAfterContextLoss(currentBudget: number, grantedCount: number): number {
  return Math.max(MIN_TILE_CONTEXT_BUDGET, Math.min(currentBudget, grantedCount) - 1)
}

export interface TileContextBudgetState {
  /** Max slots that may be granted at once. */
  budget: number
  /** Ids currently holding a slot, oldest grant first. */
  granted: readonly string[]
  /** Ids that asked and were refused (or were evicted), in ask order. */
  waiting: readonly string[]
  /** How many context losses this session has reported. */
  losses: number
}

/** The three transitions, as pure functions over the state — the whole of the policy, testable
 *  without React, without a DOM and without a GPU. */

/** Ask for a slot. Idempotent for an id that already holds or awaits one. */
export function requestSlot(s: TileContextBudgetState, id: string): TileContextBudgetState {
  if (s.granted.includes(id) || s.waiting.includes(id)) return s
  if (s.granted.length < s.budget) return { ...s, granted: [...s.granted, id] }
  return { ...s, waiting: [...s.waiting, id] }
}

/** Give a slot back (the tile scrolled out, unmounted, or stopped wanting one), then promote as
 *  many waiting ids as now fit — in ask order, so nothing can be starved by a later arrival. */
export function releaseSlot(s: TileContextBudgetState, id: string): TileContextBudgetState {
  const granted = s.granted.filter((g) => g !== id)
  const waiting = s.waiting.filter((w) => w !== id)
  if (granted.length === s.granted.length && waiting.length === s.waiting.length) return s
  return promote({ ...s, granted, waiting })
}

/** Promote waiting ids into any free slots. */
function promote(s: TileContextBudgetState): TileContextBudgetState {
  if (s.waiting.length === 0 || s.granted.length >= s.budget) return s
  const room = s.budget - s.granted.length
  return {
    ...s,
    granted: [...s.granted, ...s.waiting.slice(0, room)],
    waiting: s.waiting.slice(room),
  }
}

/**
 * Record that a WebGL context was lost. Lowers the budget below the level that failed and evicts
 * the oldest grants down to it — evicted ids go back to the FRONT of the waiting list, so they are
 * the first re-admitted if room later appears, rather than being sent to the back of a queue they
 * were never in.
 */
export function noteContextLost(s: TileContextBudgetState): TileContextBudgetState {
  const budget = budgetAfterContextLoss(s.budget, s.granted.length)
  const overBy = Math.max(0, s.granted.length - budget)
  const evicted = s.granted.slice(0, overBy)
  return {
    ...s,
    budget,
    losses: s.losses + 1,
    granted: s.granted.slice(overBy),
    waiting: [...evicted, ...s.waiting],
  }
}

export interface TileContextBudgetStore extends TileContextBudgetState {
  request: (id: string) => void
  release: (id: string) => void
  reportContextLost: () => void
  /** Test-only reset to a known starting state. */
  resetForTest: (budget?: number) => void
}

export const useTileContextBudget = create<TileContextBudgetStore>((set) => ({
  budget: initialTileContextBudget(readDeviceMemory()),
  granted: [],
  waiting: [],
  losses: 0,
  request: (id) => set((s) => requestSlot(s, id)),
  release: (id) => set((s) => releaseSlot(s, id)),
  reportContextLost: () => set((s) => noteContextLost(s)),
  resetForTest: (budget) =>
    set({
      budget: budget ?? initialTileContextBudget(readDeviceMemory()),
      granted: [],
      waiting: [],
      losses: 0,
    }),
}))

/** The one call site outside this module for "a context died" — `scene/mapContextRecovery.ts` and
 *  the tiles both route through it, so the budget can never be tightened by one and not the other. */
export function reportWebglContextLost(): void {
  useTileContextBudget.getState().reportContextLost()
}
