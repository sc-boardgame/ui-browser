/**
 * confirmStore — the request mailbox behind `requestConfirm()` / `<ConfirmModal>` (Iteration 6,
 * Stream G, docs .../iteration6/09-confirm-modal.md).
 *
 * Lives in `state/` (not `hud/` or `live/`) deliberately — this is the `state/placementStore.ts`
 * precedent VERBATIM (see that file's own header): the first caller (destroy, doc 08) is driven
 * from `src/live/**`, which may not import `hud/**` (`live/importBoundary.test.ts` rule 2) — the
 * exact constraint that forced `CommandChooser` to re-implement its own popover instead of reusing
 * `Modal` (`live/hud/CommandChooser.tsx`'s header documents that deviation). `live/**` -> `state/**`
 * is an allowed edge (`liveGestures.ts` already imports `state/gameStore`), and so is `hud/**` ->
 * `state/**` — so splitting the REQUEST (here) from the RENDERING (`hud/common/ConfirmModal.tsx`)
 * lets a `live/**` caller open a `hud/**`-rendered `Modal` without either side importing the other.
 *
 * Deliberately free of any knowledge of *what* is being confirmed — no command types, no entity
 * ids, nothing destroy-specific. The caller composes `title`/`detail` and owns what happens on
 * `true`; that is what makes this reusable rather than a destroy dialog wearing a generic name.
 *
 * `requestConfirm` is the public entry point: it resolves a PROMISE (never stores a callback) so a
 * call site reads as `if (!(await requestConfirm({...}))) return`. The three settlement rules
 * (doc 09 §3), each pinned by `confirmStore.test.ts`:
 *  1. Every path resolves EXACTLY once — confirm -> `true`; deny/Escape/`x`/unmount -> `false`. A
 *     promise that never settles would silently wedge the caller (doc 08's destroy flow `await`s
 *     this before submitting).
 *  2. ONE request at a time. A second `requestConfirm` while one is open resolves the NEW call's
 *     promise `false` immediately, without touching the pending one — never stacks dialogs, never
 *     clobbers the first promise.
 *  3. Deny is the safe default — anything ambiguous resolves `false`.
 */
import { create } from 'zustand'

export interface ConfirmRequest {
  /** Short imperative title, e.g. "Destroy this unit?" */
  title: string
  /** Optional one-line detail, e.g. the unit's display name + its area. */
  detail?: string
  confirmLabel?: string
  denyLabel?: string
}

interface PendingConfirm {
  request: ConfirmRequest
  /** The `requestConfirm` caller's promise resolver. Never called more than once — `confirm`/
   *  `deny`/`clear` all clear `pending` in the same `set`, so a second click/keypress before React
   *  re-renders finds `pending` already `null` and no-ops (the double-submit guard). */
  resolve: (confirmed: boolean) => void
}

interface ConfirmStore {
  pending: PendingConfirm | null
  /** Internal — use the module-level `requestConfirm` instead. Exposed on the store only so
   *  `requestConfirm` can register the resolver via `set`. */
  open: (pending: PendingConfirm) => void
  /** Confirm the pending request (resolves `true`). No-op if nothing is pending, or if it was
   *  already settled — the double-submit guard `<ConfirmModal>`'s Confirm button relies on. */
  confirm: () => void
  /** Deny the pending request (resolves `false`). Same no-op guard as `confirm`. Also what Escape,
   *  the modal's `x`, and click-away-that-somehow-fires all route through — see `ConfirmModal`. */
  deny: () => void
  /** Resolve any pending request `false` and clear it, without requiring a request object — the
   *  unmount/HMR safety net (doc 09 §3, rule 1's "unmount" case; mirrors
   *  `placementStore.clearPending`'s naming and purpose). Never leaks a hung promise. */
  clear: () => void
}

export const useConfirmStore = create<ConfirmStore>((set, get) => ({
  pending: null,

  open: (pending) => set({ pending }),

  confirm: () => {
    const { pending } = get()
    if (!pending) return
    set({ pending: null })
    pending.resolve(true)
  },

  deny: () => {
    const { pending } = get()
    if (!pending) return
    set({ pending: null })
    pending.resolve(false)
  },

  clear: () => {
    const { pending } = get()
    if (!pending) return
    set({ pending: null })
    pending.resolve(false)
  },
}))

/**
 * Open the confirm modal and resolve `true` on Confirm, `false` on Deny/Escape/`x`/unmount.
 *
 * Rule 2 (one request at a time): if a request is already pending, this call resolves `false`
 * IMMEDIATELY without touching the store — the existing pending request (and its own caller's
 * promise) is left completely alone. Two overlapping destructive confirmations is a state nobody
 * wants to reason about; the new, uninvited one loses.
 */
export function requestConfirm(req: ConfirmRequest): Promise<boolean> {
  if (useConfirmStore.getState().pending) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    useConfirmStore.getState().open({ request: req, resolve })
  })
}
