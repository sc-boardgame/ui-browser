/** The board and the card list of a game with custom rules. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerView } from 'sc-console/core'
import { setCustomPieces } from '../../engine/customPieces'
import { cardId } from '../../engine/types'
import { cardPictures } from '../drawnArt'
import { customCatalog, withUmoja } from './__fixtures__/customCatalog'
import { sampleCatalog, sampleWireView } from './__fixtures__/sampleWireView'
import { engineToUiPlanetId, uiIdForNewPlanet, uiToEnginePlanetId } from './planetIdMap'
import { projectCatalog } from './projectCatalog'
import { projectView } from './projectView'

// The drawing itself has its own test. Without a document nothing gets drawn here.
beforeEach(() => void vi.stubGlobal('document', undefined))
afterEach(() => {
  setCustomPieces(null)
  vi.unstubAllGlobals()
})

/** The sample game with the new planet in place of Vyctor V. */
function viewWithUmoja(): PlayerView {
  const text = JSON.stringify(sampleWireView()).replaceAll('vyctor_v', 'umoja_prime')
  const view = JSON.parse(text) as PlayerView
  view.state.planets.find(({ key }) => key === 'umoja_prime')!.value.depletion = [
    'NONE',
    'NONE',
    'NONE',
    'NONE',
  ]
  return view
}

describe('a new planet', () => {
  it('stands on the map with its own areas and connectors', () => {
    const { view } = projectView(viewWithUmoja(), withUmoja())
    const planet = view.planets.find(({ id }) => id === 'umoja_prime')!
    expect(planet).toMatchObject({
      areaCount: 4,
      modelUrl: 'drawn-world:R+moon',
      layout: { borders: [70, 165, 290], moon: true },
    })
    expect(planet.areas).toHaveLength(4)
    expect(view.planets.map(({ id }) => id).sort()).toEqual(['bhekarro', 'tarsonis', 'umoja_prime'])
    expect(view.connections).toContainEqual(['bhekarro', 'umoja_prime'])
  })

  it('is listed with a tile that is still empty', () => {
    const { planetsMeta } = projectCatalog(withUmoja(), false)
    expect(planetsMeta['umoja_prime' as keyof typeof planetsMeta]).toMatchObject({
      name: 'Umoja Prime',
      faceArt: '',
    })
  })

  it('has an id of its own in both directions, only in this game', () => {
    projectView(viewWithUmoja(), withUmoja())
    expect(engineToUiPlanetId('umoja_prime')).toBe('umoja_prime')
    expect(uiToEnginePlanetId('umoja_prime')).toBe('umoja_prime')
    projectView(sampleWireView(), sampleCatalog())
    expect(engineToUiPlanetId('umoja_prime')).toBeUndefined()
    expect(uiToEnginePlanetId('umoja_prime')).toBeUndefined()
  })

  it('never takes the ui id of a printed planet', () => {
    // The ui calls the printed Bhekar Ro "bhekarro".
    expect(uiIdForNewPlanet('bhekarro')).toBe('new-bhekarro')
    expect(uiIdForNewPlanet('umoja_prime')).toBe('umoja_prime')
  })
})

describe('the card list', () => {
  const printed = projectCatalog(sampleCatalog(), false)

  it('takes the picture from a changed card and leaves the others', () => {
    const { cards } = projectCatalog(customCatalog({ changed: { cards: [30] } }), false)
    expect(printed.cards[cardId(30)]!.art).toMatch(/^\/assets\/cards\//)
    expect(cards[cardId(30)]!.art).toBeUndefined()
    expect(cards[cardId(31)]!.art).toBe(printed.cards[cardId(31)]!.art)
  })

  it('says how many cards a defender draws only where that changed', () => {
    const drawing = (protoss: number) =>
      customCatalog({
        edit: (raw) => {
          raw.ruleNumbers = {
            combatCardsDrawnDefending: 1,
            combatCardsDrawnDefendingProtoss: protoss,
          }
        },
      })
    expect(projectCatalog(drawing(3), false).defendingDraw).toBeUndefined()
    expect(projectCatalog(drawing(4), false).defendingDraw).toEqual({ protoss: 4, others: 1 })
  })

  it('is the printed one, word for word, when the custom rules change nothing', () => {
    expect(projectCatalog(customCatalog(), false)).toEqual(printed)
  })
})

it('the board of custom rules that change nothing is the printed board', () => {
  expect(projectView(sampleWireView(), customCatalog())).toEqual(
    projectView(sampleWireView(), sampleCatalog()),
  )
})

it("draws the planets on the map, the hand and then the rest of the player's own deck first", () => {
  const catalog = customCatalog({
    edit: (raw) => {
      raw.factionCardPool = [
        { id: 'KERRIGAN', value: [70] },
        { id: 'RAYNOR', value: [30, 31] },
      ]
    },
  })
  const hurry = vi.spyOn(cardPictures(catalog, false), 'hurry').mockImplementation(() => {})
  const wire = sampleWireView()
  wire.state.ruleset.broodWar = false
  projectView(wire, catalog)
  const [planets, cards] = hurry.mock.calls[0]!
  expect(planets).toContain('tarsonis')
  expect(cards).toEqual([8, 15, 30, 31])
  hurry.mockRestore()
})
