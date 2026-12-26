import { describe, expect, it } from 'vitest'
import { CARD_ASPECT } from '../common/cardGeometry'
import { CARD_LOCAL_HALF, cardSpin, CARD_PLANE_LIFT } from './combatCardGeometry'
import { CARD_W, combatSlots, sideSign } from './combatSceneLayout'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

describe('combatCardGeometry', () => {
  describe('cardSpin(side)', () => {
    // ⚠ ANCHOR TEST (Iteration 8, defect fix — "all cards need to be rotated 180 degrees"). These
    // literals are pinned deliberately so an accidental future sign flip fails here first. The sign
    // was flipped ONCE, intentionally, in this fix: the maintainer observed the rendered cards were
    // upside down under the previous `-sideSign(side) * π/2` formula (see combatCardGeometry.ts's own
    // header CORRECTION); it is now `+sideSign(side) * π/2`. Do not "fix" these literals back without
    // a fresh live observation to justify it.
    it('returns +π/2 for the viewer side', () => {
      expect(cardSpin('viewer')).toBeCloseTo(Math.PI / 2)
    })

    it('returns -π/2 for the opponent side', () => {
      expect(cardSpin('opponent')).toBeCloseTo(-Math.PI / 2)
    })

    it('derives from sideSign: cardSpin(side) === sideSign(side) * π/2', () => {
      // Viewer: sideSign = 1, so cardSpin = 1 * π/2 = +π/2
      expect(cardSpin('viewer')).toBeCloseTo(sideSign('viewer') * (Math.PI / 2))

      // Opponent: sideSign = -1, so cardSpin = -1 * π/2 = -π/2
      expect(cardSpin('opponent')).toBeCloseTo(sideSign('opponent') * (Math.PI / 2))
    })

    it('sides have opposite rotations', () => {
      expect(cardSpin('viewer')).toBeCloseTo(-cardSpin('opponent'))
    })
  })

  describe('CARD_PLANE_LIFT', () => {
    it('is a small positive offset to prevent z-fighting with the ground plane', () => {
      expect(CARD_PLANE_LIFT).toBe(0.01)
      expect(CARD_PLANE_LIFT).toBeGreaterThan(0)
    })
  })

  describe('CARD_LOCAL_HALF (post-G.2 live-review fix)', () => {
    it('is the PORTRAIT [CARD_W / 2, CARD_W * CARD_ASPECT / 2] pair — CardMarker\'s own pre-rotation shape', () => {
      expect(CARD_LOCAL_HALF[0]).toBeCloseTo(CARD_W / 2)
      expect(CARD_LOCAL_HALF[1]).toBeCloseTo((CARD_W * CARD_ASPECT) / 2)
    })

    it('swapped, equals a real slot table\'s own `half` exactly — cannot independently drift from combatSceneLayout.ts\'s cardHalf', () => {
      // `combatSceneLayout.ts`'s `cardHalf` is private (not exported); this cross-checks the two
      // constants can never desync by reading the WORLD footprint back off a real `combatSlots()`
      // table, the same thing the drop hit test / highlight ring / click target all consume.
      const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
      const cardSlot = table.slots.find((s) => s.kind === 'standardCard')
      if (!cardSlot) throw new Error('test fixture bug: no standardCard slot')
      expect(cardSlot.half[0]).toBeCloseTo(CARD_LOCAL_HALF[1])
      expect(cardSlot.half[1]).toBeCloseTo(CARD_LOCAL_HALF[0])
      // ...and the world footprint is landscape (wider across X than deep across Z) — the whole
      // point of the fix ("the card slots for friendly combat cards are still vertical").
      expect(cardSlot.half[0]).toBeGreaterThan(cardSlot.half[1])
    })
  })
})
