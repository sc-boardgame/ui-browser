/**
 * startingForcesStore — the client-local, in-progress `PlaceStartingForces` composition
 * (Iteration 7, Stream C, doc 05 §3). Setup's `PLACE_STARTING_FORCES` step is the one Setup
 * gesture that cannot submit on release (doc 05 §1): the command carries the area assignment of
 * every starting unit plus the transport's route, all at once, so the natural local state is THE
 * COMMAND BEING BUILT — seeded from an offered candidate and edited immutably via `sc-console/
 * core`'s own `withAreaAssignment`, the same "start from a server candidate and edit it" shape
 * `withCards`/`submitStrategyChoice` and every console editor already use. The thing on screen and
 * the thing eventually submitted are the SAME object, so they cannot drift — `commandBridge.ts`'s
 * `matchStartingForces` re-finds this exact draft in `legal` before anything is sent (doc 05 §4);
 * this store never submits anything itself.
 *
 * **`placed` — the one genuinely new concept, and why it has to exist.** `unitAreaIndexes` is a
 * `number[]` of exactly roster length (the engine refuses a short one,
 * `Rejection.StartingUnitCountMismatch`) — it has NO "unassigned" value. `0` means "area 0", not
 * "not yet placed". So the draft alone cannot answer "how many units has the player actually
 * dragged out", which is exactly what the staging list's remaining-count and the Confirm row's "3
 * of 5 placed" need. `placed` is that answer, tracked separately and never trusted to be inferable
 * from the draft's contents.
 *
 * **This is the one place in the iteration where staging contents are not purely re-seed-derived**
 * (decision D5's note) — mirrors `buildStagingStore.ts`'s own header on this same point for staged
 * workers. Every other Setup staging row (`planetsInHand`, the base token, the z-axis route) is a
 * live projection of server state; a starting-forces assignment is genuinely client-local until
 * Confirm sends it, and `placed`/`draft` are that local truth.
 *
 * **Lifecycle.** `clear()` fires on any OBSERVED change of `SetupFrame.step` (`liveReact.ts`'s
 * `useStartingForcesLifecycle`, mounted from `SetupStaging.tsx` — always alive while live mode is)
 * and on a successful submit (`liveGestures.submitStartingForces`). `seed()` fires once, the first
 * time `PLACE_STARTING_FORCES` opens with no draft yet and a legal `PlaceStartingForces` candidate
 * exists to seed from (any one will do — every field is about to be overwritten by drags; seeding
 * only guarantees a correct `player` and a well-formed array length, doc 05 §3).
 *
 * **On a rejection, this store is deliberately left untouched** (doc 05 §6): the player's whole
 * local assignment is the only thing they would lose, and it stays valid as retry input. Only the
 * PROVISIONAL RENDER (this store's own `placed`/`draft`, read by `scene/map/StartingForcesLayer.tsx`)
 * survives — see that file's header for what "survives" means for a board token that was never
 * really confirmed. `liveGestures.submitStartingForces` calls `clear()` ONLY on `{kind:'ok'}`.
 *
 * **Provisional board tokens — open item O5, decided here.** Doc 05 §3 poses a binary: reuse
 * `placementStore.pending` if its shape fits, or fall back to "a parallel list … rendered by
 * SetupPlacementLayer". Neither fits cleanly, and a closer read shows a THIRD option is available
 * and strictly simpler than either:
 *  - `PendingUnit`'s shape (`id, unitDefId, uiPlanetId, areaIndex, world`) is close, but its
 *    documented LIFECYCLE is "removed the moment its own async `BuildUnit` submit resolves"
 *    (`placementStore.ts`'s "LIFECYCLE HONESTY" header) — a per-unit submit that never happens
 *    here (there is exactly ONE submit, for everything, at Confirm). Reusing `addPending`/
 *    `removePending` with a removal trigger the type was never documented to have is exactly the
 *    "contorting" doc 05 warns against; it also has no `rosterIndex` field, and nothing about a
 *    `transport` fits its shape at all (no route-based `PendingUnit` variant exists).
 *  - A hand-rolled PARALLEL LIST would just be a second copy of `rosterIndex → areaIndex`, which
 *    `draft.unitAreaIndexes` (read through `placed`) ALREADY records — every "provisional token"
 *    fact (which roster indexes are down, and where) is fully determined by this store's own two
 *    fields. A separate list would need to be kept in lockstep with `assign`/`unassign` by hand,
 *    for no new information.
 *  - **Decision: no token list at all.** `scene/map/StartingForcesLayer.tsx` reads `draft`+`placed`
 *    directly and resolves each placed roster index's world position from the ALREADY-REGISTERED
 *    area drop target's own `worldAnchor` (`useUiStore.dropTargets['<planet>#area<n>']`) — the
 *    same anchor `AreaMarkers` computed for its own ring, so no geometry is duplicated and no raw
 *    ground-hit point needs capturing. This is sound specifically BECAUSE a starting-unit drop
 *    always snaps to an area centroid (unlike a build-unit's free-drop-within-an-area), so there is
 *    no free-drop position to lose by not capturing one. The transport gets the identical
 *    treatment against the route snappoint's own `worldAnchor`. See that file's header for the
 *    render side of this decision.
 */
import { create } from 'zustand'
import { withAreaAssignment } from 'sc-console/core'
import type { PlaceStartingForces, RouteId } from 'sc-console/core'

export interface StartingForcesState {
  /** The command under construction, seeded from a legal `PlaceStartingForces` candidate the
   *  first time the step opens. `null` before that (no base yet ⇒ no candidates ⇒ nothing to
   *  seed from, doc 05 §2's "no base yet ⇒ no candidates ⇒ the staging shows nothing"). */
  draft: PlaceStartingForces | null
  /** Which roster indexes the player has actually dragged onto an area — see this file's header
   *  for why the draft's own array can't answer this. */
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
  /** `placed.delete(rosterIndex)` ONLY — the draft's own array is left exactly as it was (doc 05
   *  §3: "placed.delete only; draft untouched"). Re-`assign`ing the same index overwrites it via
   *  `withAreaAssignment` regardless, so the stale draft value is never observable. */
  unassign: (rosterIndex: number) => void
  /** Record the chosen transport route — both the ui id (for the staging/scene side) and the wire
   *  `RouteId` substituted into the draft's `transportRoute` field. Passing `uiRouteId: null`
   *  clears the ui-side selection without touching the draft's stale `transportRoute` value (it is
   *  never read again until a NEW route sets it, or `matchStartingForces` fails to find it in
   *  `legal` — safe either way, see that matcher's own doc comment). */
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
