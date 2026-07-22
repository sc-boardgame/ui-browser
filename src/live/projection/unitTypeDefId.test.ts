import { describe, it, expect } from 'vitest'
import { wireUnitTypeToDefId } from './unitTypeDefId'

describe('wireUnitTypeToDefId', () => {
  it('strips the race prefix and removes underscores', () => {
    expect(wireUnitTypeToDefId('terran_marine')).toBe('marine')
    expect(wireUnitTypeToDefId('zerg_zergling')).toBe('zergling')
    expect(wireUnitTypeToDefId('zerg_hydralisk')).toBe('hydralisk')
    expect(wireUnitTypeToDefId('terran_siege_tank')).toBe('siegetank')
    expect(wireUnitTypeToDefId('protoss_high_templar')).toBe('hightemplar')
    expect(wireUnitTypeToDefId('terran_science_vessel')).toBe('sciencevessel')
    expect(wireUnitTypeToDefId('protoss_dark_templar')).toBe('darktemplar')
    expect(wireUnitTypeToDefId('zerg_infested_terran')).toBe('infestedterran')
  })

  it('is robust to either underscore convention for compound names', () => {
    expect(wireUnitTypeToDefId('terran_siegetank')).toBe('siegetank')
    expect(wireUnitTypeToDefId('terran_siege_tank')).toBe('siegetank')
  })

  it('leaves an already-bare input unchanged', () => {
    expect(wireUnitTypeToDefId('marine')).toBe('marine')
  })

  it('handles an unknown prefix by leaving it, minus underscores', () => {
    expect(wireUnitTypeToDefId('random_thing')).toBe('randomthing')
  })

  it('lowercases the input', () => {
    expect(wireUnitTypeToDefId('TERRAN_MARINE')).toBe('marine')
  })
})
