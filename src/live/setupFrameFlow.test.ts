import { BASE_RULESET_EXECUTION } from '../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { setupFrameInfo } from './setupFrameFlow'

/** Mirrors `buildStepFlow.test.ts`'s `wireViewWithFrame` — a minimal wire view carrying only what
 *  `topFrame`/`setupFrameInfo` read. */
function wireViewWithFrame(
  frame: Record<string, unknown> | undefined,
  viewer = 'p1',
): WirePlayerView {
  const stack = frame ? [frame] : []
  return { player: viewer, state: { flow: { stack } } } as unknown as WirePlayerView
}

function setupFrame(
  step: string,
  pendingBaseDecision: { player: string; planet: string } | null = null,
) {
  return {
    '@kind': 'SetupFrame',
    step,
    pendingBaseDecision,
    pendingZAxisRoutePlacement: [],
  }
}

describe('setupFrameInfo', () => {
  it('counts down the forces of a scenario and says whether a transport comes with this one', () => {
    const force = (transport: boolean) => ({ player: 'p1', force: { planet: 'torus', transport } })
    const frame = {
      ...setupFrame('PLACE_STARTING_FORCES'),
      pendingStartingForces: [force(false), force(true)],
    }
    expect(setupFrameInfo(wireViewWithFrame(frame as never))?.scenarioForce).toEqual({
      left: 2,
      transport: false,
    })
  })

  it('returns the step, with pendingBaseDecisionForMe false, when no base decision is pending', () => {
    expect(setupFrameInfo(wireViewWithFrame(setupFrame('PLACE_PLANETS_ROUND_1')))).toEqual({
      step: 'PLACE_PLANETS_ROUND_1',
      pendingBaseDecisionForMe: false,
      scenarioForce: null,
    })
  })

  it('reports pendingBaseDecisionForMe true when the pending decision names the viewer', () => {
    const frame = setupFrame('PLACE_PLANETS_ROUND_1', { player: 'p1', planet: 'tarsonis' })
    expect(setupFrameInfo(wireViewWithFrame(frame, 'p1'))).toEqual({
      step: 'PLACE_PLANETS_ROUND_1',
      pendingBaseDecisionForMe: true,
      scenarioForce: null,
    })
  })

  it('reports pendingBaseDecisionForMe false when the pending decision names a DIFFERENT player', () => {
    const frame = setupFrame('PLACE_PLANETS_ROUND_1', { player: 'p2', planet: 'tarsonis' })
    expect(setupFrameInfo(wireViewWithFrame(frame, 'p1'))).toEqual({
      step: 'PLACE_PLANETS_ROUND_1',
      pendingBaseDecisionForMe: false,
      scenarioForce: null,
    })
  })

  it('returns null when there is no open frame at all', () => {
    expect(setupFrameInfo(wireViewWithFrame(undefined))).toBeNull()
  })

  it('returns null when the top frame is open but is not a SetupFrame', () => {
    const exec = {
      '@kind': 'ExecutionFrame',
      current: 'p1',
      revealed: null,
      ...BASE_RULESET_EXECUTION,
    }
    expect(setupFrameInfo(wireViewWithFrame(exec))).toBeNull()
  })

  it('reads whichever step is on the frame verbatim (PLACE_Z_AXIS_ROUTES)', () => {
    expect(setupFrameInfo(wireViewWithFrame(setupFrame('PLACE_Z_AXIS_ROUTES')))?.step).toBe(
      'PLACE_Z_AXIS_ROUTES',
    )
  })
})
