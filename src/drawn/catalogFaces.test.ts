import { describe, expect, it } from 'vitest'
import { smallCatalog } from './__fixtures__/smallCatalog'
import { CatalogFaces, unitIdsOn } from './catalogFaces'

const faces = new CatalogFaces(smallCatalog())
const RAYNOR = { race: 'TERRAN', frame: 'RAYNOR' }

describe('faces from the finished rules', () => {
  it('shows a unit with its name in the rules and the look it was given', () => {
    expect(faces.unit('terran_marine')).toMatchObject({
      name: 'Trooper',
      portrait: 'terran_marine',
    })
    expect(faces.unit('terran_spectre')).toEqual({
      name: 'Spectre',
      portrait: 'terran_ghost',
      colour: 40,
    })
  })

  it('names every unit a combat card is for', () => {
    expect(faces.card(1)).toMatchObject({
      kind: 'combat',
      faction: RAYNOR,
      units: [{ name: 'Trooper' }, { name: 'Spectre' }],
      support: false,
      values: { majorAttack: 9, minorAttack: 4, minorHealth: 3, majorHealth: 7 },
      text: 'Gain 1 health.',
    })
  })

  it('a reinforcement card for a kind of unit has the emblem and no values', () => {
    expect(faces.card(2)).toMatchObject({
      units: [{ name: 'Any Flying', portrait: 'RAYNOR' }],
      support: true,
      values: null,
    })
  })

  it('a technology card shows its price, its values and its copies in this edition', () => {
    const face = {
      kind: 'technology',
      name: 'Moon Boots',
      faction: RAYNOR,
      minerals: 3,
      gas: 2,
      units: [{ name: 'Ghost' }],
      values: { majorAttack: 6, minorAttack: 5, minorHealth: 4, majorHealth: 8 },
      staysInPlay: false,
    }
    expect(faces.card(3)).toMatchObject({ ...face, copies: 2 })
    expect(new CatalogFaces(smallCatalog(), false).card(3)).toMatchObject({ ...face, copies: 3 })
  })

  it('a technology that stays in play takes the design of its faction', () => {
    expect(faces.card(6)).toMatchObject({
      faction: { race: 'PROTOSS', frame: 'ALDARIS' },
      staysInPlay: true,
      values: null,
      copies: 1,
    })
    expect(faces.card(6, 'TASSADAR')).toMatchObject({ faction: { frame: 'TASSADAR' } })
  })

  it('an Event and a Leadership card', () => {
    expect(faces.event(7)).toEqual({
      kind: 'event',
      name: 'Meteor Shower',
      stage: 'II',
      text: 'Duck.',
    })
    expect(faces.leadership('KERRIGAN', 'I', 2)).toMatchObject({
      name: 'Early Birds',
      faction: { race: 'ZERG', frame: 'KERRIGAN' },
      start: ['2 Zerglings', '1 Spectre', '1 Transport', '8 Workers'],
    })
  })

  it('a planet with its own borders, moon, colour and connectors', () => {
    expect(faces.planet('umoja')).toEqual({
      kind: 'planet',
      name: 'Umoja',
      layout: { borders: [70, 165, 290], moon: true },
      surface: 'helios',
      colour: 215,
      sides: ['N', 'W'],
      areas: [
        {
          unitLimit: 3,
          who: 'ANY',
          conquestPoints: 0,
          strategic: false,
          resource: { type: 'GAS', amount: 2 },
        },
        { unitLimit: 4, who: 'ANY', conquestPoints: 2, strategic: false, resource: null },
        { unitLimit: 2, who: 'GROUND', conquestPoints: 0, strategic: false, resource: null },
        { unitLimit: 2, who: 'FLYING', conquestPoints: 0, strategic: true, resource: null },
      ],
    })
  })

  it('a resource card only for an area that yields something', () => {
    expect(faces.resource('umoja', 0, true)).toMatchObject({
      type: 'GAS',
      amount: 2,
      depleted: true,
      planet: { name: 'Umoja', surface: 'helios', colour: 215 },
    })
    expect(faces.resource('umoja', 1)).toBeUndefined()
  })

  it('nothing for what the rules don’t have', () => {
    expect(faces.card(99)).toBeUndefined()
    expect(faces.event(99)).toBeUndefined()
    expect(faces.leadership('RAYNOR', 'I', 0)).toBeUndefined()
    expect(faces.planet('atlantis')).toBeUndefined()
    expect(faces.unit('terran_yeti').name).toBe('terran_yeti')
  })

  it('works on rules without any custom look', () => {
    const printed = new CatalogFaces({ ...smallCatalog(), customRules: null })
    expect(printed.planet('umoja')).toMatchObject({
      surface: 'umoja',
      layout: { borders: [0, 90, 180, 270], moon: false },
    })
    expect(printed.unit('terran_spectre').portrait).toBe('terran_spectre')
  })

  it('lists the units pictured on a card', () => {
    const [combat, , technology, , , banner] = smallCatalog().cards!
    expect(unitIdsOn(combat!)).toEqual(['terran_marine', 'terran_spectre'])
    expect(unitIdsOn(technology!)).toEqual(['terran_ghost'])
    expect(unitIdsOn(banner!)).toEqual([])
  })
})
