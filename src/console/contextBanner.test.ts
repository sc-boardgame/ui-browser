import { describe, expect, it } from 'vitest'
import type { BattleFrame, Frame, PlayerView } from 'sc-console/core'
import { battleBanner, contextBanner } from './contextBanner'

/** Minimal but structurally complete view — `contextBanner` only reads `topFrame(view)`
 *  (mirrors screenBuilders.test.ts's / screenSelection.test.ts's shared fixture shape). */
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
    eventDeckSize: 0,
    combatCardDrawPileSizes: [],
    technologyDeckSizes: [],
  }
}

const baseFrame: BattleFrame = {
  '@kind': 'BattleFrame',
  step: 'ESTABLISH_SKIRMISHES',
  awaiting: null,
  order: { owner: 'player1', type: 'MOBILIZE', special: false, index: 0 },
  planet: 'char',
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

// Regression coverage for M9's reshaped `Frame.BattleFrame` — the five separate M8.5-M9.4
// `Optional<...>` pending-cursor fields collapsed into one `pending: PendingBattleDecision | null`,
// plus the new `battleWideDetector`/`triggeredSplash` accumulators. `battleBanner` mirrors
// `ui-console`'s own `tui/doMenu.ts` battle banner over the same fields — presentation only.
describe('battleBanner', () => {
  it('renders the plain step/awaiting banner with no pending decision', () => {
    const frame: BattleFrame = { ...baseFrame, awaiting: 'ATTACKER' }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES (ATTACKER to act)',
    )
  })

  it('flags an owed splash casualty at RESOLVE_SPLASH_DAMAGE', () => {
    const frame: BattleFrame = {
      ...baseFrame,
      step: 'RESOLVE_SPLASH_DAMAGE',
      triggeredSplash: [{ '@kind': 'CardTriggered', side: 'ATTACKER', card: 12 }],
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step RESOLVE_SPLASH_DAMAGE — 1 splash casualty/casualties owed',
    )
  })

  it('invites a start-of-battle ability or pass at START_OF_BATTLE_ABILITIES', () => {
    const frame: BattleFrame = { ...baseFrame, step: 'START_OF_BATTLE_ABILITIES' }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step START_OF_BATTLE_ABILITIES — use a start-of-battle ability or pass',
    )
  })

  it('renders a Retreat pending decision', () => {
    const frame: BattleFrame = {
      ...baseFrame,
      pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 2 },
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES — DEFENDER owes a retreat of 2 unit(s)',
    )
  })

  it('renders every concurrent facet of a SkirmishResolution pending decision', () => {
    const frame: BattleFrame = {
      ...baseFrame,
      pending: {
        '@kind': 'SkirmishResolution',
        skirmishIndex: 1,
        awaitingCancelReplacement: ['ATTACKER'],
        awaitingTargetChoice: ['DEFENDER'],
        awaitingCloakWithdrawal: [{ key: 'ATTACKER', value: { type: 'terran_ghost', index: 1 } }],
        awaitingEndOfDestroyChoice: 'DEFENDER',
      },
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES — skirmish 1 awaits: ' +
        'target choice from DEFENDER; Cancel replacement from ATTACKER; ' +
        'cloak withdrawal decision from ATTACKER; forced casualty from DEFENDER',
    )
  })

  it('falls back to a bare "resolution pending" when a SkirmishResolution has no open facet', () => {
    const frame: BattleFrame = {
      ...baseFrame,
      pending: {
        '@kind': 'SkirmishResolution',
        skirmishIndex: 0,
        awaitingCancelReplacement: [],
        awaitingTargetChoice: [],
        awaitingCloakWithdrawal: [],
        awaitingEndOfDestroyChoice: null,
      },
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES — skirmish 0 resolution pending',
    )
  })
})

describe('contextBanner — BattleFrame dispatch', () => {
  it('routes a top BattleFrame through battleBanner', () => {
    const frame: BattleFrame = { ...baseFrame, awaiting: 'ATTACKER' }
    expect(contextBanner(makeView([frame]), undefined)).toBe(battleBanner(frame, undefined))
  })
})
