import { describe, it, expect } from 'vitest'
import {
  addPlacedItem,
  dropPositionInRect,
  movePlacedItem,
  nextPlacedItemId,
  placedItemsToBuildItems,
  removePlacedItem,
  restorePlacedItem,
} from './buildComposition'
import type { PlacedItem } from './buildComposition'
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
