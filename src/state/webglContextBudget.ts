/**
 * webglContextBudget — how many mini-tile WebGL contexts may be alive at once, and who gets them.
 *
 * ## The defect this exists for
 *
 * Reported from a real Android handset, two symptoms of one cause: *"when opening the inventory on
 * android, the planets and units and markers disappear on the map"*, and *"when holding on a
 * technology card in the inventory and starting drag, the map background / the entire map asset
 * just disappears."*
 *
 * A browser allows only a bounded number of simultaneously live WebGL contexts per page (Chromium's
 * own constant; the plan this repo worked to assumed "~8", and a phone's GPU memory makes the
 * effective ceiling lower still than the hard one). **When the ceiling is reached, the browser does
 * not refuse the new context — it kills the OLDEST one.** The oldest context in this app is always
 * the map (`scene/MapViewport.tsx`, mounted at boot and never unmounted), and every mini-tile
 * mounts a `<Canvas>` of its own: the build Inventory's Units page renders one per unit in the full
 * race roster (9 for Terran), the combat staging area one per staged unit in both panels at once
 * (14 in the app's own wide fixture). Opening either surface therefore spends the budget and the
 * map is what pays.
 *
 * `canvasBudget.ts`'s `useCanvasMountGate` — the pre-existing half — only unmounts tiles that are
 * *off screen*. That bounds a long scrolling list but bounds nothing at all when a dozen tiles are
 * genuinely visible together, which is exactly the Inventory case. This module adds the missing
 * half: an absolute cap, with admission control.
 *
 * ## Admission, not "render fewer tiles"
 *
 * A tile refused a slot still renders: its box, label, frame and drag handler are untouched — only
 * the `<Canvas>` inside it is withheld, the same thing the visibility gate already withholds and
 * for the same reason ("a tile whose canvas is not yet mounted is still a working drag source").
 * The cost of the cap is a tile that shows no 3D model, never a tile that is missing or dead.
 *
 * Slots are granted first-come and evicted OLDEST-FIRST when the budget shrinks, mirroring the
 * browser's own policy: a tile the player scrolled past gives way to one they just scrolled to. An
 * evicted tile goes back on the waiting list, so it regains its canvas as soon as another tile
 * releases one.
 *
 * ## Two capability signals, no device branch
 *
 * The repo's standing rule is that nothing keys off "is this a phone" — every mechanism is
 * capability-gated (`env()`, `pointerType`, `@media (hover: …)`, a finger count). The budget keeps
 * that rule with two probes and no user-agent string anywhere:
 *
 *  1. **`navigator.deviceMemory`**, when the engine reports it — a coarse RAM figure in GiB. A
 *     device reporting 4 GiB or less starts with the smaller budget. This is a capability probe in
 *     the same sense `navigator.standalone` is one in `platform/mobilePwa.ts`: read for what it
 *     says about the machine, absent on engines that never implemented it (every WebKit browser),
 *     where the generous default applies and clause 2 does the work instead.
 *  2. **An observed context loss** — the device's own answer, and the authoritative one.
 *     `noteContextLost()` backs the budget off below the level that just failed and evicts down to
 *     it. Nothing has to be guessed about the ceiling because the device announces it; the cost of
 *     learning is one recoverable loss, which `scene/mapContextRecovery.ts` recovers from.
 *
 * Deliberately **not persisted** across page loads. A learned budget in `localStorage` would spare
 * the one loss per session, at the price of a stored number that can go stale against a different
 * device on the same origin, a private-mode write that throws, and a value no user can see or
 * clear. The map recovers from that one loss on its own; a stale cap that silently blanks tiles
 * forever is the worse failure. Stated here so its absence reads as a decision.
 *
 * ## Where the pieces live
 *
 * In `state/` rather than beside `StagingTile` because it has two kinds of caller from opposite
 * halves of the tree: the tiles (`hud/common/staging/`) ask for slots, and the map (`scene/`)
 * reports the loss that lowers the budget. `state/` is the one place both already depend on.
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
 * The starting budget for a reported `deviceMemory` (GiB), or `undefined` where the engine does not
 * implement the property. PURE — the probe itself is `readDeviceMemory()` below.
 *
 * A reported `0` or a negative number is not treated as "a device with no memory": it is a value no
 * real device reports, so it is read as no signal at all and takes the default.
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
  /** How many context losses this session has reported. Read by tests and by the map's recovery
   *  policy's own reporting; not used to make a decision here. */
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
