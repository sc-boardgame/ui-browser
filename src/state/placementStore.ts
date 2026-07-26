/**
 * placementStore — the parking-space → map unit-placement gesture's state (Iteration 4, Stream D,
 * docs .../iteration4/04 §2).
 *
 * Lives in `state/` (not `hud/` or `live/`) deliberately: BOTH `scene/**` (to render the in-flight
 * model and the provisional pending unit) and `hud/**` (to drive the drag out of the parking
 * modal) must read it, and there is no established `hud ↔ scene` import edge. `state/**` is
 * importable from everywhere. Precedent: `uiStore`'s own three-independent `DropTarget` mirror,
 * which exists for exactly this reason.
 *
 * TWO kinds of value live here, and the split is the whole point:
 *  - DISCRETE state (`drag`, `pending`) goes through zustand — mount/unmount-frequency changes
 *    that React and the scene subscribe to.
 *  - The CONTINUOUS ground position is a module-level ref (`setPlacementGround`/
 *    `getPlacementGround`) OUTSIDE zustand, written on every `pointermove` and read in `useFrame`.
 *    The repo's hard rule is no `setState` (React or zustand) in `useFrame` or per-pointermove
 *    (hookup guide §1.8); this mirrors `useDragToken`'s `groundRef` and `useDomDrag`'s imperative
 *    `style.transform` writes.
 *
 * LIFECYCLE HONESTY (doc 04 §6): a `PendingUnit` is removed the moment its `BuildUnit` submit
 * RESOLVES, not when the re-seeded view is observed to contain the new unit. This repo does no
 * client-side event folding (hookup guide §2.4) — the ~1-RTT re-seed lands right after and renders
 * the real unit from `gameStore`, so there may be a one-frame gap where neither is on the board.
 * That is the honest, architecture-consistent behaviour. Do NOT close it with a `gameStore.seed` /
 * `viewSeq` subscription that guesses which new `UnitGroup` corresponds to our command — that
 * would be a second update path of exactly the kind §2.4 forbids.
 */
import { create } from 'zustand'

/** The parking-cart item currently in flight over the map. `unit` kind only — `worker` and
 *  `transport` cart items are different commands with no planet-area target (doc 04 §8). */
export interface PlacementDrag {
  /** The `buildStore` cart item in flight (`PlacedItem.id`). */
  placedItemId: string
  unitDefId: string
  label: string
  /** Where it sat in the parking space (normalized 0..1), so a miss/rejection can put it back
   *  exactly there. Note the actual restore goes through `buildStore.restoreItem(item)` with the
   *  captured `PlacedItem` — this field is the in-flight snap-back affordance's copy. */
  origin: { x: number; y: number }
}

/** One provisionally-placed unit: dropped on a legal area, its `BuildUnit` submitted, outcome not
 *  yet known. Rendered visibly provisional by `scene/map/tokens/PendingUnitTokens.tsx`. */
export interface PendingUnit {
  /** `pending-<n>` — a module counter, deterministic within a session, no RNG (the same discipline
   *  as `buildComposition.nextPlacedItemId`). */
  id: string
  unitDefId: string
  uiPlanetId: string
  areaIndex: number
  /** The raw WORLD `{x, z}` ground hit the player released at. Converted to the planet's local
   *  frame at RENDER time by `PendingUnitTokens`, which is mounted inside `Planet.tsx` and
   *  therefore already holds that planet's `world` offset and `rotationY` — this keeps `live/**`
   *  and `hud/**` out of scene-space math entirely (doc 04 §5.3, "decided"). */
  world: { x: number; z: number }
}

export interface PlacementStore {
  drag: PlacementDrag | null
  pending: PendingUnit[]
  startDrag: (d: PlacementDrag) => void
  endDrag: () => void
  /** Returns the generated id, so the caller can remove exactly this entry after its await. */
  addPending: (p: Omit<PendingUnit, 'id'>) => string
  removePending: (id: string) => void
  /** Drop every pending entry — the build overlay's unmount safety net (doc 04 §6). */
  clearPending: () => void
}

let pendingCounter = 0

/** Next unique pending-unit id. Module counter, no RNG — see `PendingUnit.id`. Exported for the
 *  store only; nothing else should mint one. */
function nextPendingId(): string {
  pendingCounter += 1
  return `pending-${pendingCounter}`
}

export const usePlacementStore = create<PlacementStore>((set) => ({
  drag: null,
  pending: [],

  startDrag: (d) => set({ drag: d }),
  endDrag: () => set({ drag: null }),

  addPending: (p) => {
    const id = nextPendingId()
    set((s) => ({ pending: [...s.pending, { id, ...p }] }))
    return id
  },
  removePending: (id) => set((s) => ({ pending: s.pending.filter((e) => e.id !== id) })),
  clearPending: () => set({ pending: [] }),
}))

// ── the continuous value: a module ref, NEVER store/React state ─────────────────────────────

let ground: { x: number; z: number } | null = null

/** Written on every `pointermove` during a placement drag (and cleared on release). Read in
 *  `useFrame` by `scene/map/BuildPlacementLayer.tsx`. See the module header for why this is not
 *  zustand state. */
export function setPlacementGround(p: { x: number; z: number } | null): void {
  ground = p
}

/** The live ground position of the in-flight placement, or `null` when the pointer is off-map (or
 *  no drag is running). */
export function getPlacementGround(): { x: number; z: number } | null {
  return ground
}
