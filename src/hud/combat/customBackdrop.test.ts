import { afterEach, describe, expect, it } from 'vitest'
import { planetEntry, setCustomPieces, type PlanetEntry } from '../../engine/customPieces'
import {
  COMBAT_BACKDROP_FILES,
  COMBAT_BACKDROP_TABLE,
  combatBackdropArt,
} from './combatBackdropArt'

const showPlanet = (looksLike: string, resources: ('MINERAL' | 'GAS' | null)[]) =>
  setCustomPieces({
    planets: new Map([
      [
        'umoja',
        {
          ...planetEntry('tarsonis')!,
          id: 'umoja',
          custom: { engineId: 'umoja', looksLike, resources, layout: { borders: [], moon: false } },
        } as PlanetEntry,
      ],
    ]),
    unitFigures: new Map(),
    unitHues: new Map(),
  })
afterEach(() => setCustomPieces(null))

describe('the battlefield on a planet with own areas', () => {
  it.each([...Object.keys(COMBAT_BACKDROP_TABLE), 'nowhere'])(
    'exists for every kind of area on a planet like %s',
    (looksLike) => {
      showPlanet(looksLike, ['MINERAL', 'GAS', null])
      for (const area of [0, 1, 2]) {
        const file = combatBackdropArt('umoja', area)?.split('/').at(-1)
        expect(COMBAT_BACKDROP_FILES).toContain(file)
      }
    },
  )

  it('follows what the area yields, not its number', () => {
    showPlanet('nowhere', ['GAS', 'MINERAL'])
    expect(combatBackdropArt('umoja', 0)).toContain('desert_gas')
    expect(combatBackdropArt('umoja', 1)).toContain('desert_minerals')
    expect(combatBackdropArt('umoja', 5)).toBeNull()
  })
})
