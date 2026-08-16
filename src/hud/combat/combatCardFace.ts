/**
 * combatCardFace — PURE: which of the three states a placed card slot renders (doc 05 §3).
 *
 * IMPLEMENTED — milestone **C.2**, opponent-resolved-id branch corrected at milestone **A.3**
 * (iteration 9, doc 01 §A.10), signature corrected again by the maintainer's spectator requirement,
 * and corrected a THIRD time (this task) by the maintainer's placement-visibility clarification —
 * see the two CORRECTION blocks below, read top to bottom, each superseding what came before it. A
 * deliberate sibling of `hud/common/cardFace.ts`, following its example exactly: a **pure decision
 * seam**, so the "art vs. back vs. empty" choice is unit-tested directly and `<CombatCardSlots>`
 * stays a thin switch over it.
 *
 * ## ⭐⭐⭐⭐ CORRECTION (this task — maintainer: *"after confirming card placement, the own cards
 * ## should flip on the backside (show backside of cards only) until the skirmish is resolved"*)
 *
 * Every block below this one is about what a **non-own** side may be shown. This one is the first
 * thing that has ever narrowed the **own** branch, so read it against that branch specifically: the
 * `own` rule used to be a flat *"the local player's own placement is never redacted, so a resolved id
 * is always `'faceUp'`"*, and that is still true of REDACTION — nothing here changes what the server
 * sends or what the client is allowed to know. What changes is that the owner being *permitted* to
 * see their own card is not the same as the board being the right place to keep showing it once the
 * decision is locked in. A committed card lying face-up on the battlefield reads as "still in play,
 * still mine to move"; the maintainer's ask is that it read as what it is — committed, hidden,
 * waiting for the reveal, exactly like the opponent's.
 *
 * **The sixth parameter, `concealOwn`.** *"Is the viewer's own card-placement window currently
 * closed."* Only ever consulted on the `own === true`, `cardId !== null`, `faceUp === false` branch;
 * ignored everywhere else. When it is `true`, that branch returns `'back'` instead of `'faceUp'`.
 *
 * **Why the caller derives it from `combatCardPlacementSide`, and not from a step test.**
 * `combatDrop.ts`'s `combatCardPlacementSide(state)` already answers *"which screen side may drop a
 * card onto a card slot right now"*, ported from `BattleDecider.currentCardPlacementContext`
 * (`BattleDecider.java:2661-2697`) — both of its arms, the ordinary `PLACE_COMBAT_CARDS` turn and the
 * `RESOLVE_SKIRMISHES` Cancel-replacement (Hallucination) window. `CombatCardSlots.tsx` derives
 * `concealOwn = combatCardPlacementSide(state) !== 'viewer'`, which lands every case the ask names,
 * with no second rulebook and no new step enumeration:
 *
 *  - *while placing* — the viewer's own turn at step 6 — the window is open, `concealOwn` is `false`,
 *    and the player sees what they are committing. This is the same predicate that decides whether
 *    the card is DRAGGABLE back out (`combatCardUnplaceOpen`/`combatCardUnplaceLegal`, this file's
 *    sibling gate), so "I can still take it back" and "I can still see it" turn on and off together —
 *    a face-up card is always one the viewer can still act on.
 *  - *after confirming* — the turn hands over, the window closes, `concealOwn` becomes `true`, and the
 *    own cards flip. This is the maintainer's "after confirming card placement", exactly.
 *  - *before the viewer's turn*, and at every step before 6: the window is closed too, but the viewer
 *    has placed nothing, so `cardId === null` takes the `'empty'` branch first and `concealOwn` never
 *    matters.
 *  - *steps 7-9* — the window is closed, so own cards stay backs "until the skirmish is resolved",
 *    per-row: `CombatCardSlots.tsx` checks the reveal log and `resolvedRows` **before** calling this
 *    function at all, so a resolved row's cards render face-up for every viewer through the
 *    `SkirmishCardsRevealed` branch and never reach this decision. That is what makes "until the
 *    skirmish is resolved" a per-row answer rather than a whole-battle one.
 *  - *a Cancel-replacement owed to the viewer* reopens the window mid-step-7, so a card they are being
 *    asked to replace right now is visible while they choose. Falling out of the shared predicate
 *    rather than being special-cased is the whole reason to reuse it.
 *
 * **`faceUp === true` is exempt, deliberately.** A card forced face-up at placement (Advanced
 * Reconnaissance's `frame.mustPlayCardsFirstFaceUp`, or Parasite per-skirmish — see the A.3
 * CORRECTION below for what that flag does and does not mean) is **public**: the opponent is already
 * looking at it. Turning it into a back would not conceal anything from anyone, it would only hide
 * from the owner a thing their opponent can see — a lie in the one direction the honesty rule never
 * anticipated, since every other rule in this file worries about claiming to know too much. So the
 * conceal applies to `!faceUp` only.
 *
 * `combatCardFace(true, 'CBT-BG-120', false, true, false, true) === 'back'` (own, committed, hidden);
 * `combatCardFace(true, 'CBT-BG-120', false, true, false, false) === 'faceUp'` (own, still placing);
 * `combatCardFace(true, 'CBT-BG-120', true, true, false, true) === 'faceUp'` (own, forced face-up —
 * public, never concealed); `combatCardFace(true, null, false, true, false, true) === 'empty'`
 * (nothing placed — `concealOwn` cannot conjure a card back out of an empty slot).
 *
 * ## ⭐⭐⭐ CORRECTION (previous task, maintainer clarification) — the honesty-rule section below is
 * ## WRONG from iteration 8 onward and is superseded by this block; read this FIRST
 *
 * This task started from a brief diagnosing a real bug — the opponent's card slots rendered a back
 * at every step, including before any card could possibly have been placed — but the brief's
 * proposed fix (make the ambiguity *step*-aware: no back before `PLACE_COMBAT_CARDS`) was itself
 * built on a premise the maintainer then corrected:
 *
 * > "Just to clarify — the player IS able to see if the opposite player has placed cards or not —
 * > they just cannot see the card's face."
 *
 * The honesty-rule section below (kept, not deleted, because striking a wrong argument without
 * record is how a bug gets reinstated) argues that a non-own `cardId === null` on a redactable frame
 * is **always** ambiguous between "not placed" and "placed but redacted," because `PlayerView.of`'s
 * `withoutHiddenBattleCards` nulls a hidden id before the frame ever reaches the client. That is true
 * of the `CardPlacement` record considered in isolation — but it was never the whole picture, and
 * treating it as the whole picture is the bug, present since the very first version of this file.
 *
 * **The engine separately publishes *that* a card was placed, over the event stream, unredacted.**
 * Verified directly against the engine, not the wire mirror, file:line:
 *
 * - `engine/view/RedactedEvent.java:643-670` — `StandardCardPlaced(PlayerId player, BattleSide side,
 *   int skirmishIndex, Optional<CardId> card, boolean faceUp)`, `ReinforcementCardPlaced` (same
 *   shape), `CombatCardUnplaced(PlayerId player, BattleSide side, int skirmishIndex,
 *   CombatCardSlot slot, Optional<CardId> card)`, `CombatCardPlacedFromDeck(PlayerId player,
 *   BattleSide side, int skirmishIndex, Optional<CardId> standardCard, …)`. In every one of these,
 *   `player`/`side`/`skirmishIndex`(/`slot`) are bare, non-`Optional` fields — never redacted for
 *   anyone. Only `card`/`standardCard` is an `Optional<CardId>`.
 * - `engine/view/EventRedactor.java:215-229` — confirms exactly which viewers see that `Optional`
 *   filled: `placed.player().equals(viewer) || placed.faceUp() ? Optional.of(placed.card()) :
 *   Optional.empty()` for `StandardCardPlaced`/`ReinforcementCardPlaced`; the analogous line for
 *   `CombatCardUnplaced`/`CombatCardPlacedFromDeck`. So a non-owning, non-faceUp viewer gets the
 *   event with the card id blanked — but gets the event. `player`, `side`, `skirmishIndex`, and
 *   `slot` (for the unplace) all arrive at full fidelity regardless.
 * - The wire mirror (`../ui-console/src/core/model/events.ts:80-83` naming the four kinds;
 *   `../ui-console/src/core/format/event.ts:418-447` reading `player`/`skirmishIndex`/`slot`/`card`
 *   off each) matches the engine record field-for-field — unlike the earlier, stale three-field
 *   `CardPlacement` mirror this project already had to correct once, **this mirror is accurate**.
 *
 * So a viewer who cannot see `CombatState.skirmishes[i].attackerCards.standard` (nulled by
 * `PlayerView`) can still know, from having watched `StandardCardPlaced { side: 'ATTACKER',
 * skirmishIndex: i, card: null }` go by on the event stream, that ATTACKER'S standard slot in
 * skirmish `i` is occupied — just not by which card. `CombatCardUnplaced` reverses that fact if the
 * player pulls the card back out. **The ambiguity the honesty rule protects against is real only
 * when nothing in the event log says a card is there** — and the client can always tell the
 * difference, because it has been watching the log the whole battle.
 *
 * **The fix: a fifth parameter, `placed`, not a richer `redactable`.** `redactable` is unchanged and
 * still means exactly what it always did ("could `cardId` have arrived already redacted") — that
 * concept is genuinely frame-level (one flag for the whole `CombatState`) and stays a `boolean`.
 * Whether *this specific slot* is occupied is genuinely **per-slot** data that does not exist
 * anywhere on `CombatState` itself — it has to be threaded in from outside, so it cannot be produced
 * by deriving a richer `redactable` at the call site the way an earlier (step-based, and wrong)
 * version of this fix tried to. `placed: boolean` is that thread: *"does the event log confirm a
 * card currently occupies this exact slot, independent of `cardId`."* `CombatCardSlots.tsx` sources
 * it from the new `live/combatCardPlacementLog.ts` (mirroring the sibling read-only event-log module
 * this codebase already established for skirmish reveals) and passes it through unchanged; this file
 * only consumes the boolean, exactly as it already only consumes `redactable`.
 *
 * `placed` is consulted in exactly one branch — non-own, `cardId === null`, `redactable === true` —
 * because it is the only place the old code's blanket assumption mattered: `own` never needs it (a
 * viewer's own placement is never redacted), a resolved `cardId` never needs it (a non-null id is
 * already proof something is there — see the A.3 correction below, unaffected by any of this), and
 * `redactable === false` never needs it (nothing is redacted, so `null` is already unambiguous). The
 * corrected rule for that one branch: `redactable && placed ? 'back' : 'empty'`. This is a strictly
 * NARROWER honesty rule than before — 'back' is reachable for a non-own side under exactly the same
 * condition an honest viewer would actually know it: the log said so.
 *
 * This also fully explains the maintainer's original report ("the left player's cards appear always
 * placed") without any reference to `CombatBattleStep`: a fresh battle's event log has recorded no
 * placement anywhere yet, so `placed` is `false` for every slot until an actual placement event
 * lands, at whatever step that happens to be — which is a strictly more precise signal than "has
 * `PLACE_COMBAT_CARDS` started," since it also gets a mid-placement moment right (some slots placed,
 * others not, in the same step) where a step-only gate could not.
 *
 * ## ⭐⭐ CORRECTION (maintainer requirement — spectators must never see a lying empty outline) —
 * ## supersedes every `side: CombatSide` reference below; still current, unaffected by the block above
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
 * `viewerBattleSide(state) !== null && side === 'viewer'` rather than from `side` alone. A spectator
 * gets `own === false` on BOTH sides, which (combined with the corrected `placed`-aware rule above) is
 * what makes `'back'` reachable for them symmetrically — no `if (isSpectator) …` anywhere in this
 * file, because the general `own`/`redactable`/`placed` triple already produces the right answer once
 * `own` stops lying about spectators.
 *
 * ## The three states, in terms of `own` (supersedes the `side`-keyed table doc 05 §3 originally gave;
 * ## corrected AGAIN by the `placed` block above — this is the file's current, accurate table)
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline | `cardId === null` and (`own`, or `!redactable`, or (`redactable` and `!placed`)) |
 * | **Face-up** | the real card art | the id resolves, and (`own` and (`!concealOwn` or `faceUp`), or `redactable`, or `faceUp`) |
 * | **Hidden** | a card **back** | `own`, `cardId` resolves, `concealOwn`, and `!faceUp` (the viewer's own committed card, awaiting the reveal); or `!own`, `cardId === null`, `redactable`, and `placed` (the log confirms an occupied slot); or `cardId` resolves, `!own`, `!redactable`, and `faceUp` is false |
 *
 * ## ⭐ THE HONESTY RULE (doc 05 §3, doc 01 §5, doc 01 §A.10) — narrowed by the CORRECTION above;
 * ## read that block first
 *
 * `PlayerView.of`'s `withoutHiddenBattleCards` redacts card ids the viewer may not see to `null`
 * before the frame ever reaches the client. **Which ids that is depends on who the viewer is**: for a
 * participant, only the opponent's; for a spectator, BOTH sides'. Considered alone, `cardId === null`
 * looks ambiguous between *not yet placed* and *placed but redacted* on any side that is not the
 * local player's own — but the client is never limited to `cardId` alone: the event stream
 * (`StandardCardPlaced`/`ReinforcementCardPlaced`/`CombatCardPlacedFromDeck`/`CombatCardUnplaced`,
 * `EventRedactor.java:215-229`) tells every viewer, unredacted, whether a card sits in a given slot.
 * `placed` carries that answer in. The ambiguity is real ONLY when `placed` is unknown/false — i.e.
 * when nothing in the log says a card is there, which is also exactly when there genuinely is no
 * card there.
 *
 * The premise that makes ANY of this necessary — that the state MIGHT have been redacted — does not
 * hold for every `CombatState` this function is asked to judge. The prototype's `CombatState` is
 * client-local and complete (README D6: no server exists this iteration, and the hot seat means the
 * local user plays both sides). Nothing redacts it. `cardId === null` on a non-own side of a
 * non-redactable state unambiguously means *not placed* — there is no second reading to protect
 * against, so drawing an empty outline for it is not a lie, it is just true. `redactable` carries
 * that premise in, exactly as before this task.
 *
 * - `redactable === true` (a real, wire-sourced frame — part two): a `null` id renders `'back'` iff
 *   `placed` is also true — the log confirms a hidden card is genuinely there. If `placed` is false,
 *   `'empty'` is reachable even under `redactable === true`, for a participant's opponent side AND for
 *   a spectator's sides, both of them — this is the corrected behaviour, and
 *   `combatCardFace.test.ts`'s `describe('THE HONESTY RULE — redactable state', …)` block pins it.
 * - `redactable === false` (the prototype's complete local state — today): `'empty'` is reachable for
 *   `own === false` too, on exactly the same condition `own === true` already uses — `cardId ===
 *   null`, regardless of `placed` (there is nothing to protect against in this regime, so the extra
 *   signal is simply not consulted). Every side is judged identically because every side is equally
 *   knowable.
 *
 * **Callers decide `own`, `redactable`, and `placed`; this file does not guess any of them.**
 * `CombatCardSlots.tsx` derives `redactable` from `useIsLiveMode()` (`live/liveReact.ts`) and `placed`
 * from `live/combatCardPlacementLog.ts`'s `useCurrentBattleCardPlacements()`. `own` is derived from
 * `viewerBattleSide(state) !== null && slot.side === 'viewer'` — `null` for a spectator regardless of
 * `slot.side`, so both of a spectator's sides get the non-own treatment automatically.
 *
 * (Arity note: the sixth argument in each example below is `concealOwn`, added by this task's
 * CORRECTION at the top of this file. It is inert in every example here — all of them are either
 * `own === false`, where it is never read, or a `null` id, which returns `'empty'` before it is
 * reached — so each example's answer is unchanged from the five-argument version.)
 *
 * `combatCardFace(true, null, true, true, false, false) === 'empty'` (own is never gated by
 * `placed`). `combatCardFace(false, null, true, true, true, false) === 'back'` and
 * `combatCardFace(false, null, true, true, false, false) === 'empty'` — `placed` is the deciding fact
 * for `own === false` when `redactable` is `true`, for any `faceUp` value, regardless of whether
 * `own === false` came from "this is the opponent's side" or "I am a spectator."
 * `combatCardFace(false, null, false, false, false, false) === 'empty'` — `redactable === false`
 * reaches `'empty'` regardless of `placed`.
 * `combatCardFace.test.ts`'s `describe('THE HONESTY RULE …', …)` blocks pin both regimes, plus a
 * dedicated spectator block.
 *
 * > ### CORRECTION (Iteration 9, milestone A.3 — doc 01 §A.10): redaction is about the ID, not a
 * > flag; a resolved non-own id in a redactable frame means the server already chose to show it.
 * > **Unaffected by either correction above** — this branch never reads `cardId === null` at all.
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
 * Decide one card slot's face. Total over every `(own, cardId, faceUp, redactable, placed,
 * concealOwn)` combination — no branch throws, which matters because every reachable combination is
 * exercised from a real (possibly redacted) frame or a complete local state.
 *
 * ⚠ **`'empty'` is legal for `own === false` whenever `!redactable`, OR whenever `redactable` is
 * `true` but `placed` is `false`.** When `own` is `false`, `redactable` is `true`, AND `placed` is
 * `true` — the event log confirms a card genuinely sits in this slot on the far side of the
 * redaction — the answer is always `'back'`; see this file's header for the full argument. When
 * `redactable` is `false` there is no ambiguity to protect regardless of `placed`: `null`
 * unambiguously means *not placed*, own or not.
 *
 * ⚠ **A resolved (non-`null`) id on a non-own side in a redactable frame always renders `'faceUp'`,
 * regardless of `faceUp` or `placed`.** `PlayerView.of`'s `withoutHiddenBattleCards` redacts hidden
 * ids to `null` before the frame ever reaches the client, so a non-null id in hand is proof the
 * server already chose to show it — `faceUp` means "forced face-up at placement" (Advanced
 * Reconnaissance / Parasite), not "revealed," and plays no part in this branch when `redactable` is
 * `true`. `placed` plays no part either: a resolved id is strictly stronger evidence than the log.
 * When `redactable` is `false` (the prototype's complete local state, where a resolved id proves
 * nothing about visibility on its own), `faceUp` remains the only thing distinguishing a
 * forced-face-up card from a hidden one.
 *
 * @param own Whether this side is the LOCAL PLAYER'S OWN placement — never redacted from them,
 *   regardless of `redactable`. `true` only for a participant's own battle side (the screen's 'viewer'
 *   slot, and only when `viewerBattleSide(state) !== null`); `false` for a participant's opponent side
 *   AND for a spectator's sides, both of them. Callers derive this from
 *   `viewerBattleSide(state) !== null && slot.side === 'viewer'` (`state/combatModel.ts`).
 * @param redactable Whether `cardId` could have arrived already-redacted (i.e. this state came, or
 *   could come, over the wire from a `PlayerView`). `false` for the prototype's complete client-local
 *   state. Callers should derive this from `useIsLiveMode()` (`live/liveReact.ts`) rather than
 *   hard-code it.
 * @param placed Whether the event log confirms a card currently occupies THIS EXACT slot,
 *   independent of `cardId` — the answer to "has the far side placed something here" when `cardId`
 *   itself cannot say so because it was redacted. Only consulted when `own === false`,
 *   `cardId === null`, and `redactable === true`; ignored in every other branch (see this file's
 *   header CORRECTION for why the ambiguity `redactable` alone used to imply was wrong). Callers
 *   derive this from `live/combatCardPlacementLog.ts`'s `useCurrentBattleCardPlacements()`; in mock
 *   mode (no event stream) that hook returns "nothing placed" for every slot, which is irrelevant
 *   here anyway since `redactable` is `false` in mock mode.
 * @param concealOwn Whether the viewer's own card-placement window is currently CLOSED — i.e. they
 *   have confirmed their placement (or never had a turn to open it yet) and can no longer place or
 *   unplace. Only consulted when `own === true`, `cardId !== null` and `faceUp === false`; ignored in
 *   every other branch. This is **not** a redaction question — the owner is always permitted to see
 *   their own card — it is the maintainer's *"after confirming card placement, the own cards should
 *   flip on the backside … until the skirmish is resolved"*; see this file's header CORRECTION for
 *   why a committed card reads wrong lying face-up and why `faceUp === true` is exempt. Callers
 *   derive this from `combatDrop.ts`'s `combatCardPlacementSide(state) !== 'viewer'`, the same ported
 *   predicate that decides whether the card is still draggable back out — never from a hand-rolled
 *   step test.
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
    // [This task] …but a card they have already COMMITTED is turned face-down on the board until the
    // reveal, which is a presentation decision, not a redaction one — the id is still in hand, this
    // function simply declines to paint it. `faceUp` exempts a card the engine forced face-up at
    // placement (Advanced Reconnaissance / Parasite): that one is public, and concealing it would
    // hide from the owner something their opponent is already looking at. See this file's header
    // CORRECTION for the full argument and for why the caller sources `concealOwn` from
    // `combatCardPlacementSide` rather than enumerating steps.
    return concealOwn && !faceUp ? 'back' : 'faceUp'
  }
  // Not the local player's own placement — the opponent's side for a participant, or either side for
  // a spectator (see this file's header CORRECTION).
  if (cardId === null) {
    // Redactable AND the event log confirms a card sits here (`placed`): genuinely ambiguous between
    // "not placed" and "placed but redacted" is the WRONG framing — the log already resolved it, and
    // the answer is "placed but redacted", so 'back' is honest. Redactable but the log confirms
    // NOTHING is here (`!placed`), or not redactable at all: unambiguous — genuinely 'empty'. See
    // this file's header CORRECTION for the full argument and the wire evidence.
    return redactable && placed ? 'back' : 'empty'
  }
  // A resolved id. Redactable: `PlayerView` already redacted every hidden id to `null` before this
  // frame arrived, so a non-null id here IS the server's permission to show it — `faceUp` means
  // "forced face-up at placement" (Advanced Reconnaissance / Parasite), never "revealed," and
  // resolution reveals cards by a different mechanism entirely, so it plays no part in this decision.
  // `placed` plays no part either: a resolved id is strictly stronger evidence than the log. Not
  // redactable (complete local state, nothing pre-filtered): `faceUp` remains the only signal
  // distinguishing a forced-face-up card from a hidden one.
  return redactable ? 'faceUp' : faceUp ? 'faceUp' : 'back'
}
