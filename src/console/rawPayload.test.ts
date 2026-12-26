// Regression test for the real-play report: "the 'raw' checkmark in legalcmd tab shows the raw
// 'view' json - not the raw legalcommand json". Before the fix, `ScreenView.tsx` unconditionally
// stringified `view` for every screen's raw toggle; `buildRawPayload` is the extracted mapping
// that gives 'legalcmd' its own (correct) source. `makeView` mirrors `screenBuilders.test.ts`'s
// fixture (this codebase's tests are all pure-logic — no jsdom/testing-library dependency).
import { BASE_RULESET_PLAYER, BASE_RULESET_STATE } from '../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import { toWireJson } from 'sc-console/core'
import type { Command, PlayerView } from 'sc-console/core'
import { buildRawPayload } from './rawPayload'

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
  } as unknown as PlayerView
}

const CMD_1: Command = { '@type': 'DeclineEventCards', player: 'player1' }
const CMD_2: Command = {
  '@type': 'PlaceOrder',
  player: 'player1',
  type: 'BUILD',
  planet: 'char',
  special: false,
}

describe('buildRawPayload', () => {
  it("dumps the legal commands' wire JSON for 'legalcmd', NOT the view", () => {
    const view = makeView('player1')
    const legal = [CMD_1, CMD_2]

    const payload = buildRawPayload('legalcmd', view, legal)

    expect(payload).toBe(
      JSON.stringify(
        legal.map((c) => toWireJson(c)),
        null,
        2,
      ),
    )
    // The defect: this must NOT be (or contain) a stringified view.
    expect(payload).not.toBe(JSON.stringify(view, null, 2))
    expect(payload).not.toContain('"drawnEventCardCounts"')
    expect(JSON.parse(payload)).toEqual([
      { '@type': 'DeclineEventCards', player: 'player1' },
      { '@type': 'PlaceOrder', player: 'player1', type: 'BUILD', planet: 'char', special: false },
    ])
  })

  it("still dumps the view, unchanged, for a non-legalcmd screen ('board')", () => {
    const view = makeView('player1')

    const payload = buildRawPayload('board', view, [CMD_1])

    expect(payload).toBe(JSON.stringify(view, null, 2))
  })

  it("dumps the view for 'status' too, ignoring 'legal' entirely", () => {
    const view = makeView('player1')

    expect(buildRawPayload('status', view, null)).toBe(JSON.stringify(view, null, 2))
  })

  it("legalcmd + legal === null (not yet fetched) is NOT a blank string or the word 'null'", () => {
    const payload = buildRawPayload('legalcmd', makeView('player1'), null)

    expect(payload).not.toBe('')
    expect(payload).not.toBe('null')
    expect(payload.length).toBeGreaterThan(0)
  })

  it('legalcmd + legal === [] (fetched, zero legal commands) renders valid empty-array JSON', () => {
    const payload = buildRawPayload('legalcmd', makeView('player1'), [])

    expect(payload).toBe('[]')
    expect(JSON.parse(payload)).toEqual([])
  })

  it('does not truncate a large legal set (no silent truncation, per project standing rule)', () => {
    const many: Command[] = Array.from({ length: 2500 }, () => CMD_1)

    const payload = buildRawPayload('legalcmd', makeView('player1'), many)

    expect(JSON.parse(payload)).toHaveLength(2500)
  })
})
