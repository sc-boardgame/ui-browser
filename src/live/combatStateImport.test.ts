/**
 * combatStateImport — Iteration 9 milestone **P.2**'s own regression guard: a `src/live/**` source
 * can name `CombatState` (and pull in a real value from the same module) without reaching into
 * `src/hud/**`, now that `src/state/combatTypes.ts` holds the eight wire-shaped declarations
 * verbatim (`docs/agents/tasks/iteration9/README.md` §E1). Before P.2, this import did not exist
 * anywhere in the tree — `src/state/combatStore.ts`'s own header carried a one-line hookup sketch
 * of a `live/**` file consuming these types that had never actually type-checked. This file is the
 * first thing that exercises it for real.
 *
 * `src/live/importBoundary.test.ts`'s own scan excludes `*.test.ts?` sources, so it never sees this
 * file — its only job is to prove, positively, that the import below compiles and runs from inside
 * `src/live/**`. `src/live/projection/projectBattle.ts` (iteration 9's milestone A.1, not yet
 * written) is the real consumer P.2 unblocks; this test is the narrow, permanent proof that the
 * layering problem A.1 would otherwise hit on its very first line is actually fixed.
 */
import { describe, expect, it } from 'vitest'
import { COMBAT_HOTSEAT } from '../state/combatTypes'
import type { CombatState } from '../state/combatTypes'

describe('a live/** source can import CombatState from state/ (P.2, README E1)', () => {
  it('names CombatState as a real type, imported from state/ rather than hud/', () => {
    // The proof is the type-check, not the values: this is a minimal literal satisfying the
    // wire-shaped interface, not a fixture. If this file did not compile, `live/**` still could not
    // name `CombatState` and P.2 would not have done its job.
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
