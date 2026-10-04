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
 *
 * `consume(spent)` (Iteration 4 live-defect fix — `live/buildPayment.ts`'s header has the full
 * story): called ONCE, from `hud/build/placementDrag.ts`'s `releasePlacementDrag`, after a
 * `BuildUnit` is ACCEPTED, with the `spent` map `stagedToPaymentWire` composed the payment from.
 * Removes only those workers; everything staged beyond what the cost needed stays put. `clear()`
 * remains for the genuine reset case — the build overlay closing (doc 03 §9) — never for a
 * successful build.
 *
 * `autoAllocate` / `setStaged` (maintainer: *"a toggle button … that auto-allocates workers to
 * resource fields depending on what units / buildings / cards are dragged into the staging area"*):
 * the resource overview's Auto toggle. While it is on, `hud/build/StagingModal.tsx` replaces
 * `staged` with `autoAllocateWorkers`'s answer whenever the whole staging's Requested cost, the pool
 * or the resource cards change; between those changes the player can still move workers by hand.
 * The flag outlives the overlay (it is a preference, not staging), so it stays on across orders.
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
  /** Remove exactly `spent` (ui-card id → amount) from `staged` — an accepted build's actual
   *  payment, never the whole map. See the module header. */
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
  placeToken: (type, delta, held) => set((s) => ({ staged: stageToken(s.staged, type, delta, held) })),
  clear: () => set({ staged: {} }),
  setStaged: (staged) => set((s) => ({ staged: { ...staged, ...tokenEntries(s.staged) } })),
  autoAllocate: false,
  setAutoAllocate: (on) => set({ autoAllocate: on }),
}))
