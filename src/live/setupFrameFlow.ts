/**
 * setupFrameFlow — the ONE place a wire `Frame.SetupFrame` is read and narrowed into the small,
 * `sc-console/core`-free shape `hud/setup/**` is allowed to consume (Iteration 7, Stream B, doc 03
 * §3 / doc 06 §2.1). Mirrors `buildStepFlow.ts`'s `overlayPageForFrame` shape exactly — same
 * `topFrame(view)` read, same "derive a UI-local summary, never hand the raw frame across the
 * hud/live boundary" discipline — because `hud/setup/**` may not import `sc-console/core` at all
 * (`importBoundary.test.ts`'s phase-wide rule), so the wire `SetupFrame`/`SetupStep`/
 * `PendingBaseDecision` shapes can never cross that line, not even as a type.
 *
 * `SetupFrameInfo.step` is `engine/types.ts`'s `SetupStep` mirror (see that type's own doc
 * comment) — assigning `top.step` (the WIRE `SetupStep`) into it is a plain, uncast assignment:
 * the two unions are the exact same string literals, kept in sync by hand.
 *
 * `pendingBaseDecisionForMe` is resolved HERE, not left as the raw `PendingBaseDecision | null`,
 * for the same reason: a `hud/**` consumer would need the wire shape (and a player-id comparison)
 * to read it otherwise. The comparison itself mirrors `commandsArea.ts`'s own
 * `frame.pendingBaseDecision?.player === seat` read (`promptedCommandTypes`) — same field, same
 * equality, against `view.player` (the viewer's own id, always the right seat to compare against
 * for "is this MY pending decision").
 */
import { topFrame } from 'sc-console/core'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import type { SetupStep } from '../engine/types'

export interface SetupFrameInfo {
  step: SetupStep
  /** True exactly when `SetupFrame.pendingBaseDecision.player` names ME (`view.player`) — the
   *  staging area's base-token row (D5) reads this instead of the raw decision. */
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
