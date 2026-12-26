/**
 * The special Research order's SPECIAL_CAPABILITY choice as a card pick (sc-boardgame/ui-browser#90).
 *
 * At that step `legal` offers one `ChooseSpecialResearchCapability` per purchased combat-deck card
 * (`TECH_CARD_TO_HAND`, engine `SPO-BG-110`) plus one `DRAW_EVENT_CARD` (`SPO-BG-090`). The cards
 * are shown face up and picked by clicking them (`hud/research/ResearchCardPicker.tsx`); the bar
 * then offers Confirm (take the picked card) and Decline (draw an Event card instead, the rule's
 * other option). This module only SELECTS commands out of `legal`, never builds one.
 */
import type { ChooseSpecialResearchCapability, Command } from 'sc-console/core'

export interface SpecialResearchChoice {
  /** One entry per offered purchased card, in `legal` order. */
  cards: { card: number; command: ChooseSpecialResearchCapability }[]
  /** The Decline: draw an Event card instead. `null` only if `legal` stopped offering it. */
  drawEventCard: ChooseSpecialResearchCapability | null
}

/** The pick, or `null` when no `TECH_CARD_TO_HAND` is offered (then the plain bar row for
 *  `DRAW_EVENT_CARD` is the whole choice, and nothing needs a card surface). */
export function specialResearchChoice(legal: readonly Command[]): SpecialResearchChoice | null {
  const cards: SpecialResearchChoice['cards'] = []
  let drawEventCard: ChooseSpecialResearchCapability | null = null
  for (const cmd of legal) {
    if (cmd['@type'] !== 'ChooseSpecialResearchCapability') continue
    if (cmd.choice === 'TECH_CARD_TO_HAND' && cmd.card != null)
      cards.push({ card: cmd.card, command: cmd })
    else if (cmd.choice === 'DRAW_EVENT_CARD') drawEventCard = cmd
  }
  return cards.length > 0 ? { cards, drawEventCard } : null
}

/** The command Confirm submits: the offered one for `picked`, or `null` if nothing (still offered)
 *  is picked. */
export function specialResearchConfirmCommand(
  choice: SpecialResearchChoice | null,
  picked: number | null,
): ChooseSpecialResearchCapability | null {
  if (!choice || picked === null) return null
  return choice.cards.find((c) => c.card === picked)?.command ?? null
}
