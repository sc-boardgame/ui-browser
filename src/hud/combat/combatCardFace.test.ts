/**
 * combatCardFace.test.ts — milestone C.2 (doc 05 §3), extended by the Iteration 8 defect fix
 * ("attacker combat cards are already placed for some reason"), by A.3 (iteration 9, doc 01 §A.10),
 * by the maintainer's spectator requirement, and by the maintainer's placement-visibility
 * clarification (this task) — see `combatCardFace.ts`'s own header CORRECTION for the full argument
 * behind each.
 *
 * `combatCardFace` now takes `(own, cardId, faceUp, redactable, placed)`. The first four are
 * unchanged in meaning from the spectator-requirement milestone; `placed` is new: *"does the event
 * log confirm a card currently occupies this exact slot, independent of `cardId`."* It is only ever
 * consulted in one branch — `own === false`, `cardId === null`, `redactable === true` — because that
 * is the one place the old code's blanket "null + redactable ⇒ always back" assumption was wrong: a
 * fresh, nothing-placed-yet battle has `placed === false` everywhere, and the honest answer there is
 * `'empty'`, not `'back'`. Every other branch ignores `placed` entirely, which this file pins
 * explicitly rather than leaving as an unstated assumption.
 *
 * This file exercises the full state space in blocks matching the ask's scenarios:
 *
 * - **Participant, own side** (`own = true`) — `placed` never consulted.
 * - **Participant, opponent side, resolved id** (`own = false`, `cardId` non-null) — `placed` never
 *   consulted; both `redactable` regimes.
 * - **THE HONESTY RULE, redactable state, null id** (`own = false`, `cardId === null`,
 *   `redactable = true`) — `placed` is the ENTIRE deciding fact: `true` ⇒ `'back'` (the corrected,
 *   narrowed honesty rule), `false` ⇒ `'empty'` (the maintainer's reported defect, fixed).
 * - **THE HONESTY RULE's premise, non-redactable state** — `placed` never consulted.
 * - **Spectator, either side** (`own = false` on both) — the same `placed`-gated split as the
 *   opponent block, proving the fix is general.
 */
import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { combatCardFace } from './combatCardFace'

const CARD = cardId(7)

describe('combatCardFace — participant, own side (own=true, never redacted, in either regime, placed never consulted)', () => {
  it('null, faceUp=false, redactable=false, placed=false -> empty (not yet placed)', () => {
    expect(combatCardFace(true, null, false, false, false)).toBe('empty')
  })

  it('null, faceUp=true, redactable=false, placed=false -> empty (faceUp is irrelevant to an unplaced slot)', () => {
    expect(combatCardFace(true, null, true, false, false)).toBe('empty')
  })

  it('resolved id, faceUp=false, redactable=false, placed=false -> faceUp (you always see your own placed card)', () => {
    expect(combatCardFace(true, CARD, false, false, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=false, placed=false -> faceUp', () => {
    expect(combatCardFace(true, CARD, true, false, false)).toBe('faceUp')
  })

  it('the redactable flag makes no difference on the own side: null, faceUp=false, redactable=true, placed=false -> still empty', () => {
    expect(combatCardFace(true, null, false, true, false)).toBe('empty')
  })

  it('the redactable flag makes no difference on the own side: resolved id, faceUp=false, redactable=true, placed=false -> still faceUp', () => {
    expect(combatCardFace(true, CARD, false, true, false)).toBe('faceUp')
  })

  it('⭐ `placed` makes NO difference at all on the own side, for every other input held fixed', () => {
    for (const cid of [null, CARD]) {
      for (const faceUp of [false, true]) {
        for (const redactable of [false, true]) {
          expect(combatCardFace(true, cid, faceUp, redactable, false)).toBe(
            combatCardFace(true, cid, faceUp, redactable, true),
          )
        }
      }
    }
  })
})

describe('combatCardFace — participant, opponent side (own=false), resolved id (redaction is about the ID, not about revealing a known card; `placed` never consulted here either)', () => {
  // A.3 (doc 01 §A.10): PlayerView redacts hidden ids to `null` before the frame arrives, so a
  // resolved id in a redactable frame is proof the server already chose to show it — `faceUp` means
  // "forced face-up at placement" (Advanced Reconnaissance / Parasite), never "revealed," and plays no
  // part here. This was `'back'` before A.3; that was the defect this milestone fixes.
  it('resolved id, faceUp=false, redactable=true, placed=false -> faceUp (the id itself is the server-given permission)', () => {
    expect(combatCardFace(false, CARD, false, true, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=true, placed=false -> faceUp (faceUp is irrelevant once the state is redactable and the id resolves)', () => {
    expect(combatCardFace(false, CARD, true, true, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=false, redactable=false, placed=false -> STILL back — not-redactable only affects the null case', () => {
    expect(combatCardFace(false, CARD, false, false, false)).toBe('back')
  })

  it('resolved id, faceUp=true, redactable=false, placed=false -> faceUp', () => {
    expect(combatCardFace(false, CARD, true, false, false)).toBe('faceUp')
  })

  it('⭐ `placed` makes NO difference at all when `cardId` resolves, for every other input held fixed', () => {
    for (const faceUp of [false, true]) {
      for (const redactable of [false, true]) {
        expect(combatCardFace(false, CARD, faceUp, redactable, false)).toBe(
          combatCardFace(false, CARD, faceUp, redactable, true),
        )
      }
    }
  })
})

describe("combatCardFace — ⭐⭐⭐ THE HONESTY RULE, redactable state, null id (doc 05 §3, doc 01 §5) — `placed` is the deciding fact (this task's correction)", () => {
  it("own=false, null, redactable=true, placed=true -> back — the event log confirms a hidden card is genuinely there", () => {
    expect(combatCardFace(false, null, false, true, true)).toBe('back')
  })

  it('own=false, null, redactable=true, placed=true, faceUp=true -> STILL back — faceUp cannot rescue this into empty', () => {
    // faceUp means "forced face-up at placement," never "revealed" — it plays no part in the null
    // branch in either direction.
    expect(combatCardFace(false, null, true, true, true)).toBe('back')
  })

  it("⭐ own=false, null, redactable=true, placed=false -> EMPTY, not a back — the maintainer's reported defect, fixed", () => {
    // The premise the old code rested on ("a redacted null is always ambiguous") was wrong: the
    // event log tells every viewer whether a card sits in a slot, and here it says nothing does.
    expect(combatCardFace(false, null, false, true, false)).toBe('empty')
  })

  it('own=false, null, redactable=true, placed=false, faceUp=true -> STILL empty — faceUp is irrelevant to an unplaced slot', () => {
    expect(combatCardFace(false, null, true, true, false)).toBe('empty')
  })

  it("'back' is reachable for own=false under redactable=true if AND ONLY IF placed=true, for every faceUp value", () => {
    for (const faceUp of [false, true]) {
      expect(combatCardFace(false, null, faceUp, true, true)).toBe('back')
      expect(combatCardFace(false, null, faceUp, true, false)).toBe('empty')
    }
  })

  it("'empty' IS reachable for own=true with a null id, redactable=true, regardless of placed — the asymmetry is deliberate", () => {
    expect(combatCardFace(true, null, false, true, false)).toBe('empty')
    expect(combatCardFace(true, null, false, true, true)).toBe('empty')
  })
})

describe("combatCardFace — ⭐ THE HONESTY RULE's premise, non-redactable state (Iteration 8 defect fix; `placed` never consulted)", () => {
  it('own=false, null, faceUp=false, redactable=false, placed=false -> empty, NOT a back — this is the original defect fix itself', () => {
    // Complete local state (the prototype, mock mode): `null` is unambiguous on either side, so a
    // genuinely unplaced opponent slot must render the same empty outline the own side already gets.
    expect(combatCardFace(false, null, false, false, false)).toBe('empty')
  })

  it('own=false, null, faceUp=true, redactable=false, placed=false -> STILL empty — faceUp is irrelevant to an unplaced slot on either side', () => {
    expect(combatCardFace(false, null, true, false, false)).toBe('empty')
  })

  it('own=false, null, redactable=false, placed=true -> STILL empty — placed is irrelevant once the state cannot have been redacted', () => {
    // If `placed` mattered here, a stale event-log entry from a PREVIOUS live session could paint a
    // back over the mock board's genuinely-empty prototype state. It must not.
    expect(combatCardFace(false, null, false, false, true)).toBe('empty')
    expect(combatCardFace(false, null, true, false, true)).toBe('empty')
  })

  it("'empty' IS reachable for own=false when redactable=false, for every faceUp/placed value, but only when cardId is null", () => {
    for (const faceUp of [false, true]) {
      for (const placed of [false, true]) {
        expect(combatCardFace(false, null, faceUp, false, placed)).toBe('empty')
        expect(combatCardFace(false, CARD, faceUp, false, placed)).not.toBe('empty')
      }
    }
  })

  it('both own and non-own sides are judged identically when redactable=false: same cardId/faceUp -> same face, regardless of placed', () => {
    for (const faceUp of [false, true]) {
      for (const placed of [false, true]) {
        expect(combatCardFace(true, null, faceUp, false, placed)).toBe('empty')
        expect(combatCardFace(false, null, faceUp, false, placed)).toBe('empty')
      }
    }
  })
})

describe('combatCardFace — ⭐⭐ spectator, either side (own=false in both cases; maintainer requirement) — same `placed` gate as a participant\'s opponent side', () => {
  // A spectator is a viewer who is neither attacker nor defender (`viewerBattleSide(state) ===
  // null`). Neither screen side is their own placement, so BOTH the 'viewer' and 'opponent' screen
  // slots resolve `own = false` at the call site — this block proves the resulting behaviour is
  // exactly the "participant, opponent side" table above, on BOTH sides, not a weakened version of
  // it. `redactable = true` is the realistic case (a spectator only exists once there is a real
  // server to be a spectator OF), but the `own = false` branch itself does not know or care why it
  // was asked — that's the point of the fix.

  it('null, placed=true -> back on both would-be screen sides, never an empty outline — the log confirms both sides genuinely placed', () => {
    expect(combatCardFace(false, null, false, true, true)).toBe('back')
    expect(combatCardFace(false, null, true, true, true)).toBe('back')
  })

  it('⭐ null, placed=false -> empty on both would-be screen sides — nothing placed yet is nothing placed yet, spectator or not', () => {
    expect(combatCardFace(false, null, false, true, false)).toBe('empty')
    expect(combatCardFace(false, null, true, true, false)).toBe('empty')
  })

  it('a resolved id -> faceUp on both would-be screen sides regardless of placed — the server already chose to show it', () => {
    expect(combatCardFace(false, CARD, false, true, false)).toBe('faceUp')
    expect(combatCardFace(false, CARD, true, true, true)).toBe('faceUp')
  })

  it("'empty' is unreachable for a spectator under redactable=true, placed=true, for every cardId/faceUp combination — same guarantee a participant's opponent side gets", () => {
    for (const id of [null, CARD, cardId(0)]) {
      for (const faceUp of [false, true]) {
        expect(combatCardFace(false, id, faceUp, true, true)).not.toBe('empty')
      }
    }
  })
})

describe('combatCardFace — totality', () => {
  it('every one of the 32 (own, cardId, faceUp, redactable, placed) combinations returns a value without throwing', () => {
    const ownValues = [true, false]
    const cardIds = [null, CARD]
    const faceUpValues = [false, true]
    const redactableValues = [false, true]
    const placedValues = [false, true]
    for (const own of ownValues) {
      for (const id of cardIds) {
        for (const faceUp of faceUpValues) {
          for (const redactable of redactableValues) {
            for (const placed of placedValues) {
              expect(() => combatCardFace(own, id, faceUp, redactable, placed)).not.toThrow()
            }
          }
        }
      }
    }
  })
})
