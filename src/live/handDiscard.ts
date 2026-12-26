/**
 * handDiscard — the PURE "am I being asked to discard down to my hand limit, and does what the
 * player has picked so far add up to a submittable command?" resolver for Regrouping **Step 9**
 * (`RuleId.REGR_BG_180`).
 *
 * The console editor is not removed — it stays the general editor for the command — but it stops
 * being the only way in.
 */
import { cardSetChoices, withCards } from 'sc-console/core'
import type {
  CardId,
  Command,
  DiscardCombatCards,
  PlayerView as WirePlayerView,
} from 'sc-console/core'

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
  /** The command to submit, or `null` while the selection is not exactly `requiredCount` cards. */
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

/** The one `DiscardCombatCards` the server is offering this seat, or `undefined`. */
export function handDiscardOffer(legal: readonly Command[]): DiscardCombatCards | undefined {
  return legal.find((c): c is DiscardCombatCards => c['@type'] === 'DiscardCombatCards')
}

/**
 * Resolve the whole step for one seat.
 *
 * Those are dropped silently rather than blocking the button: a stale id is not the player's
 * mistake, and `selectedCount` must mean "picks that still exist" for the X/Y label to be
 * honest.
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
    command: picked.length === requiredCount ? withCards(offer, picked) : null,
  }
}

/** The button's label, exported so the row and its tests read the same text. */
export function handDiscardLabel(selectedCount: number, requiredCount: number): string {
  return `Discard ${selectedCount} of ${requiredCount}`
}
