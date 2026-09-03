import { BASE_RULESET_EXECUTION } from '../../engine/__fixtures__/baseRuleset.js'
import { describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { battlePresence } from './battlePresence'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'

/** Mirrors `setupFrameFlow.test.ts`'s `wireViewWithFrame` — a minimal wire view carrying only what
 *  `topFrame`/`battlePresence` read. `stack` is ordered head-first (`stack[0]` is `topFrame`'s
 *  return, per `view.ts:386-388`), so passing multiple frames lets a test put a `BattleFrame`
 *  below the top on purpose. */
function wireViewWithFrame(...stack: (Record<string, unknown> | undefined)[]): WirePlayerView {
  return { player: 'p1', state: { flow: { stack: stack.filter(Boolean) } } } as unknown as WirePlayerView
}

function battleFrame(planet: string, areaIndex: number) {
  return {
    '@kind': 'BattleFrame',
    step: 'DEPLOY_UNITS',
    awaiting: null,
    order: 'order-1',
    planet,
    areaIndex,
    attacker: 'p1',
    defender: 'p2',
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
}

describe('battlePresence', () => {
  it('returns null when there is no open frame at all', () => {
    expect(battlePresence(wireViewWithFrame())).toBeNull()
  })

  it('returns null when the top frame is open but is not a BattleFrame', () => {
    const exec = { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }
    expect(battlePresence(wireViewWithFrame(exec))).toBeNull()
  })

  it('returns the mapped planet + area index for a BattleFrame on top (identity-spelled planet)', () => {
    expect(battlePresence(wireViewWithFrame(battleFrame('tarsonis', 0)))).toEqual({
      uiPlanetId: 'tarsonis',
      areaIndex: 0,
    })
  })

  it('maps a differently-spelled engine planet id to its ui/manifest spelling, non-Tarsonis non-zero', () => {
    const result = battlePresence(wireViewWithFrame(battleFrame('antiga_prime', 2)))
    expect(result).toEqual({ uiPlanetId: 'antigaprime', areaIndex: 2 })
    // The trap a raw `top.planet` copy falls into: it would return the engine spelling
    // ('antiga_prime') verbatim, which is a STRING — `toEqual` above would already have failed —
    // but to make the failure mode explicit: assert the mapped id is a real key any consumer
    // (Planet.tsx/AreaMarkers, keyed on PLANET_MANIFEST) can actually look up. A raw copy would
    // resolve to `undefined` here, not to some other planet's data — that's the "silently fails to
    // match anything" failure doc 01 §A.3 warns about.
    expect(PLANET_MANIFEST_BY_ID.get(result!.uiPlanetId)).not.toBeUndefined()
    expect(PLANET_MANIFEST_BY_ID.get('antiga_prime')).toBeUndefined()
  })

  it('returns null for a BattleFrame that exists but is NOT on top of the stack', () => {
    const exec = { '@kind': 'ExecutionFrame', current: 'p1', revealed: null, ...BASE_RULESET_EXECUTION }
    const battle = battleFrame('helios', 1)
    // stack[0] is the ExecutionFrame; the BattleFrame sits underneath it — topFrame must read
    // stack[0], never scan for a BattleFrame the way findFrame would (doc 01 §A.1).
    expect(battlePresence(wireViewWithFrame(exec, battle))).toBeNull()
  })

  it('returns null, without throwing, for an unmapped engine planet id', () => {
    expect(() => battlePresence(wireViewWithFrame(battleFrame('unknown_planet_xyz', 0)))).not.toThrow()
    expect(battlePresence(wireViewWithFrame(battleFrame('unknown_planet_xyz', 0)))).toBeNull()
  })
})
