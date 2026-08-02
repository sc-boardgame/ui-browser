import { describe, expect, it } from 'vitest'
import { ownerColor, PLAYER_COLORS, playerColor, raceColor } from './palette'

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

describe('ownerColor', () => {
  it('resolves playerColor(colorIndex) when the owner is in colorIndexById', () => {
    const colorIndexById = new Map([['p1', 3]])
    expect(ownerColor(colorIndexById, 'p1', 'terran')).toBe(playerColor(3))
  })

  it('degrades to raceColor(race) when the owner has no entry (e.g. an unseeded opponent)', () => {
    const colorIndexById = new Map<string, number>()
    expect(ownerColor(colorIndexById, 'unseeded-player', 'zerg')).toBe(raceColor('zerg'))
  })

  it('degrades per-race, not to one fixed fallback', () => {
    const colorIndexById = new Map<string, number>()
    expect(ownerColor(colorIndexById, 'x', 'terran')).toBe(raceColor('terran'))
    expect(ownerColor(colorIndexById, 'x', 'protoss')).toBe(raceColor('protoss'))
    expect(ownerColor(colorIndexById, 'x', 'zerg')).toBe(raceColor('zerg'))
  })

  it('never throws for an owner id that happens to collide with prototype keys', () => {
    const colorIndexById = new Map<string, number>()
    expect(() => ownerColor(colorIndexById, 'constructor', 'terran')).not.toThrow()
  })
})
