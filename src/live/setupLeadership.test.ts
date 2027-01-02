import { describe, expect, it } from 'vitest'
import type { PendingLeadershipChoice, PlayerView as WirePlayerView } from 'sc-console/core'
import { sampleWireView } from './projection/__fixtures__/sampleWireView'
import {
  CHOOSE_LEADERSHIP_CARDS,
  CHOOSE_STAGE_I_LEADERSHIP_CARDS,
  isBroodWarRuleset,
  leadershipChoiceInfo,
  localFaction,
  pendingLeadershipChoice,
} from './setupLeadership'

/** `sampleWireView()` (raynor + kerrigan, viewer raynor) re-topped with a Setup frame. */
function setupView(
  step: string,
  pending: PendingLeadershipChoice | null,
  over: Partial<WirePlayerView> = {},
): WirePlayerView {
  const view = sampleWireView()
  const frame = {
    '@kind': 'SetupFrame',
    step,
    pendingBaseDecision: null,
    pendingZAxisRoutePlacement: [],
    pendingLeadershipChoice: pending,
    pendingInstallationDecision: null,
  }
  return {
    ...view,
    ...over,
    state: { ...view.state, ...(over.state ?? {}), flow: { ...view.state.flow, stack: [frame] } },
  } as unknown as WirePlayerView
}

/** The same view re-topped with a Regrouping frame — where the Stage II/III choices live
 *  (`REGR-BW-107`). Only the fields this module reads are spelled out; the rest of
 *  `RegroupingFrame` is irrelevant to it. */
function regroupingView(step: string, pending: PendingLeadershipChoice | null): WirePlayerView {
  const view = sampleWireView()
  const frame = {
    '@kind': 'RegroupingFrame',
    step,
    owesDiscard: [],
    pendingStrategyChoices: [],
    pendingLeadershipChoice: pending,
  }
  return {
    ...view,
    state: { ...view.state, flow: { ...view.state.flow, stack: [frame] } },
  } as unknown as WirePlayerView
}

const OPEN: PendingLeadershipChoice = {
  stage: 'I',
  committed: [],
  awaiting: ['raynor', 'kerrigan'],
  deferred: [],
  resolutions: [],
}

describe("pendingLeadershipChoice — the top SetupFrame's open roster", () => {
  it('reads the roster off the top SetupFrame', () => {
    expect(pendingLeadershipChoice(setupView(CHOOSE_STAGE_I_LEADERSHIP_CARDS, OPEN))).toEqual(OPEN)
  })

  it('is null when the Optional is empty (a Setup frame outside the step), absent (an older view), or the top frame is not a SetupFrame', () => {
    expect(pendingLeadershipChoice(setupView('CHOOSE_FACTIONS', null))).toBeNull()
    const view = setupView('CHOOSE_FACTIONS', null) as unknown as {
      state: { flow: { stack: Record<string, unknown>[] } }
    }
    delete view.state.flow.stack[0]!.pendingLeadershipChoice
    expect(pendingLeadershipChoice(view as unknown as WirePlayerView)).toBeNull()
    expect(pendingLeadershipChoice(sampleWireView())).toBeNull() // ExecutionFrame on top
    expect(
      pendingLeadershipChoice({
        ...sampleWireView(),
        state: { ...sampleWireView().state, flow: { ...sampleWireView().state.flow, stack: [] } },
      }),
    ).toBeNull()
  })
})

describe('pendingLeadershipChoice — the Stage II/III roster on the RegroupingFrame', () => {
  it('reads the roster off the top RegroupingFrame at CHOOSE_LEADERSHIP_CARDS', () => {
    const stage2 = { ...OPEN, stage: 'II' as const }
    expect(pendingLeadershipChoice(regroupingView(CHOOSE_LEADERSHIP_CARDS, stage2))).toEqual(stage2)
  })

  it('carries the stage through verbatim — the roster is the only thing that says which choice is open', () => {
    for (const stage of ['I', 'II', 'III'] as const) {
      const info = leadershipChoiceInfo(
        regroupingView(CHOOSE_LEADERSHIP_CARDS, { ...OPEN, stage }),
      )!
      expect(info.stage).toBe(stage)
    }
  })

  it('summarizes a Regrouping roster exactly as it does a Setup one', () => {
    const info = leadershipChoiceInfo(
      regroupingView(CHOOSE_LEADERSHIP_CARDS, {
        ...OPEN,
        stage: 'III',
        awaiting: ['kerrigan'],
        committed: [{ key: 'raynor', value: { faction: 'RAYNOR', stage: 'III', index: 0 } }],
      }),
    )!
    expect(info.awaitingMe).toBe(false)
    expect(info.myCommittedCard).toEqual({ faction: 'RAYNOR', stage: 'III', index: 0 })
    expect(info.roster).toEqual([
      { player: 'raynor', committed: true },
      { player: 'kerrigan', committed: false },
    ])
  })

  it('knows a Larger Galaxy from the ruleset', () => {
    const view = setupView(CHOOSE_STAGE_I_LEADERSHIP_CARDS, OPEN)
    const withVariants = (variants: string[]) =>
      ({
        ...view,
        state: { ...view.state, ruleset: { broodWar: true, variants } },
      }) as unknown as WirePlayerView
    expect(leadershipChoiceInfo(withVariants(['UNDO', 'LARGER_GALAXY']))!.largerGalaxy).toBe(true)
    expect(leadershipChoiceInfo(withVariants(['UNDO']))!.largerGalaxy).toBe(false)
  })

  it('is null on a Regrouping frame with no roster open — every other Regrouping step', () => {
    expect(pendingLeadershipChoice(regroupingView('RETRIEVE_WORKERS', null))).toBeNull()
    expect(leadershipChoiceInfo(regroupingView('PLAY_EVENT_CARDS', null))).toBeNull()
  })
})

describe('leadershipChoiceInfo — the hud-safe summary', () => {
  it('a freshly opened roster: everyone in seating order still choosing, awaiting me, nothing committed', () => {
    const info = leadershipChoiceInfo(setupView(CHOOSE_STAGE_I_LEADERSHIP_CARDS, OPEN))!
    expect(info.stage).toBe('I')
    expect(info.viewer).toBe('raynor')
    expect(info.roster).toEqual([
      { player: 'raynor', committed: false },
      { player: 'kerrigan', committed: false },
    ])
    expect(info.awaitingMe).toBe(true)
    expect(info.myCommittedCard).toBeNull()
  })

  it('after my own commit: I am off awaiting, my card is visible to me, the other seat still shows as choosing', () => {
    const info = leadershipChoiceInfo(
      setupView(CHOOSE_STAGE_I_LEADERSHIP_CARDS, {
        ...OPEN,
        awaiting: ['kerrigan'],
        committed: [{ key: 'raynor', value: { faction: 'RAYNOR', stage: 'I', index: 2 } }],
      }),
    )!
    expect(info.awaitingMe).toBe(false)
    expect(info.myCommittedCard).toEqual({ faction: 'RAYNOR', stage: 'I', index: 2 })
    expect(info.roster).toEqual([
      { player: 'raynor', committed: true },
      { player: 'kerrigan', committed: false },
    ])
  })

  it("an opponent's commit is derived from `awaiting`, never from `committed` (which the server redacts to my own entry)", () => {
    const info = leadershipChoiceInfo(
      setupView(CHOOSE_STAGE_I_LEADERSHIP_CARDS, { ...OPEN, awaiting: ['raynor'], committed: [] }),
    )!
    expect(info.roster).toEqual([
      { player: 'raynor', committed: false },
      { player: 'kerrigan', committed: true },
    ])
    expect(info.myCommittedCard).toBeNull()
  })

  it('a deferred seat has NOT committed', () => {
    const info = leadershipChoiceInfo(
      setupView(CHOOSE_STAGE_I_LEADERSHIP_CARDS, {
        ...OPEN,
        awaiting: ['raynor'],
        deferred: ['kerrigan'],
      }),
    )!
    expect(info.roster[1]).toEqual({ player: 'kerrigan', committed: false })
  })

  it('is null exactly when there is no open roster', () => {
    expect(leadershipChoiceInfo(setupView('CHOOSE_FACTIONS', null))).toBeNull()
    expect(leadershipChoiceInfo(sampleWireView())).toBeNull()
  })
})

describe('isBroodWarRuleset / localFaction', () => {
  it('reads GameState.ruleset.broodWar, false when absent', () => {
    const view = sampleWireView()
    expect(isBroodWarRuleset(view)).toBe(false)
    expect(
      isBroodWarRuleset({
        ...view,
        state: { ...view.state, ruleset: { broodWar: true, variants: [] } },
      }),
    ).toBe(true)
    const noRuleset = { ...view, state: { ...view.state } } as unknown as {
      state: Record<string, unknown>
    }
    delete noRuleset.state.ruleset
    expect(isBroodWarRuleset(noRuleset as unknown as WirePlayerView)).toBe(false)
  })

  it("localFaction is the viewer's own players entry, null before they have chosen", () => {
    const view = sampleWireView()
    expect(localFaction(view)).toBe('RAYNOR')
    expect(localFaction({ ...view, player: 'nobody' })).toBeNull()
  })
})
