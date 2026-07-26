/**
 * buildStagingStore — the client-local, uncommitted build-PAYMENT staging map (Iteration 4, doc
 * .../iteration4/03 §3). Precedent: `src/live/buildDragStore.ts` — one small, focused zustand
 * slice, thin reactive wrapper around a pure reducer (`stageWorker`, `state/buildStaging.ts`).
 *
 * `staged` lives ONLY between "player dragged a worker onto a resource card while the build
 * overlay is open" and "a `BuildUnit` carrying it was accepted (or the overlay closed)". It must
 * NOT touch `gameStore` (the server-owned snapshot) — the resource modal's `'staging'` mode
 * (`resourceModalPolicy.ts`) mutates this store instead, never `gameStore.placeWorkerOnResource`
 * (hookup guide §3.4 / `12-live-map.md` §12.4.2's no-optimism decision).
 *
 * `clear()` is called from `BuildOverlay`'s unmount effect (doc 03 §9's acceptance: closing and
 * reopening the build overlay must not resurrect stale staged workers) — mirroring the sibling
 * `closeResourceModalIfBuildOwned()` cleanup that effect already performs.
 *
 * `place`'s `available` parameter (iteration 4 follow-up — see `buildStaging.ts`'s module header
 * for the reversal this reflects): the caller passes `localPlayer.workers.available` straight
 * through so `stageWorker` can refuse to stage past the pool. It is read on every call rather than
 * captured once because it can change under this store (e.g. a live snapshot update) independent
 * of `staged` itself.
 */
import { create } from 'zustand'
import { stageWorker } from './buildStaging'

export interface BuildStagingStore {
  /** ui resource-card id (`res-<planet>-<n>` | `default-crystal` | `default-gas`) → staged
   *  worker count. */
  staged: Readonly<Record<string, number>>
  /** `available` = the pool's total worker count (`localPlayer.workers.available`) — only
   *  consulted for a positive `delta` (see `stageWorker`); pass it on every call, even a `-1`. */
  place: (cardId: string, delta: 1 | -1, available: number) => void
  clear: () => void
}

export const useBuildStagingStore = create<BuildStagingStore>((set) => ({
  staged: {},
  place: (cardId, delta, available) =>
    set((s) => ({ staged: stageWorker(s.staged, cardId, delta, available) })),
  clear: () => set({ staged: {} }),
}))
