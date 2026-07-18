import { describe, expect, it } from 'vitest'
import { playerId } from '../../engine/types'
import type { PlayerSummary } from '../../engine/types'
import { selectOpponents } from './opponents'

const players: PlayerSummary[] = [
  {
    id: playerId('arcturusmengsk'),
    name: 'Arcturus Mengsk',
    leader: 'Arcturus Mengsk',
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 4,
    isActive: false,
    heroArt: '/assets/heroes/arcturusmengsk.png',
  },
  {
    id: playerId('aldaris'),
    name: 'Aldaris',
    leader: 'Aldaris',
    race: 'protoss',
    colorIndex: 1,
    conquestPoints: 5,
    isActive: true,
    heroArt: '/assets/heroes/aldaris.png',
  },
  {
    id: playerId('queenofblades'),
    name: 'Queen of Blades',
    leader: 'Queen of Blades',
    race: 'zerg',
    colorIndex: 2,
    conquestPoints: 6,
    isActive: false,
    heroArt: '/assets/heroes/queenofblades.png',
  },
]

describe('selectOpponents', () => {
  it('excludes the local player and keeps the rest in order', () => {
    const result = selectOpponents(players, playerId('arcturusmengsk'))
    expect(result.map((p) => p.id)).toEqual([playerId('aldaris'), playerId('queenofblades')])
  })

  it('returns all players unchanged when localPlayerId is null (not yet seeded)', () => {
    expect(selectOpponents(players, null)).toEqual(players)
  })

  it('returns all players when the local id matches nobody', () => {
    expect(selectOpponents(players, playerId('nobody'))).toEqual(players)
  })

  it('returns an empty list when everyone is the local player (degenerate case)', () => {
    const single = [players[0]]
    expect(selectOpponents(single, players[0].id)).toEqual([])
  })
})
