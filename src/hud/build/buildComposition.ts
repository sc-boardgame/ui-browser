/**
 * Pure composition logic for the client-only build-command PROTOTYPE (the "phase 1" workers/
 * transports/units cart). NOTHING here talks to the server, the game store, or the rulebook — it
 * only manipulates the in-modal list of things the player has dragged into the parking space, and
 * projects that list onto the `BuildItem[]` shape `buildCost.ts` already sums. Kept separate from
 * `buildStore.ts` (the reactive zustand wrapper) so every rule of this cart — id generation, the
 * immutable add/remove/move, the drop hit-test, the cost projection — is unit-testable as plain
 * data-in/data-out, mirroring how `buildCost.ts`/`resourceLayout.ts` split their pure core out
 * from their React consumers.
 *
 * House style follows `buildCost.ts`/`buildAssets.ts`: total, pure functions that never throw and
 * never mutate their inputs (every mutator returns a NEW array).
 */
import type { BuildItem } from './buildCost'

/** The three kinds of thing this phase of the build command can place. `worker`/`transport` are
 *  the two flat (non-track) purchases; `unit` names a specific buildable unit by its
 *  `BuildableUnitDef.unitDefId` — the wire-contract id (e.g. `'terran_siege_tank'` in live mode),
 *  not a model-registry id; see that field's doc in `engine/types.ts` for why. */
export type PlacedItemKind = 'worker' | 'transport' | 'unit'

/** One thing dropped into the free-placement parking space. `x`/`y` are NORMALIZED (0..1) within
 *  the parking drop area — resolution-independent, so the same composition renders identically at
 *  any modal size (the parking Canvas maps them to world coordinates at render time). `unitDefId`
 *  is present only for `kind: 'unit'`, and stays in the wire-contract id space end to end (see
 *  `PlacedItemKind`'s doc above) — any 3D-model lookup strips it separately, at the point of
 *  lookup. */
export interface PlacedItem {
  id: string
  kind: PlacedItemKind
  unitDefId?: string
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

/** Remove the item with `id` (returns a new array; a no-match id yields an equal-content copy). */
export function removePlacedItem(items: PlacedItem[], id: string): PlacedItem[] {
  return items.filter((it) => it.id !== id)
}

/**
 * Re-insert a previously-removed item VERBATIM — its original id and its original normalized
 * `(x, y)` — which is why it takes no separate position argument (`PlacedItem` already carries
 * both). [Iteration 4, item 5 — doc .../iteration4/04 §5.3] The rollback half of the parking→map
 * placement: the record is captured BEFORE `removePlacedItem` runs, so a server rejection can put
 * the piece back exactly where the player dragged it from, not at a fresh id/position.
 *
 * Re-inserting an id that is still present is a no-op copy (never a duplicate) — the cart is a
 * list, and a double-restore must not double the piece.
 */
export function restorePlacedItem(items: PlacedItem[], item: PlacedItem): PlacedItem[] {
  if (items.some((it) => it.id === item.id)) return [...items]
  return [...items, item]
}

/** Reposition the item with `id` to the new normalized `(x, y)` (returns a new array; other items
 *  are shared by reference, the moved one is replaced by a new record — no in-place mutation). A
 *  no-match id yields an equal-content copy. */
export function movePlacedItem(items: PlacedItem[], id: string, x: number, y: number): PlacedItem[] {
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
    }
  })
}

/**
 * Hit-test a pointer-up against the parking drop area: given the drop element's screen rect and
 * the release client coordinates, returns the NORMALIZED (0..1) position inside the rect, or
 * `null` when the pointer is outside it (a miss → the drag snaps back, nothing is placed). A
 * zero-or-negative-sized rect always misses (guards a not-yet-laid-out element). Pure — the React
 * hook reads a live `getBoundingClientRect()` and hands the result here.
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
