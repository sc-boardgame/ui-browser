import { describe, expect, it } from 'vitest'
import { PLAYER_COLORS, playerColor, raceColor } from './palette'

describe('playerColor', () => {
  it('returns the exact palette entry per doc 06 §2/§4', () => {
    expect(PLAYER_COLORS).toEqual([
      '#d64545',
      '#3f78c9',
      '#4caf6b',
      '#e0b53a',
      '#d98336',
      '#8b5cc9',
    ])
    PLAYER_COLORS.forEach((color, i) => {
      expect(playerColor(i)).toBe(color)
    })
  })

  it('wraps positive out-of-range indices', () => {
    expect(playerColor(6)).toBe(PLAYER_COLORS[0])
    expect(playerColor(7)).toBe(PLAYER_COLORS[1])
    expect(playerColor(12)).toBe(PLAYER_COLORS[0])
  })

  it('wraps negative indices sanely (never returns undefined)', () => {
    expect(playerColor(-1)).toBe(PLAYER_COLORS[PLAYER_COLORS.length - 1])
    expect(playerColor(-6)).toBe(PLAYER_COLORS[0])
  })
})

describe('raceColor', () => {
  it('resolves each race to a real palette entry', () => {
    expect(PLAYER_COLORS).toContain(raceColor('terran'))
    expect(PLAYER_COLORS).toContain(raceColor('protoss'))
    expect(PLAYER_COLORS).toContain(raceColor('zerg'))
  })

  it('gives each race a distinct default color', () => {
    const colors = new Set([raceColor('terran'), raceColor('protoss'), raceColor('zerg')])
    expect(colors.size).toBe(3)
  })
})
