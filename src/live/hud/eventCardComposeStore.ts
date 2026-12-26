/**
 * eventCardComposeStore — the in-progress board composition behind a multi-step event-card
 * resolution, on `retreatPickerStore.ts`'s exact shape: a tiny live-local zustand slice inside
 * the `live/` boundary, with its lifetime owned by a component rather than by itself.
 */
import { create } from 'zustand'
import type { ResolutionModel } from 'sc-console/core'
import { eventCardTargetKey } from '../eventCardTargets'
import type { EventCardBoardTargetKind, EventCardTarget } from '../eventCardTargets'

export interface EventCardComposeStore {
  /** Which branch the player chose in the button area (R-D). `null` when the selected card offers
   *  a single branch — the overwhelmingly common case, which never enters a branch step at all. */
  branch: EventCardBoardTargetKind | null
  /**
   * ⚠ The `ResolutionModel` the bounds were read off, carried through to the eventual
   * `toResolution` call. `null` until a branch is chosen (or until a composer records the single
   * model it is composing against).
   */
  model: ResolutionModel | null
  /** The targets accumulated so far, in click order. A repeat click removes (toggle), the same
   *  gesture `eventCardPlayStore.select` already uses for the tray. */
  picked: readonly EventCardTarget[]
  /**
   * Records a branch AND the model it represents — one call, because recording one without the
   * other is precisely the H10 failure. Entering a branch clears any partial pick from the last.
   */
  setBranch: (kind: EventCardBoardTargetKind, model: ResolutionModel) => void
  /** Records the single model a non-branching composition is composing against. */
  setModel: (model: ResolutionModel | null) => void
  /** Adds `target` if absent, removes it if already picked — identity by
   *  {@link eventCardTargetKey}, so two structurally equal wire ids are one target. */
  toggle: (target: EventCardTarget) => void
  /** Back to empty. Called by `EventCardTray.tsx`'s clear-down effects, never by this store. */
  clear: () => void
}

const EMPTY_PICKED: readonly EventCardTarget[] = []

export const useEventCardComposeStore = create<EventCardComposeStore>((set) => ({
  branch: null,
  model: null,
  picked: EMPTY_PICKED,
  setBranch: (kind, model) => set({ branch: kind, model, picked: EMPTY_PICKED }),
  setModel: (model) => set({ model }),
  toggle: (target) =>
    set((s) => {
      const key = eventCardTargetKey(target)
      const without = s.picked.filter((t) => eventCardTargetKey(t) !== key)
      return { picked: without.length === s.picked.length ? [...s.picked, target] : without }
    }),
  clear: () => set({ branch: null, model: null, picked: EMPTY_PICKED }),
}))
