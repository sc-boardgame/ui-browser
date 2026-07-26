/**
 * screenSelection — the context-aware default-screen chooser for the console panel (hookup
 * Phase 2, Stream C, doc 03 §3.3): "show `battle` when the view's top frame is a `BattleFrame`,
 * `setup` during `SETUP` phase, else `board`."
 *
 * Mirrors the terminal play loop's frame-based auto-view (`ui-console/src/tui/playLoop.ts`'s
 * `renderFrame`, which shows `buildBattle` whenever a `BattleFrame` is the CURRENT (top-of-stack)
 * frame, else `buildBoard`) and extends it with the `setup` branch doc 03 asks for: a
 * `SetupFrame` only ever sits on the flow stack during the SETUP phase (it's the outermost frame
 * pushed for that phase and popped when setup completes), so its presence anywhere on the stack
 * is a pure-view proxy for `GameStatus.phase === 'SETUP'` — no extra `session.status()` fetch
 * needed just to pick a screen.
 *
 * Pure function of `PlayerView | undefined` only, so it's trivially unit-testable against a
 * minimal fake view (only `state.flow.stack` matters here) with no session/network involved.
 *
 * Iteration 5 (doc 05 §4): two more top-frame branches, same pattern as `battle` — a `ResearchFrame`
 * is the CURRENT frame exactly while a Research order is open, so its presence on top is a direct
 * proxy, no extra fetch needed; a `RegroupingFrame` picks `eventcards` only at `PLAY_EVENT_CARDS` or
 * while a Strategy-card roster (`pendingStrategyChoices`) is still open — every other Regrouping
 * step (discard, resource loss/gain, worker retrieval, conquest points, victory checks) has nothing
 * screen-worthy to show here and falls through to `board`.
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
      if (top.step === 'PLAY_EVENT_CARDS' || top.pendingStrategyChoices.length > 0) return 'eventcards'
      break
    default:
      break
  }
  if (findFrame(view, 'SetupFrame')) return 'setup'
  return 'board'
}
