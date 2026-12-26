/**
 * Pure composition logic for the client-only build-command PROTOTYPE (the "phase 1" workers/
 * transports/units cart). NOTHING here talks to the server, the game store, or the rulebook — it
 * only manipulates the in-modal list of things the player has dragged into the staging, and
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

/** The seven kinds of thing the overlay can place. `worker`/`transport` are the two flat
 *  (non-track) purchases; `unit` names a specific buildable unit by its `BuildableUnitDef.
 *  unitDefId` — the wire-contract id (e.g. `'terran_siege_tank'` in live mode), not a
 *  model-registry id; see that field's doc in `engine/types.ts` for why. `building`/`module` name
 *  a `PurchaseBuildingOrModule` upgrade option (doc 09 §3.1, live-only — `legal` is the only
 *  source, never the catalog); `base` names the single Base-page tile (doc 09 §4, also live-only).
 *  `technology` (Iteration 6, doc 10 §4) names a `PurchaseTechnology` on offer — the first kind
 *  that comes from a RESEARCH order rather than a Build one, and the only SINGLE-SLOT one (see
 *  {@link addPlacedItemRespectingSingleSlot}).
 */
export type PlacedItemKind = 'worker' | 'transport' | 'unit' | 'building' | 'module' | 'base' | 'technology'

/** One thing dropped into the free-placement staging. `x`/`y` are NORMALIZED (0..1) within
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
  /** `kind: 'technology'` only (Iteration 6, doc 10 §4) — the `techName` the offering `legal`
   *  `PurchaseTechnology` named, carried VERBATIM so the submit never re-derives it. It is a bare
   *  printed design NAME, not an id (`PurchaseTechnology.techName` is a `String`; the catalog of
   *  commands declares it an open enum and warns against inventing a `techNameId`), which is
   *  exactly why it travels unchanged from the offered command through this cart back to
   *  `matchPurchaseTechnology` — see doc 10 §5.1's three-id-space trap. */
  technologyId?: string
  /** `kind: 'technology'` only (post-iteration-6) — the EXACT `CardId` of the staged copy, when the
   *  drag source knew one (the Inventory's Technology page does; the offer-driven `TechnologyPage`
   *  does not — it only ever has a bare `techName` from `legal`). Purely a PRICING key: the submit
   *  still carries `technologyId` verbatim and never reads this, so the three-id-space trap the
   *  field above warns about is unaffected. See `buildCost.ts`'s `technologyCost`. */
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
 * Append `item`, EXCEPT that a `kind: 'technology'` item replaces any technology already parked
 * (Iteration 6, doc 10 §3.3). Every other kind is an ordinary append, unchanged.
 *
 * **Why single-slot, and why by construction rather than by a rule check.** A successful
 * `PurchaseTechnology` CLOSES the Research order: `ResearchDecider` emits the purchase and then
 * either returns the order or advances a special one to `SPECIAL_CAPABILITY`; `ResearchStep`'s own
 * javadoc calls the step *"a single, all-or-nothing action"*, and `ResearchFrame` carries no
 * counter and no limit field — the step cursor IS the limit. So "buy three technologies then done"
 * does not exist. The server would reject a second purchase anyway; letting the player park two and
 * only discover at release that one of them can never be bought is simply a bad gesture. Replacing
 * is a CART-SHAPE decision (which is this module's whole job), not a legality judgement — nothing
 * here consults `legal`, asks whose turn it is, or predicts an outcome.
 *
 * Pure and non-mutating like every other mutator here; the replaced item is dropped wholesale
 * (there is nothing to roll back — it was never submitted).
 */
export function addPlacedItemRespectingSingleSlot(items: PlacedItem[], item: PlacedItem): PlacedItem[] {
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
      case 'technology':
        // Same defensive shape as the three above — an empty `techName` matches no offered
        // technology, and an absent `technologyCardId` matches no catalog card, so
        // `technologyCost` resolves it to a zero cost rather than throwing.
        return { kind: 'technology', technologyId: it.technologyId ?? '', technologyCardId: it.technologyCardId }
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
 *
 * [Live defect, reported after Iteration 5 — the correction to doc 09 §6] §6's rule ("a release
 * over another modal snaps back") was written to protect against a mis-aimed drag overshooting
 * onto a neighbouring panel, which is right — but it was applied to EVERY mounted `.hud-modal`,
 * and during a placement drag all three panels that can be mounted (Resources, Parking, Building)
 * apply `PLACEMENT_DRAG_MODAL_CLASS` and become transparent and click-through *precisely so the
 * player can see and aim at the board underneath them* (doc 04 §4.2 — "the three panels recede
 * while the model emerges over the board"). Their placements (`buildLayout.ts`) tile ~27vw of the
 * left edge and ~26vw of the right edge at 92vh each, plus 38vw × 42vh across the centre-top: with
 * them counted as blockers, the surface that could actually fire a build shrank to the narrow
 * centre-bottom band, and a perfectly-aimed drop onto a planet anywhere else was discarded
 * SILENTLY — no toast, no snap-back message, nothing (`releaseWorkerPlacement` and friends return
 * before they reach any reporting path).
 *
 * A panel that is invisible and non-interactive for the whole gesture is not something the drag
 * can "overshoot onto"; it is a window onto the map. §6's intent is preserved exactly for any
 * panel that is NOT faded — an ordinary opaque modal still snaps the release back.
 */
export function blockingModalRects(
  modals: readonly PlacementModalRect[],
): DropRect[] {
  return modals.filter((m) => !m.fadedForPlacementDrag)
}

/** True when `(clientX, clientY)` should SUBMIT a parked item's placement (fire the build): the
 *  point is outside `stagingRect` AND not inside any of `otherModalRects` (which the caller has
 *  already narrowed to the genuinely blocking ones — see {@link blockingModalRects}).
 *  `stagingRect === null`
 *  (no parking modal mounted right now — defensive; the modal is mounted for the whole duration of
 *  a placement drag) degrades to "cannot tell, so never fire" — the same conservative fallback
 *  `releaseWorkerPlacement`'s pre-existing `!rect` check already had. Pure: both rect lists are
 *  handed in by the caller (`placementDrag.ts`'s impure wrapper reads the live DOM); this function
 *  itself does no DOM/global reads, so it's directly unit-testable against plain rect literals. */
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

/** Where a tapped item lands: the first spot of a loose 6 by 2 grid that nothing is standing on. */
export function freeStagingSpot(items: readonly Pick<PlacedItem, 'x' | 'y'>[]): { x: number; y: number } {
  const spots = [0.32, 0.72].flatMap((y) => [0, 1, 2, 3, 4, 5].map((i) => ({ x: 0.1 + i * 0.16, y })))
  const taken = (s: { x: number; y: number }) =>
    items.some((it) => Math.abs(it.x - s.x) < 0.1 && Math.abs(it.y - s.y) < 0.22)
  return spots.find((s) => !taken(s)) ?? spots[items.length % spots.length]!
}
