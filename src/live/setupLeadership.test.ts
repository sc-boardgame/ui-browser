import { describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { sampleWireView } from './projection/__fixtures__/sampleWireView'
import {
  CHOOSE_STAGE_I_LEADERSHIP_CARDS,
  isBroodWarRuleset,
  leadershipChoiceInfo,
  localFaction,
  pendingLeadershipChoice,
} from './setupLeadership'
import type { WirePendingLeadershipChoice } from './setupLeadership'

/** `sampleWireView()` (raynor + kerrigan, viewer raynor) re-topped with a Setup frame. */
function setupView(
  step: string,
  pending: WirePendingLeadershipChoice | null,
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

const OPEN: WirePendingLeadershipChoice = {
  stage: 'I',
  committed: [],
  awaiting: ['raynor', 'kerrigan'],
  deferred: [],
  resolutions: [],
}

describe('pendingLeadershipChoice — the wire field sc-console/core does not type yet', () => {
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
