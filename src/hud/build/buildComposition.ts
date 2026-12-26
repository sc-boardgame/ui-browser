/**
 * Pure composition logic for the client-only build-command PROTOTYPE (the "phase 1" workers/
 * transports/units cart). NOTHING here talks to the server, the game store, or the rulebook — it
 * only manipulates the in-modal list of things the player has dragged into the staging, and
 * projects that list onto the `BuildItem[]` shape `buildCost.ts` already sums.
 *
 * House style follows `buildCost.ts`/`buildAssets.ts`: total, pure functions that never throw
 * and never mutate their inputs (every mutator returns a NEW array).
 */
import type { Race } from '../../engine/types'
import type { BuildItem } from './buildCost'
import type { ModuleType } from './moduleMarkerIcons'

/**
 * The seven kinds of thing the overlay can place. `worker`/`transport` are the two flat
 * (non-track) purchases; `unit` names a specific buildable unit by its `BuildableUnitDef.
 * unitDefId` — the wire-contract id (e.g. `'terran_siege_tank'` in live mode), not a
 * model-registry id; see that field's doc in `engine/types.ts` for why.
 */
export type PlacedItemKind =
  'worker' | 'transport' | 'unit' | 'building' | 'module' | 'base' | 'technology'

/**
 * One thing dropped into the free-placement staging. `x`/`y` are NORMALIZED (0..1) within the
 * parking drop area — resolution-independent, so the same composition renders identically at any
 * modal size (the parking Canvas maps them to world coordinates at render time).
 */
export interface PlacedItem {
  id: string
  kind: PlacedItemKind
  unitDefId?: string
  buildingDefId?: string
  moduleDefId?: { race: Race; type: ModuleType }
  /**
   * `kind: 'technology'` only — the `techName` the offering `legal` `PurchaseTechnology` named,
   * carried VERBATIM so the submit never re-derives it.
   */
  technologyId?: string
  /**
   * `kind: 'technology'` only — the EXACT `CardId` of the staged copy, when the drag source knew
   * one (the Inventory's Technology page does; the offer-driven `TechnologyPage` does not — it
   * only ever has a bare `techName` from `legal`).
   */
  technologyCardId?: number
  x: number
  y: number
}

/** A minimal screen-rect shape (a subset of `DOMRect`) — all `dropPositionInRect` needs, kept
 *  structural so tests can pass a plain object without constructing a real `DOMRect`. */
export interface DropRect {
  left: number
  top: number
  width: number
  height: number
}

// --- id generation (module counter, deterministic within a session; no Math.random) ---

let idCounter = 0

/** Next unique placed-item id. A simple monotonic module counter (like the ids scene tokens get)
 *  — deterministic, collision-free within a session, and needs no RNG. The pure mutators below
 *  take an already-generated id so THEY stay deterministic/testable; only the store calls this. */
export function nextPlacedItemId(): string {
  idCounter += 1
  return `placed-${idCounter}`
}

// --- immutable cart mutators (never mutate input; always return a new array) ---

/** Append `item` to `items` (returns a new array). The caller supplies a fully-formed
 *  `PlacedItem` (id from `nextPlacedItemId`), so this stays a pure, id-agnostic append. */
export function addPlacedItem(items: PlacedItem[], item: PlacedItem): PlacedItem[] {
  return [...items, item]
}

/**
 * Append `item`, EXCEPT that a `kind: 'technology'` item replaces any technology already parked.
 * Every other kind is an ordinary append, unchanged.
 *
 * Pure and non-mutating like every other mutator here; the replaced item is dropped wholesale
 * (there is nothing to roll back — it was never submitted).
 */
export function addPlacedItemRespectingSingleSlot(
  items: PlacedItem[],
  item: PlacedItem,
): PlacedItem[] {
  if (item.kind !== 'technology') return addPlacedItem(items, item)
  return [...items.filter((it) => it.kind !== 'technology'), item]
}

/** Remove the item with `id` (returns a new array; a no-match id yields an equal-content copy). */
export function removePlacedItem(items: PlacedItem[], id: string): PlacedItem[] {
  return items.filter((it) => it.id !== id)
}

/**
 * Re-insert a previously-removed item VERBATIM — its original id and its original normalized
 * `(x, y)` — which is why it takes no separate position argument (`PlacedItem` already carries
 * both).
 *
 * Re-inserting an id that is still present is a no-op copy (never a duplicate) — the cart is a
 * list, and a double-restore must not double the piece.
 */
export function restorePlacedItem(items: PlacedItem[], item: PlacedItem): PlacedItem[] {
  if (items.some((it) => it.id === item.id)) return [...items]
  return [...items, item]
}

/**
 * Reposition the item with `id` to the new normalized `(x, y)` (returns a new array; other items
 * are shared by reference, the moved one is replaced by a new record — no in-place mutation). A
 * no-match id yields an equal-content copy.
 */
export function movePlacedItem(
  items: PlacedItem[],
  id: string,
  x: number,
  y: number,
): PlacedItem[] {
  return items.map((it) => (it.id === id ? { ...it, x, y } : it))
}

// --- projections ---

/** Project the placed cart onto the `BuildItem[]` `buildCost.totalCost` consumes. A `unit` with a
 *  missing `unitDefId` (shouldn't happen — `kind: 'unit'` always carries one) degrades to the
 *  empty-string id, which `unitCostFromTracks` resolves to a zero cost rather than throwing. */
export function placedItemsToBuildItems(items: PlacedItem[]): BuildItem[] {
  return items.map((it): BuildItem => {
    switch (it.kind) {
      case 'worker':
        return { kind: 'worker' }
      case 'transport':
        return { kind: 'transport' }
      case 'unit':
        return { kind: 'unit', unitDefId: it.unitDefId ?? '' }
      case 'building':
        // `buildingDefId` should always be set for `kind: 'building'` (mirrors `unitDefId`'s own
        // "shouldn't happen" doc above) — the empty-string degrade resolves to a zero cost
        // (`buildingCost`) rather than throwing.
        return { kind: 'building', buildingDefId: it.buildingDefId ?? '' }
      case 'module':
        // Same defensive shape for `moduleDefId` — an empty `type` never matches a real
        // `ModuleCatalogEntry` key, so `moduleCost` degrades to zero rather than guessing a race.
        return { kind: 'module', moduleDefId: it.moduleDefId ?? { race: 'terran', type: '' } }
      case 'base':
        return { kind: 'base' }
      case 'technology':
        // Same defensive shape as the three above — an empty `techName` matches no offered
        // technology, and an absent `technologyCardId` matches no catalog card, so
        // `technologyCost` resolves it to a zero cost rather than throwing.
        return {
          kind: 'technology',
          technologyId: it.technologyId ?? '',
          technologyCardId: it.technologyCardId,
        }
    }
  })
}

// ── §6 drop semantics: the shared submit/snap-back predicate ──

/**
 * One currently-mounted `.hud-modal` panel, as `isSubmitReleaseNow` (`placementDrag.ts`) reads it
 * off the DOM: its screen rect plus whether it is FADED BACK for the placement drag in flight
 * (i.e. carries `PLACEMENT_DRAG_MODAL_CLASS`).
 */
export interface PlacementModalRect extends DropRect {
  /** True while this panel carries `hud-modal--placement-drag` — `opacity: 0.18` AND
   *  `pointer-events: none` for the duration of exactly this gesture (`Modal.css`). */
  fadedForPlacementDrag: boolean
}

/**
 * The modal rects that may legitimately SWALLOW a placement release — every mounted panel EXCEPT
 * the ones faded back for the drag in flight.
 */
export function blockingModalRects(modals: readonly PlacementModalRect[]): DropRect[] {
  return modals.filter((m) => !m.fadedForPlacementDrag)
}

/**
 * True when `(clientX, clientY)` should SUBMIT a parked item's placement (fire the build): the
 * point is outside `stagingRect` AND not inside any of `otherModalRects` (which the caller has
 * already narrowed to the genuinely blocking ones — see {@link blockingModalRects}).
 */
export function isSubmitRelease(
  stagingRect: DropRect | null,
  otherModalRects: readonly DropRect[],
  clientX: number,
  clientY: number,
): boolean {
  if (!stagingRect || dropPositionInRect(stagingRect, clientX, clientY)) return false
  return !otherModalRects.some((rect) => dropPositionInRect(rect, clientX, clientY))
}

/**
 * Hit-test a pointer-up against the parking drop area: given the drop element's screen rect and
 * the release client coordinates, returns the NORMALIZED (0..1) position inside the rect, or
 * `null` when the pointer is outside it (a miss → the drag snaps back, nothing is placed). A
 * zero-or-negative-sized rect always misses (guards a not-yet-laid-out element).
 */
export function dropPositionInRect(
  rect: DropRect,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0) return null
  const x = (clientX - rect.left) / rect.width
  const y = (clientY - rect.top) / rect.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { x, y }
}

/** Where a tapped item lands: the first spot of a loose 6 by 2 grid that nothing is standing on. */
export function freeStagingSpot(items: readonly Pick<PlacedItem, 'x' | 'y'>[]): {
  x: number
  y: number
} {
  const spots = [0.32, 0.72].flatMap((y) =>
    [0, 1, 2, 3, 4, 5].map((i) => ({ x: 0.1 + i * 0.16, y })),
  )
  const taken = (s: { x: number; y: number }) =>
    items.some((it) => Math.abs(it.x - s.x) < 0.1 && Math.abs(it.y - s.y) < 0.22)
  return spots.find((s) => !taken(s)) ?? spots[items.length % spots.length]!
}
