/**
 * eventCardComposeStore — the in-progress board composition behind a multi-step event-card
 * resolution (iteration 12, M1; doc `.../iteration12/02-architecture.md` §3), on
 * `retreatPickerStore.ts`'s exact shape: a tiny live-local zustand slice inside the `live/**`
 * boundary, with its lifetime owned by a component rather than by itself.
 *
 * ── Single-click targets deliberately never touch this store ─────────────────────────────────
 * A card whose plan names ONE target needs no new state at all: the selected card is already in
 * `eventCardPlayStore.selectedCardId`, the offers are already in `liveStore.legal`, and the click
 * handler reads both synchronously and submits the offered command by reference. A "targeting
 * mode" flag for those would be a second source of truth for a fact `legal` already states, and the
 * first re-seed that withdrew the offer would leave it stale (hazard H7).
 *
 * **Composition genuinely needs state**, because a partial selection exists nowhere else: two of
 * four areas clicked, one of two transports moved. That, and only that, is what lives here.
 *
 * ── ⚠ H10: `model` is why this store holds more than `picked` ────────────────────────────────
 * `toResolution(model, selection)` (`resolutionEditor.ts:241`) **throws at runtime** when the
 * model's `kind` and the selection's `kind` disagree:
 *
 *     if (model.kind !== selection.kind) throw new Error(`toResolution: selection '…' does not match model '…'`)
 *
 * Both arguments are wide unions, so there is **no type error to warn you** — the failure lands
 * inside a submit handler, in front of the player. It is trivially easy to hit on a split-effect
 * card, because `resolutionModelsFor` returns **two** models for one (Emergency Rerouting,
 * Invasion Preparation) and re-deriving "the model" at submit time can pick the other one.
 *
 * **So the model that produced the bounds is carried all the way through to the submit, in this
 * field, and is NEVER re-derived.** `setBranch` takes the model and the kind together for exactly
 * that reason: there is no way to record a branch without recording the model it came from. The
 * hazard itself is pinned executably in `eventCardComposeStore.test.ts`, across all 12 model kinds.
 *
 * ── Lifetime is the component's job, not this store's ────────────────────────────────────────
 * The same split `eventCardPlayStore`/`EventCardTray` already documents: `EventCardTray.tsx` owns
 * the effect that clears `picked`/`branch`/`model` on a selection change or a phase close, because
 * it already owns the equivalent effects for `trayHidden` and for a stale `selectedCardId`. This
 * store holds the FLAGS; the RESET is policy and lives with the other lifecycle effects.
 *
 * ── CORRECTION to `02-architecture.md` §6's import table ─────────────────────────────────────
 * That table's third row says this module may import `engine/types` and must **not** import
 * `sc-console/core`. **That is not implementable and the code wins**: this store's whole purpose
 * (H10, above) is to hold a `ResolutionModel`, and `picked` holds `EventCardTarget`s whose fields
 * are wire ids (`PlanetId`, `RouteId`, `UnitId`, `TransportId`, `EventCardId`) — all
 * `sc-console/core` types. Nor is there a boundary reason to forbid it: `src/live/hud/**` is inside
 * `live/**`, where importing `sc-console/core` is legal and where `EventCardOptionsRow.tsx` (the
 * row directly above) already does. The rule that actually matters — `src/hud/**` may never import
 * `sc-console/core` — is untouched, because this file is not in `src/hud/**`. The real constraint
 * on this module, and the one `importBoundary.test.ts` now enforces, is that it imports **no
 * React**: it is a store, not a hook. The plan doc is corrected in the same commit.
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
   * model it is composing against). **Never re-derive this at submit time** — see this file's
   * header, hazard H10.
   */
  model: ResolutionModel | null
  /** The targets accumulated so far, in click order. A repeat click removes (toggle), the same
   *  gesture `eventCardPlayStore.select` already uses for the tray. */
  picked: readonly EventCardTarget[]
  /** Records a branch AND the model it represents — one call, because recording one without the
   *  other is precisely the H10 failure. Entering a branch clears any partial pick from the last. */
  setBranch: (kind: EventCardBoardTargetKind, model: ResolutionModel) => void
  /** Records the single model a non-branching composition is composing against (H10 again: the
   *  bounds and the submit must read the SAME model object). */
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
