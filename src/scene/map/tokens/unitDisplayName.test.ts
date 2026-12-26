import { describe, it, expect } from 'vitest'
import type { BuildingTrack, Race } from '../../../engine/types'
import { unitDefId } from '../../../engine/types'
import { buildUnitNameMap, prettifyUnitDefId, unitDisplayName } from './unitDisplayName'

function track(buildingName: string, units: { unitDefId: string; name: string }[]): BuildingTrack {
  return {
    track: 'FIRST',
    buildingName,
    units: units.map((u) => ({
      ...u,
      unitDefId: unitDefId(u.unitDefId),
      cost: { crystal: 0, gas: 0 },
      level: 1,
    })),
  }
}

const buildTracks: Record<Race, BuildingTrack[]> = {
  terran: [track('Barracks', [{ unitDefId: 'marine', name: 'Marine' }])],
  protoss: [track('Gate', [{ unitDefId: 'dragoon', name: 'Dragoon' }])],
  zerg: [track('Spawning Pool', [{ unitDefId: 'hydralisk', name: 'Hydralisk' }])],
}

describe('buildUnitNameMap', () => {
  it('flattens every race track into one bare-id -> name map', () => {
    const map = buildUnitNameMap(buildTracks)
    expect(map.get('marine')).toBe('Marine')
    expect(map.get('dragoon')).toBe('Dragoon')
    expect(map.get('hydralisk')).toBe('Hydralisk')
    expect(map.size).toBe(3)
  })

  it('an earlier race track wins over a later one claiming the same id', () => {
    const clashing: Record<Race, BuildingTrack[]> = {
      terran: [track('Barracks', [{ unitDefId: 'dup', name: 'First' }])],
      protoss: [track('Gate', [{ unitDefId: 'dup', name: 'Second' }])],
      zerg: [],
    }
    expect(buildUnitNameMap(clashing).get('dup')).toBe('First')
  })
})

describe('unitDisplayName', () => {
  const nameMap = buildUnitNameMap(buildTracks)
  const catalogUnits = {
    marine: { name: 'Marine (catalog)' },
    onlyincatalog: { name: 'Only In Catalog' },
  }

  it('resolves a protoss unit from buildTracks (not a race label)', () => {
    expect(unitDisplayName('dragoon', nameMap, catalogUnits)).toBe('Dragoon')
  })

  it('resolves a zerg unit from buildTracks (not a race label)', () => {
    expect(unitDisplayName('hydralisk', nameMap, catalogUnits)).toBe('Hydralisk')
  })

  it('prefers buildTracks over catalogUnits when both carry the id', () => {
    expect(unitDisplayName('marine', nameMap, catalogUnits)).toBe('Marine')
  })

  it('falls back to catalogUnits when buildTracks misses', () => {
    expect(unitDisplayName('onlyincatalog', nameMap, catalogUnits)).toBe('Only In Catalog')
  })

  it('prettifies an unrecognized unitDefId rather than returning a race label', () => {
    expect(unitDisplayName('darktemplar', nameMap, catalogUnits)).toBe('Darktemplar')
  })

  it('prettifies with no catalogUnits argument at all', () => {
    expect(unitDisplayName('zealot', nameMap)).toBe('Zealot')
  })

  it('falls back to the neutral "Unit" only when unitDefId is genuinely undefined', () => {
    expect(unitDisplayName(undefined, nameMap, catalogUnits)).toBe('Unit')
  })
})

describe('prettifyUnitDefId', () => {
  it('capitalizes the first letter', () => {
    expect(prettifyUnitDefId('darktemplar')).toBe('Darktemplar')
  })

  it('round-trips an empty string', () => {
    expect(prettifyUnitDefId('')).toBe('')
  })
})
