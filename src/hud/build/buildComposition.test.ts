import { describe, it, expect } from 'vitest'
import {
  addPlacedItem,
  addPlacedItemRespectingSingleSlot,
  blockingModalRects,
  dropPositionInRect,
  isSubmitRelease,
  movePlacedItem,
  nextPlacedItemId,
  placedItemsToBuildItems,
  removePlacedItem,
  restorePlacedItem,
} from './buildComposition'
import type { DropRect, PlacedItem, PlacementModalRect } from './buildComposition'
// The three `ModalPlacement` objects are deliberately NOT imported any more: this section used to
// resolve their CSS strings with `Number.parseFloat`, which returns `NaN` for every `calc()`/
// `min()`/`max()`/`auto` they have carried since Iteration 6 — see the long comment on the rects
// below. It reads the pure resolvers instead, which are the same numbers pinned against those
// strings in `buildLayout.test.ts`.
import { bottomBarHeightPx, buildPanelEdgesPx, stagingRectPx } from './buildLayout'
import { computeUiScale } from '../../state/uiScale'
import { useBuildStore } from './buildStore'

const item = (over: Partial<PlacedItem> = {}): PlacedItem => ({
  id: 'a',
  kind: 'worker',
  x: 0.5,
  y: 0.5,
  ...over,
})

describe('nextPlacedItemId', () => {
  it('returns unique, monotonically increasing ids', () => {
    const a = nextPlacedItemId()
    const b = nextPlacedItemId()
    const c = nextPlacedItemId()
    expect(a).not.toBe(b)
    expect(b).not.toBe(c)
    expect(new Set([a, b, c]).size).toBe(3)
  })
})

describe('addPlacedItem', () => {
  it('appends without mutating the input array', () => {
    const items = [item({ id: 'a' })]
    const next = addPlacedItem(items, item({ id: 'b', kind: 'transport' }))
    expect(next.map((i) => i.id)).toEqual(['a', 'b'])
    expect(items).toHaveLength(1) // input untouched
    expect(next).not.toBe(items)
  })
})

describe('removePlacedItem', () => {
  it('removes the matching id (new array)', () => {
    const items = [item({ id: 'a' }), item({ id: 'b' })]
    const next = removePlacedItem(items, 'a')
    expect(next.map((i) => i.id)).toEqual(['b'])
    expect(items).toHaveLength(2)
  })

  it('is a no-op copy for a non-matching id', () => {
    const items = [item({ id: 'a' })]
    const next = removePlacedItem(items, 'zzz')
    expect(next.map((i) => i.id)).toEqual(['a'])
    expect(next).not.toBe(items)
  })
})

describe('movePlacedItem', () => {
  it('repositions the matching item, replacing only that record', () => {
    const a = item({ id: 'a', x: 0.1, y: 0.2 })
    const b = item({ id: 'b', x: 0.3, y: 0.4 })
    const next = movePlacedItem([a, b], 'a', 0.9, 0.8)
    expect(next[0]).toEqual({ ...a, x: 0.9, y: 0.8 })
    expect(next[0]).not.toBe(a) // moved record replaced
    expect(next[1]).toBe(b) // untouched record shared by reference
  })

  it('is a no-op copy for a non-matching id', () => {
    const items = [item({ id: 'a' })]
    const next = movePlacedItem(items, 'zzz', 0, 0)
    expect(next).toEqual(items)
  })
})

describe('placedItemsToBuildItems', () => {
  it('projects each kind onto its BuildItem, preserving order', () => {
    const items: PlacedItem[] = [
      item({ id: '1', kind: 'worker' }),
      item({ id: '2', kind: 'transport' }),
      item({ id: '3', kind: 'unit', unitDefId: 'siegetank' }),
    ]
    expect(placedItemsToBuildItems(items)).toEqual([
      { kind: 'worker' },
      { kind: 'transport' },
      { kind: 'unit', unitDefId: 'siegetank' },
    ])
  })

  it('degrades a unit with a missing unitDefId to the empty-string id (no throw)', () => {
    expect(placedItemsToBuildItems([item({ kind: 'unit' })])).toEqual([{ kind: 'unit', unitDefId: '' }])
  })

  it('maps an empty cart to an empty BuildItem list', () => {
    expect(placedItemsToBuildItems([])).toEqual([])
  })

  // ── Iteration 5, Stream 8 part C (doc 09 §5) ─────────────────────────────────────────────────

  it('projects building/module/base, preserving the composite moduleDefId (never stringified)', () => {
    const items: PlacedItem[] = [
      item({ id: '4', kind: 'building', buildingDefId: 'terran_barracks_2' }),
      item({ id: '5', kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } }),
      item({ id: '6', kind: 'base' }),
    ]
    expect(placedItemsToBuildItems(items)).toEqual([
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } },
      { kind: 'base' },
    ])
  })

  it('degrades a building with a missing buildingDefId to the empty-string id (no throw)', () => {
    expect(placedItemsToBuildItems([item({ kind: 'building' })])).toEqual([
      { kind: 'building', buildingDefId: '' },
    ])
  })

  it('degrades a module with a missing moduleDefId (no throw)', () => {
    expect(placedItemsToBuildItems([item({ kind: 'module' })])).toEqual([
      { kind: 'module', moduleDefId: { race: 'terran', type: '' } },
    ])
  })
})

// ── §6 drop semantics: isSubmitRelease (doc 09 §6) ─────────────────────────────────────────────

describe('isSubmitRelease', () => {
  const stagingRect: DropRect = { left: 0, top: 0, width: 100, height: 100 }
  const otherModal: DropRect = { left: 200, top: 200, width: 100, height: 100 }

  it('is false when the release is inside the staging rect', () => {
    expect(isSubmitRelease(stagingRect, [], 50, 50)).toBe(false)
  })

  it('is false when the release is over another hud-modal (outside the staging rect)', () => {
    expect(isSubmitRelease(stagingRect, [otherModal], 250, 250)).toBe(false)
  })

  it('is true when the release is outside the staging rect and outside every other modal — "over the map"', () => {
    expect(isSubmitRelease(stagingRect, [otherModal], 500, 500)).toBe(true)
  })

  it('checks every modal in the list, not just the first', () => {
    const modalA: DropRect = { left: 200, top: 200, width: 50, height: 50 }
    const modalB: DropRect = { left: 400, top: 400, width: 50, height: 50 }
    expect(isSubmitRelease(stagingRect, [modalA, modalB], 420, 420)).toBe(false) // inside modalB
    expect(isSubmitRelease(stagingRect, [modalA, modalB], 500, 500)).toBe(true) // outside both
  })

  it('a null stagingRect (no staging modal mounted) degrades to "cannot tell, never fire"', () => {
    expect(isSubmitRelease(null, [], 500, 500)).toBe(false)
  })

  it('the staging rect boundary itself still counts as inside (matches dropPositionInRect\'s inclusive edges)', () => {
    expect(isSubmitRelease(stagingRect, [], 100, 100)).toBe(false)
  })

  it('an empty modals list never blocks a release that is already outside the staging rect', () => {
    expect(isSubmitRelease(stagingRect, [], 9999, 9999)).toBe(true)
  })
})

describe('dropPositionInRect', () => {
  const rect = { left: 100, top: 200, width: 400, height: 300 }

  it('normalizes a point inside the rect to 0..1', () => {
    expect(dropPositionInRect(rect, 100, 200)).toEqual({ x: 0, y: 0 }) // top-left corner
    expect(dropPositionInRect(rect, 500, 500)).toEqual({ x: 1, y: 1 }) // bottom-right corner
    expect(dropPositionInRect(rect, 300, 350)).toEqual({ x: 0.5, y: 0.5 }) // center
  })

  it('returns null for a point outside the rect (a miss / snap-back)', () => {
    expect(dropPositionInRect(rect, 99, 300)).toBeNull() // left of
    expect(dropPositionInRect(rect, 501, 300)).toBeNull() // right of
    expect(dropPositionInRect(rect, 300, 199)).toBeNull() // above
    expect(dropPositionInRect(rect, 300, 501)).toBeNull() // below
  })

  it('always misses a zero-or-negative-sized rect (not-yet-laid-out element)', () => {
    expect(dropPositionInRect({ left: 0, top: 0, width: 0, height: 100 }, 0, 0)).toBeNull()
    expect(dropPositionInRect({ left: 0, top: 0, width: 100, height: 0 }, 0, 0)).toBeNull()
  })
})

// ── Iteration 4, item 5 (doc .../iteration4/04 §5.3) ─────────────────────────────────────────

describe('restorePlacedItem (the parking→map rollback)', () => {
  it('re-inserts the captured record with its ORIGINAL id and position', () => {
    const captured = item({ id: 'placed-7', kind: 'unit', unitDefId: 'siegetank', x: 0.13, y: 0.87 })
    const afterRemove = removePlacedItem([item({ id: 'a' }), captured], 'placed-7')
    expect(afterRemove.map((i) => i.id)).toEqual(['a'])

    const restored = restorePlacedItem(afterRemove, captured)
    expect(restored.map((i) => i.id)).toEqual(['a', 'placed-7'])
    expect(restored.find((i) => i.id === 'placed-7')).toEqual(captured)
  })

  it('does not mutate the input array', () => {
    const items = [item({ id: 'a' })]
    const next = restorePlacedItem(items, item({ id: 'b' }))
    expect(items).toHaveLength(1)
    expect(next).not.toBe(items)
  })

  it('is a no-op copy when that id is still present (a double-restore must not duplicate)', () => {
    const existing = item({ id: 'a', x: 0.1, y: 0.2 })
    const next = restorePlacedItem([existing], item({ id: 'a', x: 0.9, y: 0.9 }))
    expect(next).toHaveLength(1)
    expect(next[0]).toBe(existing) // the live record wins; the stale copy is discarded
  })

  it('round-trips remove → restore back to an equal cart', () => {
    const cart = [item({ id: 'a' }), item({ id: 'b', kind: 'unit', unitDefId: 'marine' })]
    const captured = cart[1]!
    expect(restorePlacedItem(removePlacedItem(cart, 'b'), captured)).toEqual(cart)
  })
})

describe('buildStore.restoreItem', () => {
  it('threads the pure restore through the store', () => {
    const captured = item({ id: 'placed-9', kind: 'unit', unitDefId: 'marine', x: 0.4, y: 0.6 })
    useBuildStore.setState({ items: [captured] })
    useBuildStore.getState().removeItem('placed-9')
    expect(useBuildStore.getState().items).toEqual([])
    useBuildStore.getState().restoreItem(captured)
    expect(useBuildStore.getState().items).toEqual([captured])
  })
})


// ── §6 drop semantics, corrected: the REAL screen geometry (live defect after Iteration 5) ─────
//
// Doc 09 §6's "not over any other `.hud-modal`" was applied to every mounted panel — including the
// three that fade to `opacity: 0.18` + `pointer-events: none` for the duration of the drag so the
// player can see and aim at the board through them (`hud-modal--placement-drag`, doc 04 §4.2).
// The rects below are the SHIPPED placements from `buildLayout.ts`, resolved at a 1600×900
// viewport: between them they leave only a narrow centre-bottom band, so a well-aimed drop onto a
// planet anywhere else was discarded silently — no toast, no message, nothing.

const VW = 1600 / 100
const VH = 900 / 100

/**
 * ⚠️ **REPAIRED, in the Build-overlay live-device fix pass, and the repair is the interesting part.**
 *
 * This block used to resolve the three placements with
 * `Number.parseFloat(placement.width) * VW` — a helper that is only correct while every field is
 * spelled as a bare `Nvw`/`Nvh`. Iteration 6 and then Iteration 13's M8 rewrote those fields as
 * `calc(...)`, `min(...)`, `max(...)` and `auto`, and `parseFloat` answers **`NaN`** for every one
 * of them. So `RESOURCES_RECT` has been `{left: 16, top: 22.5, width: NaN, height: NaN}` and
 * `STAGING_RECT` `{left: NaN, width: NaN}` ever since — and the suite went on passing, because
 * `dropPositionInRect`'s range checks (`x < 0 || x > 1`) are all FALSE for `NaN`, so a `NaN` rect
 * silently reports "the pointer is inside me" for every coordinate on earth.
 *
 * Two of the four assertions below were therefore vacuous, and one of them was asserting something
 * *false*: `20vw` of 1600px is 320px, but the Resources panel has ended at **274px** since
 * Iteration 6 replaced its `27vw` width with a content-derived 258px. The "sanity check" that the
 * planet is inside the panel passed on `NaN` arithmetic alone.
 *
 * The rects are now built from `buildLayout.ts`'s own pure resolvers — `buildPanelEdgesPx` and
 * `stagingRectPx`, the same functions `buildLayout.test.ts` pins against the shipped CSS strings
 * with a real expression evaluator. That removes the parser (there is nothing left to mis-parse),
 * and it means these rects follow any future placement change automatically instead of decaying
 * into `NaN` the next time one is re-spelled. The sample points are moved to coordinates that are
 * genuinely inside the panels they name; the test INTENT — "a release over a FADED panel submits,
 * over an OPAQUE one does not" — is unchanged, and is what the assertions still say.
 */
const SCALE = computeUiScale(1600, 900)
const EDGES = buildPanelEdgesPx(1600, SCALE)
const STAGING = stagingRectPx(1600, 900, SCALE)

/** Resources and Inventory both run from `top: 2.5vh` down to `var(--hud-safe-bottom)`, i.e. to
 *  the bottom bar's own top edge (plus the device safe-area inset, 0 in a test). */
const PANEL_TOP = 2.5 * VH
const PANEL_BOTTOM = 900 - bottomBarHeightPx(900, SCALE)

const RESOURCES_RECT: DropRect = {
  left: EDGES.resources.left,
  top: PANEL_TOP,
  width: EDGES.resources.right - EDGES.resources.left,
  height: PANEL_BOTTOM - PANEL_TOP,
}
const BUILDING_RECT: DropRect = {
  left: EDGES.inventory.left,
  top: PANEL_TOP,
  width: EDGES.inventory.right - EDGES.inventory.left,
  height: PANEL_BOTTOM - PANEL_TOP,
}
const STAGING_RECT: DropRect = {
  left: STAGING.left,
  top: STAGING.top,
  width: STAGING.right - STAGING.left,
  height: STAGING.bottom - STAGING.top,
}

describe('the rects this section hit-tests against are real, finite geometry', () => {
  // The guard that would have caught the `NaN` decay the moment M8 landed. Cheap, and it is the
  // whole reason the four assertions below can be trusted at all.
  it.each([
    ['Resources', RESOURCES_RECT],
    ['Inventory', BUILDING_RECT],
    ['Staging', STAGING_RECT],
  ])('%s resolves to a finite, positive rect at 1600×900', (_name, rect) => {
    for (const v of [rect.left, rect.top, rect.width, rect.height]) expect(Number.isFinite(v)).toBe(true)
    expect(rect.width).toBeGreaterThan(0)
    expect(rect.height).toBeGreaterThan(0)
  })

  it('and they are the shipped placements: Resources 16→274, Staging 282→1069, Inventory 1077→1576', () => {
    // Staging was 282→890 and the Inventory 898→1576 (678px wide) while the Inventory absorbed the
    // row's spare width. It is sized to its own content now — 499px, the three Buildings tiles —
    // and Staging takes the 179px difference; see `INVENTORY_WIDTH_CSS` in `buildLayout.ts`. Both
    // ends of the row are unmoved: Resources' box and the Inventory's 1576px right edge.
    expect([RESOURCES_RECT.left, RESOURCES_RECT.left + RESOURCES_RECT.width]).toEqual([16, 274])
    expect([STAGING_RECT.left, STAGING_RECT.left + STAGING_RECT.width]).toEqual([282, 1069])
    expect([BUILDING_RECT.left, BUILDING_RECT.left + BUILDING_RECT.width]).toEqual([1077, 1576])
    expect(BUILDING_RECT.width).toBe(499)
  })
})

function faded(rect: DropRect): PlacementModalRect {
  return { ...rect, fadedForPlacementDrag: true }
}
function opaque(rect: DropRect): PlacementModalRect {
  return { ...rect, fadedForPlacementDrag: false }
}

describe('blockingModalRects (the real-geometry regression)', () => {
  // The sample point was `20vw` = 320px, which has been OUTSIDE the Resources panel (16→274px)
  // since Iteration 6 narrowed it from `27vw` to its content width; the old `NaN` rect hid that.
  // 10vw = 160px is genuinely inside it, and is the same claim the test always meant to make.
  it('a release over the faded Resources panel — a planet at 10vw/60vh — SUBMITS', () => {
    const x = 10 * VW
    const y = 60 * VH
    // Sanity: that point really is inside the shipped Resources placement.
    expect(dropPositionInRect(RESOURCES_RECT, x, y)).not.toBeNull()

    const modals = [faded(RESOURCES_RECT), faded(BUILDING_RECT)]
    expect(isSubmitRelease(STAGING_RECT, blockingModalRects(modals), x, y)).toBe(true)
  })

  it('a release over the faded Building panel — a planet at 85vw/70vh — SUBMITS', () => {
    const x = 85 * VW
    const y = 70 * VH
    expect(dropPositionInRect(BUILDING_RECT, x, y)).not.toBeNull()

    const modals = [faded(RESOURCES_RECT), faded(BUILDING_RECT)]
    expect(isSubmitRelease(STAGING_RECT, blockingModalRects(modals), x, y)).toBe(true)
  })

  it('an OPAQUE modal still swallows the release — doc 09 §6\'s intent is intact', () => {
    const x = 10 * VW
    const y = 60 * VH
    const modals = [opaque(RESOURCES_RECT), faded(BUILDING_RECT)]
    expect(isSubmitRelease(STAGING_RECT, blockingModalRects(modals), x, y)).toBe(false)
  })

  it('the staging rect itself still snaps back, faded or not — a release back into the cart', () => {
    const x = STAGING_RECT.left + STAGING_RECT.width / 2
    const y = STAGING_RECT.top + STAGING_RECT.height / 2
    const modals = [faded(RESOURCES_RECT), faded(BUILDING_RECT)]
    expect(isSubmitRelease(STAGING_RECT, blockingModalRects(modals), x, y)).toBe(false)
  })

  it('keeps every non-faded rect and drops every faded one, order preserved', () => {
    const a: PlacementModalRect = { left: 0, top: 0, width: 10, height: 10, fadedForPlacementDrag: false }
    const b: PlacementModalRect = { left: 20, top: 0, width: 10, height: 10, fadedForPlacementDrag: true }
    const c: PlacementModalRect = { left: 40, top: 0, width: 10, height: 10, fadedForPlacementDrag: false }
    expect(blockingModalRects([a, b, c])).toEqual([a, c])
  })
})

// ── Iteration 6, Stream H2 (doc `.../iteration6/10-technology-purchase.md` §3.3/§4) ────────────
//
// The Technology cart slot is SINGLE — a successful `PurchaseTechnology` closes the Research order
// ("a single, all-or-nothing action"; `ResearchFrame` has no counter and no limit field), so
// staging a second technology replaces the first BY CONSTRUCTION rather than by a rule check.

describe('addPlacedItemRespectingSingleSlot (doc 10 §3.3)', () => {
  const tech = (id: string, technologyId: string): PlacedItem =>
    item({ id, kind: 'technology', technologyId })

  it('staging a second technology REPLACES the first rather than appending', () => {
    const first = tech('t1', 'Stim Packs')
    const second = tech('t2', 'Siege Mode')
    const after = addPlacedItemRespectingSingleSlot([first], second)
    expect(after).toEqual([second])
    expect(after).toHaveLength(1)
  })

  it('replaces even when the SAME technology is parked twice (no duplicate slot)', () => {
    const after = addPlacedItemRespectingSingleSlot([tech('t1', 'Ghost')], tech('t2', 'Ghost'))
    expect(after.map((i) => i.id)).toEqual(['t2'])
  })

  it('leaves every OTHER kind in place when a technology replaces a technology', () => {
    const worker = item({ id: 'w1', kind: 'worker' })
    const unit = item({ id: 'u1', kind: 'unit', unitDefId: 'marine' })
    const after = addPlacedItemRespectingSingleSlot([worker, tech('t1', 'Burrow'), unit], tech('t2', 'Ghost'))
    expect(after.map((i) => i.id)).toEqual(['w1', 'u1', 't2'])
  })

  it('every non-technology kind still APPENDS — the shipped cart behaviour is untouched', () => {
    const a = item({ id: 'a', kind: 'worker' })
    const b = item({ id: 'b', kind: 'worker' })
    expect(addPlacedItemRespectingSingleSlot([a], b)).toEqual([a, b])
    // …and identical to the plain append it delegates to.
    expect(addPlacedItemRespectingSingleSlot([a], b)).toEqual(addPlacedItem([a], b))
  })

  it('does not mutate the input array', () => {
    const items = [tech('t1', 'Burrow')]
    addPlacedItemRespectingSingleSlot(items, tech('t2', 'Ghost'))
    expect(items.map((i) => i.id)).toEqual(['t1'])
  })
})

describe('placedItemsToBuildItems — kind: technology', () => {
  it('carries technologyId through verbatim (never re-derived from anything else)', () => {
    expect(placedItemsToBuildItems([item({ kind: 'technology', technologyId: 'Stim Packs' })])).toEqual([
      { kind: 'technology', technologyId: 'Stim Packs' },
    ])
  })

  it('degrades a technology with no id to the empty-string id (a zero cost, never a throw)', () => {
    expect(placedItemsToBuildItems([item({ kind: 'technology' })])).toEqual([
      { kind: 'technology', technologyId: '' },
    ])
  })
})

describe('buildStore.addItem — the single-slot rule reaches the reactive cart', () => {
  it('a second parked technology replaces the first in the store', () => {
    useBuildStore.getState().clearItems()
    useBuildStore.getState().addItem('technology', undefined, 0.1, 0.1, undefined, undefined, 'Stim Packs')
    useBuildStore.getState().addItem('technology', undefined, 0.9, 0.9, undefined, undefined, 'Siege Mode')
    const items = useBuildStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0]!.technologyId).toBe('Siege Mode')
    expect(items[0]!.x).toBe(0.9) // the NEW item's position, not the replaced one's
    useBuildStore.getState().clearItems()
  })

  it('two parked workers still both stay (no accidental single-slotting of other kinds)', () => {
    useBuildStore.getState().clearItems()
    useBuildStore.getState().addItem('worker', undefined, 0.1, 0.1)
    useBuildStore.getState().addItem('worker', undefined, 0.2, 0.2)
    expect(useBuildStore.getState().items).toHaveLength(2)
    useBuildStore.getState().clearItems()
  })
})
