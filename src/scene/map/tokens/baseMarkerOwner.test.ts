import { describe, expect, it } from 'vitest'
import { playerId, type PlayerSummary } from '../../../engine/types'
import { DEFAULT_LEADER_SLUG } from '../../../state/factions'
import { resolveBaseMarkerLeaderSlug } from './baseMarkerOwner'

function player(id: string, heroArt: string): PlayerSummary {
  return {
    id: playerId(id),
    name: id,
    leader: id,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt,
  }
}

describe('resolveBaseMarkerLeaderSlug — planet.base.ownerId -> owner leader slug', () => {
  it("resolves the owning player's leader from their heroArt", () => {
    const players = [
      player('p1', '/assets/heroes/queenofblades.png'),
      player('p2', '/assets/heroes/tassadar.png'),
    ]
    expect(resolveBaseMarkerLeaderSlug(players, playerId('p1'))).toBe('queenofblades')
    expect(resolveBaseMarkerLeaderSlug(players, playerId('p2'))).toBe('tassadar')
  })

  it('falls back to the default leader for an ownerId with no matching player', () => {
    const players = [player('p1', '/assets/heroes/jimraynor.png')]
    expect(resolveBaseMarkerLeaderSlug(players, playerId('unknown-owner'))).toBe(
      DEFAULT_LEADER_SLUG,
    )
  })

  it('falls back to the default leader when the empty roster has no owner at all', () => {
    expect(resolveBaseMarkerLeaderSlug([], playerId('p1'))).toBe(DEFAULT_LEADER_SLUG)
  })
})
