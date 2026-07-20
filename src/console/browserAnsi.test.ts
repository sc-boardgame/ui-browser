import { describe, expect, it } from 'vitest'
import { PLAYER_COLORS } from '../state/palette'
import { colorForPlayer, padSeq } from './browserAnsi'

describe('padSeq', () => {
  it('right-pads to width 5, matching the terminal', () => {
    expect(padSeq(7)).toBe('    7')
    expect(padSeq(214)).toBe('  214')
    expect(padSeq(100000)).toBe('100000') // wider than 5 — padStart is a no-op, never truncates
  })
})

describe('colorForPlayer', () => {
  it('returns undefined for no player', () => {
    expect(colorForPlayer(null)).toBeUndefined()
    expect(colorForPlayer(undefined)).toBeUndefined()
    expect(colorForPlayer('')).toBeUndefined()
  })

  it('is deterministic for the same player name', () => {
    expect(colorForPlayer('player1')).toBe(colorForPlayer('player1'))
  })

  it('picks a color from the shared palette', () => {
    const color = colorForPlayer('player2')
    expect(color).toBeDefined()
    expect(PLAYER_COLORS).toContain(color)
  })

  it('differs for at least some distinct names (not a constant fallback)', () => {
    const colors = new Set(['player1', 'player2', 'player3', 'raynor', 'kerrigan'].map(colorForPlayer))
    expect(colors.size).toBeGreaterThan(1)
  })
})
