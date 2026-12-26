/**
 * combatCardFace — PURE: which of the three states a placed card slot renders.
 *
 * A deliberate sibling of `hud/common/cardFace.ts`, following its example exactly: a **pure
 * decision seam**, so the "art vs. back vs. empty" choice is unit-tested directly and
 * `<CombatCardSlots>` stays a thin switch over it.
 */
import type { CardId } from '../../engine/types'

/** `'empty'` → a dashed ground outline; `'faceUp'` → the real card art; `'back'` → a card back. */
export type CombatCardFaceKind = 'empty' | 'faceUp' | 'back'

/**
 * Decide one card slot's face. Total over every `(own, cardId, faceUp, redactable, placed,
 * concealOwn)` combination — no branch throws, which matters because every reachable combination
 * is exercised from a real (possibly redacted) frame or a complete local state.
 * @param own Whether this side is the LOCAL PLAYER'S OWN placement — never redacted from them,
 * regardless of `redactable`.
 * @param redactable Whether `cardId` could have arrived already-redacted (i.e. this state came,
 * or could come, over the wire from a `PlayerView`).
 * @param placed Whether the event log confirms a card currently occupies THIS EXACT slot,
 * independent of `cardId` — the answer to "has the far side placed something here" when `cardId`
 * itself cannot say so because it was redacted.
 * Only consulted when `own === true`, `cardId !== null` and `faceUp === false`; ignored in every
 * other branch.
 */
export function combatCardFace(
  own: boolean,
  cardId: CardId | null,
  faceUp: boolean,
  redactable: boolean,
  placed: boolean,
  concealOwn: boolean,
): CombatCardFaceKind {
  if (own) {
    // The local player's own placement is never REDACTED, in either regime: `null` unambiguously
    // means "not placed", and a resolved id always arrives at full fidelity — the owner never needs
    // `placed` to know about their own card, which is why it plays no part in this branch.
    if (cardId === null) return 'empty'
    // …but a card they have already COMMITTED is turned face-down on the board until the reveal,
    // which is a presentation decision, not a redaction one — the id is still in hand, this
    // function simply declines to paint it.
    return concealOwn && !faceUp ? 'back' : 'faceUp'
  }
  // Not the local player's own placement — the opponent's side for a participant, or either side
  // for a spectator.
  if (cardId === null) {
    // Redactable AND the event log confirms a card sits here (`placed`): genuinely ambiguous
    // between "not placed" and "placed but redacted" is the WRONG framing — the log already
    // resolved it, and the answer is "placed but redacted", so 'back' is honest. Redactable but
    // the log confirms NOTHING is here (`!placed`), or not redactable at all: unambiguous —
    // genuinely 'empty'.
    return redactable && placed ? 'back' : 'empty'
  }
  // A resolved id. `placed` plays no part either: a resolved id is strictly stronger evidence
  // than the log. Not redactable (complete local state, nothing pre-filtered): `faceUp` remains
  // the only signal distinguishing a forced-face-up card from a hidden one.
  return redactable ? 'faceUp' : faceUp ? 'faceUp' : 'back'
}
