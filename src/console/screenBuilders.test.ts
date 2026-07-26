import { describe, expect, it } from 'vitest'
import { buildBattle, buildBoard, buildHand, buildPlanetDetail, buildPlayer } from 'sc-console/core'
import type { Frame, PlayerView } from 'sc-console/core'
import { buildScreenLines } from './screenBuilders'

/** Mirrors consoleStore.test.ts's `makeView` fixture shape — a minimal but structurally
 *  complete view, enough for every `core` builder to run without throwing. */
function makeView(player: string): PlayerView {
  return {
    player,
    state: {
      flow: { round: 1, firstPlayer: player, turnOrder: [player], stack: [] },
      rng: {},
      ruleset: { broodWar: false, variants: [] },
      players: [
        {
          key: player,
          value: {
            id: player,
            faction: 'RAYNOR',
            conquestPoints: 0,
            workerPool: { available: 0, unavailable: 0, working: [] },
            buildingLevels: [],
            moduleCounts: [],
            combatCardDrawPile: [],
            hand: [],
            discardPile: [],
            technologyDeck: [],
            playAreaTechnologies: [],
            eliminated: false,
          },
        },
      ],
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

/**
 * M9's reshaped `Frame.BattleFrame` (see `docs/plans/m9-combat-cards-keywords-plan.md`'s
 * "Standalone fixes"): the five separate M8.5-M9.4-vintage pending-cursor fields collapsed into
 * one `pending: PendingBattleDecision | null`, plus the new `battleWideDetector`/`triggeredSplash`
 * accumulators. This view carries one skirmish with a `SkirmishResolution` pending decision (a
 * `GVF-BG-040` target-choice owed by the defender) and one `triggeredSplash` entry (`KEY-BG-150`),
 * proving `buildBattle` — and this module's dispatch to it — renders the new shape without any
 * client-side rulebook.
 */
function makeBattleView(): PlayerView {
  const base = makeView('player1')
  const battleFrame: Frame = {
    '@kind': 'BattleFrame',
    step: 'RESOLVE_SKIRMISHES',
    awaiting: 'DEFENDER',
    order: { owner: 'player1', type: 'MOBILIZE', special: false, index: 0 },
    planet: 'char',
    areaIndex: 0,
    attacker: 'player1',
    defender: 'player2',
    skirmishes: [
      {
        attackerUnit: { type: 'terran_marine', index: 1 },
        defenderUnit: { type: 'zerg_zergling', index: 1 },
        supportingUnits: [],
        attackerCards: { standard: null, reinforcement: null, standardFromDeck: false },
        defenderCards: { standard: null, reinforcement: null, standardFromDeck: false },
        splashTriggeredBy: ['ATTACKER'],
      },
    ],
    pending: {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 0,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: ['DEFENDER'],
      awaitingCloakWithdrawal: [],
      awaitingEndOfDestroyChoice: null,
    },
    battleWideDetector: ['ATTACKER'],
    triggeredSplash: [{ '@kind': 'CardTriggered', side: 'ATTACKER', card: 12 }],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
  return {
    ...base,
    state: { ...base.state, flow: { ...base.state.flow, stack: [battleFrame] } },
  }
}

describe('buildScreenLines', () => {
  const view = makeView('player1')

  it("returns an empty body for 'status' (ScreenView renders the status header itself)", () => {
    expect(buildScreenLines('status', view, undefined, undefined, 'player1')).toEqual([])
  })

  it("dispatches 'board' to buildBoard", () => {
    expect(buildScreenLines('board', view, undefined, undefined, 'player1')).toEqual(
      buildBoard(view, undefined),
    )
  })

  it("dispatches 'hand' to buildHand", () => {
    expect(buildScreenLines('hand', view, undefined, undefined, 'player1')).toEqual(
      buildHand(view, undefined),
    )
  })

  it("dispatches 'planet' to buildPlanetDetail when a screenArg is set", () => {
    expect(buildScreenLines('planet', view, undefined, 'homeworld', 'player1')).toEqual(
      buildPlanetDetail('homeworld', view, undefined),
    )
  })

  it("shows a picker hint for 'planet' with no screenArg, instead of throwing", () => {
    expect(buildScreenLines('planet', view, undefined, undefined, 'player1')).toEqual([
      '(pick a planet from the selector above)',
    ])
  })

  it("dispatches 'player' to buildPlayer, defaulting to the screenArg over the active seat", () => {
    expect(buildScreenLines('player', view, undefined, 'player1', 'someoneElse')).toEqual(
      buildPlayer('player1', view, undefined),
    )
  })

  it("dispatches 'player' to the active seat when no screenArg is set", () => {
    expect(buildScreenLines('player', view, undefined, undefined, 'player1')).toEqual(
      buildPlayer('player1', view, undefined),
    )
  })

  it("dispatches 'battle' to buildBattle", () => {
    const battleView = makeBattleView()
    expect(buildScreenLines('battle', battleView, undefined, undefined, 'player1')).toEqual(
      buildBattle(battleView, undefined),
    )
  })

  it("renders the reshaped M9 BattleFrame (consolidated 'pending' + 'triggeredSplash') without a client rulebook", () => {
    const lines = buildScreenLines('battle', makeBattleView(), undefined, undefined, 'player1')
    // Step/side banner from the (unchanged) core BattleFrame fields.
    expect(lines[0]).toContain('step RESOLVE_SKIRMISHES')
    expect(lines[0]).toContain('awaiting: DEFENDER')
    expect(lines[1]).toBe('attacker: player1 · defender: player2')
    // battleWideDetector (new in M9.5).
    expect(lines).toContainEqual('battle-wide Detector granted to: ATTACKER')
    // The consolidated `pending: PendingBattleDecision` — a SkirmishResolution's target-choice facet.
    expect(lines).toContainEqual(
      'pending resolution: skirmish 0 awaits a target choice from DEFENDER',
    )
    // triggeredSplash (new in M9.7) — no catalog, so the card falls back to `#<id>`.
    expect(lines).toContainEqual('splash-damage casualties owed (in order): ATTACKER/#12')
  })
})
