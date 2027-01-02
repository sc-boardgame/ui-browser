import { afterEach, beforeEach, expect, it } from 'vitest'
import { setCustomPieces } from '../../../engine/customPieces'
import { grantedUnitModelIds, unitModelFor } from './unitModelFor'
import { unitFootprintRadius } from './unitModels'

beforeEach(() =>
  setCustomPieces({
    planets: new Map(),
    unitFigures: new Map([['spectre', 'siegetank']]),
    unitHues: new Map([['spectre', 300]]),
  }),
)
afterEach(() => setCustomPieces(null))

it('a new unit stands on the map like the one it looks like, with its ring', () => {
  const tank = unitModelFor('terran_siege_tank', 'terran')
  const { ring, ...spectre } = unitModelFor('terran_spectre', 'terran')
  expect(spectre).toEqual({ url: tank.url, scale: tank.scale })
  expect(ring).toBe('hsl(300, 90%, 62%)')
  expect(tank.ring).toBeUndefined()
  expect(unitFootprintRadius('spectre')).toBe(unitFootprintRadius('siegetank'))
})

it('a card that gives the new unit shows its figure', () => {
  const given = [{ unitDefId: 'terran_spectre', count: 2 }]
  expect(grantedUnitModelIds(given)).toEqual(['terran_spectre', 'terran_spectre'])
  setCustomPieces(null)
  expect(grantedUnitModelIds(given)).toEqual([])
})
