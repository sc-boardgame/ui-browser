/**
 * setupPlacementStore — the Setup-phase staging→map placement gesture's state.
 *
 * Lives in `state/` for exactly the reason `placementStore.ts`'s header gives for the build
 * gesture's own store: BOTH `scene/**` (which renders the ghosts, the provisional planet and the
 * drop targets) and `hud/**` (whose `SetupStaging` tile starts the drag) must read it, and there
 * is no established `hud <-> scene` import edge.
 * - DISCRETE state (`dragging`, `candidates`, `hoveredIndex`, `provisional`) goes through
 *   zustand: mount/unmount-frequency changes React and the scene subscribe to.
 * - The CONTINUOUS ground position is a module-level ref (`setSetupPlacementGround` /
 *   `getSetupPlacementGround`) OUTSIDE zustand, written on every `pointermove` and read in
 *   `useFrame`.
 *
 * WHAT IS DELIBERATELY NOT HERE: the wire `Command[]` the ghosts index into.
 */
import { create } from 'zustand'
import type { Direction } from '../engine/types'

/**
 * Which Setup staging item is in flight. Mirrors the subset of `uiStore.DragKind` the staging
 * area actually produces.
 */
export type SetupDragKind = 'setupPlanet' | 'setupBase' | 'setupZAxis'

/**
 * One offered `PlacePlanet` candidate, rendered as a place you can drop on.
 *
 * Every field is DERIVED, never chosen: `grid`/`quarterTurns` come from `galaxyLayout.
 * placeNeighbour` — the very function the next re-seed's `deriveGalaxyLayout` will use to
 * position this planet for real — and `commandIndex` names the server-offered command this ghost
 * stands for.
 */
export interface PlacementGhost {
  /** Stable within one drag: `${existingUiPlanetId}-${existingPrintedDir}-${newPrintedDir}`. Used
   *  for the React key and for the registered drop-target id ({@link setupGhostTargetId}). */
  key: string
  /**
   * The COARSE GRID cell (`{x: col, z: row}`), exactly as `PlanetState.pos` carries it — NOT
   * world units.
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
 * [Doc 04 §2/§3] One z-axis route endpoint: a stub on an ALREADY-PLACED planet, addressed the
 * same way the map itself addresses it (`galaxyLayout.zAxisSnapId(uiPlanetId, direction)`).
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

// ── drop-target id conventions ──
// Minted here, in the module both sides of the gesture already import, so the scene that
// REGISTERS a target and the gesture layer that LOOKS ONE UP can never disagree about the
// string.

/** Prefix for a per-ghost drop target. */
export const SETUP_GHOST_TARGET_PREFIX = 'setup-ghost-'

/** The registered `DropTarget.id` for the ghost with this `key`. */
export function setupGhostTargetId(key: string): string {
  return `${SETUP_GHOST_TARGET_PREFIX}${key}`
}

/**
 * The single board-wide target for the EMPTY-MAP placement. Zero candidates have an attachment ⇒
 * zero ghosts ⇒ nothing to highlight, so a drop ANYWHERE on the board submits the one
 * `attachment: null` candidate and the ENGINE centres the planet; the client does not choose a
 * position at all.
 */
export const SETUP_FIRST_PLANET_TARGET_ID = 'setup-first-planet'

export interface SetupPlacementStore {
  dragging: SetupPlacementDrag | null
  /**
   * One entry per offered candidate that resolved to a position — see {@link PlacementGhost}.
   * Empty for a `'setupBase'` drag and on an empty map.
   */
  candidates: PlacementGhost[]
  /** Index into `candidates` of the ghost the pointer is currently over, or `null`. Resolved by
   *  THE SAME nearest-target search the drop will use, so the highlight can never promise a
   *  destination the drop then refuses. */
  hoveredIndex: number | null
  /** True when the current drag's legal set contains the empty-map `attachment: null` candidate,
   *  i.e. the board-wide {@link SETUP_FIRST_PLANET_TARGET_ID} target should be registered. */
  boardWideDrop: boolean
  provisional: ProvisionalPlanet | null
  /**
   * [Doc 04 §2] The half-placed major end, set by the FIRST z-axis drop and consumed by the
   * SECOND. Client-local — nothing is sent when this is set, and it is never treated as progress
   * the server knows about (that is still exactly zero until the second drop submits).
   */
  zAxisMajorEnd: ZAxisEndpoint | null
  /**
   * [Doc 04 §3] The CURRENT z-axis drag's highlight set — see this file's header note on why
   * this is a second field rather than a repurposed `candidates`.
   */
  zAxisEndpoints: ZAxisEndpoint[]

  beginDrag: (
    drag: SetupPlacementDrag,
    candidates: PlacementGhost[],
    boardWideDrop: boolean,
  ) => void
  /** [Doc 04 §3] Begin a `'setupZAxis'` drag with its highlight set already derived (major
   *  endpoints while `zAxisMajorEnd` is null, minor endpoints of the matching candidates once it
   *  isn't — `live/liveGestures.ts`'s `beginSetupZAxisDrag` decides which). Mirrors `beginDrag`
   *  exactly apart from which list it populates; does NOT touch `zAxisMajorEnd` itself. */
  beginZAxisDrag: (drag: SetupPlacementDrag, endpoints: ZAxisEndpoint[]) => void
  /** No-op when unchanged — see this module's header on why a per-`pointermove` caller is safe. */
  setHoveredIndex: (index: number | null) => void
  /**
   * Ends the drag. Deliberately does NOT clear `provisional` (the submit outlives the gesture)
   * OR `zAxisMajorEnd`.
   */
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
    set({
      dragging: null,
      candidates: [],
      boardWideDrop: false,
      hoveredIndex: null,
      zAxisEndpoints: [],
    }),

  setProvisional: (provisional) => set({ provisional }),

  setZAxisMajorEnd: (end) => set({ zAxisMajorEnd: end }),
}))

// ── the continuous value: a module ref, NEVER store/React state ─────────────────────────────

let ground: { x: number; z: number } | null = null

/**
 * Written on every `pointermove` during a Setup placement drag (and cleared on release). Read in
 * `useFrame` by `scene/map/SetupPlacementLayer.tsx`.
 */
export function setSetupPlacementGround(p: { x: number; z: number } | null): void {
  ground = p
}

/** The live ground position of the in-flight Setup drag, or `null` when the pointer is off-map (or
 *  no drag is running). */
export function getSetupPlacementGround(): { x: number; z: number } | null {
  return ground
}
