/**
 * combatCardFace — PURE: which of the three states a placed card slot renders (doc 05 §3).
 *
 * IMPLEMENTED — milestone **C.2**, opponent-resolved-id branch corrected at milestone **A.3**
 * (iteration 9, doc 01 §A.10). A deliberate sibling of `hud/common/cardFace.ts`, following its
 * example exactly: a **pure decision seam**, so the "art vs. back vs. empty" choice is unit-tested
 * directly and `<CombatCardSlots>` stays a thin switch over it. It is combat-local rather than
 * folded into `cardFace.ts` because its inputs — a `CombatSide`, a `faceUp` flag, a
 * redaction-ambiguous id — are battle concepts that mean nothing to a hand card.
 *
 * ## The three states (doc 05 §3's table, opponent row corrected per doc 01 §A.10)
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline | `cardId === null` and (`side === 'viewer'` or the state is not redactable) |
 * | **Face-up** | the real card art | the id resolves, and (`side === 'viewer'`, or the state IS redactable, or `faceUp`) |
 * | **Hidden** | a card **back** | `side === 'opponent'`, `cardId` is `null` and redactable (the ambiguous case); or `cardId` resolves, the state is NOT redactable, and `faceUp` is false |
 *
 * ## ⭐ THE HONESTY RULE (doc 05 §3, doc 01 §5, doc 01 §A.10) — the one thing this file must get
 * exactly right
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
 * > - `redactable === true` (a real, wire-sourced frame — part two): `'empty'` stays UNREACHABLE for
 * >   `side === 'opponent'`, for any `cardId`/`faceUp` combination — a `null` id is still ambiguous
 * >   (see the CORRECTION below for the resolved-id case, which changed). This is the honest
 * >   behaviour once a server exists, and `combatCardFace.test.ts`'s `describe('THE HONESTY RULE —
 * >   redactable state', …)` block pins it.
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
 * `combatCardFace.test.ts`'s `describe('THE HONESTY RULE …', …)` blocks pin both regimes. **This
 * `null`-id half of the rule is unchanged by the A.3 correction below** — only the resolved-id
 * branch on the opponent's side moved.
 *
 * > ### CORRECTION (Iteration 9, milestone A.3 — doc 01 §A.10): redaction is about the ID, not a
 * > flag; a resolved opponent id in a redactable frame means the server already chose to show it.
 * >
 * > Iteration 8 wrote the opponent-resolved-id branch as `faceUp ? 'faceUp' : 'back'` for BOTH
 * > regimes, on the theory that `faceUp` meant "the card has been revealed." That theory came from a
 * > **stale mirror**: `../ui-console/src/core/model/view.ts`'s `CardPlacement` type carried only
 * > three fields (no `faceUp` at all) at the time, so nothing in that codebase could contradict the
 * > guess, and the guess went into this file's reasoning uncorrected. The mirror has since been
 * > brought to four fields, matching the engine record
 * > (`rulesEngine/.../engine/state/Skirmish.java:98-100`,
 * > `record CardPlacement(Optional<CardId> standard, Optional<CardId> reinforcement, boolean
 * > standardFromDeck, boolean faceUp)`), and re-reading the engine at that resolution shows the
 * > mirror — and this file — had the semantics backwards:
 * >
 * > - **`faceUp` means "forced face-up at placement time,"** nothing more. Every write of it derives
 * >   from `BattleDecider.mustPlayFaceUp` at the moment a card is *placed*, from Advanced
 * >   Reconnaissance (`frame.mustPlayCardsFirstFaceUp`, whole-battle) or Parasite (per-skirmish, vs. a
 * >   matching front-line/supporting unit). There is **no write of `faceUp = true` anywhere in the
 * >   resolution path** — resolution reveals cards by an entirely different mechanism
 * >   (`PlayerView.withoutHiddenBattleCards` skips redaction for the resolving skirmish once
 * >   `awaitingTargetChoice` is non-empty), and that mechanism never touches this flag.
 * > - **Redaction operates on the id, not on `faceUp`.** `PlayerView.java`'s `blanked()` returns the
 * >   placement verbatim when it decides to show it and nulls the *card ids* otherwise; `faceUp`
 * >   itself is carried through untouched either way (`Skirmish.java:95-97`: "face-up-ness is itself
 * >   never a hidden fact, only the card identity is"). So by the time a redactable frame reaches this
 * >   file, **a non-null opponent `cardId` is not something the client inferred or guessed — it is
 * >   something the server deliberately chose to send.** Painting a card back over it hides
 * >   information the server already gave us; that is the "backwards against a real frame" defect
 * >   this milestone exists to fix.
 * >
 * > So the opponent-resolved-id branch is now regime-split, not `faceUp`-gated in both regimes:
 * >
 * > ```ts
 * > // opponent, cardId !== null
 * > return redactable ? 'faceUp' : (faceUp ? 'faceUp' : 'back')
 * > ```
 * >
 * > `redactable === true` (live): the id's mere presence IS the permission — `faceUp` plays no part,
 * > because it never meant "revealed" in the first place. `redactable === false` (the hot seat's
 * > complete local state, where nothing is ever redacted so a resolved id proves nothing about
 * > visibility on its own): `faceUp` is still the only thing distinguishing a forced-face-up card from
 * > a hidden one, unchanged from before. `combatCardFace('opponent', someId, false, true)` now returns
 * > `'faceUp'` (previously `'back'`); `combatCardFace('opponent', someId, false, false)` is untouched
 * > and still returns `'back'`. The `null`-id branch, in both regimes, is untouched by this
 * > correction — see the honesty-rule block above.
 * >
 * > **A related consequence this file does not have to handle:** a *resolved* skirmish (both
 * > `standard`s empty per doc 01 §A.5) would make this branch's `cardId === null` path run for the
 * > opponent, which under `redactable === true` still (correctly) returns `'back'` — but
 * > `CombatCardSlots.tsx` renders no card slots at all for a resolved row, so that particular `'back'`
 * > is never actually painted. Noted here only so a future reader isn't surprised that this file's
 * > contract doesn't special-case "resolved."
 *
 * ## Why `faceUp` is a real wire field, not fixture-only (combatTypes.ts's CORRECTION, doc 01 §A.10)
 *
 * Earlier iterations treated `CombatCardPlacement.faceUp` as prototype-only — see `combatTypes.ts`'s
 * own CORRECTION for the re-measurement showing it is in fact emitted on the wire
 * (`OutboundJson.encodeRecord` has no allowlist/denylist, so every `CardPlacement` field, including
 * `faceUp`, serializes). This function's contract was never conditioned on that either way: it
 * decides the three-state table from whatever `faceUp` value it is handed, honestly, regardless of
 * where that value ultimately comes from.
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
 * ⚠ **A resolved (non-`null`) opponent id in a redactable frame always renders `'faceUp'`, regardless
 * of `faceUp`.** `PlayerView.of`'s `withoutHiddenBattleCards` redacts hidden opponent card ids to
 * `null` before the frame ever reaches the client, so a non-null id in hand is proof the server
 * already chose to show it — `faceUp` means "forced face-up at placement" (Advanced Reconnaissance /
 * Parasite), not "revealed," and plays no part in this branch when `redactable` is `true`. See this
 * file's header CORRECTION (milestone A.3, doc 01 §A.10) for the full argument. When `redactable` is
 * `false` (the prototype's complete local state, where a resolved id proves nothing about visibility
 * on its own), `faceUp` remains the only thing distinguishing a forced-face-up card from a hidden one.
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
  // A resolved id. Redactable: `PlayerView` already redacted every hidden opponent id to `null`
  // before this frame arrived, so a non-null id here IS the server's permission to show it — `faceUp`
  // means "forced face-up at placement" (Advanced Reconnaissance / Parasite), never "revealed," and
  // resolution reveals cards by a different mechanism entirely, so it plays no part in this decision.
  // Not redactable (complete local state, nothing pre-filtered): `faceUp` remains the only signal
  // distinguishing a forced-face-up card from a hidden one.
  return redactable ? 'faceUp' : faceUp ? 'faceUp' : 'back'
}
