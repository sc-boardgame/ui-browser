/**
 * Staged ui-card counts → the wire `PaymentWire` a construction command carries (Iteration 4, doc
 * .../iteration4/03 §7). Lives in `live/` — not `hud/`, which may not import `sc-console/core`
 * (hookup guide §4.1) — alongside `ProjectionIndex.resourceCardIdByUiId`, the reverse lookup this
 * function consumes.
 *
 * **Live defect fix (reported from `ui-browser` use, superseding doc 03 §6's original call):** the
 * first cut of this function sent EVERY staged worker as the payment. The engine wants a payment
 * that matches the unit's PRINTED cost exactly (`BuildUnit`'s `payment` component,
 * `rulesEngine/docs/api-reference.md` §3.4); any surplus staged beyond that cost was rejected as
 * `IncorrectResourcePayment`. Doc 03 §6 anticipated this and argued the honest shape was to let the
 * server bounce a mismatched payment (no client-side partitioning rule). The maintainer's call,
 * after seeing it fail in real play, is the opposite: COMPOSE a payment matching the exact cost, so
 * surplus staged workers stay on their cards — see `state/buildStaging.ts`'s `consumeStaged` for
 * the other half (only the spent workers leave the staging map on an accepted build).
 *
 * This is still selection, not a rules judgement: the cost itself comes from the SERVER's own
 * catalog (`buildCost.ts`'s `itemCost`, fed by the live-projected `BuildingTrack[]`), not a
 * client-invented number. This module only picks WHICH staged workers pay it.
 *
 * **Selection order — deterministic, by design:** for each resource type, staged cards of that
 * type are drawn in ASCENDING ui-card-id order (plain string `<`), taking as much as needed from
 * each before moving to the next. This is arbitrary as far as game rules go (the engine only cares
 * about the per-type total, per `tallyLine`'s arithmetic below) but must be *some* fixed rule so the
 * same staging always composes the same payment — otherwise which card gets left with the leftover
 * worker would depend on `Object.entries` iteration order, and two runs of an identical test could
 * compose different (thought answer-equivalent) wires.
 *
 * **Insufficient staging:** if the staged total of a type falls short of that type's cost, this
 * function does NOT send a partial/short payment (that's still something the server would bounce,
 * now for `IncorrectResourcePayment` or similar, but for a reason we already know client-side and
 * can report honestly without a round trip). It returns `{kind: 'insufficient', needed, available}`
 * instead, so the caller (`live/liveGestures.ts`'s `submitBuildPlacement`) can surface the existing
 * rejection/toast path with a factual message ("not enough staged", never a legality claim) rather
 * than fabricating a payment the server will reject anyway.
 *
 * One worker on a card yields ONE resource of that card's type — the same arithmetic
 * `sc-console/core`'s `tallyLine` uses (`buildPaymentOptions`/`toWire`'s per-option summing) and
 * `hud/build/buildResources.ts`'s `availableFromStaging` mirrors for the "Available" readout.
 *
 * Pure and total: drops entries with a non-positive amount and entries whose ui id isn't in the
 * index (a stale id after a re-seed) or isn't a recognized resource card (stale/unknown type)
 * from the usable pool, rather than emitting a broken payment — mirroring every other
 * degrade-gracefully resolver in this codebase (`buildCost.ts`'s house style) instead of throwing.
 */
import type { PaymentWire } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import type { ResourceCardState, ResourceCost, ResourceType } from '../engine/types'

/** The result of composing a payment for one unit's cost out of the currently staged workers.
 *  `'ok'` carries both the wire payment AND `spent` — exactly which ui-card ids/amounts were drawn
 *  on, so the caller can remove only those from the staging map (`state/buildStaging.ts`'s
 *  `consumeStaged`) and leave every surplus worker staged right where the player put it. */
export type PaymentComposition =
  | { kind: 'ok'; wire: PaymentWire; spent: Readonly<Record<string, number>> }
  | { kind: 'insufficient'; needed: ResourceCost; available: ResourceCost }

/** ui-card ids staged with a positive count, of exactly `type`, usable (present in `index`) —
 *  sorted ascending so draw order is deterministic. */
function usableIdsOfType(
  staged: Readonly<Record<string, number>>,
  typeById: ReadonlyMap<string, ResourceType>,
  index: ProjectionIndex,
  type: ResourceType,
): string[] {
  return Object.keys(staged)
    .filter((id) => (staged[id] ?? 0) > 0 && typeById.get(id) === type && index.resourceCardIdByUiId.has(id))
    .sort()
}

function sumStaged(staged: Readonly<Record<string, number>>, ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + (staged[id] ?? 0), 0)
}

/** Draw up to `need` total from `ids` (already in draw order), earliest ids first, writing into
 *  `spent`. Never draws more than a card actually has staged. */
function draw(
  ids: readonly string[],
  staged: Readonly<Record<string, number>>,
  need: number,
  spent: Record<string, number>,
): void {
  let remaining = need
  for (const id of ids) {
    if (remaining <= 0) break
    const take = Math.min(staged[id] ?? 0, remaining)
    if (take > 0) spent[id] = take
    remaining -= take
  }
}

export function stagedToPaymentWire(
  staged: Readonly<Record<string, number>>,
  cards: readonly ResourceCardState[],
  cost: ResourceCost,
  index: ProjectionIndex,
): PaymentComposition {
  const typeById = new Map(cards.map((c) => [c.id, c.type]))

  const crystalIds = usableIdsOfType(staged, typeById, index, 'crystal')
  const gasIds = usableIdsOfType(staged, typeById, index, 'gas')

  const availableCrystal = sumStaged(staged, crystalIds)
  const availableGas = sumStaged(staged, gasIds)

  if (availableCrystal < cost.crystal || availableGas < cost.gas) {
    return { kind: 'insufficient', needed: cost, available: { crystal: availableCrystal, gas: availableGas } }
  }

  const spent: Record<string, number> = {}
  draw(crystalIds, staged, cost.crystal, spent)
  draw(gasIds, staged, cost.gas, spent)

  const wire: PaymentWire = []
  for (const [uiCardId, amount] of Object.entries(spent)) {
    const key = index.resourceCardIdByUiId.get(uiCardId)
    if (!key) continue // belt-and-braces — usableIdsOfType already required index membership
    wire.push({ key, value: amount })
  }

  return { kind: 'ok', wire, spent }
}
