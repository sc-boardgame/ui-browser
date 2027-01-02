/** Playtest of 2027-01-02: orders on Erebus Station stayed ordinary in the Build window although
 *  the player held its strategic area. */
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson, PlayerView, Unit } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import { buildSpecialOrderInfo } from '../buildStepFlow'
import cards from './__fixtures__/battleEffectCards.json'
import { openOrderSpecialSource } from './specialOrder'

const catalog = new CatalogIndex(cards as unknown as CatalogJson, { broodWar: true })
const PLANET = 'hydrax'
const STRATEGIC_AREA = 3

const unit = (owner: string, areaIndex = STRATEGIC_AREA, planet = PLANET): Unit => ({
  id: { owner, type: 'terran_marine', index: 0 },
  location: { '@kind': 'InArea', planet, areaIndex },
  mindControlledBy: null,
  heroFrom: null,
})

function view(kind: string, { units = [] as Unit[], base = '', special = false } = {}): PlayerView {
  const order = { owner: 'me', type: 'BUILD', special, index: 0 }
  return {
    player: 'me',
    state: {
      flow: {
        stack: [
          { '@kind': kind, step: 'UPGRADES', order, planet: PLANET, specialDiscountUsed: false },
          { '@kind': 'ExecutionFrame', revealed: order, starTreatedAsSpecial: false },
        ],
      },
      units: units.map((value) => ({ key: value.id, value })),
      bases: base
        ? [{ key: {}, value: { id: { owner: base }, planet: PLANET, areaIndex: STRATEGIC_AREA } }]
        : [],
    },
  } as unknown as PlayerView
}

describe('openOrderSpecialSource', () => {
  it.each(['BuildFrame', 'MobilizeFrame', 'ResearchFrame'])(
    'makes an ordinary order special on a planet whose strategic area I hold (%s)',
    (kind) => {
      expect(openOrderSpecialSource(view(kind, { units: [unit('me')] }), catalog)).toBe(
        'STRATEGIC_AREA',
      )
      expect(openOrderSpecialSource(view(kind, { base: 'me' }), catalog)).toBe('STRATEGIC_AREA')
    },
  )

  it('needs control of that very area', () => {
    const source = (units: Unit[], base = '') =>
      openOrderSpecialSource(view('BuildFrame', { units, base }), catalog)
    expect(source([])).toBeNull()
    expect(source([unit('me', 1)])).toBeNull()
    expect(source([unit('me', STRATEGIC_AREA, 'char')])).toBeNull()
    expect(source([unit('them')])).toBeNull()
    expect(source([unit('me'), unit('them')])).toBeNull()
    expect(source([unit('me')], 'them')).toBeNull()
  })

  it('knows a golden token anywhere, even before the catalog is there', () => {
    expect(openOrderSpecialSource(view('BuildFrame', { special: true }), undefined)).toBe('ORDER')
  })
})

it('offers the discount in the Build window', () => {
  expect(buildSpecialOrderInfo(view('BuildFrame', { units: [unit('me')] }), catalog)).toEqual({
    special: 'STRATEGIC_AREA',
    discountUsed: false,
  })
})
