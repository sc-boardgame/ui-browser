import { describe, expect, it } from 'vitest'
import {
  figureBaseRadius,
  HERO_TOKEN_FALLBACK_RADIUS,
  HERO_TOKEN_MARGIN,
  heroTokenRadius,
} from './heroTokenGeometry'

describe('heroTokenGeometry (ui-browser#101)', () => {
  // A wide base disc (radius 2, y = 0) under a narrow, tall body (radius 1, up to y = 10).
  const figure = [2, 0, 0, 0, 0, -2, 0.5, 0.2, 0.5, 1, 5, 0, 0, 10, 1, 3, 9, 0]

  it('measures the base from the bottom slice only, ignoring wider parts higher up', () => {
    expect(figureBaseRadius(figure)).toBeCloseTo(2)
  })

  it('makes the token wider than the base so its rim shows around the figure', () => {
    expect(heroTokenRadius(figure)).toBeCloseTo(2 * HERO_TOKEN_MARGIN)
    expect(HERO_TOKEN_MARGIN).toBeGreaterThan(1)
  })

  it('falls back to a fixed radius for an empty or missing geometry', () => {
    expect(heroTokenRadius([])).toBe(HERO_TOKEN_FALLBACK_RADIUS)
    expect(heroTokenRadius(undefined)).toBe(HERO_TOKEN_FALLBACK_RADIUS)
  })
})
