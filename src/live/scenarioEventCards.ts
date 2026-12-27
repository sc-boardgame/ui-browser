/** `ChooseScenarioEventCards` (`SCEN-BW-410`), read from what the server offers. */
import type { ChooseScenarioEventCards, Command, PlayerView } from 'sc-console/core'
import type { CardId, ScenarioEventCardChoice } from '../engine/types'
import { cardId } from '../engine/types'
import { uiEventCardId } from './projection/projectCatalog'

const DEFAULT_PICKS = 4

function offers(legal: readonly Command[]): ChooseScenarioEventCards[] {
  return legal.filter(
    (c): c is ChooseScenarioEventCards => c['@type'] === 'ChooseScenarioEventCards',
  )
}

export function scenarioEventCardChoice(
  wire: PlayerView,
  legal: readonly Command[],
): ScenarioEventCardChoice {
  const commands = offers(legal)
  const offered = [...new Set(commands.flatMap((c) => c.cards))].sort((a, b) => a - b)
  const taken = wire.state.eventCards.flatMap(({ value: c }) =>
    c.location['@kind'] === 'SetAside' && c.location.player === wire.player ? [c.id] : [],
  )
  const ui = (ids: number[]) => ids.map((id) => cardId(uiEventCardId(id)))
  return {
    offered: ui(offered),
    picks: commands[0]?.cards.length ?? (taken.length || DEFAULT_PICKS),
    taken: ui(taken),
  }
}

/** The offered command that takes exactly `cards`. */
export function scenarioEventCardCommand(
  legal: readonly Command[],
  cards: readonly CardId[],
): Command | undefined {
  return offers(legal).find(
    (c) =>
      c.cards.length === cards.length &&
      c.cards.every((id) => cards.includes(cardId(uiEventCardId(id)))),
  )
}
