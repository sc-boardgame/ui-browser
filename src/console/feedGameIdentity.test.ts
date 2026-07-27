import { describe, expect, it } from 'vitest'
import { reconcileFeedGame } from './feedGameIdentity'

describe('reconcileFeedGame', () => {
  it('keeps the feed when the stored game is the one the server is serving', () => {
    expect(reconcileFeedGame({ gameId: 'g1', hasEvents: true }, 'g1')).toBe('keep')
  })

  it('keeps an empty feed already attributed to this game (nothing to do, but not a re-clear)', () => {
    expect(reconcileFeedGame({ gameId: 'g1', hasEvents: false }, 'g1')).toBe('keep')
  })

  it('clears the feed when a DIFFERENT game is being served (the reported B1/B2 defect)', () => {
    expect(reconcileFeedGame({ gameId: 'g1', hasEvents: true }, 'g2')).toBe('clear')
  })

  it('clears even an empty feed attributed to another game, so the id is not left stale', () => {
    expect(reconcileFeedGame({ gameId: 'g1', hasEvents: false }, 'g2')).toBe('clear')
  })

  it('adopts a fresh, unattributed, empty feed — the first-ever page load', () => {
    expect(reconcileFeedGame({ gameId: undefined, hasEvents: false }, 'g1')).toBe('adopt')
  })

  it('clears an unattributed tail that HAS events: a pre-fix blob cannot be proven to be ours', () => {
    expect(reconcileFeedGame({ gameId: undefined, hasEvents: true }, 'g1')).toBe('clear')
  })

  it('is idempotent — re-running it after an adopt/clear yields keep', () => {
    const first = reconcileFeedGame({ gameId: 'old', hasEvents: true }, 'new')
    expect(first).toBe('clear')
    // After the clear, the store records `new` as the feed's game.
    expect(reconcileFeedGame({ gameId: 'new', hasEvents: false }, 'new')).toBe('keep')
  })
})
