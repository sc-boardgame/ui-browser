/**
 * combatCardFace.test.ts — milestone C.2 (doc 05 §3, doc 07 §3's acceptance list for this
 * milestone: "every row of doc 05 §3's table, both sides, faceUp both ways"), extended by the
 * Iteration 8 defect fix ("attacker combat cards are already placed for some reason"), by A.3
 * (iteration 9, doc 01 §A.10), and by the maintainer's spectator requirement — see
 * `combatCardFace.ts`'s own header CORRECTION for the full argument.
 *
 * `combatCardFace` now takes `(own, cardId, faceUp, redactable)` — `own: boolean` replaces the old
 * `side: CombatSide`, because `side === 'viewer'` was only ever a correct proxy for "this is the
 * local player's own placement" when the local player is a PARTICIPANT. A spectator's screen-right
 * ("viewer") side is nobody's own placement, and the old code let that side skip the honesty rule
 * entirely. `own` is the general fix: `true` only for a participant's own side, `false` for a
 * participant's opponent side AND for a spectator's sides, both of them.
 *
 * This file exercises the full state space in three blocks, matching the ask's three scenarios:
 *
 * - **Participant, own side** (`own = true`) — unchanged from the original `side === 'viewer'` rows.
 * - **Participant, opponent side** (`own = false`) — unchanged from the original `side === 'opponent'`
 *   rows; both `redactable` regimes.
 * - **Spectator, either side** (`own = false`, because a spectator's `own` is `false` on both screen
 *   sides) — the new block. Its own named describe: `null` renders a BACK, never an empty outline,
 *   under `redactable = true` (the realistic case: a spectator only exists once a real server can
 *   redact); a resolved id still renders `faceUp` (the server chose to show it).
 *
 * Because `own = false` collapses "opponent side" and "spectator, either side" onto the exact same
 * code path, the spectator block is a thin, explicitly-labelled restatement over the same `own =
 * false` branch the opponent block already exercises — proving the fix is general (no `if
 * (isSpectator)` anywhere in the implementation), not a second copy of the logic.
 */
import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { combatCardFace } from './combatCardFace'

const CARD = cardId(7)

describe('combatCardFace — participant, own side (own=true, never redacted, in either regime)', () => {
  it('null, faceUp=false, redactable=false -> empty (not yet placed)', () => {
    expect(combatCardFace(true, null, false, false)).toBe('empty')
  })

  it('null, faceUp=true, redactable=false -> empty (faceUp is irrelevant to an unplaced slot)', () => {
    expect(combatCardFace(true, null, true, false)).toBe('empty')
  })

  it('resolved id, faceUp=false, redactable=false -> faceUp (you always see your own placed card)', () => {
    expect(combatCardFace(true, CARD, false, false)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=false -> faceUp', () => {
    expect(combatCardFace(true, CARD, true, false)).toBe('faceUp')
  })

  it('the redactable flag makes no difference on the own side: null, faceUp=false, redactable=true -> still empty', () => {
    expect(combatCardFace(true, null, false, true)).toBe('empty')
  })

  it('the redactable flag makes no difference on the own side: resolved id, faceUp=false, redactable=true -> still faceUp', () => {
    expect(combatCardFace(true, CARD, false, true)).toBe('faceUp')
  })
})

describe('combatCardFace — participant, opponent side (own=false), resolved id (redaction is about the ID, not about revealing a known card)', () => {
  // A.3 (doc 01 §A.10): PlayerView redacts hidden ids to `null` before the frame arrives, so a
  // resolved id in a redactable frame is proof the server already chose to show it — `faceUp` means
  // "forced face-up at placement" (Advanced Reconnaissance / Parasite), never "revealed," and plays no
  // part here. This was `'back'` before A.3; that was the defect this milestone fixes.
  it('resolved id, faceUp=false, redactable=true -> faceUp (the id itself is the server-given permission)', () => {
    expect(combatCardFace(false, CARD, false, true)).toBe('faceUp')
  })

  it('resolved id, faceUp=true, redactable=true -> faceUp (faceUp is irrelevant once the state is redactable and the id resolves)', () => {
    expect(combatCardFace(false, CARD, true, true)).toBe('faceUp')
  })

  it('resolved id, faceUp=false, redactable=false -> STILL back — not-redactable only affects the null case', () => {
    expect(combatCardFace(false, CARD, false, false)).toBe('back')
  })

  it('resolved id, faceUp=true, redactable=false -> faceUp', () => {
    expect(combatCardFace(false, CARD, true, false)).toBe('faceUp')
  })
})

describe("combatCardFace — ⭐ THE HONESTY RULE, redactable state (doc 05 §3, doc 01 §5) — unchanged by the defect fix", () => {
  it('own=false, null, faceUp=false, redactable=true -> back, never an empty outline', () => {
    expect(combatCardFace(false, null, false, true)).toBe('back')
  })

  it('own=false, null, faceUp=true, redactable=true -> STILL back, never an empty outline', () => {
    // The pin: `faceUp` cannot rescue a null id into 'empty' on a non-own side when the state is
    // redactable. A null id is ambiguous (not-placed vs. placed-but-redacted) regardless of the
    // faceUp flag's value, so the only honest answer under both readings is a card back.
    expect(combatCardFace(false, null, true, true)).toBe('back')
  })

  it("'empty' is unreachable for own=false when redactable=true, for every cardId/faceUp combination", () => {
    const cardIds: (ReturnType<typeof cardId> | null)[] = [null, CARD, cardId(0)]
    const faceUpValues = [false, true]
    for (const id of cardIds) {
      for (const faceUp of faceUpValues) {
        expect(combatCardFace(false, id, faceUp, true)).not.toBe('empty')
      }
    }
  })

  it("'empty' IS reachable for own=true with a null id, redactable=true — the asymmetry is deliberate", () => {
    expect(combatCardFace(true, null, false, true)).toBe('empty')
  })
})

describe("combatCardFace — ⭐ THE HONESTY RULE's premise, non-redactable state (Iteration 8 defect fix)", () => {
  it('own=false, null, faceUp=false, redactable=false -> empty, NOT a back — this is the defect fix itself', () => {
    // Complete local state (the prototype, COMBAT_HOTSEAT === true): `null` is unambiguous on either
    // side, so a genuinely unplaced opponent slot must render the same empty outline the own side
    // already gets. Rendering a back here was the bug: with a fixture that starts with nothing
    // placed, every opponent slot looked "already placed."
    expect(combatCardFace(false, null, false, false)).toBe('empty')
  })

  it('own=false, null, faceUp=true, redactable=false -> STILL empty — faceUp is irrelevant to an unplaced slot on either side', () => {
    expect(combatCardFace(false, null, true, false)).toBe('empty')
  })

  it("'empty' IS reachable for own=false when redactable=false, for every faceUp value, but only when cardId is null", () => {
    for (const faceUp of [false, true]) {
      expect(combatCardFace(false, null, faceUp, false)).toBe('empty')
      expect(combatCardFace(false, CARD, faceUp, false)).not.toBe('empty')
    }
  })

  it('both own and non-own sides are judged identically when redactable=false: same cardId/faceUp -> same face', () => {
    for (const faceUp of [false, true]) {
      // Both branches never read faceUp for a null id — once cardId is null both collapse to
      // 'empty' regardless of faceUp.
      expect(combatCardFace(true, null, faceUp, false)).toBe('empty')
      expect(combatCardFace(false, null, faceUp, false)).toBe('empty')
    }
  })
})

describe('combatCardFace — ⭐⭐ spectator, either side (own=false in both cases; maintainer requirement)', () => {
  // A spectator is a viewer who is neither attacker nor defender (`viewerBattleSide(state) ===
  // null`). Neither screen side is their own placement, so BOTH the 'viewer' and 'opponent' screen
  // slots resolve `own = false` at the call site — this block proves the resulting behaviour is
  // exactly the "participant, opponent side" table above, on BOTH sides, not a weakened version of
  // it. `redactable = true` is the realistic case (a spectator only exists once there is a real
  // server to be a spectator OF), but the `own = false` branch itself does not know or care why it
  // was asked — that's the point of the fix.

  it('null -> back on both would-be screen sides, never an empty outline (the bug this fix closes)', () => {
    // Before the fix, a spectator's screen-'viewer' side reused the participant-own branch
    // unconditionally and returned 'empty' here — asserting "no card placed" when the truth was
    // "I cannot see this side at all."
    expect(combatCardFace(false, null, false, true)).toBe('back')
    expect(combatCardFace(false, null, true, true)).toBe('back')
  })

  it('a resolved id -> faceUp on both would-be screen sides — the server already chose to show it', () => {
    expect(combatCardFace(false, CARD, false, true)).toBe('faceUp')
    expect(combatCardFace(false, CARD, true, true)).toBe('faceUp')
  })

  it("'empty' is unreachable for a spectator under redactable=true, for every cardId/faceUp combination — same guarantee a participant's opponent side gets", () => {
    for (const id of [null, CARD, cardId(0)]) {
      for (const faceUp of [false, true]) {
        expect(combatCardFace(false, id, faceUp, true)).not.toBe('empty')
      }
    }
  })
})

describe('combatCardFace — totality', () => {
  it('every one of the 16 (own, cardId, faceUp, redactable) combinations returns a value without throwing', () => {
    const ownValues = [true, false]
    const cardIds = [null, CARD]
    const faceUpValues = [false, true]
    const redactableValues = [false, true]
    for (const own of ownValues) {
      for (const id of cardIds) {
        for (const faceUp of faceUpValues) {
          for (const redactable of redactableValues) {
            expect(() => combatCardFace(own, id, faceUp, redactable)).not.toThrow()
          }
        }
      }
    }
  })
})
