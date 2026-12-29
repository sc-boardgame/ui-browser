/**
 * screenBuilders — dispatches a `ScreenKey` to the matching `core` screen builder. This is the
 * React panel's version of `ui-console/src/tui/screens.ts`'s `show*` functions: that file
 * fetches the view itself and prints through a `Printer`; here `ScreenView` already holds the
 * (store-cached) view, so this module is the pure "which builder, which args" dispatch, factored
 * out so it's unit-testable independent of React rendering.
 */
import {
  alignColumns,
  buildBattle,
  buildBoard,
  buildEventCards,
  buildHand,
  buildLegalCommands,
  buildPlanetDetail,
  buildPlayer,
  buildResearch,
  buildSetup,
} from 'sc-console/core'
import type { CatalogIndex, Command, PlayerView } from 'sc-console/core'
import type { ScreenKey } from './consoleStore'

export function buildScreenLines(
  screen: ScreenKey,
  view: PlayerView,
  catalog: CatalogIndex | undefined,
  screenArg: string | undefined,
  activeSeat: string | null,
  legal: Command[] | null = null,
): string[] {
  switch (screen) {
    case 'status':
      return []
    case 'board':
      return buildBoard(view, catalog)
    case 'planet':
      return screenArg
        ? buildPlanetDetail(screenArg, view, catalog)
        : ['(pick a planet from the selector above)']
    case 'player':
      // Defaults to the active seat, mirroring the terminal's `showPlayer`.
      return buildPlayer(screenArg ?? activeSeat ?? view.player, view, catalog)
    case 'hand':
      return buildHand(view, catalog)
    case 'battle':
      return buildBattle(view, catalog)
    case 'setup':
      return buildSetup(view, catalog)
    case 'research':
      return buildResearch(view, catalog)
    case 'eventcards':
      return buildEventCards(view, catalog)
    case 'legalcmd':
      // `catalog` can still be `undefined` here (not yet loaded — see ConsolePanel's best-effort
      // `session.loadCatalog()`), but the contracted `buildLegalCommands` wants a `CatalogIndex`,
      // not `| undefined` — degrade with a hint instead of passing a value out of contract.
      return catalog ? buildLegalCommands(legal ?? [], view, catalog) : ['(catalog not loaded yet)']
    default:
      return []
  }
}

const COLUMN_GAP = / {2,}/
/** A line of the battle screen's skirmish table: its header, or a numbered row. */
const isTableLine = (line: string) => /^(#|\d+) {2,}/.test(line)

/** A screen's lines with names for seats. Names differ in length, so the table is aligned again. */
export function nameScreenLines(lines: string[], namePlayers: (text: string) => string): string[] {
  const table = alignColumns(
    lines.filter(isTableLine).map((line) => line.split(COLUMN_GAP).map(namePlayers)),
  )
  return lines.map((line) => (isTableLine(line) ? table.shift()! : namePlayers(line)))
}
