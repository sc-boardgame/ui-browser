// The pure legal-cache freshness rule. Every case below is a REGRESSION test for the live defect
// described in legalCache.ts's header: the pre-fix rule was `lastSeq > legalSeq` alone, with no
// seat dimension at all, so the two "different seat" cases here were both `false` — which is what
// froze the map on the previous seat's (usually empty) command set while the console panel, which
// re-fetches on a seat change, kept showing the truth.

import { describe, expect, it } from 'vitest'
import {
  legalCacheBelongsToAnotherSeat,
  shouldRefetchLegal,
  type LegalCacheKey,
} from './legalCache'

/** The cache's initial state — nothing fetched yet. */
const NEVER_FETCHED: LegalCacheKey = { legalSeq: 0, legalSeat: null }

describe('shouldRefetchLegal: the seat dimension (the reported defect)', () => {
  it('refetches when the active seat differs from the cached seat, even at the SAME seq', () => {
    // The exact hotseat frame from the report: player2 acted at seq 94, the refetch for player2
    // returned [] (it is player1's turn now), then the hotseat switch moved the active seat to
    // player1 WITHOUT any new event. `lastSeq` is still 94, `legalSeq` is 94.
    expect(
      shouldRefetchLegal(
        { legalSeq: 94, legalSeat: 'player2' },
        { activeSeat: 'player1', lastSeq: 94 },
      ),
    ).toBe(true)
  })

  it('refetches on a seat change even when lastSeq has gone BACKWARDS', () => {
    // `syncSeatMeta` writes `session.lastSeq` (the SSE stream watermark), which can briefly trail
    // the store's own event-callback watermark. A seq-only rule reads that as "nothing to do".
    expect(
      shouldRefetchLegal(
        { legalSeq: 94, legalSeat: 'player2' },
        { activeSeat: 'player1', lastSeq: 91 },
      ),
    ).toBe(true)
  })

  it('refetches for the first seat resolved (nothing cached yet)', () => {
    expect(shouldRefetchLegal(NEVER_FETCHED, { activeSeat: 'player1', lastSeq: 0 })).toBe(true)
    expect(shouldRefetchLegal(NEVER_FETCHED, { activeSeat: 'player1', lastSeq: undefined })).toBe(
      true,
    )
  })

  it('does not refetch with no active seat — there is nobody to fetch as', () => {
    expect(shouldRefetchLegal(NEVER_FETCHED, { activeSeat: null, lastSeq: 42 })).toBe(false)
    expect(
      shouldRefetchLegal({ legalSeq: 5, legalSeat: 'player1' }, { activeSeat: null, lastSeq: 42 }),
    ).toBe(false)
  })
})

describe('shouldRefetchLegal: the seq dimension (unchanged coalescing)', () => {
  it('refetches once lastSeq advances past legalSeq for the same seat', () => {
    expect(
      shouldRefetchLegal(
        { legalSeq: 5, legalSeat: 'raynor' },
        { activeSeat: 'raynor', lastSeq: 9 },
      ),
    ).toBe(true)
  })

  it('does not refetch while the same seat is already caught up', () => {
    expect(
      shouldRefetchLegal(
        { legalSeq: 9, legalSeat: 'raynor' },
        { activeSeat: 'raynor', lastSeq: 9 },
      ),
    ).toBe(false)
  })

  it('does not refetch for a same-seat lastSeq that has not advanced (one refetch per burst)', () => {
    expect(
      shouldRefetchLegal(
        { legalSeq: 9, legalSeat: 'raynor' },
        { activeSeat: 'raynor', lastSeq: 4 },
      ),
    ).toBe(false)
    expect(
      shouldRefetchLegal(
        { legalSeq: 9, legalSeat: 'raynor' },
        { activeSeat: 'raynor', lastSeq: undefined },
      ),
    ).toBe(false)
  })
})

describe('legalCacheBelongsToAnotherSeat', () => {
  it('is true whenever the cached seat is not the active one', () => {
    expect(
      legalCacheBelongsToAnotherSeat(
        { legalSeq: 94, legalSeat: 'player2' },
        { activeSeat: 'player1', lastSeq: 94 },
      ),
    ).toBe(true)
  })

  it('is true for a never-fetched cache under a resolved seat (nothing usable is held)', () => {
    expect(
      legalCacheBelongsToAnotherSeat(NEVER_FETCHED, { activeSeat: 'player1', lastSeq: 1 }),
    ).toBe(true)
  })

  it('is false while the cache names exactly the active seat', () => {
    expect(
      legalCacheBelongsToAnotherSeat(
        { legalSeq: 3, legalSeat: 'player1' },
        { activeSeat: 'player1', lastSeq: 90 },
      ),
    ).toBe(false)
  })
})
