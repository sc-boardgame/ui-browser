/**
 * combatPairDraftStore.test — Iteration 9, milestone **B.2** (doc 01 §B.3; doc 02's B.2 acceptance
 * row). Pure zustand store, no React — plain `getState()`/subscribe calls throughout, the same
 * discipline `combatDragStore.test.ts` uses for its sibling store.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { draftedUnitIds, useCombatPairDraftStore } from './combatPairDraftStore'

beforeEach(() => {
  useCombatPairDraftStore.getState().clear()
})

describe('combatPairDraftStore — initial state and the H3 hoisted-empty discipline', () => {
  it('starts with an empty rows array', () => {
    expect(useCombatPairDraftStore.getState().rows).toEqual([])
  })

  it('clear() always hands back the SAME array reference — never a fresh []', () => {
    const first = useCombatPairDraftStore.getState().rows
    useCombatPairDraftStore.getState().clear()
    const second = useCombatPairDraftStore.getState().rows
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    useCombatPairDraftStore.getState().clear()
    const third = useCombatPairDraftStore.getState().rows
    expect(first).toBe(second)
    expect(second).toBe(third)
  })
})

describe('combatPairDraftStore — place()', () => {
  it('pads with empty rows up to the target index', () => {
    useCombatPairDraftStore.getState().place(2, 'u-1', 'ATTACKER')
    const { rows } = useCombatPairDraftStore.getState()
    expect(rows).toHaveLength(3)
    expect(rows[0]).toEqual({ attackerUnit: null, defenderUnit: null })
    expect(rows[1]).toEqual({ attackerUnit: null, defenderUnit: null })
    expect(rows[2]).toEqual({ attackerUnit: 'u-1', defenderUnit: null })
  })

  it('writes only the named side, leaving the other half of the row untouched', () => {
    useCombatPairDraftStore.getState().place(0, 'u-attacker', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-defender', 'DEFENDER')
    expect(useCombatPairDraftStore.getState().rows[0]).toEqual({
      attackerUnit: 'u-attacker',
      defenderUnit: 'u-defender',
    })
  })

  it('re-aiming the same side overwrites the previous unit, not both', () => {
    useCombatPairDraftStore.getState().place(0, 'u-first', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-second', 'ATTACKER')
    expect(useCombatPairDraftStore.getState().rows[0]).toEqual({
      attackerUnit: 'u-second',
      defenderUnit: null,
    })
  })

  it('two different rows are independent', () => {
    useCombatPairDraftStore.getState().place(0, 'u-a', 'ATTACKER')
    useCombatPairDraftStore.getState().place(1, 'u-b', 'DEFENDER')
    const { rows } = useCombatPairDraftStore.getState()
    expect(rows[0]).toEqual({ attackerUnit: 'u-a', defenderUnit: null })
    expect(rows[1]).toEqual({ attackerUnit: null, defenderUnit: 'u-b' })
  })

  it('never mutates the previous rows array in place (H3 — replace, never mutate)', () => {
    const before = useCombatPairDraftStore.getState().rows
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    const after = useCombatPairDraftStore.getState().rows
    expect(after).not.toBe(before)
    expect(before).toEqual([]) // the old reference was never touched
  })

  it('[iteration 8 live-defect pass] re-aiming an already-drafted unit at a SECOND row clears its ' +
    'first row — bidirectional move, mirroring combatStore.pairSkirmish', () => {
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    useCombatPairDraftStore.getState().place(1, 'u-1', 'ATTACKER')
    const { rows } = useCombatPairDraftStore.getState()
    expect(rows[0]).toEqual({ attackerUnit: null, defenderUnit: null })
    expect(rows[1]).toEqual({ attackerUnit: 'u-1', defenderUnit: null })
  })

  it('the bidirectional move never touches the OTHER side of the unit\'s old row', () => {
    useCombatPairDraftStore.getState().place(0, 'u-attacker', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-defender', 'DEFENDER')
    useCombatPairDraftStore.getState().place(1, 'u-attacker', 'ATTACKER') // move the attacker away
    const { rows } = useCombatPairDraftStore.getState()
    expect(rows[0]).toEqual({ attackerUnit: null, defenderUnit: 'u-defender' })
    expect(rows[1]).toEqual({ attackerUnit: 'u-attacker', defenderUnit: null })
  })

  it('re-aiming a unit at the SAME row/side it already occupies is a value no-op (still one entry)', () => {
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    expect(useCombatPairDraftStore.getState().rows).toEqual([{ attackerUnit: 'u-1', defenderUnit: null }])
  })

  it('moving a unit to a DIFFERENT side, same row, clears its old side rather than leaving a stray half', () => {
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-1', 'DEFENDER')
    expect(useCombatPairDraftStore.getState().rows[0]).toEqual({ attackerUnit: null, defenderUnit: 'u-1' })
  })
})

describe('draftedUnitIds', () => {
  it('is empty for the initial (empty) rows array', () => {
    expect(draftedUnitIds([])).toEqual(new Set())
  })

  it('collects both halves, across every row', () => {
    useCombatPairDraftStore.getState().place(0, 'u-a', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-d', 'DEFENDER')
    useCombatPairDraftStore.getState().place(1, 'u-other', 'ATTACKER')
    const ids = draftedUnitIds(useCombatPairDraftStore.getState().rows)
    expect(ids).toEqual(new Set(['u-a', 'u-d', 'u-other']))
  })

  it('never includes a null half', () => {
    useCombatPairDraftStore.getState().place(0, 'u-a', 'ATTACKER')
    const ids = draftedUnitIds(useCombatPairDraftStore.getState().rows)
    expect(ids.has(null as unknown as string)).toBe(false)
    expect(ids.size).toBe(1)
  })
})

describe('combatPairDraftStore — remove()', () => {
  it('clears exactly the side the unit occupies, leaving the other side and other rows alone', () => {
    useCombatPairDraftStore.getState().place(0, 'u-attacker', 'ATTACKER')
    useCombatPairDraftStore.getState().place(0, 'u-defender', 'DEFENDER')
    useCombatPairDraftStore.getState().place(1, 'u-other', 'ATTACKER')

    useCombatPairDraftStore.getState().remove('u-attacker')

    const { rows } = useCombatPairDraftStore.getState()
    expect(rows[0]).toEqual({ attackerUnit: null, defenderUnit: 'u-defender' })
    expect(rows[1]).toEqual({ attackerUnit: 'u-other', defenderUnit: null })
  })

  it('is a referential no-op when the unit is not drafted anywhere', () => {
    useCombatPairDraftStore.getState().place(0, 'u-1', 'ATTACKER')
    const before = useCombatPairDraftStore.getState().rows
    useCombatPairDraftStore.getState().remove('u-never-drafted')
    expect(useCombatPairDraftStore.getState().rows).toBe(before)
  })

  it('is a no-op on an empty store', () => {
    const before = useCombatPairDraftStore.getState().rows
    useCombatPairDraftStore.getState().remove('u-1')
    expect(useCombatPairDraftStore.getState().rows).toBe(before)
  })
})
