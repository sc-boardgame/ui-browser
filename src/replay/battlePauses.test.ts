import { describe, expect, it } from 'vitest'
import type { PlayerView } from 'sc-console/core'
import type { Catalog } from '../engine/types'
import { projectBattle } from '../live/projection/projectBattle'
import { boardsOf, type JsonDelta, type RecordedStep } from './recording'

const skirmishPause = {
  '@kind': 'SkirmishResolution',
  skirmishIndex: 0,
  awaitingCancelReplacement: [],
  awaitingTargetChoice: ['ATTACKER'],
  awaitingCloakWithdrawal: [],
  awaitingAbilityChoice: null,
  awaitingRechargeChoice: null,
}

const start = {
  player: 'player1',
  handSizes: [],
  state: {
    players: [],
    units: [],
    flow: {
      round: 3,
      stack: [
        {
          '@kind': 'BattleFrame',
          step: 'START_OF_BATTLE_ABILITIES',
          awaiting: 'ATTACKER',
          order: { owner: 'player2', type: 'MOBILIZE', special: false, index: 0 },
          planet: 'torus',
          areaIndex: 1,
          attacker: 'player2',
          defender: 'player1',
          skirmishes: [],
          pending: null,
          battleWideDetector: [],
          triggeredSplash: [],
          mustPlayCardsFirstFaceUp: null,
          pendingAdaptiveDraw: null,
        },
      ],
    },
  },
} as unknown as PlayerView

/** A step that changes nothing but what the battle waits for, as the server records it. */
const pause = (seq: number, delta: JsonDelta): RecordedStep => ({
  seq,
  actor: 'player2',
  events: [],
  delta: [1, { state: [1, { flow: [1, { stack: [2, 1, { 0: [1, { pending: delta }] }] }] }] }],
})

const skirmishFields = Object.keys(skirmishPause).filter((field) => field !== '@kind')

describe('a replayed battle', () => {
  it('can be shown at every kind of decision it paused for', () => {
    const boards = boardsOf({
      format: 1,
      player: 'player1',
      start,
      steps: [
        pause(1, [0, { '@kind': 'StartOfBattleForcedDestroy', abilityOwner: 'ATTACKER' }]),
        pause(2, [0, null]),
        pause(3, [0, skirmishPause]),
        // One pause right after another: the old one's fields are taken away.
        pause(4, [
          1,
          { '@kind': [0, 'Retreat'], side: [0, 'DEFENDER'], requiredCount: [0, 1] },
          skirmishFields,
        ]),
        pause(5, [
          1,
          { '@kind': [0, 'InstallationSwapOffer'], holder: [0, 'ATTACKER'] },
          ['side', 'requiredCount'],
        ]),
        pause(6, [
          1,
          { '@kind': [0, 'ExcessUnitLoss'], side: [0, 'ATTACKER'], requiredCount: [0, 1] },
          ['holder'],
        ]),
      ],
    })
    const catalog = { units: {} } as unknown as Catalog
    const pauses = boards.map((board) => projectBattle(board, catalog)?.state.pending?.['@kind'])
    expect(pauses).toEqual([
      undefined,
      'StartOfBattleForcedDestroy',
      undefined,
      'SkirmishResolution',
      'Retreat',
      'InstallationSwapOffer',
      'ExcessUnitLoss',
    ])
  })
})
