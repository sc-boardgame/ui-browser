/**
 * Staged ui-card counts → the wire `PaymentWire` a construction command carries (Iteration 4, doc
 * .../iteration4/03 §7). Lives in `live/` — not `hud/`, which may not import `sc-console/core`
 * (hookup guide §4.1) — alongside `ProjectionIndex.resourceCardIdByUiId`, the reverse lookup this
 * function consumes.
 *
 * Pure and total: drops entries with a non-positive amount and entries whose ui id isn't in the
 * index (a stale id after a re-seed) rather than emitting a broken payment — mirroring every
 * other degrade-gracefully resolver in this codebase (`buildCost.ts`'s house style) instead of
 * throwing. Stream D (`src/live/liveGestures.ts`'s `submitBuildPlacement`) composes the actual
 * `BuildUnit` payment from this.
 */
import type { PaymentWire } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'

export function stagedToPaymentWire(
  staged: Readonly<Record<string, number>>,
  index: ProjectionIndex,
): PaymentWire {
  const wire: PaymentWire = []
  for (const [uiCardId, amount] of Object.entries(staged)) {
    if (amount <= 0) continue
    const key = index.resourceCardIdByUiId.get(uiCardId)
    if (!key) continue
    wire.push({ key, value: amount })
  }
  return wire
}
