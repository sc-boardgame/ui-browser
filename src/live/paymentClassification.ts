/**
 * Bridges `sc-console/core`'s `classifyPayment` into a UI-shaped result the resource modal's
 * `'staging'` mode (`src/hud/bottom/ResourceModal.tsx`) can render — WITHOUT importing
 * `sc-console/core` itself, which `hud/**`/`scene/**` may never do directly. This file lives in
 * `live/`, the one layer allowed to touch `sc-console/core`, exactly the pattern
 * `live/buildPayment.ts` already established for `stagedToPaymentWire`/`tallyLine`-style
 * arithmetic.
 */
import { classifyPayment } from 'sc-console/core'
import type { PaymentOption, PaymentOutcome } from 'sc-console/core'
import type { ResourceCardState } from '../engine/types'

/** Re-exported under a local name so `hud/**` files can import the TYPE from this module (never
 *  `sc-console/core` directly) while keeping `classifyPayment`'s own vocabulary verbatim —
 *  `'NORMAL' | 'SINGLE_FORCE_MINE' | 'DOUBLE_FORCE_MINE_FULL_DEPLETE' | 'ILLEGAL'`. */
export type ForceMineOutcome = PaymentOutcome

/**
 * What staging `paying` additional workers onto `card` — on top of `card.workersPlaced`, already
 * committed by the server — would actually DO to it, per `sc-console/core`'s `classifyPayment`:
 * the SAME classification the console's own payment editor now shows (ui-console PR #3), so the
 * two clients never disagree about the consequence of the same staged assignment.
 */
export function classifyStaging(
  card: ResourceCardState,
  paying: number,
): ForceMineOutcome | undefined {
  const option: PaymentOption = {
    id: card.isDefault
      ? { '@kind': 'PermanentResourceId', owner: '', index: 0 }
      : { '@kind': 'AreaResourceCardId', planet: '', areaIndex: card.areaIndex },
    key: card.id,
    label: card.id,
    capacity: card.value,
    workersAlreadyOn: card.workersPlaced,
    depletion: card.depletionState,
  }
  return classifyPayment(option, paying)
}
