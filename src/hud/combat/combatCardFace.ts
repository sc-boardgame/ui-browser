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
 * | **Empty** | a dashed ground outline | `cardId === null` and (`side === 'viewer'` or the state is not redactable) |
 * | **Face-up** | the real card art | the id resolves, and either `side === 'viewer'` or `faceUp` |
 * | **Hidden** | a card **back** | `side === 'opponent'` and NOT (id resolves and `faceUp`), when redactable; or an unrevealed placed opponent card, when not |
 *
 * ## ⭐ THE HONESTY RULE (doc 05 §3, doc 01 §5) — the one thing this file must get exactly right
 *
 * > **CORRECTION (Iteration 8, defect fix — "attacker combat cards are already placed for some
 * > reason").** The rule below was written, and is still correct, for a state that arrived over the
 * > wire: `PlayerView.of`'s `withoutHiddenBattleCards` redacts the OPPONENT's card ids to `null`
 * > before the frame ever reaches the client, so on the opponent's side `cardId === null` is
 * > **ambiguous** between *not yet placed* and *placed but redacted* — the client cannot tell which,
 * > and rendering an empty outline would be a lie half the time.
 * >
 * > **The premise that makes the rule necessary — that the state MIGHT have been redacted — does not
 * > hold for every `CombatState` this function is asked to judge.** The prototype's `CombatState` is
 * > client-local and complete (README D6: no server exists this iteration, and the hot seat means the
 * > local user plays both sides). Nothing redacts it. `cardId === null` on EITHER side of a
 * > non-redactable state unambiguously means *not placed* — there is no second reading to protect
 * > against, so drawing an empty outline for it is not a lie, it is just true. Applying the wire rule
 * > there anyway was itself a bug: with `EXAMPLE_BATTLE` starting with nothing placed and the
 * > opponent as the attacker, every one of the opponent's six card slots rendered as a card BACK, and
 * > the maintainer read that as "the attacker's cards are already placed."
 * >
 * > So the rule's premise is now **explicit, as a parameter — `redactable`** — rather than assumed
 * > from `side` alone. The decision this file makes depends on *whether the state in front of it
 * > could have been redacted*, not on which side is being asked about:
 * >
 * > - `redactable === true` (a real, wire-sourced frame — part two): the rule below holds **exactly**
 * >   as originally written. `'empty'` stays UNREACHABLE for `side === 'opponent'`, for any `cardId`/
 * >   `faceUp` combination. This is the honest behaviour once a server exists, and
 * >   `combatCardFace.test.ts`'s `describe('THE HONESTY RULE — redactable state', …)` block pins it.
 * > - `redactable === false` (the prototype's complete local state — today): `'empty'` becomes
 * >   reachable for `side === 'opponent'` too, on exactly the same condition it already uses for
 * >   `'viewer'` — `cardId === null`. Both sides are judged identically because both are equally
 * >   knowable.
 * >
 * > **Callers decide `redactable`, this file does not guess it.** `CombatCardSlots.tsx` derives it
 * > from `COMBAT_HOTSEAT` (`combatTypes.ts`) — the same prototype-vs-real seam doc 09 §2.4 already
 * > named for exactly this purpose: `redactable = !COMBAT_HOTSEAT`. `COMBAT_HOTSEAT` is `true` today
 * > (one local user, nothing redacted) and part two's projection swap flips it to `false` (a real
 * > second client sits behind the opponent seat, and `PlayerView.of` redacts what it sends), which
 * > flips `redactable` to `true` at exactly the moment the ambiguity becomes real. One flag, one
 * > place, no new prototype-vs-real seam invented.
 *
 * `combatCardFace('opponent', null, true, true) === 'back'` **and** `combatCardFace('opponent',
 * null, false, true) === 'back'` — `'empty'` is UNREACHABLE for `side === 'opponent'` **when
 * `redactable` is `true`**, for any `faceUp` value. `combatCardFace('opponent', null, false, false)
 * === 'empty'` — reachable when `redactable` is `false`, i.e. not on the wire's terms.
 * `combatCardFace.test.ts`'s `describe('THE HONESTY RULE …', …)` blocks pin both regimes.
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
 * Decide one card slot's face. Total over every `(side, cardId, faceUp, redactable)` combination —
 * no branch throws, which matters because every reachable combination is exercised from a real
 * (possibly redacted) frame or a complete local state.
 *
 * ⚠ **`'empty'` is only ever legal on the opponent's side when `redactable` is `false`.** When
 * `redactable` is `true`, a `null` id on the opponent's side is ambiguous between *not placed* and
 * *placed but redacted*, so the answer there is always `'back'` — see this file's header for the
 * full argument. When `redactable` is `false` there is no such ambiguity: `null` unambiguously means
 * *not placed*, on either side.
 *
 * @param redactable Whether `cardId` could have arrived already-redacted (i.e. this state came, or
 *   could come, over the wire from a `PlayerView`). `false` for the prototype's complete client-local
 *   state. Callers should derive this from `!COMBAT_HOTSEAT` (`combatTypes.ts`) rather than hard-code
 *   it, so the projection swap in part two flips the regime in one place.
 */
export function combatCardFace(
  side: CombatSide,
  cardId: CardId | null,
  faceUp: boolean,
  redactable: boolean,
): CombatCardFaceKind {
  if (side === 'viewer') {
    // The viewer's own placement is never redacted, in either regime: `null` unambiguously means
    // "not placed", and a resolved id is always shown at full fidelity — the viewer never needs
    // `faceUp` to see their own card, which is why it plays no part in this branch.
    return cardId === null ? 'empty' : 'faceUp'
  }
  // The opponent's placement.
  if (cardId === null) {
    // Redactable (wire-sourced): ambiguous between "not placed" and "placed but redacted" — NEVER
    // 'empty' (see header). Not redactable (complete local state): unambiguous — genuinely 'empty'.
    return redactable ? 'back' : 'empty'
  }
  // A resolved id: hidden unless explicitly marked face-up, in both regimes — redaction is about
  // whether the id itself is knowable, not about whether a known, placed card has been revealed.
  return faceUp ? 'faceUp' : 'back'
}
