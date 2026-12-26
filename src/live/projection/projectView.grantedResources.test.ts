/**
 * Leadership-granted permanent resource fields (Brood War: Endless Hunger, Orbital Platform). A
 * chosen card whose first effect is `GrantsPermanentResources` adds permanent resources numbered
 * after the catalog's base pair, exactly as the engine's `LeadershipChoiceQuery
 * .grantedPermanentResources` numbers them; each becomes its own resource field in the local
 * player's resource overview and counts toward every player's card readout.
 */
import { describe, expect, it } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson, PlayerView } from 'sc-console/core'
import { projectView } from './projectView'
import { sampleCatalog, sampleWireView } from './__fixtures__/sampleWireView'

const ENDLESS_HUNGER = { faction: 'RAYNOR', stage: 'I', index: 1 } as const

function catalogWithEndlessHunger(): CatalogIndex {
  const raw = structuredClone(sampleCatalog().raw) as CatalogJson
  raw.leadershipCards = [
    {
      id: ENDLESS_HUNGER,
      faction: 'RAYNOR',
      stage: 'I',
      printedName: 'Endless Hunger',
      startingUnits: [],
      startingWorkers: 9,
      startingTransports: 1,
      cardText: 'add the following to your permanent resources. (1 mineral, 1 gas)',
      specialVictoryTrait: false,
      heroTrait: false,
      keepInPlayArea: true,
      effects: [
        {
          kind: 'GrantsPermanentResources',
          resources: [
            { type: 'MINERAL', capacity: 1 },
            { type: 'GAS', capacity: 1 },
          ],
        },
      ],
    },
  ] as unknown as CatalogJson['leadershipCards']
  return new CatalogIndex(raw)
}

/** raynor chose Endless Hunger and has one worker on its granted gas field (index 3). */
function viewWithGrant(): PlayerView {
  const view = sampleWireView()
  const raynor = view.state.players.find((p) => p.key === 'raynor')!.value
  raynor.chosenLeadershipCards = [ENDLESS_HUNGER] as unknown as typeof raynor.chosenLeadershipCards
  raynor.workerPool.working.push({
    key: { '@kind': 'PermanentResourceId', owner: 'raynor', index: 3 },
    value: 1,
  })
  return view
}

describe('projectView — Leadership-granted permanent resource fields', () => {
  it('adds one field per granted resource, after the default headers', () => {
    const cards = projectView(viewWithGrant(), catalogWithEndlessHunger()).view.localPlayer
      .resourceCards
    const granted = cards.filter((c) => c.grantedBy !== undefined)
    expect(granted).toEqual([
      expect.objectContaining({
        id: 'granted-2',
        type: 'crystal',
        value: 1,
        workersPlaced: 0,
        isDefault: true,
        grantedBy: 'Endless Hunger',
        art: '/assets/resources/crystal-blank.png',
      }),
      expect.objectContaining({
        id: 'granted-3',
        type: 'gas',
        value: 1,
        workersPlaced: 1,
        isDefault: true,
        grantedBy: 'Endless Hunger',
        art: '/assets/resources/gas-blank.png',
      }),
    ])
  })

  it('keeps workers on a granted field off the default headers', () => {
    const byId = new Map(
      projectView(viewWithGrant(), catalogWithEndlessHunger()).view.localPlayer.resourceCards.map(
        (c) => [c.id, c],
      ),
    )
    expect(byId.get('default-crystal')?.workersPlaced).toBe(3)
    expect(byId.get('default-gas')?.workersPlaced).toBe(1)
  })

  it('pays a granted field with its own PermanentResourceId index', () => {
    const { index } = projectView(viewWithGrant(), catalogWithEndlessHunger())
    expect(index.resourceCardIdByUiId.get('granted-2')).toEqual({
      '@kind': 'PermanentResourceId',
      owner: 'raynor',
      index: 2,
    })
    expect(index.resourceCardIdByUiId.get('granted-3')).toEqual({
      '@kind': 'PermanentResourceId',
      owner: 'raynor',
      index: 3,
    })
  })

  it('counts granted fields in the player card readout', () => {
    const base = projectView(sampleWireView(), sampleCatalog()).view.players.find(
      (p) => p.id === 'raynor',
    )!
    const granted = projectView(viewWithGrant(), catalogWithEndlessHunger()).view.players.find(
      (p) => p.id === 'raynor',
    )!
    // +1 free crystal; the granted gas field (capacity 1) already has its one worker.
    expect(granted.resources?.crystal.available).toBe(base.resources!.crystal.available + 1)
    expect(granted.resources?.gas.available).toBe(base.resources!.gas.available)
  })

  it('adds nothing without a granting card', () => {
    const cards = projectView(sampleWireView(), catalogWithEndlessHunger()).view.localPlayer
      .resourceCards
    expect(cards.some((c) => c.grantedBy !== undefined)).toBe(false)
  })
})
