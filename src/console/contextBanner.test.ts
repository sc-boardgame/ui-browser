import {
  BASE_RULESET_BATTLE,
  BASE_RULESET_BUILD,
  BASE_RULESET_PLANNING,
  BASE_RULESET_REGROUPING,
  BASE_RULESET_SKIRMISH_RESOLUTION,
  BASE_RULESET_STATE,
  forcedDestroyPause,
} from '../engine/__fixtures__/baseRuleset.js'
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
      ...BASE_RULESET_STATE,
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
  ...BASE_RULESET_BATTLE,
  ...BASE_RULESET_BATTLE,
}

// `battleBanner` mirrors `ui-console`'s own `tui/doMenu.ts` battle banner over the same fields —
// presentation only.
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
        awaitingCloakWithdrawal: [
          { key: 'ATTACKER', value: { owner: 'player1', type: 'terran_ghost', index: 1 } },
        ],
        awaitingAbilityChoice: forcedDestroyPause('DEFENDER'),
        awaitingRechargeChoice: null,
      },
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES — skirmish 1 awaits: ' +
        'target choice from DEFENDER; Cancel replacement from ATTACKER; ' +
        'cloak withdrawal decision from ATTACKER; forced casualty from DEFENDER',
    )
  })

  it('renders the decisions that belong to no skirmish', () => {
    const banner = (pending: BattleFrame['pending']) =>
      battleBanner({ ...baseFrame, pending }, undefined)
    expect(
      banner({
        '@kind': 'StartOfBattleForcedDestroy',
        abilityOwner: 'ATTACKER',
        heroSource: null,
      }),
    ).toContain("ATTACKER's opponent must choose a unit to destroy")
    expect(banner({ '@kind': 'InstallationSwapOffer', holder: 'DEFENDER' })).toContain(
      'Infest Command Center decision from DEFENDER',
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
        ...BASE_RULESET_SKIRMISH_RESOLUTION,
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

// `battleBanner` gains two independent extra facets, additive to whichever step/pending banner
// it already computed.
describe('battleBanner — M11 additions (mustPlayCardsFirstFaceUp / pendingAdaptiveDraw)', () => {
  it('is unchanged when both are null (every pre-iteration-5 fixture)', () => {
    const frame: BattleFrame = { ...baseFrame, awaiting: 'ATTACKER' }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES (ATTACKER to act)',
    )
  })

  it('appends the mustPlayCardsFirstFaceUp facet when set', () => {
    const frame: BattleFrame = { ...baseFrame, mustPlayCardsFirstFaceUp: 'DEFENDER' }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES · DEFENDER must play combat cards face-up first',
    )
  })

  it('appends the pendingAdaptiveDraw facet when set', () => {
    const frame: BattleFrame = {
      ...baseFrame,
      pendingAdaptiveDraw: { side: 'ATTACKER', skirmishIndex: 2, candidateA: 10, candidateB: 11 },
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES · ATTACKER awaits an Adaptive Strategy card choice (skirmish 2)',
    )
  })

  it('appends both facets alongside a pending decision', () => {
    const frame: BattleFrame = {
      ...baseFrame,
      pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 1 },
      mustPlayCardsFirstFaceUp: 'ATTACKER',
      pendingAdaptiveDraw: { side: 'DEFENDER', skirmishIndex: 0, candidateA: 1, candidateB: 2 },
    }
    expect(battleBanner(frame, undefined)).toBe(
      'Battle on char area 0 — step ESTABLISH_SKIRMISHES — DEFENDER owes a retreat of 1 unit(s)' +
        ' · ATTACKER must play combat cards face-up first' +
        ' · DEFENDER awaits an Adaptive Strategy card choice (skirmish 0)',
    )
  })
})

describe('contextBanner — iteration 5 additions', () => {
  it('renders a ResearchFrame banner', () => {
    const frame: Frame = {
      '@kind': 'ResearchFrame',
      order: { owner: 'player1', type: 'RESEARCH', special: false, index: 0 },
      planet: 'char',
      step: 'TECHNOLOGY' as never,
      purchasedCombatDeckCards: [],
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Research order on char — step TECHNOLOGY',
    )
  })

  it('renders the plain PlanningFrame banner with no pending rosters', () => {
    const frame: Frame = {
      '@kind': 'PlanningFrame',
      pending: ['player1'],
      pendingPreemptiveActionChoices: [],
      pendingUnexpectedActionChoices: [],
      ...BASE_RULESET_PLANNING,
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe('Planning — place an order')
  })

  it('surfaces a pending Preemptive/Unexpected Action roster on PlanningFrame', () => {
    const frame: Frame = {
      '@kind': 'PlanningFrame',
      pending: [],
      pendingPreemptiveActionChoices: ['player1'],
      pendingUnexpectedActionChoices: ['player2'],
      ...BASE_RULESET_PLANNING,
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Planning — place an order — Preemptive Action choice owed from player1; ' +
        'Unexpected Action choice owed from player2',
    )
  })

  it('renders the plain RegroupingFrame banner with no pending rosters', () => {
    const frame: Frame = {
      '@kind': 'RegroupingFrame',
      step: 'RETRIEVE_WORKERS' as never,
      owesDiscard: [],
      pendingStrategyChoices: [],
      ...BASE_RULESET_REGROUPING,
      ...BASE_RULESET_REGROUPING,
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe('Regrouping — step RETRIEVE_WORKERS')
  })

  it('surfaces a pending Strategy-card choice / hand-limit discard roster on RegroupingFrame', () => {
    const frame: Frame = {
      '@kind': 'RegroupingFrame',
      step: 'PLAY_EVENT_CARDS' as never,
      owesDiscard: ['player2'],
      pendingStrategyChoices: ['player1'],
      ...BASE_RULESET_REGROUPING,
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Regrouping — step PLAY_EVENT_CARDS — Strategy card choice owed from player1; ' +
        'hand-limit discard owed from player2',
    )
  })
})

// ── BuildFrame: naming a special order + its SPO-BG-060 discount (sc-boardgame/ui-browser#9) ──
describe('contextBanner — BuildFrame (issue #9: special order / discount visibility)', () => {
  function buildFrame(over: Partial<Frame & { '@kind': 'BuildFrame' }> = {}): Frame {
    return {
      '@kind': 'BuildFrame',
      step: 'UNITS' as never,
      order: { owner: 'player1', type: 'BUILD', special: false, index: 0 },
      planet: 'char',
      unitsBuilt: 0,
      baseBuilt: false,
      buildingPurchased: false,
      modulePurchased: false,
      specialDiscountUsed: false,
      ...BASE_RULESET_BUILD,
      ...over,
    } as Frame
  }

  it('an ORDINARY (non-special) Build order renders exactly as before this fix — no discount wording', () => {
    const frame = buildFrame()
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Build order on char — step UNITS (built 0) · pass advances',
    )
  })

  it('an ordinary order with units already built still omits any special/discount wording', () => {
    const frame = buildFrame({ unitsBuilt: 2 })
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Build order on char — step UNITS (built 2) · pass advances',
    )
  })

  it('a SPECIAL order with the discount still unused names both facts', () => {
    const frame = buildFrame({
      order: { owner: 'player1', type: 'BUILD', special: true, index: 0 },
      specialDiscountUsed: false,
      ...BASE_RULESET_BUILD,
    })
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Build order on char — step UNITS (built 0) · pass advances · ' +
        'special order — one resource (mineral or gas) may be paid one less, once, this order',
    )
  })

  it('a SPECIAL order whose discount was already claimed says so instead', () => {
    const frame = buildFrame({
      order: { owner: 'player1', type: 'BUILD', special: true, index: 0 },
      specialDiscountUsed: true,
      ...BASE_RULESET_BUILD,
    })
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Build order on char — step UNITS (built 0) · pass advances · ' +
        'special order — one-resource discount already used',
    )
  })
})

// ── Brood War BW10.11–BW11 (ui-console 8b26927 / engine 6e614ce) — mirrors `tui/doMenu.ts` ──
describe('contextBanner — BW10.11–BW11 frames and rosters', () => {
  it('a BuildFrame whose Make Do With Little free build is spent says so', () => {
    const frame = {
      '@kind': 'BuildFrame',
      step: 'UNITS' as never,
      order: { owner: 'player1', type: 'BUILD', special: false, index: 0 },
      planet: 'char',
      unitsBuilt: 1,
      baseBuilt: false,
      buildingPurchased: false,
      modulePurchased: false,
      specialDiscountUsed: false,
      ...BASE_RULESET_BUILD,
      freeBuildUsed: true,
    } as Frame
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Build order on char — step UNITS (built 1) · free build used · pass advances',
    )
  })

  it('names the Khala Devotee order-stack rotation roster on PlanningFrame', () => {
    const frame: Frame = {
      '@kind': 'PlanningFrame',
      pending: [],
      pendingPreemptiveActionChoices: [],
      pendingUnexpectedActionChoices: [],
      ...BASE_RULESET_PLANNING,
      pendingOrderStackRotationChoices: ['player2'],
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Planning — place an order — order-stack rotation owed from player2 (Khala Devotee)',
    )
  })

  it('renders a DefendFrame banner naming whose Defend order it is', () => {
    const frame: Frame = {
      '@kind': 'DefendFrame',
      player: 'player2',
      planet: 'char',
      areaIndex: 1,
      movedThisOrder: [],
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Defend order (player2) on char area 1 — move/transport units in, or pass to place the guard token',
    )
  })

  it('names the Stage III Leadership-card rosters that hold Regrouping Step 5', () => {
    const frame: Frame = {
      '@kind': 'RegroupingFrame',
      step: 'CHOOSE_LEADERSHIP_CARDS' as never,
      owesDiscard: [],
      pendingStrategyChoices: [],
      ...BASE_RULESET_REGROUPING,
      pendingLeadershipCardResolutions: ['player1'],
      pendingFreeUnitPlacement: {
        player: 'player2',
        card: { stage: 'III', faction: 'MENGSK', index: 0 } as never,
        remaining: 2,
      },
      pendingPsiDisruptor: {
        '@kind': 'Retreating',
        player: 'player1',
        card: { stage: 'III', faction: 'TASSADAR', index: 0 } as never,
        planet: 'char',
        retreatQueue: ['player2'],
      },
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Regrouping — step CHOOSE_LEADERSHIP_CARDS — Leadership card resolution owed from player1; ' +
        '2 free unit(s) owed from player2; Psi-Disruptor retreat owed from player2',
    )
  })

  it('names a Psi-Disruptor planet choice and a Subtle Planning deferral', () => {
    const frame: Frame = {
      '@kind': 'RegroupingFrame',
      step: 'CHOOSE_LEADERSHIP_CARDS' as never,
      owesDiscard: [],
      pendingStrategyChoices: [],
      ...BASE_RULESET_REGROUPING,
      pendingPsiDisruptor: {
        '@kind': 'ChoosingPlanet',
        player: 'player1',
        card: { stage: 'III', faction: 'TASSADAR', index: 0 } as never,
      },
      pendingLeadershipChoice: {
        stage: 'II' as never,
        committed: [],
        awaiting: ['player2'],
        deferred: ['player1'],
        resolutions: [],
      },
    }
    expect(contextBanner(makeView([frame]), undefined)).toBe(
      'Regrouping — step CHOOSE_LEADERSHIP_CARDS — Psi-Disruptor planet choice owed from player1; ' +
        'Leadership choice owed from player2 (then player1, via Subtle Planning)',
    )
  })
})
