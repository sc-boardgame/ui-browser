/**
 * screenBuilders — dispatches a `ScreenKey` to the matching `core` screen builder (doc 03 §3.3's
 * table). This is the React panel's version of `ui-console/src/tui/screens.ts`'s `show*`
 * functions: that file fetches the view itself and prints through a `Printer`; here `ScreenView`
 * already holds the (store-cached) view, so this module is the pure "which builder, which args"
 * dispatch, factored out so it's unit-testable independent of React rendering.
 *
 * 'status' has no body here: `ScreenView` renders the always-on status-line header itself (see
 * its `useStatusLine` hook), and the terminal's own `showStatus` prints only that one line too
 * (`ui-console/src/tui/screens.ts`) — there is nothing further for the 'status' screen to add.
 *
 * 'research'/'eventcards' (iteration 5, doc 04 §4.4/§4.5's Option A) are new Overview sub-tabs —
 * NOT folded into 'player' — dispatching straight to `core`'s `buildResearch`/`buildEventCards`,
 * same shape as every other screen here.
 */
import {
  buildBattle,
  buildBoard,
  buildEventCards,
  buildHand,
  buildPlanetDetail,
  buildPlayer,
  buildResearch,
  buildSetup,
} from 'sc-console/core'
import type { CatalogIndex, PlayerView } from 'sc-console/core'
import type { ScreenKey } from './consoleStore'

export function buildScreenLines(
  screen: ScreenKey,
  view: PlayerView,
  catalog: CatalogIndex | undefined,
  screenArg: string | undefined,
  activeSeat: string | null,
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
      // Defaults to the active seat, mirroring the terminal's `showPlayer` (doc 03 §3.3 table).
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
    default:
      return []
  }
}
