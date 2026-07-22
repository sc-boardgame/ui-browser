import { describe, it, expect } from 'vitest'
import { unitDisplayName, raceFallbackLabel } from './unitDisplayName'

describe('unitDisplayName', () => {
  const units = { marine: { name: 'Marine' }, zealot: { name: 'Zealot' } }

  it('resolves a known unitDefId to its catalog name', () => {
    expect(unitDisplayName('marine', units, 'fallback')).toBe('Marine')
    expect(unitDisplayName('zealot', units, 'fallback')).toBe('Zealot')
  })

  it('falls back for an undefined unitDefId (live mode)', () => {
    expect(unitDisplayName(undefined, units, 'Terran unit')).toBe('Terran unit')
  })

  it('falls back for a unitDefId not present in the catalog', () => {
    expect(unitDisplayName('nope', units, 'Terran unit')).toBe('Terran unit')
  })

  it('falls back for an empty catalog', () => {
    expect(unitDisplayName('marine', {}, 'Terran unit')).toBe('Terran unit')
  })
})

describe('raceFallbackLabel', () => {
  it('returns the per-race generic label', () => {
    expect(raceFallbackLabel('terran')).toBe('Terran unit')
    expect(raceFallbackLabel('protoss')).toBe('Protoss unit')
    expect(raceFallbackLabel('zerg')).toBe('Zerg unit')
  })

  it('returns the neutral fallback for an unrecognized race', () => {
    expect(raceFallbackLabel('nonsense')).toBe('Unit')
  })
})
