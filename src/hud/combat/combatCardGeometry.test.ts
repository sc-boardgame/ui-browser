import { describe, expect, it } from 'vitest'
import { cardSpin, CARD_PLANE_LIFT } from './combatCardGeometry'
import { sideSign } from './combatSceneLayout'

describe('combatCardGeometry', () => {
  describe('cardSpin(side)', () => {
    it('returns -π/2 for the viewer side', () => {
      expect(cardSpin('viewer')).toBeCloseTo(-Math.PI / 2)
    })

    it('returns +π/2 for the opponent side', () => {
      expect(cardSpin('opponent')).toBeCloseTo(Math.PI / 2)
    })

    it('derives from sideSign: cardSpin(side) === -sideSign(side) * π/2', () => {
      // Viewer: sideSign = 1, so cardSpin = -1 * π/2 = -π/2
      expect(cardSpin('viewer')).toBeCloseTo(-sideSign('viewer') * (Math.PI / 2))

      // Opponent: sideSign = -1, so cardSpin = -(-1) * π/2 = +π/2
      expect(cardSpin('opponent')).toBeCloseTo(-sideSign('opponent') * (Math.PI / 2))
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
})
