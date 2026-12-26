/**
 * liveToasts — the pure formatting + queue logic behind the map's transient toast layer
 * (`LiveToasts.tsx`, hookup Phase 3, Stream D §4.2). Map-initiated `submitDirect` outcomes need a
 * surface that doesn't require the console panel to be open:
 *  - a rejection → `core`'s `formatRejection` 3-line block (headline / bespoke explanation / rule),
 *  - a transport error → the one-line message the bridge already mapped,
 *  - nothing on success (the board moving IS the feedback — matching the console's own
 *    "events narrate, never re-print" discipline).
 *
 * The component is thin: it renders `toasts` and owns the auto-dismiss timers; ALL formatting and
 * queue mutation lives here so it is unit-tested without a DOM. Appending each toast to
 * `consoleStore.notices` is done by the caller (`liveGestures.ts`), keeping this queue pure.
 */
import { create } from 'zustand'
import { formatRejection } from 'sc-console/core'
import type { FmtCtx } from 'sc-console/core'
import type { SubmitOutcome } from '../commandBridge'

/** Max concurrently-queued toasts — a submit burst can't grow this unbounded. */
export const LIVE_TOAST_CAP = 4

export interface LiveToast {
  id: number
  lines: string[]
}

/**
 * The lines a submit outcome should flash, or `null` for nothing (success — the re-seed IS the
 * feedback). Rejections use `formatRejection`; errors are the pre-mapped one-line message.
 */
export function toastLinesForOutcome(outcome: SubmitOutcome, fmtCtx: FmtCtx): string[] | null {
  switch (outcome.kind) {
    case 'ok':
    case 'repeat':
      return null
    case 'rejected':
      return formatRejection(outcome.rejection, fmtCtx)
    case 'error':
      return [`✗ ${outcome.message}`]
  }
}

export interface LiveToastStore {
  toasts: LiveToast[]
  /** Enqueue a toast (capped); returns its id so the component can schedule dismissal. */
  push: (lines: string[]) => number
  /** Remove a toast by id (auto-dismiss timer or manual). */
  dismiss: (id: number) => void
}

let nextId = 1

export const useLiveToastStore = create<LiveToastStore>((set) => ({
  toasts: [],
  push: (lines) => {
    const id = nextId++
    set((s) => {
      const toasts = [...s.toasts, { id, lines }]
      if (toasts.length > LIVE_TOAST_CAP) toasts.splice(0, toasts.length - LIVE_TOAST_CAP)
      return { toasts }
    })
    return id
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))
