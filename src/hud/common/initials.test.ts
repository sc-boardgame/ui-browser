import { describe, expect, it } from 'vitest'
import { leaderInitials } from './initials'

describe('leaderInitials', () => {
  it('matches the doc 05 §1.2 examples', () => {
    expect(leaderInitials('Arcturus Mengsk')).toBe('AM')
    expect(leaderInitials('Aldaris')).toBe('AL')
    expect(leaderInitials('Queen of Blades')).toBe('QB')
  })

  it('handles a plain two-word name', () => {
    expect(leaderInitials('Jim Raynor')).toBe('JR')
  })

  it('skips stop words even when they are not in the middle', () => {
    expect(leaderInitials('The Overmind')).toBe('OV')
  })

  it('falls back to the raw words when every word is a stop word', () => {
    expect(leaderInitials('The')).toBe('TH')
  })

  it('collapses extra whitespace', () => {
    expect(leaderInitials('  Arcturus   Mengsk  ')).toBe('AM')
  })

  it('returns an empty string for empty input', () => {
    expect(leaderInitials('')).toBe('')
    expect(leaderInitials('   ')).toBe('')
  })
})
