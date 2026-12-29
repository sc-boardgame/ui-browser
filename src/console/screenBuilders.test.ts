import {
  BASE_RULESET_BATTLE,
  BASE_RULESET_PLAYER,
  BASE_RULESET_SKIRMISH,
  BASE_RULESET_SKIRMISH_RESOLUTION,
  BASE_RULESET_STATE,
} from '../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import {
  CatalogIndex,
  buildBattle,
  buildBoard,
  buildEventCards,
  buildHand,
  buildLegalCommands,
  buildPlanetDetail,
  buildPlayer,
  buildResearch,
} from 'sc-console/core'
import type { CatalogJson, Command, Frame, PlayerView } from 'sc-console/core'
import { buildScreenLines, nameScreenLines } from './screenBuilders'

/** A minimal, empty catalog — enough for `buildLegalCommands` to run without needing real
 *  card/unit/planet data (same `as unknown as CatalogJson` shortcut `resolutionSteps.test.ts`
 *  uses for its own minimal fixture). */
function makeEmptyCatalog(): CatalogIndex {
  return new CatalogIndex({
    schemaVersion: 1,
    cards: [],
    units: [],
    planets: [],
    buildings: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
  } as unknown as CatalogJson)
}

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
            ...BASE_RULESET_PLAYER,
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
      ...BASE_RULESET_STATE,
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
 * M9's reshaped `Frame.BattleFrame`: the five separate M8.5-M9.4-vintage pending-cursor fields
 * collapsed into one `pending: PendingBattleDecision | null`, plus the new
 * `battleWideDetector`/`triggeredSplash` accumulators.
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
        attackerUnit: { owner: 'player1', type: 'terran_marine', index: 1 },
        defenderUnit: { owner: 'player2', type: 'zerg_zergling', index: 1 },
        supportingUnits: [],
        attackerCards: {
          standard: null,
          reinforcement: null,
          standardFromDeck: false,
          faceUp: false,
        },
        defenderCards: {
          standard: null,
          reinforcement: null,
          standardFromDeck: false,
          faceUp: false,
        },
        splashTriggeredBy: ['ATTACKER'],
        ...BASE_RULESET_SKIRMISH,
      },
    ],
    pending: {
      '@kind': 'SkirmishResolution',
      skirmishIndex: 0,
      awaitingCancelReplacement: [],
      awaitingTargetChoice: ['DEFENDER'],
      awaitingCloakWithdrawal: [],
      ...BASE_RULESET_SKIRMISH_RESOLUTION,
    },
    battleWideDetector: ['ATTACKER'],
    triggeredSplash: [{ '@kind': 'CardTriggered', side: 'ATTACKER', card: 12 }],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
    ...BASE_RULESET_BATTLE,
    ...BASE_RULESET_BATTLE,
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

  it("dispatches 'research' to buildResearch", () => {
    const researchFrame: Frame = {
      '@kind': 'ResearchFrame',
      order: { owner: 'player1', type: 'RESEARCH', special: false, index: 0 },
      planet: 'char',
      step: 'COMBAT_CARDS' as never,
      purchasedCombatDeckCards: [],
    }
    const researchView: PlayerView = {
      ...view,
      state: { ...view.state, flow: { ...view.state.flow, stack: [researchFrame] } },
    }
    expect(buildScreenLines('research', researchView, undefined, undefined, 'player1')).toEqual(
      buildResearch(researchView, undefined),
    )
  })

  it("dispatches 'eventcards' to buildEventCards", () => {
    expect(buildScreenLines('eventcards', view, undefined, undefined, 'player1')).toEqual(
      buildEventCards(view, undefined),
    )
  })

  it("renders the reshaped M9 BattleFrame (consolidated 'pending' + 'triggeredSplash') without a client rulebook", () => {
    const lines = buildScreenLines('battle', makeBattleView(), undefined, undefined, 'player1')
    // Step/side banner from the (unchanged) core BattleFrame fields.
    expect(lines[0]).toContain('step RESOLVE_SKIRMISHES')
    expect(lines[0]).toContain('awaiting: DEFENDER')
    expect(lines[1]).toBe('attacker: player1 · defender: player2')
    // battleWideDetector.
    expect(lines).toContainEqual('battle-wide Detector granted to: ATTACKER')
    // The consolidated `pending: PendingBattleDecision` — a SkirmishResolution's target-choice facet.
    expect(lines).toContainEqual(
      'pending resolution: skirmish 0 awaits a target choice from DEFENDER',
    )
    // triggeredSplash — no catalog, so the card falls back to `#<id>`.
    expect(lines).toContainEqual('splash-damage casualties owed (in order): ATTACKER/#12')
  })

  // console-tabs task: 'legalcmd' dispatches to buildLegalCommands(legal, view, catalog) — the
  // one screen whose input isn't reachable from `view` alone (see consoleStore.ts's ScreenKey doc
  // and legalCommandsFallback.ts).
  it("dispatches 'legalcmd' to buildLegalCommands, passing the threaded legal array through untouched", () => {
    const catalog = makeEmptyCatalog()
    const legal: Command[] = [
      { '@type': 'DeclineEventCards', player: 'player1' } as unknown as Command,
      { '@type': 'EndTurn', player: 'player1' } as unknown as Command,
    ]
    expect(buildScreenLines('legalcmd', view, catalog, undefined, 'player1', legal)).toEqual(
      buildLegalCommands(legal, view, catalog),
    )
  })

  it("'legalcmd' renders one group header + one line per command, grouped by @type", () => {
    const catalog = makeEmptyCatalog()
    const legal: Command[] = [{ '@type': 'EndTurn', player: 'player1' } as unknown as Command]
    const lines = buildScreenLines('legalcmd', view, catalog, undefined, 'player1', legal)
    expect(lines[0]).toBe('1 legal command(s):')
    expect(lines).toContainEqual('EndTurn — 1')
    expect(lines.some((l) => l.includes('EndTurn'))).toBe(true)
  })

  it("'legalcmd' shows an explicit hint instead of throwing when the catalog hasn't loaded yet (never a client-side rulebook fallback)", () => {
    expect(buildScreenLines('legalcmd', view, undefined, undefined, 'player1', [])).toEqual([
      '(catalog not loaded yet)',
    ])
  })

  it("'legalcmd' shows the empty-set message when there is nothing legal to do (never fabricates commands)", () => {
    const catalog = makeEmptyCatalog()
    expect(buildScreenLines('legalcmd', view, catalog, undefined, 'player1', [])).toEqual([
      'no legal commands right now',
    ])
  })

  it("'legalcmd' defaults to an empty legal set when the caller passes no `legal` argument at all", () => {
    const catalog = makeEmptyCatalog()
    expect(buildScreenLines('legalcmd', view, catalog, undefined, 'player1')).toEqual([
      'no legal commands right now',
    ])
  })
})

describe('nameScreenLines', () => {
  const name = (text: string) => text.replaceAll('player1', 'Ada Lovelace').replaceAll('p2', 'B  o')

  it('keeps the skirmish table aligned under names of any length', () => {
    const lines = [
      'attacker: player1 · defender: p2',
      '#  attacker             defender       support',
      '0  Marine #1 (player1)  Zergling (p2)  —',
      '1  Goliath (player1)    Hydra (p2)     +Ultralisk #2',
      'pending retreat: player1 owes a retreat',
    ]
    expect(nameScreenLines(lines, name)).toEqual([
      'attacker: Ada Lovelace · defender: B  o',
      '#  attacker                  defender         support',
      '0  Marine #1 (Ada Lovelace)  Zergling (B  o)  —',
      '1  Goliath (Ada Lovelace)    Hydra (B  o)     +Ultralisk #2',
      'pending retreat: Ada Lovelace owes a retreat',
    ])
  })

  it('leaves the indents and gaps of other screens alone', () => {
    const lines = ['  a0  limit 2 · —       units: 1×Marine(player1)', '']
    expect(nameScreenLines(lines, name)).toEqual([
      '  a0  limit 2 · —       units: 1×Marine(Ada Lovelace)',
      '',
    ])
  })
})
