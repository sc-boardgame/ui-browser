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
import { paymentOf } from 'sc-console/core'
import type { Command, PaymentWire, ResourceTokensWire, WorkerAssignmentsWire } from 'sc-console/core'
import { isTokenStagingKey, stagedTokens, TOKEN_STAGING_KEY } from '../state/buildStaging'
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

  // Marked resource tokens (`RES-BW-105`, the resource overview's token stacks) pay first, each one
  // resource of its own type, never more of a type than the cost charges for it — any marked beyond
  // that stay marked for the next payment, exactly like surplus staged workers.
  const marked = stagedTokens(staged)
  const tokenCrystal = Math.min(marked.crystal, Math.max(0, cost.crystal))
  const tokenGas = Math.min(marked.gas, Math.max(0, cost.gas))

  const availableCrystal = sumStaged(staged, crystalIds) + marked.crystal
  const availableGas = sumStaged(staged, gasIds) + marked.gas

  if (availableCrystal < cost.crystal || availableGas < cost.gas) {
    return { kind: 'insufficient', needed: cost, available: { crystal: availableCrystal, gas: availableGas } }
  }

  const spent: Record<string, number> = {}
  if (tokenCrystal > 0) spent[TOKEN_STAGING_KEY.crystal] = tokenCrystal
  if (tokenGas > 0) spent[TOKEN_STAGING_KEY.gas] = tokenGas
  draw(crystalIds, staged, cost.crystal - tokenCrystal, spent)
  draw(gasIds, staged, cost.gas - tokenGas, spent)

  // ⚠ A payment is `{workers, tokens}`, never a bare array — the engine's BW2 refactor
  // (`engine.command.Payment`), which the server's reflective codec passes straight through and
  // `IdCodec.decodeRecordObject` enforces: an array is a `DecodeError`, i.e. HTTP 400 on submit.
  // Composed through `paymentOf` rather than an object literal so exactly one place in this repo
  // decides the shape. `tokens` carries the marked resource tokens this payment used.
  const workers: WorkerAssignmentsWire = []
  for (const [uiCardId, amount] of Object.entries(spent)) {
    if (isTokenStagingKey(uiCardId)) continue
    const key = index.resourceCardIdByUiId.get(uiCardId)
    if (!key) continue // belt-and-braces — usableIdsOfType already required index membership
    workers.push({ key, value: amount })
  }

  const tokens: ResourceTokensWire = []
  if (tokenCrystal > 0) tokens.push({ key: 'MINERAL', value: tokenCrystal })
  if (tokenGas > 0) tokens.push({ key: 'GAS', value: tokenGas })

  return { kind: 'ok', wire: paymentOf(workers, tokens), spent }
}

// ── SPO-BG-060 candidate selection: which of a discounted/non-discounted pair to submit ──────
//
// (sc-boardgame/ui-browser#9) `LegalCommandGenerator` hardcoded `useSpecialDiscount=false` on all
// five construction commands, so a special Build order's one-resource discount was never actually
// offered to any client — the server-side half of this fix, landing in the sibling `rulesEngine`
// repo. Once it lands, `legal-commands` can carry BOTH variants of the same build at once (same
// `unit`/`areaIndex`/`route`/`upgrade`/order, differing only in `useSpecialDiscount`) whenever a
// special order's discount is still unused. Every matcher in `commandBridge.ts` is structural —
// none of them dedupe or choose between the two — so something downstream must.
//
// **THE RULE, and why it's the only safe one** — confirmed by reading `rulesEngine`'s
// `BuildDecider` (read-only, this repo never touches it):
//  - `BuildDecider.paysCost` (~:591-601) accepts an EXACT match to `cost` REGARDLESS of the
//    `useSpecialDiscount` flag — its first branch has no discount gate at all. So a
//    `useSpecialDiscount:true` candidate's payment check is a STRICT SUPERSET of a `:false`
//    candidate's: it accepts everything the plain candidate does, PLUS the one-resource-short case.
//  - But accepting a `:true` candidate — even paid in full — still burns the order's one-time
//    discount: `BuildApplier`'s `markDiscountUsed` (and every one of `decideBuildUnit`/
//    `decideBuildWorkers`/`decideBuildTransport`/`decideBuildBase`/`decidePurchaseBuildingOrModule`'s
//    own event construction) sets `Frame.BuildFrame.specialDiscountUsed` from `event.discountUsed()`,
//    which is the RAW REQUEST FLAG (`build.useSpecialDiscount()`), never a derived "was a discount
//    actually granted" fact. Submitting the discounted variant with a full payment would silently
//    waste the discount for nothing — worse than the bug this fix closes.
//  - So: prefer the NON-discounted candidate whenever the staged payment can pay the FULL price.
//    Only fall to the discounted candidate when the staged payment is exactly one resource
//    (mineral, checked first, then gas — `paysCost`'s own "mineral or gas, the player's own
//    implicit choice" ordering has no preference between them, so this pins a deterministic tie-
//    break) short of the full price, which the non-discounted candidate's own `paysCost` branch
//    would reject outright.
//  - When only one variant is legal (today, and forever whenever a Build order isn't special, or
//    its discount is already used) the non-discount path is unaffected: a lone `useSpecialDiscount:
//    false` candidate is paid at the full cost exactly as every call site already did.
//  - **Verified end-to-end (2nd pass, prompted by a review that the empty-payment case — a
//    1-mineral item made FREE, sc-boardgame/ui-browser#9's own reported scenario — is the single
//    most important one here):** a LONE candidate is not assumed to be the ordinary, non-discount
//    case. If it claims the discount itself (`useSpecialDiscount:true`, defensive — the engine is
//    expected to always offer BOTH variants together whenever an order is special and the discount
//    is unused, so a solitary discounted candidate should not arise in practice, but nothing here
//    relies on that), the same discount arithmetic below still applies to it. Zero-staged is the
//    boundary this exists for: a 1-mineral item with nothing staged composes a genuinely EMPTY wire
//    payment (`{kind:'ok', wire:[], spent:{}}`), never `insufficient` — an empty payment is a VALID
//    wire value here, not a missing one, and nothing in this function treats it as "not ready."

/** The result of {@link selectConstructionPayment}: which candidate (if any) to submit, and the
 *  wire payment to submit alongside it. */
export interface ConstructionPaymentSelection<T> {
  /**
   * The one candidate to submit. `undefined` only when `candidates.length > 1` and the
   * multiplicity ISN'T explained by `useSpecialDiscount` alone (a genuine ambiguity elsewhere —
   * e.g. a tech-required unit's alternate `destroys` sets, doc `13-build-modal.md` §5.4) — the
   * caller should fall back to its own chooser over the ORIGINAL, untouched candidate list in
   * that case; this function makes no attempt to resolve an ambiguity it isn't confident about.
   */
  chosen: T | undefined
  /** The wire payment to submit alongside `chosen` (meaningless when `chosen` is `undefined`). */
  composition: PaymentComposition
}

/**
 * (sc-boardgame/ui-browser#134) Collapse candidates that differ ONLY in their `payment`, keeping
 * the first of each. Under Brood War the engine offers every construction/purchase twice while the
 * player holds a resource token of a type the cost charges for (`RES-BW-105`, `rulesEngine`'s
 * `LegalCommandGenerator.paymentOptions`/`pricings`): once paid by workers alone, once
 * token-assisted. That pair is not a choice the player makes from a menu: every payment-bearing
 * gesture REPLACES the offered payment with the one composed from the staging
 * (`stagedToPaymentWire`, which spends exactly the tokens marked in the resource overview), so the
 * two candidates are the same command once submitted. Left uncollapsed they read as a genuine
 * ambiguity and opened the "worker or resource token" chooser, making the token marking pointless.
 *
 * Any field other than `payment` still tells candidates apart (`useSpecialDiscount`, `destroys`,
 * the area, ...), so a genuine ambiguity is never hidden. Order is preserved.
 */
export function collapsePaymentVariants<T extends Command>(candidates: readonly T[]): T[] {
  const seen = new Set<string>()
  const kept: T[] = []
  for (const c of candidates) {
    const { payment: _payment, ...rest } = c as T & { payment?: unknown }
    const key = JSON.stringify(rest)
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(c)
  }
  return kept
}

function claimsSpecialDiscount(c: unknown): boolean {
  return (c as { useSpecialDiscount?: boolean }).useSpecialDiscount === true
}

/**
 * Choose which of 1–2 same-build candidates to submit (see this section's header for the full
 * rule and the `rulesEngine` citations backing it), and compose the wire payment for it out of the
 * currently staged workers. `offered` must already be narrowed to ONE structural match (same
 * `unit`+`areaIndex`, same `route`, same `upgrade`, same Base area — whatever `commandBridge.ts`'s
 * matcher for that command type filters on) — beyond collapsing candidates that differ only in
 * `payment` ({@link collapsePaymentVariants}), this function only ever discriminates on
 * `useSpecialDiscount`, never on any other field.
 */
export function selectConstructionPayment<T extends Command>(
  offered: readonly T[],
  staged: Readonly<Record<string, number>>,
  cards: readonly ResourceCardState[],
  cost: ResourceCost,
  index: ProjectionIndex,
): ConstructionPaymentSelection<T> {
  // A worker-paid/token-assisted pair is one build: the staged payment replaces either (#134).
  const candidates = collapsePaymentVariants(offered)
  if (candidates.length === 0) {
    // Defensive only — every real call site already checks `candidates.length === 0` itself
    // before ever calling this. Kept total (never throws) rather than assuming a caller's guard.
    return { chosen: undefined, composition: stagedToPaymentWire(staged, cards, cost, index) }
  }

  const plain = candidates.filter((c) => !claimsSpecialDiscount(c))
  const discounted = candidates.filter((c) => claimsSpecialDiscount(c))

  if (candidates.length > 1 && (plain.length !== 1 || discounted.length !== 1)) {
    // Not explained by the discount flag alone — signal "no selection made" so the caller falls
    // back to its own chooser over the untouched `candidates` list (never reachable here for the
    // ordinary discount-pair case; belt-and-braces for a genuine multi-way ambiguity, e.g.
    // alternate `destroys` sets).
    return {
      chosen: undefined,
      composition: { kind: 'insufficient', needed: cost, available: { crystal: 0, gas: 0 } },
    }
  }

  // Either exactly one candidate (of EITHER discount flag — see the header's 2nd-pass note) or a
  // clean discounted/non-discounted pair. Try the full price first regardless of which shape this
  // is: it's the correct answer for a lone non-discounted candidate, and — per `paysCost`'s own
  // unconditional first branch — also a legal way to pay a lone (or paired) discounted one.
  const full = stagedToPaymentWire(staged, cards, cost, index)
  if (full.kind === 'ok') {
    // Prefer a non-discounted candidate when one exists (never spend the discount for nothing);
    // a lone discounted candidate paid in full is still submitted, not blocked.
    return { chosen: plain[0] ?? discounted[0], composition: full }
  }

  // Full price isn't affordable. Only a discounted candidate can ever accept less — if none is
  // present (a lone non-discounted candidate), there is nothing further to try.
  if (discounted.length === 1) {
    if (cost.crystal > 0) {
      const mineralDiscount = stagedToPaymentWire(staged, cards, { crystal: cost.crystal - 1, gas: cost.gas }, index)
      if (mineralDiscount.kind === 'ok') return { chosen: discounted[0], composition: mineralDiscount }
    }
    if (cost.gas > 0) {
      const gasDiscount = stagedToPaymentWire(staged, cards, { crystal: cost.crystal, gas: cost.gas - 1 }, index)
      if (gasDiscount.kind === 'ok') return { chosen: discounted[0], composition: gasDiscount }
    }
  }

  // Genuinely insufficient (no affordable full price, and either no discount candidate exists or
  // even the discount doesn't cover it). Report against the printed (full) cost, exactly as the
  // single-variant path always has; which candidate is nominally "chosen" here is inert
  // (submission never reaches an `insufficient` composition).
  return { chosen: plain[0] ?? discounted[0], composition: full }
}
