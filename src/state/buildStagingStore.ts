/**
 * buildStagingStore — the client-local, uncommitted build-PAYMENT staging map. Precedent:
 * `src/live/buildDragStore.ts` — one small, focused zustand slice, thin reactive wrapper around
 * a pure reducer (`stageWorker`, `state/buildStaging.ts`).
 *
 * It must NOT touch `gameStore` (the server-owned snapshot) — the resource modal's `'staging'`
 * mode (`resourceModalPolicy.ts`) mutates this store instead, never
 * `gameStore.placeWorkerOnResource`.
 *
 * Removes only those workers; everything staged beyond what the cost needed stays put.
 */
import { create } from 'zustand'
import type { ResourceType } from '../engine/types'
import { consumeStaged, stageToken, stageWorker, tokenEntries } from './buildStaging'

export interface BuildStagingStore {
  /** ui resource-card id (`res-<planet>-<n>` | `default-crystal` | `default-gas`) → staged
   *  worker count. */
  staged: Readonly<Record<string, number>>
  /** `available` = the pool's total worker count (`localPlayer.workers.available`) — only
   *  consulted for a positive `delta` (see `stageWorker`); pass it on every call, even a `-1`. */
  place: (cardId: string, delta: 1 | -1, available: number) => void
  /**
   * Remove exactly `spent` (ui-card id → amount) from `staged` — an accepted build's actual
   * payment, never the whole map.
   */
  consume: (spent: Readonly<Record<string, number>>) => void
  /** Mark (`+1`) or unmark (`-1`) one round resource token of `type` for the current payment —
   *  the resource overview's token stacks. `held` = `localPlayer.resourceTokens[type]`. Marked
   *  tokens live in `staged` under `buildStaging.ts`'s `TOKEN_STAGING_KEY`, so an accepted payment's
   *  `spent` removes the ones it used exactly like spent workers. */
  placeToken: (type: ResourceType, delta: 1 | -1, held: number) => void
  clear: () => void
  /** Replace every staged WORKER — the Auto toggle's allocation. Marked resource tokens stay
   *  marked: Auto places workers, never tokens. */
  setStaged: (staged: Readonly<Record<string, number>>) => void
  autoAllocate: boolean
  setAutoAllocate: (on: boolean) => void
}

export const useBuildStagingStore = create<BuildStagingStore>((set) => ({
  staged: {},
  place: (cardId, delta, available) =>
    set((s) => ({ staged: stageWorker(s.staged, cardId, delta, available) })),
  consume: (spent) => set((s) => ({ staged: consumeStaged(s.staged, spent) })),
  placeToken: (type, delta, held) =>
    set((s) => ({ staged: stageToken(s.staged, type, delta, held) })),
  clear: () => set({ staged: {} }),
  setStaged: (staged) => set((s) => ({ staged: { ...staged, ...tokenEntries(s.staged) } })),
  autoAllocate: false,
  setAutoAllocate: (on) => set({ autoAllocate: on }),
}))
