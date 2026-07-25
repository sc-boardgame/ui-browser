import { describe, expect, it } from 'vitest'
import { buildBoard, buildHand, buildPlanetDetail, buildPlayer } from 'sc-console/core'
import type { PlayerView } from 'sc-console/core'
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
})
