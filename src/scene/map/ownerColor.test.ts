import { describe, expect, it } from 'vitest'
import { playerId, type PlayerSummary } from '../../engine/types'
import { FACTION_COLOR_BY_SLUG } from '../../state/factions'
import { makeColorOf, makeOwnerVisuals } from './ownerColor'

function player(id: string, heroArt: string, colorIndex: number): PlayerSummary {
  return {
    id: playerId(id),
    name: id,
    leader: id,
    race: 'terran',
    colorIndex,
    conquestPoints: 0,
    isActive: false,
    heroArt,
  }
}

describe('makeColorOf', () => {
  it('resolves color by FACTION (heroArt-derived), not by seat colorIndex', () => {
    const players = [
      // Deliberately mismatched colorIndex vs. heroArt: seat 0 is normally red, but this
      // player's heroArt is Raynor (blue) — the resolved color must be the FACTION color.
      player('p1', '/assets/heroes/jimraynor.png', 0),
      player('p2', '/assets/heroes/queenofblades.png', 1),
    ]
    const colorOf = makeColorOf(players)
    expect(colorOf('p1')).toBe(FACTION_COLOR_BY_SLUG.jimraynor)
    expect(colorOf('p2')).toBe(FACTION_COLOR_BY_SLUG.queenofblades)
  })

  it('two players sharing a faction resolve to the same color', () => {
    const players = [
      player('p1', '/assets/heroes/aldaris.png', 0),
      player('p2', '/assets/heroes/aldaris.png', 3),
    ]
    const colorOf = makeColorOf(players)
    expect(colorOf('p1')).toBe(colorOf('p2'))
    expect(colorOf('p1')).toBe(FACTION_COLOR_BY_SLUG.aldaris)
  })

  it('falls back to the default faction color for an unknown ownerId', () => {
    const colorOf = makeColorOf([player('p1', '/assets/heroes/tassadar.png', 0)])
    expect(colorOf('unknown-owner')).toBe(FACTION_COLOR_BY_SLUG.arcturusmengsk)
  })
})

describe('makeOwnerVisuals', () => {
  it('returns color + unit model url + race + hero token + mind-control art for each owner', () => {
    const players = [
      player('p1', '/assets/heroes/theovermind.png', 0),
      player('p2', '/assets/heroes/tassadar.png', 1),
    ]
    const visualsOf = makeOwnerVisuals(players)
    expect(visualsOf('p1')).toEqual({
      color: FACTION_COLOR_BY_SLUG.theovermind,
      unitModelUrl: '/assets/models/units/zergling.obj',
      race: 'zerg',
      heroTokenArt: '/assets/heroes/theovermind.png',
      // Not a Protoss leader — never a real controller; Tassadar's printing is the fallback.
      mindControlArt: '/assets/markers/special/mindcontrol/tassadar.jpg',
    })
    expect(visualsOf('p2')).toEqual({
      color: FACTION_COLOR_BY_SLUG.tassadar,
      unitModelUrl: '/assets/models/units/zealot.obj',
      race: 'protoss',
      heroTokenArt: '/assets/heroes/tassadar.png',
      mindControlArt: '/assets/markers/special/mindcontrol/tassadar.jpg',
    })
  })
})
