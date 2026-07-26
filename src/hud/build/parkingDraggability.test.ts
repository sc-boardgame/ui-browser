import { describe, expect, it } from 'vitest'
import { parkingUnitDraggability } from './parkingDraggability'

describe('parkingUnitDraggability (the "always allow, but show it\'s illegal" reversal)', () => {
  it('a unit is draggable in live mode even with NO legal command — and reports as not-currently-legal', () => {
    const result = parkingUnitDraggability({ live: true, kind: 'unit', buildableNow: false })
    expect(result.draggable).toBe(true)
    expect(result.legalNow).toBe(false)
  })

  it('a unit with a legal BuildUnit somewhere is draggable AND reports as currently legal', () => {
    const result = parkingUnitDraggability({ live: true, kind: 'unit', buildableNow: true })
    expect(result.draggable).toBe(true)
    expect(result.legalNow).toBe(true)
  })

  it('mock mode still refuses the drag entirely, regardless of buildableNow', () => {
    expect(parkingUnitDraggability({ live: false, kind: 'unit', buildableNow: true })).toEqual({
      draggable: false,
      legalNow: false,
    })
    expect(parkingUnitDraggability({ live: false, kind: 'unit', buildableNow: false })).toEqual({
      draggable: false,
      legalNow: false,
    })
  })

  it('worker/transport items are still not map-draggable (doc 04 §8 — still out of scope)', () => {
    for (const kind of ['worker', 'transport'] as const) {
      expect(parkingUnitDraggability({ live: true, kind, buildableNow: true })).toEqual({
        draggable: false,
        legalNow: false,
      })
      expect(parkingUnitDraggability({ live: true, kind, buildableNow: false })).toEqual({
        draggable: false,
        legalNow: false,
      })
    }
  })

  it('legalNow is never true when draggable is false (nothing to warn about on a non-drag-source)', () => {
    const combos = [
      { live: false, kind: 'unit' as const, buildableNow: true },
      { live: true, kind: 'worker' as const, buildableNow: true },
      { live: true, kind: 'transport' as const, buildableNow: true },
    ]
    for (const c of combos) {
      const result = parkingUnitDraggability(c)
      expect(result.draggable).toBe(false)
      expect(result.legalNow).toBe(false)
    }
  })
})
