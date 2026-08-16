/**
 * handDiscard — the PURE "am I being asked to discard down to my hand limit, and does what the
 * player has picked so far add up to a submittable command?" resolver for Regrouping **Step 9**
 * (`RuleId.REGR_BG_180`).
 *
 * Before this module, `DiscardCombatCards` was reachable from the browser UI **only** through the
 * console panel's `CardSetEditor` — the ordinary `openConfirmFor` route `commandsArea.ts`'s own
 * exclusion reason has named since Iteration 6. This is the board-side hookup that replaces it:
 * click cards in your own hand, press one button in the Commands bar. The console editor is not
 * removed — it stays the general editor for the command — but it stops being the only way in.
 *
 * ## One function, two consumers (hookup guide §5.2)
 *
 * `handDiscardState(...)` is read by BOTH surfaces:
 *
 *  - `hud/bottom/CardHand.tsx` — whether a click on a hand card means "select for discard" at all,
 *    and which cards render marked;
 *  - `live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow` — the *"Discard X/Y selected cards"*
 *    button, its counts, and whether it is enabled.
 *
 * They read the SAME state, so the hand can never mark a card the button then refuses to count, and
 * the button can never enable on a selection the hand is no longer showing. That is the property
 * `unitDropCandidates` guarantees for the map's hover highlight vs. its drop, one surface over.
 * This module is that rule's **fifth** instance, after `unitDropCandidates`,
 * `liveAcceptsSetupUnitDrop`, `liveAcceptsGrantedUnitDrop` and `eventCardTargeting.ts` — the hookup
 * guide §5.2 keeps the running list and now names this one too, so a sixth has something to grep
 * for, exactly as `eventCardTargeting.ts`'s own header set up. (`eventCardPlay.ts` claims the same
 * property for its own tray-vs-options-row pair, but the guide's numbering counts the board-side
 * lineage.) Sharing the function is not the same as testing the property, so `handDiscard.test.ts`
 * asserts it directly.
 *
 * It is also the first instance where neither surface is on the 3D board at all — the "highlight" is
 * a ring around a DOM card and the "drop" is a button press — which is why the rule is stated in
 * terms of *two consumers of one function*, and never in terms of meshes.
 *
 * ## The legality rule (hookup guide §3.1) — where Y comes from
 *
 * **`requiredCount` is read off the server's own offer, never computed here.**
 * `LegalCommandGenerator.legalDiscardCombatCards` (rulesEngine) offers exactly ONE canonical
 * `DiscardCombatCards` per player still on the open `RegroupingFrame.owesDiscard` roster, whose
 * `cards` is *"his lowest-`CardId` cards, exactly as many as needed to reach his hand limit, never
 * more"*. So the length of that offer's `cards` array **is** the number the player owes, computed
 * server-side from `EventCardTurnQuery.combatCardHandLimit` — a rule this UI must never re-derive.
 * Concretely: there is no `hand.length - handLimit` anywhere in this file, and there must never be
 * one. No offer ⇒ nothing to discard ⇒ `active: false`, which also covers "not my turn", "someone
 * else still owes", and "already satisfied" without ever telling those three apart (the same honest
 * indistinguishability `useChoosableFactions` documents as decision D1).
 *
 * ## Narrowing an `editable` aspect is selection, not construction
 *
 * `DiscardCombatCards` carries `editable: ['cardSet']` (`catalogOfCommands.ts`), and the offered
 * canonical set is a *convenience*, not the only legal answer — the engine's decider accepts any
 * subset of the player's hand. So the submitted command is `withCards(offer, picked)`: `core`'s own
 * pure narrowing helper, applied to the offered `legal` element, replacing ONLY its editable field.
 * This is the exact shape `CommandsArea.tsx`'s `StrategyCardSetRow` already uses for
 * `UseSpecializedStrategy` (via `recoverableCardChoices` + the same `withCards`) and that
 * `CardSetEditor.tsx` drives in the console. Nothing here invents a command, a card id, or a count.
 *
 * ## Why exactly Y, and not "Y or more"
 *
 * `RegroupingDecider.decideDiscardCombatCards` would accept a bigger set too (it only checks every
 * card is in hand, then emits `HandLimitSatisfied` when the resulting hand is at or under the
 * limit). We gate on **equality** anyway: the step's whole meaning is "discard *to* the hand
 * limit", the button's own label promises a count, and over-discarding is irreversible. A player
 * who genuinely wants to pitch extra cards still has the console editor. Under-shooting is refused
 * for the opposite reason — it is legal but leaves the seat still owing, i.e. a button press that
 * looks like it finished the step and didn't.
 *
 * ## Card ids
 *
 * The hand's ui `CardId`s and the wire's are the SAME numbers: `projectView.ts`'s `projectLocalPlayer`
 * maps the wire hand through `cardId(c)` with no offset at all (`hand: (me?.hand ?? []).map(...)`).
 * That is *unlike* event cards, which live in a namespaced id space and need
 * `uiEventCardId`/`wireEventCardId` to cross. So this module speaks plain `number`s and the callers
 * hand their branded ui ids straight in — documented here because "no conversion needed" is a claim
 * worth being able to check, not an omission.
 *
 * No React, no store, no `await`, no I/O — see the colocated `handDiscard.test.ts`.
 */
import { cardSetChoices, withCards } from 'sc-console/core'
import type { CardId, Command, DiscardCombatCards, PlayerView as WirePlayerView } from 'sc-console/core'

/**
 * Everything both surfaces need, resolved once. `active: false` collapses every "nothing to do
 * here" case into one shape, with the counts zeroed, so no consumer has to branch on a null.
 */
export interface HandDiscardState {
  /** Whether the server is asking THIS seat to discard right now — i.e. an offer exists. */
  active: boolean
  /** **Y** — how many cards must go, straight off the offer's own `cards.length`. `0` when inactive. */
  requiredCount: number
  /** **X** — how many of the player's picks are still cards actually in his hand. */
  selectedCount: number
  /** The viewer's own hand, in the order `cardSetChoices` lists it (the console editor's order). */
  hand: readonly CardId[]
  /** The picks, pruned to `hand` and re-ordered into hand order — the set a consumer should MARK. */
  selected: readonly CardId[]
  /**
   * The command to submit, or `null` while the selection is not exactly `requiredCount` cards.
   * Built as `withCards(offer, selected)` over the offered `legal` element — see this file's header
   * on why narrowing an `editable` aspect is still selection, not construction.
   */
  command: DiscardCombatCards | null
}

const INACTIVE: HandDiscardState = {
  active: false,
  requiredCount: 0,
  selectedCount: 0,
  hand: [],
  selected: [],
  command: null,
}

/**
 * The one `DiscardCombatCards` the server is offering this seat, or `undefined`.
 *
 * `LegalCommandGenerator.legalDiscardCombatCards` returns at most one, so the `find` is exact
 * rather than a first-of-many guess — but it is written as a `find` (not an indexed read plus an
 * assertion) so an engine that one day offers several degrades to "use the first one's count"
 * instead of throwing on the board.
 */
export function handDiscardOffer(legal: readonly Command[]): DiscardCombatCards | undefined {
  return legal.find((c): c is DiscardCombatCards => c['@type'] === 'DiscardCombatCards')
}

/**
 * Resolve the whole step for one seat.
 *
 * `view` is the wire `PlayerView` (`liveStore.wireView`); the hand comes out of it through `core`'s
 * own `cardSetChoices`, the SAME helper `CardSetEditor.tsx` builds the console's checkbox list from
 * — reused rather than re-implemented, on `StrategyCardSetRow`'s `recoverableCardChoices` precedent,
 * so the board and the console can never disagree about what is in the hand. Only `.value` is read
 * here; the labels are the console editor's concern.
 *
 * `selected` is the player's raw click history, which may name a card that has since left his hand
 * (a re-seed lands between the click and the read — the discard that just resolved, an event card
 * that took a card away). Those are dropped silently rather than blocking the button: a stale id is
 * not the player's mistake, and `selectedCount` must mean "picks that still exist" for the X/Y
 * label to be honest.
 */
export function handDiscardState(
  legal: readonly Command[],
  view: WirePlayerView | undefined,
  selected: ReadonlySet<number>,
): HandDiscardState {
  const offer = handDiscardOffer(legal)
  if (!offer || !view) return INACTIVE
  const hand = cardSetChoices(view, []).map((c) => c.value)
  // Hand order, never click order: the submitted `cards` array is then a deterministic function of
  // (hand, picks) alone, so the same selection always produces the same command — which is what
  // makes `handDiscard.test.ts`'s `toEqual` assertions meaningful and a resubmit idempotent.
  const picked = hand.filter((id) => selected.has(id))
  const requiredCount = offer.cards.length
  return {
    active: true,
    requiredCount,
    selectedCount: picked.length,
    hand,
    selected: picked,
    // Exactly `requiredCount`, never "at least" — see this file's header for why.
    command: picked.length === requiredCount ? withCards(offer, picked) : null,
  }
}

/**
 * The button's own label — *"Discard 2/3 selected cards"*. UI chrome, not command text (which
 * always comes from `labelCommand`), and exported for the same reason `eventCardPlay.ts` exports
 * its `HINT_*`/`LABEL_*` strings: the row and its tests read the SAME text rather than two copies
 * that drift.
 *
 * Singular at `requiredCount === 1`, because a hand one card over the limit is the overwhelmingly
 * common case and *"Discard 1/1 selected cards"* reads like a bug.
 */
export function handDiscardLabel(selectedCount: number, requiredCount: number): string {
  return `Discard ${selectedCount}/${requiredCount} selected card${requiredCount === 1 ? '' : 's'}`
}
