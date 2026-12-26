/**
 * startingForcesStore — the client-local, in-progress `PlaceStartingForces` composition.
 *
 * So the draft alone cannot answer "how many units has the player actually dragged out", which
 * is exactly what the staging list's remaining-count and the Confirm row's "3 of 5 placed" need.
 * `placed` is that answer, tracked separately and never trusted to be inferable from the draft's
 * contents.
 */
import { create } from 'zustand'
import { withAreaAssignment } from 'sc-console/core'
import type { PlaceStartingForces, RouteId } from 'sc-console/core'

export interface StartingForcesState {
  /**
   * The command under construction, seeded from a legal `PlaceStartingForces` candidate the
   * first time the step opens. `null` before that.
   */
  draft: PlaceStartingForces | null
  /**
   * Which roster indexes the player has actually dragged onto an area — see this file's header
   * for why the draft's own array can't answer this.
   */
  placed: ReadonlySet<number>
  /** ui route id of the chosen transport route, or `null` — kept alongside the draft because the
   *  draft stores the wire `RouteId` and the staging/scene side speaks ui ids (mirrors every other
   *  ui/wire id pair in this repo, e.g. `ProjectionIndex.uiRouteByRouteId`). */
  transportUiRoute: string | null

  /** Seed the draft from an offered `PlaceStartingForces` candidate — a no-op once a draft already
   *  exists (never re-seeds mid-composition; `useStartingForcesLifecycle` only calls this when
   *  `draft` is `null`, but the store itself stays defensive). Resets `placed`/`transportUiRoute`
   *  to empty, since a fresh seed IS a fresh start. */
  seed: (candidate: PlaceStartingForces) => void
  /** `withAreaAssignment` + `placed.add(rosterIndex)`. A no-op when there is no draft yet (belt-
   *  and-braces — the caller only ever reaches this via a drop that already required a draft to
   *  compute its own accept check). */
  assign: (rosterIndex: number, areaIndex: number) => void
  /**
   * `placed.delete(rosterIndex)` ONLY — the draft's own array is left exactly as it was.
   * Re-`assign`ing the same index overwrites it via `withAreaAssignment` regardless, so the
   * stale draft value is never observable.
   */
  unassign: (rosterIndex: number) => void
  /**
   * Record the chosen transport route — both the ui id (for the staging/scene side) and the wire
   * `RouteId` substituted into the draft's `transportRoute` field. Passing `uiRouteId: null`
   * clears the ui-side selection without touching the draft's stale `transportRoute` value.
   */
  setTransportRoute: (uiRouteId: string | null, routeId: RouteId | null) => void
  /** Full reset — see this file's header "Lifecycle" section for the two calling contexts. */
  clear: () => void
}

const EMPTY_PLACED: ReadonlySet<number> = new Set()

export const useStartingForcesStore = create<StartingForcesState>((set, get) => ({
  draft: null,
  placed: EMPTY_PLACED,
  transportUiRoute: null,

  seed: (candidate) => {
    if (get().draft) return
    set({ draft: candidate, placed: new Set(), transportUiRoute: null })
  },

  assign: (rosterIndex, areaIndex) => {
    const draft = get().draft
    if (!draft) return
    const next = new Set(get().placed)
    next.add(rosterIndex)
    set({ draft: withAreaAssignment(draft, rosterIndex, areaIndex), placed: next })
  },

  unassign: (rosterIndex) => {
    const next = new Set(get().placed)
    next.delete(rosterIndex)
    set({ placed: next })
  },

  setTransportRoute: (uiRouteId, routeId) => {
    const draft = get().draft
    set({
      transportUiRoute: uiRouteId,
      draft: draft && routeId !== null ? { ...draft, transportRoute: routeId } : draft,
    })
  },

  clear: () => set({ draft: null, placed: EMPTY_PLACED, transportUiRoute: null }),
}))
