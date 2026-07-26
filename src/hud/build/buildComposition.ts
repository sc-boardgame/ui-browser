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
 *
 * [Iteration 5, Stream 8 part C — doc `09-build-overlay-step-flow.md` §5] `PlacedItemKind` gained
 * `'building' | 'module' | 'base'` — the Buildings/Modules/Base pages' own purchasable things,
 * parked through the exact same cart/drag machinery workers/transports/units already use (§3.5:
 * "identical to the existing worker/transport tiles"). `PlacedItem` stays a FLAT interface with
 * one optional field per kind (mirroring the pre-existing `unitDefId?` convention) rather than a
 * true discriminated union of interfaces — but each new field is still a real, typed payload, not
 * a stringified id: `moduleDefId` is kept as a real `{race, type}` object rather than flattened
 * into one string, which is the doc's actual concern (a `ModuleDefId` is a composite id, and
 * stringifying it invites exactly the id-space split a previous iteration postmortemed) — the
 * "keep one flat interface" part is purely this file's existing style, not a departure from that
 * guidance.
 */
import type { Race } from '../../engine/types'
import type { BuildItem } from './buildCost'
import type { ModuleType } from './moduleMarkerIcons'

/** The six kinds of thing the build command can place. `worker`/`transport` are the two flat
 *  (non-track) purchases; `unit` names a specific buildable unit by its `BuildableUnitDef.
 *  unitDefId` — the wire-contract id (e.g. `'terran_siege_tank'` in live mode), not a
 *  model-registry id; see that field's doc in `engine/types.ts` for why. `building`/`module` name
 *  a `PurchaseBuildingOrModule` upgrade option (doc 09 §3.1, live-only — `legal` is the only
 *  source, never the catalog); `base` names the single Base-page tile (doc 09 §4, also live-only).
 */
export type PlacedItemKind = 'worker' | 'transport' | 'unit' | 'building' | 'module' | 'base'

/** One thing dropped into the free-placement parking space. `x`/`y` are NORMALIZED (0..1) within
 *  the parking drop area — resolution-independent, so the same composition renders identically at
 *  any modal size (the parking Canvas maps them to world coordinates at render time). `unitDefId`/
 *  `buildingDefId`/`moduleDefId` are present only for their matching `kind` — any 3D-model or
 *  legal-command lookup reads the matching field directly, never re-derives it from a stringified
 *  id (see this file's header re: `moduleDefId` staying a real `{race, type}` object). `kind:
 *  'base'` carries no extra id at all — there is exactly one purchasable base per order (doc 09
 *  §4's single tile). */
export interface PlacedItem {
  id: string
  kind: PlacedItemKind
  unitDefId?: string
  buildingDefId?: string
  moduleDefId?: { race: Race; type: ModuleType }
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
    }
  })
}

// ── §6 drop semantics: the shared submit/snap-back predicate ────────────────────────────────
//
// Doc 09 §6: the maintainer's decision for the two new gestures is "only a release over the map
// submits; a release over another modal snaps back" — and the RECOMMENDATION (taken here) is to
// align the pre-existing worker/transport rule to the SAME predicate rather than ship two rules in
// one overlay. The shipped worker/transport rule fired on ANY position outside the parking rect,
// including one over a neighbouring modal (Resources/Building) — a mis-aimed drag that overshoots
// onto another modal must not spend resources, since there is no undo. This is a small, strictly
// SAFER behaviour change to those two shipped paths (fewer releases now fire, never more) — called
// out explicitly in the commit message and `10-known-limitations.md`, per the doc's own
// instruction, rather than slipping it in silently.

/** True when `(clientX, clientY)` should SUBMIT a parked item's placement (fire the build): the
 *  point is outside `parkingRect` AND not inside any of `otherModalRects`. `parkingRect === null`
 *  (no parking modal mounted right now — defensive; the modal is mounted for the whole duration of
 *  a placement drag) degrades to "cannot tell, so never fire" — the same conservative fallback
 *  `releaseWorkerPlacement`'s pre-existing `!rect` check already had. Pure: both rect lists are
 *  handed in by the caller (`placementDrag.ts`'s impure wrapper reads the live DOM); this function
 *  itself does no DOM/global reads, so it's directly unit-testable against plain rect literals. */
export function isSubmitRelease(
  parkingRect: DropRect | null,
  otherModalRects: readonly DropRect[],
  clientX: number,
  clientY: number,
): boolean {
  if (!parkingRect || dropPositionInRect(parkingRect, clientX, clientY)) return false
  return !otherModalRects.some((rect) => dropPositionInRect(rect, clientX, clientY))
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
