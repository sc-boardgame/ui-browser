/** Invented rules with one of everything that can be drawn. */
import type { DrawableCatalog } from '../catalogFaces'

const area = (unitLimit: number, more: object = {}) => ({
  unitLimit,
  restriction: 'ANY',
  strategic: false,
  conquestPoints: 0,
  ...more,
})

export const smallCatalog = (): DrawableCatalog => ({
  units: [
    { id: 'terran_marine', printedName: 'Trooper' },
    { id: 'terran_ghost', printedName: 'Ghost' },
    { id: 'terran_spectre', printedName: 'Spectre' },
    { id: 'zerg_zergling', printedName: 'Zergling' },
  ],
  cards: [
    {
      id: 1,
      kind: 'Standard',
      printedName: 'Terran Combat 1',
      cardText: 'Gain 1 health.',
      matchingUnits: { kind: 'Specific', units: ['terran_marine', 'terran_spectre'] },
      ...{ majorAttack: 9, minorAttack: 4, minorHealth: 3, majorHealth: 7 },
    },
    {
      id: 2,
      kind: 'Reinforcement',
      printedName: 'Rescue',
      cardText: 'Everybody lives.',
      matchingUnits: { kind: 'OfType', type: 'FLYING' },
      matchesSupportUnits: true,
    },
    ...[3, 4, 5].map((id) => ({
      id,
      kind: 'TechnologyCard',
      printedName: 'Moon Boots',
      techName: 'Moon Boots',
      cardText: 'Jump.',
      cost: { mineral: 3, gas: 2 },
      outcome: {
        kind: 'JoinsCombatDeckAsStandard',
        matchingUnits: { kind: 'Specific', units: ['terran_ghost'] },
        ...{ majorAttack: 6, minorAttack: 5, minorHealth: 4, majorHealth: 8 },
      },
      availability: id === 5 ? 'BASE_ONLY' : 'BOTH',
    })),
    {
      id: 6,
      kind: 'TechnologyCard',
      printedName: 'Big Banner',
      techName: 'Big Banner',
      cardText: 'Wave.',
      cost: { mineral: 1, gas: 0 },
      outcome: { kind: 'PermanentPlayAreaEffect' },
    },
  ],
  factionCardPool: [
    { id: 'RAYNOR', value: [1, 2, 3, 4, 5] },
    { id: 'ALDARIS', value: [6] },
  ],
  eventCards: [{ id: 7, printedName: 'Meteor Shower', stage: 'II', cardText: 'Duck.' }],
  leadershipCards: [
    {
      id: { faction: 'KERRIGAN', stage: 'I', index: 2 },
      printedName: 'Early Birds',
      cardText: 'Up at dawn.',
      startingUnits: ['zerg_zergling', 'terran_spectre', 'zerg_zergling'],
      startingWorkers: 8,
      startingTransports: 1,
    },
  ],
  planets: [
    {
      id: 'umoja',
      printedName: 'Umoja',
      connectorSides: ['NORTH', 'WEST'],
      areas: [
        area(3),
        area(4, { conquestPoints: 2 }),
        area(2, { restriction: 'GROUND_ONLY' }),
        area(2, { restriction: 'FLYING_ONLY', strategic: true }),
      ],
    },
  ],
  resourceCards: [{ id: { planet: 'umoja', areaIndex: 0 }, type: 'GAS', capacity: 2 }],
  customRules: {
    planetLooks: {
      umoja: { borders: [70, 165, 290], moon: true, looksLike: 'helios', colour: 215 },
    },
    unitLooks: { terran_spectre: { looksLike: 'terran_ghost', colour: 40 } },
  },
})
