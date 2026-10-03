import { describe, expect, it } from 'vitest'
import type { PlacedItem, PlacedItemKind } from './buildComposition'
import { BUILD_STEPS, buildStepProgress, itemsForPage, pageForItemKind } from './buildStepItems'

function item(id: string, kind: PlacedItemKind): PlacedItem {
  return { id, kind, x: 0.5, y: 0.5 }
}

const cart: PlacedItem[] = [
  item('a', 'worker'),
  item('b', 'unit'),
  item('c', 'building'),
  item('d', 'module'),
  item('e', 'base'),
  item('f', 'technology'),
  item('g', 'transport'),
]

describe('pageForItemKind — the printed Build sequence (BLD-BG-020)', () => {
  it('step 1 builds workers, transports and units', () => {
    expect(pageForItemKind('worker')).toBe('UNITS')
    expect(pageForItemKind('transport')).toBe('UNITS')
    expect(pageForItemKind('unit')).toBe('UNITS')
  })
  it('step 2 buys buildings and modules, step 3 a base, Research a technology', () => {
    expect(pageForItemKind('building')).toBe('UPGRADES')
    expect(pageForItemKind('module')).toBe('UPGRADES')
    expect(pageForItemKind('base')).toBe('BASE')
    expect(pageForItemKind('technology')).toBe('TECHNOLOGY')
  })
})

describe('itemsForPage', () => {
  it('keeps only the items the page can build', () => {
    expect(itemsForPage(cart, 'UNITS').map((i) => i.id)).toEqual(['a', 'b', 'g'])
    expect(itemsForPage(cart, 'UPGRADES').map((i) => i.id)).toEqual(['c', 'd'])
    expect(itemsForPage(cart, 'BASE').map((i) => i.id)).toEqual(['e'])
    expect(itemsForPage(cart, 'TECHNOLOGY').map((i) => i.id)).toEqual(['f'])
    expect(itemsForPage(cart, 'STRATEGY')).toEqual([])
  })
  it('no page keeps everything', () => {
    expect(itemsForPage(cart, null)).toEqual(cart)
  })
})

describe('buildStepProgress', () => {
  it('numbers the three Build steps in order', () => {
    expect(BUILD_STEPS).toEqual(['UNITS', 'UPGRADES', 'BASE'])
    expect(buildStepProgress('UNITS')).toEqual({
      step: 'UNITS',
      number: 1,
      total: 3,
      label: 'Units',
    })
    expect(buildStepProgress('UPGRADES')).toMatchObject({ number: 2, label: 'Buildings & modules' })
    expect(buildStepProgress('BASE')).toMatchObject({ number: 3, label: 'Base' })
  })
  it('is null outside a Build order', () => {
    expect(buildStepProgress(null)).toBeNull()
    expect(buildStepProgress('TECHNOLOGY')).toBeNull()
    expect(buildStepProgress('STRATEGY')).toBeNull()
  })
})
