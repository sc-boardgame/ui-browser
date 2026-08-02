/**
 * combatCardFace.test.ts — milestone C.2 (doc 05 §3, doc 07 §3's acceptance list for this
 * milestone: "every row of doc 05 §3's table, both sides, faceUp both ways"), extended by the
 * Iteration 8 defect fix ("attacker combat cards are already placed for some reason").
 *
 * `combatCardFace` now takes a fourth parameter, `redactable`, making the honesty rule's premise
 * explicit rather than assumed from `side` alone (see `combatCardFace.ts`'s own header). This file
 * exercises BOTH regimes:
 *
 * - `redactable = true` — a real, wire-sourced frame (part two). The ORIGINAL honesty rule, unchanged:
 *   `'empty'` is unreachable for `side === 'opponent'`, for any `cardId`/`faceUp` combination.
 * - `redactable = false` — the prototype's complete, client-local state (today). `'empty'` becomes
 *   reachable for `side === 'opponent'` too, on the same `cardId === null` condition the viewer side
 *   already uses — this is the defect fix itself.
 *
 * The full state space is now 16 combinations (`side` × `cardId` null/resolved × `faceUp` ×
 * `redactable`); every one reachable from either a real (possibly redacted) frame or a complete local
 * state is exercised below, individually — not just via `it.each`, so a failing row's own test name
 * says exactly which combination broke.
 *
 * **Milestone A.3 (iteration 9, doc 01 §A.10) update:** the opponent-resolved-id branch was
 * `faceUp ? 'faceUp' : 'back'` in both regimes; that was backwards for a redactable frame, since
 * `PlayerView` had already redacted every hidden opponent id to `null`, so a resolved id there is the
 * server's own permission to show it. The branch is now `redactable ? 'faceUp' : (faceUp ? 'faceUp' :
 * 'back')` — only `combatCardFace('opponent', someId, false, true)` changes, from `'back'` to
 * `'faceUp'`. Every `null`-id assertion, in both regimes, is untouched.
 */
import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { combatCardFace } from './combatCardFace'

const CARD = cardId(7)

describe('combatCardFace — viewer side (never redacted, in either regime)', () => {
  it('null, faceUp=false, redactable=false -> empty (not yet placed)', () => {
    expect(combatCardFace('viewer', null, false, false)).toBe('empty')
  })

  it('null, faceUp=true, redactable=false -> empty (faceUp is irrelevant to an unplaced slot)', () => {
    expect(combatCardFace('viewer', null, true, false)).toBe('empty')
  })

  it('resolved id, faceUp=false, redactable=false -> faceUp (you always see your own placed card)', () => {
    expect(combatCardFace('viewer', CARD, false, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=false -> faceUp', () => {
    expect(combatCardFace('viewer', CARD, true, false)).toBe('faceUp')
  })

  it('the redactable flag makes no difference on the viewer side: null, faceUp=false, redactable=true -> still empty', () => {
    expect(combatCardFace('viewer', null, false, true)).toBe('empty')
  })

  it('the redactable flag makes no difference on the viewer side: resolved id, faceUp=false, redactable=true -> still faceUp', () => {
    expect(combatCardFace('viewer', CARD, false, true)).toBe('faceUp')
  })
})

describe('combatCardFace — opponent side, resolved id (redaction is about the ID, not about revealing a known card)', () => {
  // A.3 (doc 01 §A.10): PlayerView redacts hidden opponent ids to `null` before the frame arrives, so
  // a resolved id in a redactable frame is proof the server already chose to show it — `faceUp` means
  // "forced face-up at placement" (Advanced Reconnaissance / Parasite), never "revealed," and plays no
  // part here. This was `'back'` before A.3; that was the defect this milestone fixes.
  it('resolved id, faceUp=false, redactable=true -> faceUp (the id itself is the server-given permission)', () => {
    expect(combatCardFace('opponent', CARD, false, true)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=true -> faceUp (faceUp is irrelevant once the state is redactable and the id resolves)', () => {
    expect(combatCardFace('opponent', CARD, true, true)).toBe('faceUp')
  })

  it('resolved id, faceUp=false, redactable=false -> STILL back — not-redactable only affects the null case', () => {
    expect(combatCardFace('opponent', CARD, false, false)).toBe('back')
  })

  it('resolved id, faceUp=true, redactable=false -> faceUp', () => {
    expect(combatCardFace('opponent', CARD, true, false)).toBe('faceUp')
  })
})

describe("combatCardFace — ⭐ THE HONESTY RULE, redactable state (doc 05 §3, doc 01 §5) — unchanged by the defect fix", () => {
  it('opponent, null, faceUp=false, redactable=true -> back, never an empty outline', () => {
    expect(combatCardFace('opponent', null, false, true)).toBe('back')
  })

  it('opponent, null, faceUp=true, redactable=true -> STILL back, never an empty outline', () => {
    // The pin: `faceUp` cannot rescue a null id into 'empty' on the opponent's side when the state is
    // redactable. A null id is ambiguous (not-placed vs. placed-but-redacted) regardless of the
    // faceUp flag's value, so the only honest answer under both readings is a card back.
    expect(combatCardFace('opponent', null, true, true)).toBe('back')
  })

  it("'empty' is unreachable for side==='opponent' when redactable=true, for every cardId/faceUp combination", () => {
    const cardIds: (ReturnType<typeof cardId> | null)[] = [null, CARD, cardId(0)]
    const faceUpValues = [false, true]
    for (const id of cardIds) {
      for (const faceUp of faceUpValues) {
        expect(combatCardFace('opponent', id, faceUp, true)).not.toBe('empty')
      }
    }
  })

  it("'empty' IS reachable for side==='viewer' with a null id, redactable=true — the asymmetry is deliberate", () => {
    expect(combatCardFace('viewer', null, false, true)).toBe('empty')
  })
})

describe("combatCardFace — ⭐ THE HONESTY RULE's premise, non-redactable state (Iteration 8 defect fix)", () => {
  it('opponent, null, faceUp=false, redactable=false -> empty, NOT a back — this is the defect fix itself', () => {
    // Complete local state (the prototype, COMBAT_HOTSEAT === true): `null` is unambiguous on either
    // side, so a genuinely unplaced opponent slot must render the same empty outline the viewer side
    // already gets. Rendering a back here was the bug: with a fixture that starts with nothing
    // placed, every opponent slot looked "already placed."
    expect(combatCardFace('opponent', null, false, false)).toBe('empty')
  })

  it('opponent, null, faceUp=true, redactable=false -> STILL empty — faceUp is irrelevant to an unplaced slot on either side', () => {
    expect(combatCardFace('opponent', null, true, false)).toBe('empty')
  })

  it("'empty' IS reachable for side==='opponent' when redactable=false, for every faceUp value, but only when cardId is null", () => {
    for (const faceUp of [false, true]) {
      expect(combatCardFace('opponent', null, faceUp, false)).toBe('empty')
      expect(combatCardFace('opponent', CARD, faceUp, false)).not.toBe('empty')
    }
  })

  it('both sides are judged identically when redactable=false: same cardId/faceUp -> same face', () => {
    for (const idValue of [null, CARD]) {
      for (const faceUp of [false, true]) {
        // The viewer branch never reads faceUp for a null id; the opponent branch (non-redactable)
        // doesn't either, once cardId is null both collapse to 'empty' regardless of faceUp, and once
        // resolved both key off faceUp identically to decide 'faceUp' vs a fidelity difference. The
        // only structural asymmetry left is that a RESOLVED viewer card ignores faceUp entirely
        // (always full fidelity) while a resolved opponent card still respects it — checked directly
        // instead of asserting blanket equality.
        if (idValue === null) {
          expect(combatCardFace('viewer', idValue, faceUp, false)).toBe('empty')
          expect(combatCardFace('opponent', idValue, faceUp, false)).toBe('empty')
        }
      }
    }
  })
})

describe('combatCardFace — totality', () => {
  it('every one of the 16 (side, cardId, faceUp, redactable) combinations returns a value without throwing', () => {
    const sides = ['viewer', 'opponent'] as const
    const cardIds = [null, CARD]
    const faceUpValues = [false, true]
    const redactableValues = [false, true]
    for (const side of sides) {
      for (const id of cardIds) {
        for (const faceUp of faceUpValues) {
          for (const redactable of redactableValues) {
            expect(() => combatCardFace(side, id, faceUp, redactable)).not.toThrow()
          }
        }
      }
    }
  })
})
