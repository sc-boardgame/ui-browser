import { describe, expect, it } from 'vitest'
import { stagingUnitDraggability } from './stagingDraggability'

describe('stagingUnitDraggability (the "always allow, but show it\'s illegal" reversal)', () => {
  it('a unit is draggable in live mode even with NO legal command — and reports as not-currently-legal', () => {
    const result = stagingUnitDraggability({ live: true, kind: 'unit', buildableNow: false })
    expect(result.draggable).toBe(true)
    expect(result.legalNow).toBe(false)
  })

  it('a unit with a legal BuildUnit somewhere is draggable AND reports as currently legal', () => {
    const result = stagingUnitDraggability({ live: true, kind: 'unit', buildableNow: true })
    expect(result.draggable).toBe(true)
    expect(result.legalNow).toBe(true)
  })

  it('mock mode still refuses the drag entirely, regardless of buildableNow', () => {
    expect(stagingUnitDraggability({ live: false, kind: 'unit', buildableNow: true })).toEqual({
      draggable: false,
      legalNow: false,
    })
    expect(stagingUnitDraggability({ live: false, kind: 'unit', buildableNow: false })).toEqual({
      draggable: false,
      legalNow: false,
    })
  })

  // ── Iteration 4 follow-up (doc 04 §8, now built): worker/transport share the SAME rule ────────
  it('worker/transport items are draggable in live mode too, on the same "always allow" rule', () => {
    for (const kind of ['worker', 'transport'] as const) {
      expect(stagingUnitDraggability({ live: true, kind, buildableNow: true })).toEqual({
        draggable: true,
        legalNow: true,
      })
      expect(stagingUnitDraggability({ live: true, kind, buildableNow: false })).toEqual({
        draggable: true,
        legalNow: false,
      })
    }
  })

  it('worker/transport items still refuse the drag entirely in mock mode', () => {
    for (const kind of ['worker', 'transport'] as const) {
      expect(stagingUnitDraggability({ live: false, kind, buildableNow: true })).toEqual({
        draggable: false,
        legalNow: false,
      })
    }
  })

  it('legalNow is never true when draggable is false (nothing to warn about on a non-drag-source)', () => {
    const combos = [
      { live: false, kind: 'unit' as const, buildableNow: true },
      { live: false, kind: 'worker' as const, buildableNow: true },
      { live: false, kind: 'transport' as const, buildableNow: true },
    ]
    for (const c of combos) {
      const result = stagingUnitDraggability(c)
      expect(result.draggable).toBe(false)
      expect(result.legalNow).toBe(false)
    }
  })
})
