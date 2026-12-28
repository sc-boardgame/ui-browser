import { describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { leadershipChoiceDue, projectView } from './projectView'
import { sampleCatalog, sampleWireView } from './__fixtures__/sampleWireView'

/**
 * ui-browser#139 ("why are leadership phase 3 not chosen yet? we are in phase 3 on the event
 * deck"). The engine was right: the deck turned to Stage III mid-round, and Stage III Leadership
 * cards are chosen at the next Regrouping Phase's step 5 (`REGR-BW-107`). The UI showed neither the
 * stage nor that a choice was coming. These pin the projection the top bar's stage badge reads.
 */
type Stage = 'I' | 'II' | 'III'

/** A Brood War view of the sample game, with the deck's top stage and the viewer's (raynor's)
 *  chosen Leadership cards set. */
function bwView(
  topStage: Stage | null | undefined,
  chosen: Stage[],
  opts: { variants?: string[]; broodWar?: boolean; eliminated?: boolean } = {},
): WirePlayerView {
  const base = sampleWireView()
  return {
    ...base,
    eventDeckTopStage: topStage,
    state: {
      ...base.state,
      ruleset: { broodWar: opts.broodWar ?? true, variants: opts.variants ?? [] },
      players: base.state.players.map((e) =>
        e.key === 'raynor'
          ? {
              ...e,
              value: {
                ...e.value,
                eliminated: opts.eliminated ?? false,
                chosenLeadershipCards: chosen.map((stage) => ({
                  faction: 'RAYNOR',
                  stage,
                  index: 0,
                })),
              },
            }
          : e,
      ),
    },
  } as WirePlayerView
}

describe('projectView — event deck stage (ui-browser#139)', () => {
  it('carries the top card stage through to the ui view', () => {
    const { view } = projectView(bwView('III', ['I', 'II', 'III']), sampleCatalog())
    expect(view.eventDeckStage).toBe('III')
  })

  it('has no stage for an empty deck or an engine that does not report one', () => {
    expect(projectView(bwView(null, ['I']), sampleCatalog()).view.eventDeckStage).toBeNull()
    expect(projectView(bwView(undefined, ['I']), sampleCatalog()).view.eventDeckStage).toBeNull()
  })

  it("the issue's moment: Stage III on top, only Stage I and II chosen -> Stage III choice is due", () => {
    const { view } = projectView(bwView('III', ['II', 'I']), sampleCatalog())
    expect(view.leadershipChoiceDue).toBe('III')
  })
})

describe('leadershipChoiceDue (ui-browser#139)', () => {
  it('is null once the viewer has chosen a card for the current stage', () => {
    expect(leadershipChoiceDue(bwView('III', ['I', 'II', 'III']))).toBeNull()
    expect(leadershipChoiceDue(bwView('II', ['I', 'II']))).toBeNull()
  })

  it('names Stage II when the deck reaches it first', () => {
    expect(leadershipChoiceDue(bwView('II', ['I']))).toBe('II')
  })

  it('is null while that card is being chosen', () => {
    const wire = bwView('II', ['I'])
    const choosing = {
      '@kind': 'RegroupingFrame',
      step: 'CHOOSE_LEADERSHIP_CARDS',
      pendingLeadershipChoice: { stage: 'II', committed: [], awaiting: ['raynor'], deferred: [] },
    }
    const flow = { ...wire.state.flow, stack: [choosing] }
    expect(
      leadershipChoiceDue({ ...wire, state: { ...wire.state, flow } } as unknown as WirePlayerView),
    ).toBeNull()
  })

  it('is never owed for Stage I, which is chosen at Setup', () => {
    expect(leadershipChoiceDue(bwView('I', []))).toBeNull()
  })

  it('is null in the base game, under No Leadership Cards, and for an eliminated viewer', () => {
    expect(leadershipChoiceDue(bwView('III', [], { broodWar: false }))).toBeNull()
    expect(leadershipChoiceDue(bwView('III', [], { variants: ['NO_LEADERSHIP_CARDS'] }))).toBeNull()
    expect(leadershipChoiceDue(bwView('III', ['I', 'II'], { eliminated: true }))).toBeNull()
    const wire = bwView('III', ['I', 'II'])
    const state = { ...wire.state, forfeited: ['raynor'] }
    expect(leadershipChoiceDue({ ...wire, state })).toBeNull()
  })

  it('is null without a reported stage', () => {
    expect(leadershipChoiceDue(bwView(null, ['I']))).toBeNull()
  })
})
