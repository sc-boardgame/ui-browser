/**
 * setupFrameFlow — the ONE place a wire `Frame.SetupFrame` is read and narrowed into the small,
 * `sc-console/core`-free shape `hud/setup/` is allowed to consume.
 *
 * `pendingBaseDecisionForMe` is resolved HERE, not left as the raw `PendingBaseDecision | null`,
 * for the same reason: a `hud/` consumer would need the wire shape (and a player-id comparison)
 * to read it otherwise.
 */
import { topFrame } from 'sc-console/core'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import type { SetupStep } from '../engine/types'

export interface SetupFrameInfo {
  step: SetupStep
  /**
   * True exactly when `SetupFrame.pendingBaseDecision.player` names ME (`view.player`) — the
   * staging area's base-token row (D5) reads this instead of the raw decision.
   */
  pendingBaseDecisionForMe: boolean
}

/** `null` when there is no open frame at all, or the top frame isn't a `SetupFrame` — mirrors
 *  `overlayPageForFrame`'s own "no page" contract (never a member of the returned union). */
export function setupFrameInfo(view: WirePlayerView): SetupFrameInfo | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'SetupFrame') return null
  return {
    step: top.step,
    pendingBaseDecisionForMe: top.pendingBaseDecision?.player === view.player,
  }
}
