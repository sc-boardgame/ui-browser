/**
 * Bridges `sc-console/core`'s `classifyPayment` into a UI-shaped result the resource modal's
 * `'staging'` mode (`src/hud/bottom/ResourceModal.tsx`) can render — WITHOUT importing
 * `sc-console/core` itself, which `hud/**`/`scene/**` may never do directly (docs/
 * ui-element-hookup-guide.md §4.1, enforced by `src/live/importBoundary.test.ts`'s phase-wide
 * rule). This file lives in `live/`, the one layer allowed to touch `sc-console/core`, exactly the
 * pattern `live/buildPayment.ts` already established for `stagedToPaymentWire`/`tallyLine`-style
 * arithmetic.
 *
 * **Cross-repo dependency** (sc-boardgame/ui-browser#9): `classifyPayment`, the `PaymentOutcome`
 * type, and `PaymentOption.depletion` are ADDITIVE exports from the sibling `ui-console` repo's PR
 * #3 (branch `fix/payment-editor-force-mine-labels`, open as of this writing — see that repo's
 * `src/core/commands/paymentEditor.ts`). This mirrors the sibling-repo dependency already recorded
 * in docs/design/ui-design/08-deviations.md (the SPO-BG-060 fix's `sc-console/core` commit
 * `512b40c` dependency): this file — and therefore this branch — depends on ui-console PR #3
 * merging (or at least being present in the sibling checkout `prebuild` rebuilds `sc-console/core`
 * from) before these names actually exist on the `sc-console/core` package boundary.
 *
 * Fixes the stale premise in `state/buildStaging.ts`'s old header comment: `ResourceCardState`
 * DOES carry a per-card capacity (`value`, projectView.ts) and already-committed workers
 * (`workersPlaced`) — this module is what actually reads them, to answer "what would staging
 * `paying` additional workers onto this card actually DO to it?" without reimplementing
 * `classifyPayment`'s own force-mine/full-deplete/illegal thresholds.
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
 *
 * `card.isDefault` (true only for the two synthetic `default-crystal`/`default-gas` header cards)
 * stands in for `classifyPayment`'s own `option.id['@kind'] === 'PermanentResourceId'` test: every
 * `isDefault` card is backed by a `PermanentResourceId` and every other `ResourceCardState` by an
 * `AreaResourceCardId` (see `engine/types.ts`'s `isDefault` doc comment) — this module never needs
 * the real wire `ResourceCardId` (which `hud/**` isn't allowed to hold anyway) to tell them apart,
 * so the `id` it hands `classifyPayment` is a throwaway placeholder that only needs the right
 * `'@kind'` tag; `classifyPayment` never reads any other field of it.
 *
 * `classifyPayment` itself returns `undefined` only when `option.capacity` is `undefined` (a
 * catalog miss, "omit rather than guess") — `ResourceCardState.value` is always a plain `number`
 * (projectView.ts falls back to `0` for an unresolved catalog def, per this codebase's
 * degrade-gracefully convention), so that branch is unreachable through this bridge; `undefined`
 * is kept in the return type only because it's `classifyPayment`'s own honest signature.
 */
export function classifyStaging(card: ResourceCardState, paying: number): ForceMineOutcome | undefined {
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
