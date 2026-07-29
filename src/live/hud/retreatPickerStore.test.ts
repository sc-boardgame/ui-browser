/**
 * Pins the retreat picker's ONE load-bearing property (doc 03 §6, the "second surface, not second
 * implementation" row): the command the picker confirms is the server-offered candidate with its
 * `units` substituted by core's own `withRetreatUnits`, never a hand-assembled field list. If this
 * ever regressed into `{ '@type': 'Retreat', order, units, ... }` built locally, the opaque
 * `OrderId` (doc 01 §4.1 — unconstructable by the client) would be the first thing to go wrong.
 */
import { describe, expect, it } from 'vitest'
import { idKey, withRetreatUnits } from 'sc-console/core'
import type { Retreat, UnitChoice, UnitId } from 'sc-console/core'
import {
  initialRetreatSelection,
  retreatForSelection,
  useRetreatPickerStore,
} from './retreatPickerStore'

const u = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })

const ORDER = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 3 }

const offered = {
  '@type': 'Retreat',
  player: 'p1',
  order: ORDER,
  units: [u('marine', 0), u('marine', 1)], // the server's canonical preselection
  route: 10,
  destAreaIndex: 2,
} as unknown as Retreat

const choice = (unit: UnitId, checked: boolean): UnitChoice => ({
  value: unit,
  label: `${unit.type} #${unit.index}`,
  checked,
})

const CHOICES: UnitChoice[] = [
  choice(u('marine', 0), true),
  choice(u('marine', 1), true),
  choice(u('ghost', 4), false),
]

describe('initialRetreatSelection', () => {
  it('starts from exactly what `retreatUnitChoices` preselected (the server\'s canonical list)', () => {
    expect([...initialRetreatSelection(CHOICES)]).toEqual([idKey(u('marine', 0)), idKey(u('marine', 1))])
  })

  it('is empty when nothing is preselected', () => {
    expect(initialRetreatSelection([choice(u('marine', 0), false)]).size).toBe(0)
  })
})

describe('retreatForSelection', () => {
  it('produces EXACTLY what core\'s withRetreatUnits produces — never a hand-built command', () => {
    const selected = new Set([idKey(u('marine', 1)), idKey(u('ghost', 4))])
    const got = retreatForSelection(offered, CHOICES, selected)
    expect(got).toEqual(withRetreatUnits(offered, [u('marine', 1), u('ghost', 4)]))
  })

  it('carries every other field of the OFFERED command through verbatim', () => {
    const got = retreatForSelection(offered, CHOICES, new Set([idKey(u('ghost', 4))]))
    // `order` is an opaque, unconstructable OrderId — it must be the server's own object.
    expect(got.order).toBe(ORDER)
    expect(got.route).toBe(10)
    expect(got.destAreaIndex).toBe(2)
    expect(got['@type']).toBe('Retreat')
  })

  it('names the units in `choices` order — the list is a PRIORITY order (doc 01 §4.4.3)', () => {
    // Selection set order is deliberately reversed; the result must still follow `choices`.
    const selected = new Set([idKey(u('ghost', 4)), idKey(u('marine', 0))])
    expect(retreatForSelection(offered, CHOICES, selected).units).toEqual([
      u('marine', 0),
      u('ghost', 4),
    ])
  })

  it('does not mutate the offered command', () => {
    retreatForSelection(offered, CHOICES, new Set([idKey(u('ghost', 4))]))
    expect(offered.units).toEqual([u('marine', 0), u('marine', 1)])
  })

  it('an empty selection still yields a well-formed Retreat with an empty units list', () => {
    // No client-side count validation anywhere (doc 03: `requiredCount` is the engine's to
    // enforce) — an under-selection reaches the server and is answered by a rejection.
    expect(retreatForSelection(offered, CHOICES, new Set()).units).toEqual([])
  })
})

describe('useRetreatPickerStore', () => {
  it('opens with a pending Retreat and closes back to null', () => {
    useRetreatPickerStore.getState().open(offered)
    expect(useRetreatPickerStore.getState().pending).toBe(offered)
    useRetreatPickerStore.getState().close()
    expect(useRetreatPickerStore.getState().pending).toBeNull()
  })

  it('a second open replaces the first (one retreat at a time)', () => {
    const other = { ...offered, destAreaIndex: 5 } as Retreat
    useRetreatPickerStore.getState().open(offered)
    useRetreatPickerStore.getState().open(other)
    expect(useRetreatPickerStore.getState().pending).toBe(other)
    useRetreatPickerStore.getState().close()
  })
})
