/**
 * combatCardFace — PURE: which of the three states a placed card slot renders (doc 05 §3).
 *
 * IMPLEMENTED — milestone **C.2**. A deliberate sibling of `hud/common/cardFace.ts`, following its
 * example exactly: a **pure decision seam**, so the "art vs. back vs. empty" choice is unit-tested
 * directly and `<CombatCardSlots>` stays a thin switch over it. It is combat-local rather than
 * folded into `cardFace.ts` because its inputs — a `CombatSide`, a `faceUp` flag, a
 * redaction-ambiguous id — are battle concepts that mean nothing to a hand card.
 *
 * ## The three states (doc 05 §3's table)
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline | `cardId === null` **and** `side === 'viewer'` |
 * | **Face-up** | the real card art | the id resolves, and either `side === 'viewer'` or `faceUp` |
 * | **Hidden** | a card **back** | `side === 'opponent'` and NOT (id resolves and `faceUp`) |
 *
 * ## ⭐ THE HONESTY RULE (doc 05 §3, doc 01 §5) — the one thing this file must get exactly right
 *
 * `PlayerView.of`'s `withoutHiddenBattleCards` redacts the OPPONENT's card ids to `null` before the
 * frame ever reaches the client. So on the opponent's side, `cardId === null` is **ambiguous**
 * between *not yet placed* and *placed but redacted* — the client cannot tell which, and rendering
 * an empty outline would be a lie half the time. `cardId === null` is **unambiguous** on the
 * viewer's own side (nothing hides a player's view of their own placements), so an empty outline is
 * honest there and only there.
 *
 * `combatCardFace('opponent', null, true) === 'back'` **and** `combatCardFace('opponent', null,
 * false) === 'back'` — `'empty'` is UNREACHABLE for `side === 'opponent'`, for any `faceUp` value.
 * `combatCardFace.test.ts`'s `describe('THE HONESTY RULE', …)` block pins exactly this.
 *
 * ## Why `faceUp` is fixture-only (combatTypes.ts's CORRECTION)
 *
 * `CombatCardPlacement.faceUp` is NOT a wire field today (see `combatTypes.ts`'s CORRECTION on
 * `CombatCardPlacement`) — it is a prototype fixture field, hand-set by `exampleBattle.ts`, standing
 * in for a concept the wire does not yet expose. This function's contract is unaffected by that:
 * it decides the three-state table from whatever `faceUp` value it is handed, honestly, regardless
 * of where that value ultimately comes from.
 */
import type { CardId } from '../../engine/types'
import type { CombatSide } from './combatTypes'

/** `'empty'` → a dashed ground outline; `'faceUp'` → the real card art; `'back'` → a card back. */
export type CombatCardFaceKind = 'empty' | 'faceUp' | 'back'

/**
 * Decide one card slot's face. Total over every `(side, cardId, faceUp)` combination — no branch
 * throws, which matters because every one of the eight combinations is reachable from a real
 * (possibly redacted) frame.
 *
 * ⚠ **`'empty'` is only ever legal on the viewer's own side.** On the opponent's side a `null` id
 * is ambiguous between *not placed* and *placed but redacted*, so the answer there is always
 * `'back'` — see this file's header for the full argument.
 */
export function combatCardFace(
  side: CombatSide,
  cardId: CardId | null,
  faceUp: boolean,
): CombatCardFaceKind {
  if (side === 'viewer') {
    // The viewer's own placement is never redacted: `null` unambiguously means "not placed", and a
    // resolved id is always shown at full fidelity — the viewer never needs `faceUp` to see their
    // own card, which is why it plays no part in this branch.
    return cardId === null ? 'empty' : 'faceUp'
  }
  // The opponent's placement. `null` is ambiguous (see header) so it is NEVER 'empty' — the only
  // way off 'back' is a RESOLVED id that is explicitly marked face-up.
  return cardId !== null && faceUp ? 'faceUp' : 'back'
}
