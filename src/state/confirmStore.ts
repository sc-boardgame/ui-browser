/**
 * confirmStore — the request mailbox behind `requestConfirm` / `<ConfirmModal>`.
 *
 * Lives in `state/` (not `hud/` or `live/`) deliberately — this is the `state/placementStore.ts`
 * precedent VERBATIM: the first caller is driven from `src/live/**`, which may not import
 * `hud/**` (`live/importBoundary.test.ts` rule 2) — the exact constraint that forced
 * `CommandChooser` to re-implement its own popover instead of reusing `Modal`.
 * 1. Every path resolves EXACTLY once — confirm -> `true`; deny/Escape/`x`/unmount -> `false`.
 * 2. ONE request at a time.
 * 3. Deny is the safe default — anything ambiguous resolves `false`.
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
  /**
   * Resolve any pending request `false` and clear it, without requiring a request object — the
   * unmount/HMR safety net. Never leaks a hung promise.
   */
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

/** Open the confirm modal and resolve `true` on Confirm, `false` on Deny/Escape/`x`/unmount. */
export function requestConfirm(req: ConfirmRequest): Promise<boolean> {
  if (useConfirmStore.getState().pending) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    useConfirmStore.getState().open({ request: req, resolve })
  })
}
