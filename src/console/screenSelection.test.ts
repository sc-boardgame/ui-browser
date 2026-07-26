import { describe, expect, it } from 'vitest'
import type { Frame, PlayerView } from 'sc-console/core'
import { defaultScreen } from './screenSelection'

/** A minimal fake view — `defaultScreen` only reads `state.flow.stack`, so every other
 *  `PlayerView` field is filler (mirrors consoleStore.test.ts's `makeView` fixture shape). */
function makeView(stack: Frame[]): PlayerView {
  return {
    player: 'player1',
    state: {
      flow: { round: 1, firstPlayer: 'player1', turnOrder: ['player1'], stack },
      rng: {},
      ruleset: { broodWar: false, variants: [] },
      players: [],
      planets: [],
      routes: [],
      units: [],
      orders: [],
      orderStacks: [],
      bases: [],
      transports: [],
      resourceCards: [],
      eventCards: [],
      eventDeck: [],
    },
    orderStacks: [],
    drawnEventCardCounts: [],
    handSizes: [],
    combatCardDrawPileSizes: [],
    technologyDeckSizes: [],
    eventDeckSize: 0,
  }
}

const battleFrame: Frame = {
  '@kind': 'BattleFrame',
  step: 'ESTABLISH_SKIRMISHES',
  awaiting: null,
  order: 'o1' as never,
  planet: 'p1' as never,
  areaIndex: 0,
  attacker: 'player1',
  defender: 'player2',
  skirmishes: [],
  pending: null,
  battleWideDetector: [],
  triggeredSplash: [],
  battleWideBonus: [],
  mustPlayCardsFirstFaceUp: null,
  pendingAdaptiveDraw: null,
}

const setupFrame: Frame = {
  '@kind': 'SetupFrame',
  step: 'PLACE_STARTING_FORCES',
  pendingBaseDecision: null,
  pendingZAxisRoutePlacement: [],
}

const planningFrame: Frame = {
  '@kind': 'PlanningFrame',
  pending: [],
  pendingPreemptiveActionChoices: [],
  pendingUnexpectedActionChoices: [],
}

describe('defaultScreen', () => {
  it('returns board when there is no view yet', () => {
    expect(defaultScreen(undefined)).toBe('board')
  })

  it('returns board for an empty flow stack', () => {
    expect(defaultScreen(makeView([]))).toBe('board')
  })

  it('returns board when the top frame is a plain PlanningFrame', () => {
    expect(defaultScreen(makeView([planningFrame]))).toBe('board')
  })

  it('returns battle when the top frame is a BattleFrame', () => {
    // `stack`'s head is the frame CURRENTLY being resolved (rulesEngine/docs/api-reference.md
    // §8.2; `topFrame`/`findFrame` in sc-console/core read head-to-tail) — battleFrame is
    // topmost here because it is FIRST in the array, not last.
    expect(defaultScreen(makeView([battleFrame, planningFrame]))).toBe('battle')
  })

  it('returns setup when a SetupFrame is on the stack (even if not on top)', () => {
    expect(defaultScreen(makeView([setupFrame, planningFrame]))).toBe('setup')
  })

  it('prefers battle over setup when both are on the stack (battle is topmost)', () => {
    // Same head = current-frame convention as above — battleFrame first means battleFrame is on
    // top.
    expect(defaultScreen(makeView([battleFrame, setupFrame]))).toBe('battle')
  })
})
