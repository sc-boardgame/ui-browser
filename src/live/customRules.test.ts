import { afterEach, describe, expect, it } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson } from 'sc-console/core'
import { planetEntry, setCustomPieces, unitFigure, unitRing } from '../engine/customPieces'
import { PLANET_MANIFEST_BY_ID } from '../engine/fixtures/planetManifest'
import { applyCustomRules } from './customRules'
import {
  addSpectre,
  customCatalog,
  withUmoja,
  type CustomOptions,
} from './projection/__fixtures__/customCatalog'
import { sampleCatalog } from './projection/__fixtures__/sampleWireView'
import { uiEventCardId, uiLeadershipCardId } from './projection/uiCardIds'

afterEach(() => setCustomPieces(null))

const apply = (options: CustomOptions, broodWar = false) =>
  applyCustomRules(customCatalog(options), broodWar)!
const keys = (options: CustomOptions, broodWar = false) =>
  [...apply(options, broodWar).faces.keys()].sort()

describe('printed rules', () => {
  it('change nothing, with or without an empty customRules field', () => {
    expect(applyCustomRules(sampleCatalog(), false)).toBeNull()
    const raw = { ...sampleCatalog().raw, customRules: null } as unknown as CatalogJson
    expect(applyCustomRules(new CatalogIndex(raw), true)).toBeNull()
    expect(planetEntry('tarsonis')).toBe(PLANET_MANIFEST_BY_ID.get('tarsonis'))
    expect(unitFigure('marine')).toBe('marine')
    expect(unitRing('marine')).toBeUndefined()
  })

  it('forget the pieces of a game with custom rules that was open before', () => {
    applyCustomRules(withUmoja(), false)
    expect(planetEntry('umoja_prime')).toBeDefined()
    applyCustomRules(sampleCatalog(), false)
    expect(planetEntry('umoja_prime')).toBeUndefined()
  })
})

describe('cards', () => {
  it('custom rules that change no card draw none', () => expect(keys({})).toEqual([]))

  it('only the changed ones are drawn', () => {
    expect(keys({ changed: { cards: [30], eventCards: [20] } })).toEqual([
      `card ${uiEventCardId(20)}`,
      'card 30',
    ])
  })

  it('a card for a renamed or a new unit is drawn although the card itself is unchanged', () => {
    const forUnit = (unit: string) => (raw: { cards: { id: number; matchingUnits: unknown }[] }) =>
      (raw.cards.find(({ id }) => id === 30)!.matchingUnits = { kind: 'Specific', units: [unit] })
    expect(keys({ edit: forUnit('terran_marine') })).toEqual([])
    expect(
      keys({
        edit: (raw) => {
          forUnit('terran_marine')(raw)
          raw.units[0].printedName = 'Trooper'
        },
      }),
    ).toEqual(['card 30'])
    expect(
      keys({
        edit: (raw) => {
          addSpectre(raw)
          forUnit('terran_spectre')(raw)
        },
      }),
    ).toEqual(['card 30'])
  })

  it('one more copy of a printed card shares its scan', () => {
    const { faces, copyOf } = apply({
      changed: { cards: [400], eventCards: [401] },
      edit: (raw) => {
        raw.cards.push({ ...raw.cards.find((card: { id: number }) => card.id === 30), id: 400 })
        raw.factionCardPool[0].value.push(400)
        raw.eventCards.push({ ...raw.eventCards[0], id: 401 })
      },
    })
    expect(faces.size).toBe(0)
    expect([...copyOf]).toEqual([
      [uiEventCardId(401), uiEventCardId(5)],
      [400, 30],
    ])
  })

  it('cards of the other edition are left out', () => {
    const options: CustomOptions = {
      changed: { cards: [30] },
      edit: (raw) => {
        raw.cards.find((card: { id: number }) => card.id === 30).availability = 'BROOD_WAR_ONLY'
      },
    }
    expect(keys(options, false)).toEqual([])
    expect(keys(options, true)).toEqual(['card 30'])
  })

  it('a Leadership card is drawn when it changed or its starting units did', () => {
    const edit = (units: string[]) => (raw: Parameters<typeof addSpectre>[0]) => {
      addSpectre(raw)
      raw.leadershipCards.push({
        id: { faction: 'RAYNOR', stage: 'I', index: 1 },
        faction: 'RAYNOR',
        stage: 'I',
        printedName: 'Early Birds',
        cardText: '',
        startingUnits: units,
      })
    }
    const key = `card ${uiLeadershipCardId('RAYNOR', 'I', 1)}`
    const id = { faction: 'RAYNOR', stage: 'I', index: 1 } as const
    expect(keys({ edit: edit(['terran_marine']) })).toEqual([])
    expect(keys({ edit: edit(['terran_spectre']) })).toEqual([key])
    expect(
      keys({ edit: edit(['terran_marine']), changed: { leadershipCards: [{ ...id }] } }),
    ).toEqual([key])
  })
})

describe('planets', () => {
  it('a new planet is known to the map, with its own areas', () => {
    const { faces } = applyCustomRules(withUmoja(), false)!
    expect([...faces.keys()]).toEqual([
      'planet umoja_prime',
      'resource umoja_prime 0',
      'resource umoja_prime 0 depleted',
    ])
    expect(planetEntry('umoja_prime')).toMatchObject({
      id: 'umoja_prime',
      directions: ['R'],
      areaCount: 4,
      modelUrl: 'drawn-world:R+moon',
      custom: {
        engineId: 'umoja_prime',
        layout: { borders: [70, 165, 290], moon: true },
        looksLike: 'helios',
        resources: ['GAS', null, null, null],
      },
    })
  })

  it('a printed planet is drawn for a new name, look, area or yield, and stays printed otherwise', () => {
    expect(keys({ changed: { planets: ['tarsonis'] } })).toEqual(['planet tarsonis'])
    expect(keys({ planetLooks: { tarsonis: { colour: 20 } } })).toContain('planet tarsonis')
    const yields = keys({ changed: { resourceCards: [{ planet: 'bhekar_ro', areaIndex: 1 }] } })
    expect(yields).toEqual([
      'planet bhekarro',
      'resource bhekarro 1',
      'resource bhekarro 1 depleted',
    ])
    expect(planetEntry('tarsonis')).toBe(PLANET_MANIFEST_BY_ID.get('tarsonis'))
  })

  it('a renamed planet gets new resource cards, for they show its name', () => {
    const drawn = keys({
      changed: { planets: ['tarsonis'] },
      edit: (raw) => (raw.planets[0].printedName = 'New Tarsonis'),
    })
    expect(drawn.filter((key) => key.startsWith('resource tarsonis'))).toHaveLength(6)
  })

  it('the tile fills its picture, because the map’s model cuts it out', () => {
    const face = applyCustomRules(withUmoja(), false)!.faces.get('planet umoja_prime')
    expect(face).not.toHaveProperty('sides')
  })
})

describe('units', () => {
  it('a new unit uses the figure of the unit it looks like, with a ring in its colour', () => {
    apply({
      edit: addSpectre,
      unitLooks: { terran_spectre: { looksLike: 'terran_siege_tank', colour: 300 } },
    })
    expect(unitFigure('spectre')).toBe('siegetank')
    expect(unitRing('spectre')).toContain('300')
    expect(unitFigure('marine')).toBe('marine')
  })

  it('without a look it uses the figure its race is known for', () => {
    apply({ edit: addSpectre })
    expect(unitFigure('spectre')).toBe('marine')
    expect(unitRing('spectre')).toBeUndefined()
  })
})

it('asks nothing twice for the same catalog, but does for the other edition', () => {
  const catalog = withUmoja()
  const first = applyCustomRules(catalog, false)
  expect(applyCustomRules(catalog, false)).toBe(first)
  expect(applyCustomRules(catalog, true)).not.toBe(first)
})
