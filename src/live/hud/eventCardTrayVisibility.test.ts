// [Iteration 11, doc `.../iteration11/04-milestones.md` §2 M2, §5 05-testing.md §3] The full
// truth table for R5/R6's toggle/row lifetime — see `eventCardTrayVisibility.ts`'s own header for
// why this is two functions rather than one four-valued enum.
import { describe, expect, it } from 'vitest'
import type { CardId } from '../../engine/types'
import { eventCardTrayToggleVisible, eventCardTrayVisibility } from './eventCardTrayVisibility'

const CARD = 110 as unknown as CardId

describe('eventCardTrayVisibility', () => {
  it('phase closed -> absent, regardless of selection or hidden (05-testing.md §3: "phase closed -> absent")', () => {
    expect(eventCardTrayVisibility(false, null, false)).toBe('absent')
    expect(eventCardTrayVisibility(false, CARD, false)).toBe('absent')
    expect(eventCardTrayVisibility(false, null, true)).toBe('absent')
    expect(eventCardTrayVisibility(false, CARD, true)).toBe('absent')
  })

  it('open, no selection, not hidden -> rowWithToggle (05-testing.md §3: "open + no selection + not hidden -> rowWithToggle")', () => {
    expect(eventCardTrayVisibility(true, null, false)).toBe('rowWithToggle')
  })

  it('open, no selection, hidden -> absent (the ROW hides; the toggle itself survives via eventCardTrayToggleVisible below — "the toggle alone", 05-testing.md §3)', () => {
    expect(eventCardTrayVisibility(true, null, true)).toBe('absent')
  })

  it('open, a selection -> row, with no toggle (the R6 reading, 05-testing.md §3) — hidden is irrelevant once selected', () => {
    expect(eventCardTrayVisibility(true, CARD, false)).toBe('row')
    expect(eventCardTrayVisibility(true, CARD, true)).toBe('row')
  })

  it('the alternative R6 reading (toggle persists after selection) is one line: swap the `selectedCardId !== null` branch\'s return to `trayHidden ? \'absent\' : \'rowWithToggle\'` — this test row is the one that would need a matching edit', () => {
    // Documents the claim rather than asserting a hypothetical implementation — the CURRENT
    // (default, Q7) reading is what every other case in this file pins.
    expect(eventCardTrayVisibility(true, CARD, false)).toBe('row')
  })
})

describe('eventCardTrayToggleVisible ("the toggle renders iff the phase is open and nothing has been selected")', () => {
  it('true when the phase is open and nothing is selected, regardless of trayHidden', () => {
    expect(eventCardTrayToggleVisible(true, null)).toBe(true)
  })

  it('false once the phase closes', () => {
    expect(eventCardTrayToggleVisible(false, null)).toBe(false)
  })

  it('false once a card is selected', () => {
    expect(eventCardTrayToggleVisible(true, CARD)).toBe(false)
  })
})

describe('trayHidden resets on a closed->open transition (05-testing.md §3) — the lifecycle half of R5/R6', () => {
  it('is EventCardTray.tsx\'s own effect, not this module\'s — this pure module has no phase-history input at all, by design (see header)', () => {
    // A same-tick truth table cannot observe a TRANSITION; asserting the absence of a history
    // parameter here is the module-level half of that pin. `EventCardTray.test.tsx` pins the
    // actual reset behaviour against the store.
    expect(eventCardTrayVisibility.length).toBe(3)
  })
})
