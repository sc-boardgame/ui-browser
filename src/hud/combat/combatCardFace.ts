/**
 * combatCardFace — PURE: which of the three states a placed card slot renders (doc 05 §3).
 *
 * ⚠ **Wave-0 SKELETON.** The body is `throw new Error('not implemented: C.2')`. Milestone **C.2**
 * owns this file and `combatCardFace.test.ts` beside it.
 *
 * A deliberate sibling of `hud/common/cardFace.ts`, following its example exactly: a **pure
 * decision seam**, so the "art vs. back vs. empty" choice is unit-tested directly and
 * `<CombatCardSlots>` stays a thin switch over it. It is combat-local rather than folded into
 * `cardFace.ts` because its inputs — a `CombatSide`, a `faceUp` flag, a redaction-ambiguous id —
 * are battle concepts that mean nothing to a hand card.
 *
 * Test every row of doc 05 §3's table, **both sides, `faceUp` both ways**.
 */
import type { CardId } from '../../engine/types'
import type { CombatSide } from './combatTypes'

/** `'empty'` → a dashed ground outline; `'faceUp'` → the real card art; `'back'` → a card back. */
export type CombatCardFaceKind = 'empty' | 'faceUp' | 'back'

/**
 * ⚠ **`'empty'` is only ever legal on the viewer's own side.** On the opponent's side a `null` id
 * is ambiguous between *not placed* and *placed but redacted*, so the answer there is always
 * `'back'` — see `<CombatCardSlots>`'s header for the full argument. A test that asserts
 * `combatCardFace('opponent', null, false) === 'back'` is the one that pins the honesty rule.
 */
export function combatCardFace(
  _side: CombatSide,
  _cardId: CardId | null,
  _faceUp: boolean,
): CombatCardFaceKind {
  throw new Error('not implemented: C.2')
}
