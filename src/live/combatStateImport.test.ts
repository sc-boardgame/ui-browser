/**
 * combatStateImport milestone **P.2**'s own regression guard: a `src/live/**` source can name
 * `CombatState` (and pull in a real value from the same module) without reaching into
 * `src/hud/**`, now that `src/state/combatTypes.ts` holds the eight wire-shaped declarations
 * verbatim. This file is the first thing that exercises it for real.
 *
 * `src/live/importBoundary.test.ts`'s own scan excludes `*.test.ts?` sources, so it never sees
 * this file — its only job is to prove, positively, that the import below compiles and runs from
 * inside `src/live/`.
 */
import { describe, expect, it } from 'vitest'
import { COMBAT_HOTSEAT } from '../state/combatTypes'
import type { CombatState } from '../state/combatTypes'

describe('a live/** source can import CombatState from state/ (P.2, README E1)', () => {
  it('names CombatState as a real type, imported from state/ rather than hud/', () => {
    // The proof is the type-check, not the values: this is a minimal literal satisfying the
    // wire-shaped interface, not a fixture.
    const state: CombatState = {
      open: false,
      step: 'ESTABLISH_SKIRMISHES',
      awaiting: null,
      planetId: '',
      areaIndex: 0,
      attacker: '',
      defender: '',
      skirmishes: [],
      viewer: '',
      units: {},
      staging: { viewer: [], opponent: [] },
      hands: { viewer: [], opponentCount: 0 },
      modules: { viewer: [], opponent: [] },
      resolvedRows: [],
    }
    expect(state.step).toBe('ESTABLISH_SKIRMISHES')
  })

  it('also imports a real value, COMBAT_HOTSEAT, from the same module — not just a type', () => {
    expect(typeof COMBAT_HOTSEAT).toBe('boolean')
  })
})
