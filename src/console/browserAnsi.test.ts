import { describe, expect, it } from 'vitest'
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

  it('resolves each console player id (== lowercase faction name) to its faction color', () => {
    expect(colorForPlayer('raynor')).toBe('#3f78c9')
    expect(colorForPlayer('mengsk')).toBe('#d64545')
    expect(colorForPlayer('kerrigan')).toBe('#8b5cc9')
    expect(colorForPlayer('overmind')).toBe('#4caf6b')
    expect(colorForPlayer('aldaris')).toBe('#d98336')
    expect(colorForPlayer('tassadar')).toBe('#e0b53a')
  })

  it('is deterministic for the same player name', () => {
    expect(colorForPlayer('raynor')).toBe(colorForPlayer('raynor'))
  })

  it('two players on the same faction render the same color', () => {
    expect(colorForPlayer('kerrigan')).toBe(colorForPlayer('KERRIGAN'))
  })

  it('returns undefined (not a forced color) for generic/unrecognized seat ids — regression guard: a GREEN player must not get a RED console', () => {
    expect(colorForPlayer('player1')).toBeUndefined()
    expect(colorForPlayer('player2')).toBeUndefined()
    expect(colorForPlayer('nobody')).toBeUndefined()
  })

  it('differs for at least some distinct players (not a constant fallback)', () => {
    const colors = new Set(
      ['raynor', 'mengsk', 'kerrigan', 'overmind', 'aldaris', 'tassadar'].map(colorForPlayer),
    )
    expect(colors.size).toBeGreaterThan(1)
  })
})
