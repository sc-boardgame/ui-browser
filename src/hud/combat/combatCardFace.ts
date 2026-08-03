/**
 * combatCardFace — PURE: which of the three states a placed card slot renders (doc 05 §3).
 *
 * IMPLEMENTED — milestone **C.2**, opponent-resolved-id branch corrected at milestone **A.3**
 * (iteration 9, doc 01 §A.10), signature corrected again by the maintainer's spectator requirement
 * (see the CORRECTION below — this is the file's current state). A deliberate sibling of
 * `hud/common/cardFace.ts`, following its example exactly: a **pure decision seam**, so the "art vs.
 * back vs. empty" choice is unit-tested directly and `<CombatCardSlots>` stays a thin switch over
 * it. It is combat-local rather than folded into `cardFace.ts` because its inputs — an ownership
 * flag, a `faceUp` flag, a redaction-ambiguous id — are battle concepts that mean nothing to a hand
 * card.
 *
 * ## ⭐⭐ CORRECTION (maintainer requirement — spectators must never see a lying empty outline) —
 * ## supersedes every `side: CombatSide` reference below; read this first
 *
 * The maintainer: *"The combat UI should also be accessible by players that are not actually
 * participating in the battle. They … should only see the backside of cards."* A **spectator** is a
 * viewer who is neither attacker nor defender — `state/combatModel.ts`'s `viewerBattleSide()` already
 * returns `null` for one, and (per README D3's spectator rule) every screen-side bridge in that file
 * defaults such a viewer to seeing the ATTACKER on the right rather than crashing or flipping frame to
 * frame.
 *
 * This function used to take `side: CombatSide` and treat `side === 'viewer'` as shorthand for "this
 * is the local player's own placement, never redacted." That shorthand is **only true for a
 * participant.** For a spectator, the screen's "viewer" (right) side is just the attacker's placement,
 * displayed on the right by an arbitrary-but-stable convention — it is nobody's "own" side, and the
 * spectator can no more see through its redaction than through the opponent's. The old code ignored
 * `redactable` entirely on the `side === 'viewer'` branch, so a spectator's right-side unplaced slots
 * rendered `'empty'` even when the frame WAS redactable — asserting "no card here" when the truth was
 * "I am not allowed to know." That is exactly the honesty-rule violation this file exists to prevent,
 * just on the side the old code never suspected.
 *
 * **The fix is not a spectator special-case — it's the general fix `side` was standing in for.** The
 * question this function actually needs answered is *"can the local player see this side's cards,
 * unredacted?"*, not *"which geometric side is this?"*. So `side: CombatSide` is replaced by `own:
 * boolean` — **is this side the local player's own placement** — computed by the caller from
 * `viewerBattleSide(state) !== null && side === 'viewer'` rather than from `side` alone. Every
 * participant scenario computes to the exact same `own` value `side === 'viewer'` used to give
 * (`viewerBattleSide` is non-null for a participant by definition), so participant behaviour — the
 * whole of the table below except its new spectator rows — is byte-identical. A spectator now gets
 * `own === false` on BOTH sides, which is what makes `'empty'` correctly unreachable for them
 * everywhere `redactable` is true — no `if (isSpectator) …` anywhere in this file, because the general
 * `own`/`redactable` pair already produces the right answer once `own` stops lying about spectators.
 *
 * ## The three states, in terms of `own` (supersedes the `side`-keyed table doc 05 §3 originally gave)
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline | `cardId === null` and (`own` or the state is not redactable) |
 * | **Face-up** | the real card art | the id resolves, and (`own`, or the state IS redactable, or `faceUp`) |
 * | **Hidden** | a card **back** | `!own`, `cardId` is `null` and redactable (the ambiguous case); or `cardId` resolves, the state is NOT redactable, and `faceUp` is false |
 *
 * ## ⭐ THE HONESTY RULE (doc 05 §3, doc 01 §5, doc 01 §A.10) — the one thing this file must get
 * exactly right
 *
 * `PlayerView.of`'s `withoutHiddenBattleCards` redacts card ids the viewer may not see to `null`
 * before the frame ever reaches the client. **Which ids that is depends on who the viewer is**: for a
 * participant, only the opponent's; for a spectator, BOTH sides'. So `cardId === null` is **ambiguous**
 * between *not yet placed* and *placed but redacted* on any side that is not the local player's own —
 * and rendering an empty outline for it would be a lie in exactly the cases where it's ambiguous.
 *
 * The premise that makes the rule necessary — that the state MIGHT have been redacted — does not hold
 * for every `CombatState` this function is asked to judge. The prototype's `CombatState` is
 * client-local and complete (README D6: no server exists this iteration, and the hot seat means the
 * local user plays both sides). Nothing redacts it. `cardId === null` on a non-own side of a
 * non-redactable state unambiguously means *not placed* — there is no second reading to protect
 * against, so drawing an empty outline for it is not a lie, it is just true.
 *
 * So the rule's premise is **explicit, as a parameter — `redactable`** — rather than assumed from
 * ownership alone. The decision this file makes depends on *whether the state in front of it could
 * have been redacted* AND *whether this side is the local player's own*, not on screen geometry:
 *
 * - `redactable === true` (a real, wire-sourced frame — part two): `'empty'` stays UNREACHABLE for
 *   `own === false`, for any `cardId`/`faceUp` combination — a `null` id is still ambiguous (see the
 *   CORRECTION below for the resolved-id case). This is the honest behaviour once a server exists —
 *   for a participant's opponent-side slots AND for a spectator's slots on EITHER side — and
 *   `combatCardFace.test.ts`'s `describe('THE HONESTY RULE — redactable state', …)` block pins it.
 * - `redactable === false` (the prototype's complete local state — today): `'empty'` becomes reachable
 *   for `own === false` too, on exactly the same condition `own === true` already uses — `cardId ===
 *   null`. Every side is judged identically because every side is equally knowable.
 *
 * **Callers decide `own` and `redactable`, this file does not guess either.** `CombatCardSlots.tsx`
 * derives `redactable` from `COMBAT_HOTSEAT` (`combatTypes.ts`) — the same prototype-vs-real seam doc
 * 09 §2.4 already named for exactly this purpose: `redactable = !COMBAT_HOTSEAT`. `COMBAT_HOTSEAT` is
 * `true` today (one local user, nothing redacted) and part two's projection swap flips it to `false` (a
 * real second client sits behind the opponent seat, and `PlayerView.of` redacts what it sends), which
 * flips `redactable` to `true` at exactly the moment the ambiguity becomes real. `own` is derived from
 * `viewerBattleSide(state) !== null && slot.side === 'viewer'` — `null` for a spectator regardless of
 * `slot.side`, so both of a spectator's sides get the non-own treatment automatically.
 *
 * `combatCardFace(true, null, true, true) === 'empty'` and `combatCardFace(false, null, true, true)
 * === 'back'` — `'empty'` is UNREACHABLE for `own === false` **when `redactable` is `true`**, for any
 * `faceUp` value, regardless of whether that `own === false` came from "this is the opponent's side"
 * or "I am a spectator." `combatCardFace(false, null, false, false) === 'empty'` — reachable when
 * `redactable` is `false`, i.e. not on the wire's terms. `combatCardFace.test.ts`'s `describe('THE
 * HONESTY RULE …', …)` blocks pin both regimes, plus a dedicated spectator block.
 *
 * > ### CORRECTION (Iteration 9, milestone A.3 — doc 01 §A.10): redaction is about the ID, not a
 * > flag; a resolved non-own id in a redactable frame means the server already chose to show it.
 * >
 * > Iteration 8 wrote the non-own resolved-id branch as `faceUp ? 'faceUp' : 'back'` for BOTH
 * > regimes, on the theory that `faceUp` meant "the card has been revealed." Re-reading the engine
 * > (`rulesEngine/.../engine/state/Skirmish.java:98-100`, `record CardPlacement(Optional<CardId>
 * > standard, Optional<CardId> reinforcement, boolean standardFromDeck, boolean faceUp)`) shows the
 * > opposite semantics:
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
 * >   itself is carried through untouched either way. So by the time a redactable frame reaches this
 * >   file, **a non-null non-own `cardId` is not something the client inferred or guessed — it is
 * >   something the server deliberately chose to send.** Painting a card back over it hides
 * >   information the server already gave us.
 * >
 * > So the non-own resolved-id branch is regime-split, not `faceUp`-gated in both regimes:
 * >
 * > ```ts
 * > // !own, cardId !== null
 * > return redactable ? 'faceUp' : (faceUp ? 'faceUp' : 'back')
 * > ```
 * >
 * > `redactable === true` (live): the id's mere presence IS the permission — `faceUp` plays no part.
 * > `redactable === false` (the hot seat's complete local state, where a resolved id proves nothing
 * > about visibility on its own): `faceUp` is still the only thing distinguishing a forced-face-up
 * > card from a hidden one, unchanged from before. The `null`-id branch, in both regimes, is untouched
 * > by this correction.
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

/** `'empty'` → a dashed ground outline; `'faceUp'` → the real card art; `'back'` → a card back. */
export type CombatCardFaceKind = 'empty' | 'faceUp' | 'back'

/**
 * Decide one card slot's face. Total over every `(own, cardId, faceUp, redactable)` combination — no
 * branch throws, which matters because every reachable combination is exercised from a real (possibly
 * redacted) frame or a complete local state.
 *
 * ⚠ **`'empty'` is only ever legal when `own` is `true`, OR when `redactable` is `false`.** When `own`
 * is `false` and `redactable` is `true` — the opponent's side for a participant, or EITHER side for a
 * spectator — a `null` id is ambiguous between *not placed* and *placed but redacted*, so the answer
 * there is always `'back'`; see this file's header for the full argument. When `redactable` is `false`
 * there is no such ambiguity anywhere: `null` unambiguously means *not placed*, own or not.
 *
 * ⚠ **A resolved (non-`null`) id on a non-own side in a redactable frame always renders `'faceUp'`,
 * regardless of `faceUp`.** `PlayerView.of`'s `withoutHiddenBattleCards` redacts hidden ids to `null`
 * before the frame ever reaches the client, so a non-null id in hand is proof the server already chose
 * to show it — `faceUp` means "forced face-up at placement" (Advanced Reconnaissance / Parasite), not
 * "revealed," and plays no part in this branch when `redactable` is `true`. When `redactable` is
 * `false` (the prototype's complete local state, where a resolved id proves nothing about visibility
 * on its own), `faceUp` remains the only thing distinguishing a forced-face-up card from a hidden one.
 *
 * @param own Whether this side is the LOCAL PLAYER'S OWN placement — never redacted from them,
 *   regardless of `redactable`. `true` only for a participant's own battle side (the screen's 'viewer'
 *   slot, and only when `viewerBattleSide(state) !== null`); `false` for a participant's opponent side
 *   AND for a spectator's sides, both of them. Callers derive this from
 *   `viewerBattleSide(state) !== null && slot.side === 'viewer'` (`state/combatModel.ts`) — see this
 *   file's header CORRECTION for why folding a raw `CombatSide` in here was the bug.
 * @param redactable Whether `cardId` could have arrived already-redacted (i.e. this state came, or
 *   could come, over the wire from a `PlayerView`). `false` for the prototype's complete client-local
 *   state. Callers should derive this from `!COMBAT_HOTSEAT` (`combatTypes.ts`) rather than hard-code
 *   it, so the projection swap in part two flips the regime in one place.
 */
export function combatCardFace(
  own: boolean,
  cardId: CardId | null,
  faceUp: boolean,
  redactable: boolean,
): CombatCardFaceKind {
  if (own) {
    // The local player's own placement is never redacted, in either regime: `null` unambiguously
    // means "not placed", and a resolved id is always shown at full fidelity — the owner never needs
    // `faceUp` to see their own card, which is why it plays no part in this branch.
    return cardId === null ? 'empty' : 'faceUp'
  }
  // Not the local player's own placement — the opponent's side for a participant, or either side for
  // a spectator (see this file's header CORRECTION).
  if (cardId === null) {
    // Redactable (wire-sourced): ambiguous between "not placed" and "placed but redacted" — NEVER
    // 'empty' (see header). Not redactable (complete local state): unambiguous — genuinely 'empty'.
    return redactable ? 'back' : 'empty'
  }
  // A resolved id. Redactable: `PlayerView` already redacted every hidden id to `null` before this
  // frame arrived, so a non-null id here IS the server's permission to show it — `faceUp` means
  // "forced face-up at placement" (Advanced Reconnaissance / Parasite), never "revealed," and
  // resolution reveals cards by a different mechanism entirely, so it plays no part in this decision.
  // Not redactable (complete local state, nothing pre-filtered): `faceUp` remains the only signal
  // distinguishing a forced-face-up card from a hidden one.
  return redactable ? 'faceUp' : faceUp ? 'faceUp' : 'back'
}
