import { describe, expect, it } from 'vitest'
import type { CatalogIndex, EventCardId } from 'sc-console/core'
import { industrialStrategyCost } from './strategyPayment'

/** A minimal fake `CatalogIndex` — only `eventCardDef` is read by this module, so nothing else on
 *  the real class needs to be stood up. */
function fakeCatalog(defs: Record<number, unknown>): CatalogIndex {
  return {
    eventCardDef: (id: number) => defs[id],
  } as unknown as CatalogIndex
}

const industrialStrategyDef = (over: Record<string, unknown> = {}) => ({
  id: 5,
  printedName: 'Industrial Strategy',
  kind: 'STRATEGY',
  stage: 1,
  keepInPlayArea: true,
  cardText: 'Strategy. Place in your play area…',
  abilities: [],
  strategy: true,
  effects: [
    {
      kind: 'OffersConquestPointForResourceCostAtRegroupingOpen',
      cost: { mineral: 1, gas: 1 },
      conquestPoints: 1,
    },
  ],
  ...over,
})

describe('industrialStrategyCost', () => {
  it("reads the cost off the card's own typed effect — never a literal 1,1", () => {
    const catalog = fakeCatalog({ 5: industrialStrategyDef() })
    expect(industrialStrategyCost(catalog, 5 as EventCardId)).toEqual({
      cost: { crystal: 1, gas: 1 },
      conquestPoints: 1,
    })
  })

  it('renders a DIFFERENT printed cost correctly with zero code changes (the whole point of reading the effect)', () => {
    const catalog = fakeCatalog({
      9: industrialStrategyDef({
        id: 9,
        effects: [
          {
            kind: 'OffersConquestPointForResourceCostAtRegroupingOpen',
            cost: { mineral: 2, gas: 3 },
            conquestPoints: 4,
          },
        ],
      }),
    })
    expect(industrialStrategyCost(catalog, 9 as EventCardId)).toEqual({
      cost: { crystal: 2, gas: 3 },
      conquestPoints: 4,
    })
  })

  it('converts wire mineral/gas to the UI crystal/gas shape', () => {
    const catalog = fakeCatalog({ 5: industrialStrategyDef() })
    const result = industrialStrategyCost(catalog, 5 as EventCardId)
    expect(result?.cost).toEqual({ crystal: 1, gas: 1 })
  })

  it('returns null when the catalog has not loaded yet', () => {
    expect(industrialStrategyCost(undefined, 5 as EventCardId)).toBeNull()
  })

  it('returns null for an unknown card id — never guesses a fallback cost', () => {
    const catalog = fakeCatalog({ 5: industrialStrategyDef() })
    expect(industrialStrategyCost(catalog, 999 as EventCardId)).toBeNull()
  })

  it('returns null when the resolved card carries no matching effect (defensive)', () => {
    const catalog = fakeCatalog({
      12: {
        id: 12,
        printedName: 'Some Other Card',
        kind: 'STRATEGY',
        stage: 1,
        keepInPlayArea: false,
        cardText: '',
        abilities: [],
        strategy: false,
        effects: [{ kind: 'GrantsBonusOrderAtPlanningPhaseOpen' }],
      },
    })
    expect(industrialStrategyCost(catalog, 12 as EventCardId)).toBeNull()
  })

  it('returns null when the matching effect carries no cost (defensive)', () => {
    const catalog = fakeCatalog({
      5: industrialStrategyDef({
        effects: [{ kind: 'OffersConquestPointForResourceCostAtRegroupingOpen' }],
      }),
    })
    expect(industrialStrategyCost(catalog, 5 as EventCardId)).toBeNull()
  })

  it('defaults conquestPoints to 0 when the effect omits it (never throws)', () => {
    const catalog = fakeCatalog({
      5: industrialStrategyDef({
        effects: [
          {
            kind: 'OffersConquestPointForResourceCostAtRegroupingOpen',
            cost: { mineral: 1, gas: 1 },
          },
        ],
      }),
    })
    expect(industrialStrategyCost(catalog, 5 as EventCardId)).toEqual({
      cost: { crystal: 1, gas: 1 },
      conquestPoints: 0,
    })
  })
})
