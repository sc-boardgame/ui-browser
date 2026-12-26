/**
 * screenSelection — the context-aware default-screen chooser for the console panel: "show
 * `battle` when the view's top frame is a `BattleFrame`, `setup` during `SETUP` phase, else
 * `board`."
 *
 * Pure function of `PlayerView | undefined` only, so it's trivially unit-testable against a
 * minimal fake view (only `state.flow.stack` matters here) with no session/network involved.
 */
import { findFrame, topFrame } from 'sc-console/core'
import type { PlayerView } from 'sc-console/core'
import type { ScreenKey } from './consoleStore'

export function defaultScreen(view: PlayerView | undefined): ScreenKey {
  if (!view) return 'board'
  const top = topFrame(view)
  switch (top?.['@kind']) {
    case 'BattleFrame':
      return 'battle'
    case 'ResearchFrame':
      return 'research'
    case 'RegroupingFrame':
      if (top.step === 'PLAY_EVENT_CARDS' || top.pendingStrategyChoices.length > 0)
        return 'eventcards'
      break
    default:
      break
  }
  if (findFrame(view, 'SetupFrame')) return 'setup'
  return 'board'
}
