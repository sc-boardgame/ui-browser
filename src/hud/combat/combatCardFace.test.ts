/**
 * combatCardFace.test.ts — milestone C.2 (doc 05 §3, doc 07 §3's acceptance list for this
 * milestone: "every row of doc 05 §3's table, both sides, faceUp both ways").
 *
 * The full state table has eight combinations (`side` × `cardId null/resolved` × `faceUp`
 * true/false); every one is exercised below, individually — not just via `it.each`, so a failing
 * row's own test name says exactly which combination broke.
 */
import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { combatCardFace } from './combatCardFace'

const CARD = cardId(7)

describe('combatCardFace — viewer side (never redacted)', () => {
  it('null, faceUp=false -> empty (not yet placed)', () => {
    expect(combatCardFace('viewer', null, false)).toBe('empty')
  })

  it('null, faceUp=true -> empty (faceUp is irrelevant to an unplaced slot)', () => {
    expect(combatCardFace('viewer', null, true)).toBe('empty')
  })

  it('resolved id, faceUp=false -> faceUp (you always see your own placed card)', () => {
    expect(combatCardFace('viewer', CARD, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true -> faceUp', () => {
    expect(combatCardFace('viewer', CARD, true)).toBe('faceUp')
  })
})

describe('combatCardFace — opponent side (doc 05 §3\'s "hidden" and "face-up" rows)', () => {
  it('resolved id, faceUp=false -> back (hidden, even though the id itself resolves)', () => {
    expect(combatCardFace('opponent', CARD, false)).toBe('back')
  })

  it('resolved id, faceUp=true -> faceUp (an explicit reveal shows the real face)', () => {
    expect(combatCardFace('opponent', CARD, true)).toBe('faceUp')
  })
})

describe('combatCardFace — ⭐ THE HONESTY RULE (doc 05 §3, doc 01 §5)', () => {
  it('opponent, null, faceUp=false -> back, never an empty outline', () => {
    expect(combatCardFace('opponent', null, false)).toBe('back')
  })

  it('opponent, null, faceUp=true -> STILL back, never an empty outline', () => {
    // The pin: `faceUp` cannot rescue a null id into 'empty' on the opponent's side. A null id is
    // ambiguous (not-placed vs. placed-but-redacted) regardless of the faceUp flag's value, so the
    // only honest answer under both readings is a card back.
    expect(combatCardFace('opponent', null, true)).toBe('back')
  })

  it("'empty' is unreachable for side==='opponent', for every cardId/faceUp combination", () => {
    const cardIds: (ReturnType<typeof cardId> | null)[] = [null, CARD, cardId(0)]
    const faceUpValues = [false, true]
    for (const id of cardIds) {
      for (const faceUp of faceUpValues) {
        expect(combatCardFace('opponent', id, faceUp)).not.toBe('empty')
      }
    }
  })

  it("'empty' IS reachable for side==='viewer' with a null id — the asymmetry is deliberate", () => {
    expect(combatCardFace('viewer', null, false)).toBe('empty')
  })
})

describe('combatCardFace — totality', () => {
  it('every one of the 8 (side, cardId, faceUp) combinations returns a value without throwing', () => {
    const sides = ['viewer', 'opponent'] as const
    const cardIds = [null, CARD]
    const faceUpValues = [false, true]
    for (const side of sides) {
      for (const id of cardIds) {
        for (const faceUp of faceUpValues) {
          expect(() => combatCardFace(side, id, faceUp)).not.toThrow()
        }
      }
    }
  })
})
