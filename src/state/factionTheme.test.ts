import { describe, expect, it } from 'vitest'
import { factionAccentColor } from './factionTheme'
import { factionColorFromHeroArt } from './factions'
import { playerId, type PlayerSummary } from '../engine/types'

function makePlayer(overrides: { id: string } & Partial<Omit<PlayerSummary, 'id'>>): PlayerSummary {
  return {
    id: playerId(overrides.id),
    name: overrides.name ?? 'Player',
    leader: overrides.leader ?? 'Leader',
    race: overrides.race ?? 'terran',
    colorIndex: overrides.colorIndex ?? 0,
    conquestPoints: overrides.conquestPoints ?? 0,
    isActive: overrides.isActive ?? false,
    heroArt: overrides.heroArt ?? '',
  }
}

describe('factionAccentColor', () => {
  it("resolves to the local player's faction color", () => {
    const players = [
      makePlayer({ id: 'p1', heroArt: '/assets/heroes/jimraynor.png' }),
      makePlayer({ id: 'p2', heroArt: '/assets/heroes/aldaris.png' }),
    ]
    expect(factionAccentColor(players, 'p1')).toBe('#3f78c9')
  })

  it("resolves a different local player's faction color", () => {
    const players = [
      makePlayer({ id: 'p1', heroArt: '/assets/heroes/jimraynor.png' }),
      makePlayer({ id: 'p2', heroArt: '/assets/heroes/queenofblades.png' }),
    ]
    expect(factionAccentColor(players, 'p2')).toBe('#8b5cc9')
  })

  it('falls back to factionColorFromHeroArt(undefined) when localPlayerId is missing', () => {
    const players = [makePlayer({ id: 'p1', heroArt: '/assets/heroes/jimraynor.png' })]
    expect(factionAccentColor(players, null)).toBe(factionColorFromHeroArt(undefined))
    expect(factionAccentColor(players, undefined)).toBe(factionColorFromHeroArt(undefined))
  })

  it('falls back to factionColorFromHeroArt(undefined) when players is empty', () => {
    expect(factionAccentColor([], 'p1')).toBe(factionColorFromHeroArt(undefined))
  })

  it('falls back to factionColorFromHeroArt(undefined) when localPlayerId matches nobody', () => {
    const players = [makePlayer({ id: 'p1', heroArt: '/assets/heroes/jimraynor.png' })]
    expect(factionAccentColor(players, 'nonexistent')).toBe(factionColorFromHeroArt(undefined))
  })
})
