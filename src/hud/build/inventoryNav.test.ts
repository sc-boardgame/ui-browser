import { describe, expect, it } from 'vitest'
import {
  INVENTORY_PAGES,
  inventorySeedForOverlayPage,
  nextInventoryPage,
  previousInventoryPage,
  reconcileInventoryPage,
} from './inventoryNav'
import type { InventoryPage } from './inventoryNav'
import type { OverlayPage } from '../../live/buildStepFlow'

describe('nextInventoryPage / previousInventoryPage — pure local cycling, doc 12 §6', () => {
  it('cycles forward through all three pages and wraps back to the first', () => {
    expect(nextInventoryPage('UNITS')).toBe('UPGRADES')
    expect(nextInventoryPage('UPGRADES')).toBe('TECHNOLOGY_INVENTORY')
    expect(nextInventoryPage('TECHNOLOGY_INVENTORY')).toBe('UNITS')
  })

  it('cycles backward through all three pages and wraps to the last', () => {
    expect(previousInventoryPage('UNITS')).toBe('TECHNOLOGY_INVENTORY')
    expect(previousInventoryPage('TECHNOLOGY_INVENTORY')).toBe('UPGRADES')
    expect(previousInventoryPage('UPGRADES')).toBe('UNITS')
  })

  it('INVENTORY_PAGES lists exactly the three fixed pages, in cycle order', () => {
    expect(INVENTORY_PAGES).toEqual(['UNITS', 'UPGRADES', 'TECHNOLOGY_INVENTORY'])
  })

  it('a full forward cycle from any starting page returns to itself', () => {
    for (const page of INVENTORY_PAGES) {
      let p = page
      for (let i = 0; i < INVENTORY_PAGES.length; i++) p = nextInventoryPage(p)
      expect(p).toBe(page)
    }
  })
})

describe('inventorySeedForOverlayPage — which derived page seeds which local page (doc 12 §1.2/§4)', () => {
  it('UNITS seeds UNITS', () => {
    expect(inventorySeedForOverlayPage('UNITS')).toBe('UNITS')
  })

  it('UPGRADES seeds UPGRADES', () => {
    expect(inventorySeedForOverlayPage('UPGRADES')).toBe('UPGRADES')
  })

  it('BASE folds into UPGRADES — Buildings/Modules/Base is one Inventory page, per doc 12 §4', () => {
    expect(inventorySeedForOverlayPage('BASE')).toBe('UPGRADES')
  })

  it('TECHNOLOGY (the Research order`s own engine page) seeds nothing — it is a full takeover, not part of the Inventory', () => {
    expect(inventorySeedForOverlayPage('TECHNOLOGY')).toBeUndefined()
  })

  it('STRATEGY seeds nothing — also a full takeover', () => {
    expect(inventorySeedForOverlayPage('STRATEGY')).toBeUndefined()
  })

  it('null (no derived page at all) seeds nothing', () => {
    expect(inventorySeedForOverlayPage(null)).toBeUndefined()
  })
})

describe('reconcileInventoryPage — the derived-page-wins / local-deviation policy (doc 12 §1.2)', () => {
  it('no transition (prev === next) leaves the current local page untouched, even a manually-browsed one', () => {
    expect(reconcileInventoryPage('UPGRADES', 'UPGRADES', 'TECHNOLOGY_INVENTORY')).toBe('TECHNOLOGY_INVENTORY')
  })

  it('the null-to-null "never had an order, still don\'t" case is a no-op too', () => {
    expect(reconcileInventoryPage(null, null, 'UPGRADES')).toBe('UPGRADES')
  })

  it('a REAL transition into UNITS reseeds to UNITS, overriding a manually-browsed page', () => {
    expect(reconcileInventoryPage(null, 'UNITS', 'TECHNOLOGY_INVENTORY')).toBe('UNITS')
  })

  it('a REAL transition UNITS -> UPGRADES (the Next-step button advancing a real Build order) reseeds to UPGRADES', () => {
    expect(reconcileInventoryPage('UNITS', 'UPGRADES', 'UNITS')).toBe('UPGRADES')
  })

  it('a REAL transition to BASE reseeds to UPGRADES (BASE has no local page of its own)', () => {
    expect(reconcileInventoryPage('UPGRADES', 'BASE', 'TECHNOLOGY_INVENTORY')).toBe('UPGRADES')
  })

  it('reseeding is re-armed on EACH real transition, not just the first — the property that distinguishes this from useScreenAutoSelect\'s permanent manual lock', () => {
    // Player browses away after the first seed…
    let local: InventoryPage = reconcileInventoryPage(null, 'UNITS', 'UNITS')
    local = 'TECHNOLOGY_INVENTORY' // simulates an arrow click
    // …then the engine genuinely advances. The new step wins again, even though the player had
    // manually navigated away from the PREVIOUS seed.
    local = reconcileInventoryPage('UNITS', 'UPGRADES', local)
    expect(local).toBe('UPGRADES')
  })

  it('a REAL transition into TECHNOLOGY (Research engine page) preserves whatever local page was showing — nothing to reseed to', () => {
    expect(reconcileInventoryPage('UNITS', 'TECHNOLOGY', 'UPGRADES')).toBe('UPGRADES')
  })

  it('a REAL transition into STRATEGY preserves the current local page', () => {
    expect(reconcileInventoryPage(null, 'STRATEGY', 'UNITS')).toBe('UNITS')
  })

  it('a REAL transition to null (the order closed) preserves the last-browsed local page for next time', () => {
    expect(reconcileInventoryPage('BASE', null, 'UPGRADES')).toBe('UPGRADES')
  })

  it('a transition between two non-seeding pages (STRATEGY -> TECHNOLOGY) is still a real change but still preserves the local page', () => {
    const page: OverlayPage = 'TECHNOLOGY'
    expect(reconcileInventoryPage('STRATEGY', page, 'TECHNOLOGY_INVENTORY')).toBe('TECHNOLOGY_INVENTORY')
  })
})
