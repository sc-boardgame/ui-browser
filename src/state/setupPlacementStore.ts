/**
 * setupPlacementStore — the Setup-phase staging→map placement gesture's state (Iteration 7,
 * Stream B, docs .../iteration7/03 §4/§5).
 *
 * Lives in `state/` for exactly the reason `placementStore.ts`'s header gives for the build
 * gesture's own store: BOTH `scene/**` (which renders the ghosts, the provisional planet and the
 * drop targets) and `hud/**` (whose `SetupStaging` tile starts the drag) must read it, and there
 * is no established `hud <-> scene` import edge. `state/**` is importable from everywhere, and —
 * like `uiStore`/`placementStore` — this module imports NEITHER `scene/**` (so it stays free of a
 * three dependency) NOR `sc-console/core` (so the wire `Command` never crosses into `state/**`).
 *
 * TWO kinds of value live here, and the split is the whole point — the same split
 * `placementStore.ts` documents at length:
 *  - DISCRETE state (`dragging`, `candidates`, `hoveredIndex`, `provisional`) goes through
 *    zustand: mount/unmount-frequency changes React and the scene subscribe to. `hoveredIndex` is
 *    discrete too — it changes only when the pointer crosses from one ghost's catchment into
 *    another's, a few times per drag, NOT once per `pointermove`; `setHoveredIndex` below is a
 *    no-op when the value is unchanged so a per-move call cannot turn into a per-move re-render.
 *  - The CONTINUOUS ground position is a module-level ref (`setSetupPlacementGround` /
 *    `getSetupPlacementGround`) OUTSIDE zustand, written on every `pointermove` and read in
 *    `useFrame`. The repo's hard rule is no `setState` (React or zustand) in `useFrame` or per
 *    `pointermove` (hookup guide §1.8).
 *
 * WHAT IS DELIBERATELY NOT HERE: the wire `Command[]` the ghosts index into. `PlacementGhost.
 * commandIndex` points into the candidate list captured at drag START by `live/liveGestures.ts`
 * (its `setupPlanetCandidates` module ref) — the submit is `candidates[ghost.commandIndex]`,
 * VERBATIM, never a command reassembled from a planet id and two sides (doc 03 §5). Keeping the
 * commands in `live/**` is what lets this module stay `sc-console/core`-free.
 *
 * LIFECYCLE HONESTY (decision D6, and `placementStore.ts`'s header of the same name): the
 * `provisional` planet exists ONLY while its own `PlacePlanet` submit is in flight, and is cleared
 * the moment that submit RESOLVES — not when the re-seeded view is observed to contain the planet.
 * This repo does no client-side event folding (hookup guide §2.4), so there may be a one-frame gap
 * where neither the provisional nor the real planet is on the board. That is the accepted,
 * architecture-consistent behaviour; do NOT close it with a `gameStore`/`viewSeq` subscription
 * that guesses which new planet corresponds to our command.
 *
 * EXTENSION POINT (Stream B2, doc 04 — the z-axis route): `SetupDragKind` already carries
 * `'setupZAxis'`, and the z-axis gesture's half-placed major end is expected to arrive as ONE more
 * discrete field alongside `provisional`. Nothing here is planet-specific except `PlacementGhost`
 * itself and `ProvisionalPlanet`; add a field, don't reshape the store.
 *
 * [Doc 04, milestone B.7 — landed] `zAxisMajorEnd` is that one field. Rendering the z-axis drag's
 * OWN highlight set needed one more, `zAxisEndpoints` — not a "reshape" of the fields above (it
 * doesn't touch `dragging`/`candidates`/`hoveredIndex`/`boardWideDrop`/`provisional`'s meaning for
 * the planet/base gestures at all), but genuinely new state `PlacementGhost` cannot carry: an
 * endpoint highlights an ALREADY-PLACED planet's stub (doc 04 §3), so it has no orientation or
 * grid cell of its own to derive the way a not-yet-placed planet's ghost does — see
 * `live/setupZAxis.ts`'s header for the full "why not `PlacementGhost`" account. `hoveredIndex` is
 * reused as-is: it is an index into whichever list the current drag populated (`candidates` for
 * `'setupPlanet'`, `zAxisEndpoints` for `'setupZAxis'`), never both at once (a store-wide invariant
 * `beginDrag`/`beginZAxisDrag` both keep by construction — each clears the other's list).
 */
import { create } from 'zustand'
import type { Direction } from '../engine/types'

/** Which Setup staging item is in flight. Mirrors the subset of `uiStore.DragKind` the staging
 *  area actually produces (`'setupUnit'`/`'setupTransport'` are Stream C's and do not use this
 *  store — they have their own draft state in `startingForcesStore`, doc 05 §3). */
export type SetupDragKind = 'setupPlanet' | 'setupBase' | 'setupZAxis'

/**
 * One offered `PlacePlanet` candidate, rendered as a place you can drop on (doc 03 §4).
 *
 * Every field is DERIVED, never chosen: `grid`/`quarterTurns` come from `galaxyLayout.
 * placeNeighbour` — the very function the next re-seed's `deriveGalaxyLayout` will use to position
 * this planet for real — and `commandIndex` names the server-offered command this ghost stands
 * for. The ghost is therefore not a guess about where the planet will land; it is the same
 * computation on the same inputs, and `setupPlacementGhosts.test.ts`'s round-trip property is what
 * keeps that true.
 */
export interface PlacementGhost {
  /** Stable within one drag: `${existingUiPlanetId}-${existingPrintedDir}-${newPrintedDir}`. Used
   *  for the React key and for the registered drop-target id ({@link setupGhostTargetId}). */
  key: string
  /**
   * The COARSE GRID cell (`{x: col, z: row}`), exactly as `PlanetState.pos` carries it — NOT world
   * units. Doc 03 §4's sketch calls this field `world` and specifies "from `placeNeighbour` +
   * `gridToWorld`"; the conversion cannot happen here or in `live/**`, because `gridToWorld`/
   * `GRID_SPACING` live in `scene/constants.ts` and neither `state/**` nor `live/**` may import
   * `scene/**` (`live/importBoundary.test.ts`; and `state/**` keeps itself three-free by the same
   * convention `uiStore`'s `DropTarget` mirror follows). So the ghost carries the same grid cell a
   * real planet carries, and `scene/map/SetupPlacementLayer.tsx` calls `gridToWorld` on it exactly
   * as `Planet.tsx` already does for a placed planet — one conversion, in the one layer that owns
   * world space.
   */
  grid: { x: number; z: number }
  /** Quarter-turns (0..3) the placed planet will be seated at. */
  quarterTurns: number
  /** three.js Y rotation in radians (`== rotationYForQuarterTurns(quarterTurns)`). */
  rotationY: number
  /** Index into the candidate array captured at drag start — submit THAT command, verbatim. */
  commandIndex: number
}

/** The chosen ghost, kept on the board as a solid provisional planet while its own submit is in
 *  flight. See this module's LIFECYCLE HONESTY note. */
export interface ProvisionalPlanet {
  uiPlanetId: string
  grid: { x: number; z: number }
  quarterTurns: number
  rotationY: number
}

/**
 * [Doc 04 §2/§3] One z-axis route endpoint: a stub on an ALREADY-PLACED planet, addressed the same
 * way the map itself addresses it (`galaxyLayout.zAxisSnapId(uiPlanetId, direction)`). Used both
 * for the half-placed `zAxisMajorEnd` and for the current drag's `zAxisEndpoints` highlight list —
 * see `live/setupZAxis.ts` for the pure derivation and `commandBridge.ts`'s
 * `matchPlaceZAxisRouteMajor`/`matchPlaceZAxisRouteMinor` for how a drop on one resolves back to a
 * real `PlaceZAxisRoute` candidate.
 */
export interface ZAxisEndpoint {
  uiPlanetId: string
  direction: Direction
}

/** What is currently being dragged out of the staging area. */
export interface SetupPlacementDrag {
  kind: SetupDragKind
  /** The ui planet id for `'setupPlanet'`; `'base'` for `'setupBase'` — i.e. the `id` the staging
   *  chip's `{kind, id}` drag payload carries, so `DropTarget.accepts` can compare it directly. */
  id: string
}

// ── drop-target id conventions (doc 03 §4) ───────────────────────────────────────────────────
// Minted here, in the module both sides of the gesture already import, so the scene that
// REGISTERS a target and the gesture layer that LOOKS ONE UP can never disagree about the string.
// Neither side ever parses an id back apart — `live/liveGestures.ts` recovers a ghost's index by
// matching the whole id against `setupGhostTargetId(ghost.key)`, the same "compare the id you
// minted, never split it" discipline `commandBridge.ts`'s `sourceUiPlanetOf` uses.

/** Prefix for a per-ghost drop target. */
export const SETUP_GHOST_TARGET_PREFIX = 'setup-ghost-'

/** The registered `DropTarget.id` for the ghost with this `key`. */
export function setupGhostTargetId(key: string): string {
  return `${SETUP_GHOST_TARGET_PREFIX}${key}`
}

/**
 * The single board-wide target for the EMPTY-MAP placement (doc 03 §4's "the empty-map case").
 * Zero candidates have an attachment ⇒ zero ghosts ⇒ nothing to highlight, so a drop ANYWHERE on
 * the board submits the one `attachment: null` candidate and the ENGINE centres the planet; the
 * client does not choose a position at all.
 */
export const SETUP_FIRST_PLANET_TARGET_ID = 'setup-first-planet'

export interface SetupPlacementStore {
  dragging: SetupPlacementDrag | null
  /** One entry per offered candidate that resolved to a position — see {@link PlacementGhost}.
   *  Empty for a `'setupBase'` drag (the base's destinations are `AreaMarkers`' pre-existing
   *  per-area targets, doc 03 §6) and on an empty map. */
  candidates: PlacementGhost[]
  /** Index into `candidates` of the ghost the pointer is currently over, or `null`. Resolved by
   *  THE SAME nearest-target search the drop will use, so the highlight can never promise a
   *  destination the drop then refuses. */
  hoveredIndex: number | null
  /** True when the current drag's legal set contains the empty-map `attachment: null` candidate,
   *  i.e. the board-wide {@link SETUP_FIRST_PLANET_TARGET_ID} target should be registered. */
  boardWideDrop: boolean
  provisional: ProvisionalPlanet | null
  /** [Doc 04 §2] The half-placed major end, set by the FIRST z-axis drop and consumed by the
   *  SECOND. Client-local — nothing is sent when this is set, and it is never treated as progress
   *  the server knows about (that is still exactly zero until the second drop submits). Persists
   *  ACROSS the two separate drags the gesture is made of (unlike `candidates`/`zAxisEndpoints`,
   *  which `endDrag` clears at the end of EACH drag) — cleared only by `setZAxisMajorEnd(null)`,
   *  called on a setup-step change (`liveGestures.noteSetupStep`, doc 04 §2's "cleared on any
   *  re-seed that changes the setup step") or on Escape / re-clicking the staging tile
   *  (`liveGestures.cancelSetupZAxisChoice`, doc 04 §2 step 5). */
  zAxisMajorEnd: ZAxisEndpoint | null
  /** [Doc 04 §3] The CURRENT z-axis drag's highlight set — see this file's header note on why this
   *  is a second field rather than a repurposed `candidates`. */
  zAxisEndpoints: ZAxisEndpoint[]

  beginDrag: (drag: SetupPlacementDrag, candidates: PlacementGhost[], boardWideDrop: boolean) => void
  /** [Doc 04 §3] Begin a `'setupZAxis'` drag with its highlight set already derived (major
   *  endpoints while `zAxisMajorEnd` is null, minor endpoints of the matching candidates once it
   *  isn't — `live/liveGestures.ts`'s `beginSetupZAxisDrag` decides which). Mirrors `beginDrag`
   *  exactly apart from which list it populates; does NOT touch `zAxisMajorEnd` itself. */
  beginZAxisDrag: (drag: SetupPlacementDrag, endpoints: ZAxisEndpoint[]) => void
  /** No-op when unchanged — see this module's header on why a per-`pointermove` caller is safe. */
  setHoveredIndex: (index: number | null) => void
  /** Ends the drag. Deliberately does NOT clear `provisional` (the submit outlives the gesture) OR
   *  `zAxisMajorEnd` (it outlives the FIRST of the two z-axis drags by design, doc 04 §2). */
  endDrag: () => void
  setProvisional: (p: ProvisionalPlanet | null) => void
  /** Record (`end`) or clear (`null`) the half-placed major end. */
  setZAxisMajorEnd: (end: ZAxisEndpoint | null) => void
}

export const useSetupPlacementStore = create<SetupPlacementStore>((set, get) => ({
  dragging: null,
  candidates: [],
  hoveredIndex: null,
  boardWideDrop: false,
  provisional: null,
  zAxisMajorEnd: null,
  zAxisEndpoints: [],

  beginDrag: (dragging, candidates, boardWideDrop) =>
    set({ dragging, candidates, boardWideDrop, hoveredIndex: null, zAxisEndpoints: [] }),

  beginZAxisDrag: (dragging, zAxisEndpoints) =>
    set({ dragging, zAxisEndpoints, hoveredIndex: null, candidates: [], boardWideDrop: false }),

  setHoveredIndex: (index) => {
    if (get().hoveredIndex === index) return
    set({ hoveredIndex: index })
  },

  endDrag: () =>
    set({ dragging: null, candidates: [], boardWideDrop: false, hoveredIndex: null, zAxisEndpoints: [] }),

  setProvisional: (provisional) => set({ provisional }),

  setZAxisMajorEnd: (end) => set({ zAxisMajorEnd: end }),
}))

// ── the continuous value: a module ref, NEVER store/React state ─────────────────────────────

let ground: { x: number; z: number } | null = null

/** Written on every `pointermove` during a Setup placement drag (and cleared on release). Read in
 *  `useFrame` by `scene/map/SetupPlacementLayer.tsx`. See the module header for why this is not
 *  zustand state. */
export function setSetupPlacementGround(p: { x: number; z: number } | null): void {
  ground = p
}

/** The live ground position of the in-flight Setup drag, or `null` when the pointer is off-map (or
 *  no drag is running). */
export function getSetupPlacementGround(): { x: number; z: number } | null {
  return ground
}
