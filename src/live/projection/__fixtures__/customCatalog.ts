/** The sample catalog with invented custom rules on top: a new unit, a new planet, changed cards. */
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson } from 'sc-console/core'
import type { CustomRulesJson } from '../../customRules'
import { sampleCatalog } from './sampleWireView'

type Json = ReturnType<typeof JSON.parse>

export interface CustomOptions {
  changed?: Partial<CustomRulesJson['changed']>
  planetLooks?: CustomRulesJson['planetLooks']
  unitLooks?: CustomRulesJson['unitLooks']
  /** Changes the rest of the catalog in place. */
  edit?: (raw: Json) => void
}

const NOTHING = {
  cards: [],
  eventCards: [],
  leadershipCards: [],
  units: [],
  planets: [],
  resourceCards: [],
}

export function customCatalog(options: CustomOptions = {}): CatalogIndex {
  const raw = structuredClone(sampleCatalog().raw) as Json
  raw.customRules = {
    names: ['Moon Rules'],
    changed: { ...NOTHING, ...options.changed },
    planetLooks: options.planetLooks ?? {},
    unitLooks: options.unitLooks ?? {},
  }
  options.edit?.(raw)
  return new CatalogIndex(raw as CatalogJson)
}

export const addSpectre = (raw: Json): void => {
  raw.units.push({ ...raw.units[0], id: 'terran_spectre', printedName: 'Spectre' })
}

/** A planet with four areas, the last one on a moon. */
export const addUmoja = (raw: Json): void => {
  const area = (unitLimit: number) => ({
    unitLimit,
    restriction: 'ANY',
    strategic: false,
    conquestPoints: 1,
  })
  raw.planets.push({
    id: 'umoja_prime',
    printedName: 'Umoja Prime',
    areas: [area(3), area(4), area(2), area(1)],
    connectorSides: ['EAST'],
    availability: 'BOTH',
  })
  raw.resourceCards.push({
    id: { kind: 'AreaResourceCardId', planet: 'umoja_prime', areaIndex: 0 },
    type: 'GAS',
    capacity: 2,
  })
}

export const UMOJA_LOOK = { borders: [70, 165, 290], moon: true, looksLike: 'helios', colour: 215 }

export const withUmoja = (): CatalogIndex =>
  customCatalog({
    changed: {
      planets: ['umoja_prime'],
      resourceCards: [{ planet: 'umoja_prime', areaIndex: 0 }],
    },
    planetLooks: { umoja_prime: UMOJA_LOOK },
    edit: addUmoja,
  })
