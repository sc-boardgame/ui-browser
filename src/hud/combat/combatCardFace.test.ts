/**
 * ## The sixth parameter, `concealOwn`
 *
 * *"After confirming card placement, the own cards should flip on the backside (show backside of
 * cards only) until the skirmish is resolved."* `concealOwn` means *"the viewer's own
 * card-placement window is currently closed"* and is the only parameter here that is NOT about
 * redaction — the owner may always see their own card; this is a presentation rule about a card
 * they have already committed.
 */
import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { combatCardFace } from './combatCardFace'

const CARD = cardId(7)

// Every case in this block now runs with `concealOwn: false` — the viewer's own placement window
// OPEN, i.e. mid-turn, which is the regime this block was written to describe ("you always see
// your own placed card"). It stays exactly as true as it ever was, now with its precondition
// stated.
describe('combatCardFace — participant, own side, placement window OPEN (own=true, never redacted, in either regime, placed never consulted)', () => {
  it('null, faceUp=false, redactable=false, placed=false -> empty (not yet placed)', () => {
    expect(combatCardFace(true, null, false, false, false, false)).toBe('empty')
  })

  it('null, faceUp=true, redactable=false, placed=false -> empty (faceUp is irrelevant to an unplaced slot)', () => {
    expect(combatCardFace(true, null, true, false, false, false)).toBe('empty')
  })

  it('resolved id, faceUp=false, redactable=false, placed=false -> faceUp (you always see your own placed card)', () => {
    expect(combatCardFace(true, CARD, false, false, false, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=false, placed=false -> faceUp', () => {
    expect(combatCardFace(true, CARD, true, false, false, false)).toBe('faceUp')
  })

  it('the redactable flag makes no difference on the own side: null, faceUp=false, redactable=true, placed=false -> still empty', () => {
    expect(combatCardFace(true, null, false, true, false, false)).toBe('empty')
  })

  it('the redactable flag makes no difference on the own side: resolved id, faceUp=false, redactable=true, placed=false -> still faceUp', () => {
    expect(combatCardFace(true, CARD, false, true, false, false)).toBe('faceUp')
  })

  it('⭐ `placed` makes NO difference at all on the own side, for every other input held fixed', () => {
    for (const cid of [null, CARD]) {
      for (const faceUp of [false, true]) {
        for (const redactable of [false, true]) {
          expect(combatCardFace(true, cid, faceUp, redactable, false, false)).toBe(
            combatCardFace(true, cid, faceUp, redactable, true, false),
          )
        }
      }
    }
  })
})

describe('combatCardFace — participant, opponent side (own=false), resolved id (redaction is about the ID, not about revealing a known card; `placed` never consulted here either)', () => {
  it('resolved id, faceUp=false, redactable=true, placed=false -> faceUp (the id itself is the server-given permission)', () => {
    expect(combatCardFace(false, CARD, false, true, false, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=true, placed=false -> faceUp (faceUp is irrelevant once the state is redactable and the id resolves)', () => {
    expect(combatCardFace(false, CARD, true, true, false, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=false, redactable=false, placed=false -> STILL back — not-redactable only affects the null case', () => {
    expect(combatCardFace(false, CARD, false, false, false, false)).toBe('back')
  })

  it('resolved id, faceUp=true, redactable=false, placed=false -> faceUp', () => {
    expect(combatCardFace(false, CARD, true, false, false, false)).toBe('faceUp')
  })

  it('⭐ `placed` makes NO difference at all when `cardId` resolves, for every other input held fixed', () => {
    for (const faceUp of [false, true]) {
      for (const redactable of [false, true]) {
        expect(combatCardFace(false, CARD, faceUp, redactable, false, false)).toBe(
          combatCardFace(false, CARD, faceUp, redactable, true, false),
        )
      }
    }
  })
})

describe("combatCardFace — ⭐⭐⭐ THE HONESTY RULE, redactable state, null id (doc 05 §3, doc 01 §5) — `placed` is the deciding fact (this task's correction)", () => {
  it('own=false, null, redactable=true, placed=true -> back — the event log confirms a hidden card is genuinely there', () => {
    expect(combatCardFace(false, null, false, true, true, false)).toBe('back')
  })

  it('own=false, null, redactable=true, placed=true, faceUp=true -> STILL back — faceUp cannot rescue this into empty', () => {
    // faceUp means "forced face-up at placement," never "revealed" — it plays no part in the null
    // branch in either direction.
    expect(combatCardFace(false, null, true, true, true, false)).toBe('back')
  })

  it("⭐ own=false, null, redactable=true, placed=false -> EMPTY, not a back — the maintainer's reported defect, fixed", () => {
    expect(combatCardFace(false, null, false, true, false, false)).toBe('empty')
  })

  it('own=false, null, redactable=true, placed=false, faceUp=true -> STILL empty — faceUp is irrelevant to an unplaced slot', () => {
    expect(combatCardFace(false, null, true, true, false, false)).toBe('empty')
  })

  it("'back' is reachable for own=false under redactable=true if AND ONLY IF placed=true, for every faceUp value", () => {
    for (const faceUp of [false, true]) {
      expect(combatCardFace(false, null, faceUp, true, true, false)).toBe('back')
      expect(combatCardFace(false, null, faceUp, true, false, false)).toBe('empty')
    }
  })

  it("'empty' IS reachable for own=true with a null id, redactable=true, regardless of placed — the asymmetry is deliberate", () => {
    expect(combatCardFace(true, null, false, true, false, false)).toBe('empty')
    expect(combatCardFace(true, null, false, true, true, false)).toBe('empty')
  })
})

describe("combatCardFace — ⭐ THE HONESTY RULE's premise, non-redactable state (Iteration 8 defect fix; `placed` never consulted)", () => {
  it('own=false, null, faceUp=false, redactable=false, placed=false -> empty, NOT a back — this is the original defect fix itself', () => {
    // Complete local state (the prototype, mock mode): `null` is unambiguous on either side, so a
    // genuinely unplaced opponent slot must render the same empty outline the own side already gets.
    expect(combatCardFace(false, null, false, false, false, false)).toBe('empty')
  })

  it('own=false, null, faceUp=true, redactable=false, placed=false -> STILL empty — faceUp is irrelevant to an unplaced slot on either side', () => {
    expect(combatCardFace(false, null, true, false, false, false)).toBe('empty')
  })

  it('own=false, null, redactable=false, placed=true -> STILL empty — placed is irrelevant once the state cannot have been redacted', () => {
    // If `placed` mattered here, a stale event-log entry from a PREVIOUS live session could paint a
    // back over the mock board's genuinely-empty prototype state. It must not.
    expect(combatCardFace(false, null, false, false, true, false)).toBe('empty')
    expect(combatCardFace(false, null, true, false, true, false)).toBe('empty')
  })

  it("'empty' IS reachable for own=false when redactable=false, for every faceUp/placed value, but only when cardId is null", () => {
    for (const faceUp of [false, true]) {
      for (const placed of [false, true]) {
        expect(combatCardFace(false, null, faceUp, false, placed, false)).toBe('empty')
        expect(combatCardFace(false, CARD, faceUp, false, placed, false)).not.toBe('empty')
      }
    }
  })

  it('both own and non-own sides are judged identically when redactable=false: same cardId/faceUp -> same face, regardless of placed', () => {
    for (const faceUp of [false, true]) {
      for (const placed of [false, true]) {
        expect(combatCardFace(true, null, faceUp, false, placed, false)).toBe('empty')
        expect(combatCardFace(false, null, faceUp, false, placed, false)).toBe('empty')
      }
    }
  })
})

describe("combatCardFace — ⭐⭐ spectator, either side (own=false in both cases; maintainer requirement) — same `placed` gate as a participant's opponent side", () => {
  // A spectator is a viewer who is neither attacker nor defender (`viewerBattleSide(state) ===
  // null`).

  it('null, placed=true -> back on both would-be screen sides, never an empty outline — the log confirms both sides genuinely placed', () => {
    expect(combatCardFace(false, null, false, true, true, false)).toBe('back')
    expect(combatCardFace(false, null, true, true, true, false)).toBe('back')
  })

  it('⭐ null, placed=false -> empty on both would-be screen sides — nothing placed yet is nothing placed yet, spectator or not', () => {
    expect(combatCardFace(false, null, false, true, false, false)).toBe('empty')
    expect(combatCardFace(false, null, true, true, false, false)).toBe('empty')
  })

  it('a resolved id -> faceUp on both would-be screen sides regardless of placed — the server already chose to show it', () => {
    expect(combatCardFace(false, CARD, false, true, false, false)).toBe('faceUp')
    expect(combatCardFace(false, CARD, true, true, true, false)).toBe('faceUp')
  })

  it("'empty' is unreachable for a spectator under redactable=true, placed=true, for every cardId/faceUp combination — same guarantee a participant's opponent side gets", () => {
    for (const id of [null, CARD, cardId(0)]) {
      for (const faceUp of [false, true]) {
        expect(combatCardFace(false, id, faceUp, true, true, false)).not.toBe('empty')
      }
    }
  })
})

describe('combatCardFace — totality', () => {
  it('every one of the 64 (own, cardId, faceUp, redactable, placed, concealOwn) combinations returns a value without throwing', () => {
    const ownValues = [true, false]
    const cardIds = [null, CARD]
    const faceUpValues = [false, true]
    const redactableValues = [false, true]
    const placedValues = [false, true]
    // `concealOwn` joins the sweep — 32 combinations became 64, and every one of them must still
    // be total.
    const concealValues = [false, true]
    for (const own of ownValues) {
      for (const id of cardIds) {
        for (const faceUp of faceUpValues) {
          for (const redactable of redactableValues) {
            for (const placed of placedValues) {
              for (const concealOwn of concealValues) {
                expect(() =>
                  combatCardFace(own, id, faceUp, redactable, placed, concealOwn),
                ).not.toThrow()
              }
            }
          }
        }
      }
    }
  })
})

/**
 * ⭐⭐ The maintainer: *"after confirming card placement, the own cards should flip on the
 * backside (show backside of cards only) until the skirmish is resolved."*
 *
 * Unlike every other parameter in this file it is NOT a redaction question — the owner is always
 * permitted to see their own card, and the id is in hand either way.
 * 1. `concealOwn` reaches **only** the `own && cardId !== null && !faceUp` branch.
 * 2. `faceUp === true` is **exempt**.
 */
describe("combatCardFace — ⭐⭐ the viewer's OWN committed cards flip face-down until the reveal (concealOwn)", () => {
  it('own, resolved id, not forced face-up, window CLOSED -> back (the flip the maintainer asked for)', () => {
    expect(combatCardFace(true, CARD, false, true, false, true)).toBe('back')
  })

  it('own, resolved id, not forced face-up, window OPEN -> faceUp (still placing: you see what you commit)', () => {
    expect(combatCardFace(true, CARD, false, true, false, false)).toBe('faceUp')
  })

  it('⭐ own, resolved id, FORCED face-up, window closed -> faceUp — a public card is never concealed from its owner', () => {
    expect(combatCardFace(true, CARD, true, true, false, true)).toBe('faceUp')
    // …and the exemption does not depend on the regime either.
    expect(combatCardFace(true, CARD, true, false, false, true)).toBe('faceUp')
  })

  it('⭐ own, NO card placed, window closed -> empty — concealOwn never conjures a back out of an empty slot', () => {
    for (const redactable of [false, true]) {
      for (const placed of [false, true]) {
        expect(combatCardFace(true, null, false, redactable, placed, true)).toBe('empty')
        expect(combatCardFace(true, null, true, redactable, placed, true)).toBe('empty')
      }
    }
  })

  it('the flip is regime-independent — a hot-seat (non-redactable) own card conceals exactly the same way', () => {
    expect(combatCardFace(true, CARD, false, false, false, true)).toBe('back')
    expect(combatCardFace(true, CARD, false, false, false, false)).toBe('faceUp')
  })

  it('⭐ `concealOwn` makes NO difference for own === false, for every other input held fixed — the non-own answer is untouched by this task', () => {
    for (const id of [null, CARD]) {
      for (const faceUp of [false, true]) {
        for (const redactable of [false, true]) {
          for (const placed of [false, true]) {
            expect(combatCardFace(false, id, faceUp, redactable, placed, false)).toBe(
              combatCardFace(false, id, faceUp, redactable, placed, true),
            )
          }
        }
      }
    }
  })

  it('⭐ `placed` still makes no difference on the own side, concealed or not — it is a non-own signal only', () => {
    for (const cid of [null, CARD]) {
      for (const faceUp of [false, true]) {
        for (const redactable of [false, true]) {
          for (const concealOwn of [false, true]) {
            expect(combatCardFace(true, cid, faceUp, redactable, false, concealOwn)).toBe(
              combatCardFace(true, cid, faceUp, redactable, true, concealOwn),
            )
          }
        }
      }
    }
  })
})
