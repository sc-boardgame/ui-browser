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
 */
import { findFrame, topFrame } from 'sc-console/core'
import type { PlayerView } from 'sc-console/core'
import type { ScreenKey } from './consoleStore'

export function defaultScreen(view: PlayerView | undefined): ScreenKey {
  if (!view) return 'board'
  const top = topFrame(view)
  if (top?.['@kind'] === 'BattleFrame') return 'battle'
  if (findFrame(view, 'SetupFrame')) return 'setup'
  return 'board'
}
