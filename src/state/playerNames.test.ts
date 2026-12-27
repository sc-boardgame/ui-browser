import { afterEach, describe, expect, it } from 'vitest'
import { namePlayers, playerNameFrom, usePlayerNamesStore } from './playerNames'

afterEach(() => usePlayerNamesStore.setState({ names: {} }))

describe('playerNameFrom', () => {
  it('prefers the name, then "Player 2", then the id of a hand-made game', () => {
    expect(playerNameFrom({ player2: 'Ada' }, 'player2')).toBe('Ada')
    expect(playerNameFrom({}, 'player2')).toBe('Player 2')
    expect(playerNameFrom({}, 'raynor')).toBe('raynor')
  })
})

describe('namePlayers', () => {
  it('names every seat in a line, keeping each name as its player spelled it', () => {
    usePlayerNamesStore.setState({ names: { player1: 'bo$&', player2: 'ADA' } })
    expect(namePlayers("Player2 destroyed player1's base, player3 watched")).toBe(
      "ADA destroyed bo$&'s base, Player 3 watched",
    )
  })

  it('names the Overmind nobody plays', () => {
    expect(namePlayers('unplayed_overmind destroyed the base')).toBe(
      'The Overmind destroyed the base',
    )
  })

  it('does not take player1 for player10', () => {
    usePlayerNamesStore.setState({ names: { player1: 'Ada' } })
    expect(namePlayers('player10 passed')).toBe('Player 10 passed')
  })
})
