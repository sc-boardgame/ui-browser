/**
 * handDiscard.test.ts — the colocated tests for the Regrouping Step 9 discard resolver.
 *
 * Structured around the four things that can actually go wrong here, in the order the hookup guide
 * ranks them:
 *
 *  1. **the legality rule (§3.1)** — Y must come from the server's offer and nothing else. The
 *     negative control is the one that matters: a hand deliberately sized so that a client-side
 *     `hand.length - handLimit` would produce a DIFFERENT number than the offer does, asserting we
 *     report the offer's.
 *  2. **selection, not construction** — the submitted command must be the offered `legal` element
 *     with only its editable `cards` replaced, which is checked field by field (and by asserting
 *     the offer object itself was not mutated).
 *  3. **the shared-state property (§5.2)** — `selected` (what the hand marks) and `selectedCount`
 *     (what the button counts) are the same set, by construction; asserted directly, because
 *     sharing a function is not the same as testing the property.
 *  4. **honest degradation** — stale picks, empty offers, absent view.
 */
import { describe, expect, it } from 'vitest'
import type { Command, DiscardCombatCards, PlayerView as WirePlayerView } from 'sc-console/core'
import { handDiscardLabel, handDiscardOffer, handDiscardState } from './handDiscard'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** A `PlayerView` carrying only what `cardSetChoices` reads — the seat's own hand. Mirrors
 *  `commandsArea.test.ts`'s `wireViewWithFrame` minimal-builder convention. */
function wireViewWithHand(hand: number[], seat = 'p1'): WirePlayerView {
  return {
    player: seat,
    state: { players: [{ key: seat, value: { hand } }] },
  } as unknown as WirePlayerView
}

/** The server's canonical offer, as `LegalCommandGenerator.legalDiscardCombatCards` builds it:
 *  the player's lowest-`CardId` cards, exactly as many as he owes. */
function offer(cards: number[], player = 'p1'): Command {
  return cmd({ '@type': 'DiscardCombatCards', player, cards })
}

const NONE = new Set<number>()

describe('handDiscardOffer — the presence check that IS the legality question', () => {
  it('finds the one offered DiscardCombatCards', () => {
    const only = offer([10, 11])
    expect(handDiscardOffer([cmd({ '@type': 'PassMobilizeStep' }), only, cmd({ '@type': 'UseDoubleTime' })])).toBe(only)
  })

  it('answers undefined when the server is not offering one', () => {
    expect(handDiscardOffer([cmd({ '@type': 'DeclineEventCards' })])).toBeUndefined()
    expect(handDiscardOffer([])).toBeUndefined()
  })
})

describe('handDiscardState — active/inactive', () => {
  it('is inactive with no offer, and reports zeroed counts rather than a null of its own', () => {
    const s = handDiscardState([], wireViewWithHand([10, 11, 12]), new Set([10]))
    expect(s.active).toBe(false)
    expect(s.requiredCount).toBe(0)
    expect(s.selectedCount).toBe(0)
    expect(s.hand).toEqual([])
    expect(s.command).toBeNull()
  })

  // "no offer" is genuinely indistinguishable from "not my turn" / "someone else still owes" /
  // "already satisfied" from the client, and that is correct — the UI must not try to tell them
  // apart, and this test exists so a future edit does not add a frame read that pretends to.
  it('is inactive without a view, even when an offer exists', () => {
    expect(handDiscardState([offer([10])], undefined, NONE).active).toBe(false)
  })

  it('is active whenever an offer exists, before anything is picked', () => {
    const s = handDiscardState([offer([10, 11])], wireViewWithHand([10, 11, 12, 13]), NONE)
    expect(s.active).toBe(true)
    expect(s.requiredCount).toBe(2)
    expect(s.selectedCount).toBe(0)
    expect(s.command).toBeNull()
  })
})

describe('requiredCount comes from the server, never from a client-side rule (hookup guide §3.1)', () => {
  it('reads Y off the offer\'s own cards.length', () => {
    const view = wireViewWithHand([10, 11, 12, 13, 14, 15, 16])
    expect(handDiscardState([offer([10])], view, NONE).requiredCount).toBe(1)
    expect(handDiscardState([offer([10, 11, 12])], view, NONE).requiredCount).toBe(3)
  })

  /**
   * The negative control, and the point of this whole describe block. A 7-card hand with a 5-card
   * hand limit owes 2 — but the hand limit is `EventCardTurnQuery.combatCardHandLimit`, a per-race,
   * event-card-modifiable server rule this client cannot see and must never guess. Here the server
   * offers THREE (a plausible real case: an event card lowered the limit), and any client-side
   * `hand.length - 5` would say two. We must say three.
   */
  it('follows the offer even when it disagrees with any hand-size arithmetic the client could do', () => {
    const s = handDiscardState([offer([10, 11, 12])], wireViewWithHand([10, 11, 12, 13, 14, 15, 16]), NONE)
    expect(s.hand).toHaveLength(7)
    expect(s.requiredCount).toBe(3)
    expect(s.requiredCount).not.toBe(s.hand.length - 5)
  })
})

describe('the composed command is SELECTED and narrowed, never constructed', () => {
  const view = wireViewWithHand([10, 11, 12, 13])

  it('stays null until exactly requiredCount cards are picked', () => {
    const legal = [offer([10, 11])]
    expect(handDiscardState(legal, view, new Set([13])).command).toBeNull()
    expect(handDiscardState(legal, view, new Set([13, 12])).command).not.toBeNull()
    // Over-shooting is refused too — the step means "discard TO the limit", and over-discarding is
    // irreversible. See the module header for why this is equality and not `>=`.
    expect(handDiscardState(legal, view, new Set([13, 12, 11])).command).toBeNull()
  })

  it('carries every non-editable field of the offered legal element through verbatim', () => {
    const offered = offer([10, 11]) as unknown as DiscardCombatCards & { player: string }
    const { command } = handDiscardState([offered], view, new Set([12, 13]))
    expect(command).not.toBeNull()
    expect(command!['@type']).toBe('DiscardCombatCards')
    expect((command as unknown as { player: string }).player).toBe('p1')
    // Only `cards`, the one `editable: ['cardSet']` aspect, differs from the offer.
    expect(command!.cards).toEqual([12, 13])
  })

  it('does not mutate the offered legal element (withCards copies)', () => {
    const offered = offer([10, 11]) as unknown as DiscardCombatCards
    handDiscardState([offered], view, new Set([12, 13]))
    expect(offered.cards).toEqual([10, 11])
  })

  it('orders cards by the HAND, not by click order, so the same picks always compose the same command', () => {
    const a = handDiscardState([offer([10, 11])], view, new Set([13, 11]))
    const b = handDiscardState([offer([10, 11])], view, new Set([11, 13]))
    expect(a.command!.cards).toEqual([11, 13])
    expect(b.command!.cards).toEqual(a.command!.cards)
  })
})

describe('stale picks degrade honestly rather than blocking the button', () => {
  it('drops a picked card that is no longer in the hand, and does not count it', () => {
    // 99 was picked, then a re-seed took it away.
    const s = handDiscardState([offer([10])], wireViewWithHand([10, 11, 12]), new Set([99, 11]))
    expect(s.selected).toEqual([11])
    expect(s.selectedCount).toBe(1)
    expect(s.command).not.toBeNull()
    expect(s.command!.cards).toEqual([11])
  })

  it('a selection made entirely of stale ids reads as an empty selection, never as a submittable one', () => {
    const s = handDiscardState([offer([10])], wireViewWithHand([10, 11]), new Set([98, 99]))
    expect(s.selectedCount).toBe(0)
    expect(s.command).toBeNull()
  })
})

/**
 * Hookup guide §5.2, asserted directly rather than left implied by the two consumers calling the
 * same function: what `hud/bottom/CardHand.tsx` MARKS (`selected`) and what
 * `live/hud/CommandsArea.tsx`'s button COUNTS (`selectedCount`) are one answer. If these could ever
 * disagree, the player would see three cards lit up under a button reading "2/3".
 */
describe('the hand marking and the button count can never disagree', () => {
  it('selectedCount is exactly selected.length, for every selection shape', () => {
    const view = wireViewWithHand([10, 11, 12, 13])
    const selections = [NONE, new Set([10]), new Set([10, 13]), new Set([99]), new Set([10, 99]), new Set([10, 11, 12, 13])]
    for (const selected of selections) {
      const s = handDiscardState([offer([10, 11])], view, selected)
      expect(s.selectedCount).toBe(s.selected.length)
      // …and everything marked is a real hand card, so no card can light up outside the hand.
      for (const id of s.selected) expect(s.hand).toContain(id)
    }
  })

  it('the button is enabled exactly when the marked count equals the required count', () => {
    const view = wireViewWithHand([10, 11, 12, 13])
    for (const selected of [NONE, new Set([10]), new Set([10, 11]), new Set([10, 11, 12])]) {
      const s = handDiscardState([offer([10, 11])], view, selected)
      expect(s.command !== null).toBe(s.selectedCount === s.requiredCount)
    }
  })
})

describe('handDiscardLabel', () => {
  it('reads X/Y', () => {
    expect(handDiscardLabel(0, 3)).toBe('Discard 0/3 selected cards')
    expect(handDiscardLabel(2, 3)).toBe('Discard 2/3 selected cards')
  })

  // The overwhelmingly common case is one card over the limit; "1/1 selected cards" reads like a bug.
  it('is singular when exactly one card is owed', () => {
    expect(handDiscardLabel(0, 1)).toBe('Discard 0/1 selected card')
    expect(handDiscardLabel(1, 1)).toBe('Discard 1/1 selected card')
  })
})
