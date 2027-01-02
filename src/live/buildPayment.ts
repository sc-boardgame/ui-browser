/**
 * Staged ui-card counts → the wire `PaymentWire` a construction command carries. Lives in
 * `live/` — not `hud/`, which may not import `sc-console/core` — alongside
 * `ProjectionIndex.resourceCardIdByUiId`, the reverse lookup this function consumes.
 *
 * This module only picks WHICH staged workers pay it.
 */
import { paymentOf } from 'sc-console/core'
import type {
  Command,
  PaymentWire,
  ResourceTokensWire,
  WorkerAssignmentsWire,
} from 'sc-console/core'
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
    .filter(
      (id) =>
        (staged[id] ?? 0) > 0 && typeById.get(id) === type && index.resourceCardIdByUiId.has(id),
    )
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
    return {
      kind: 'insufficient',
      needed: cost,
      available: { crystal: availableCrystal, gas: availableGas },
    }
  }

  const spent: Record<string, number> = {}
  if (tokenCrystal > 0) spent[TOKEN_STAGING_KEY.crystal] = tokenCrystal
  if (tokenGas > 0) spent[TOKEN_STAGING_KEY.gas] = tokenGas
  draw(crystalIds, staged, cost.crystal - tokenCrystal, spent)
  draw(gasIds, staged, cost.gas - tokenGas, spent)

  // ⚠ A payment is `{workers, tokens}`, never a bare array — the engine's BW2 refactor
  // (`engine.command.Payment`), which the server's reflective codec passes straight through and
  // `IdCodec.decodeRecordObject` enforces: an array is a `DecodeError`, i.e. HTTP 400 on submit.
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

// ── SPO-BG-060 candidate selection: which of a discounted/non-discounted pair to submit ──
// Once it lands, `legal-commands` can carry BOTH variants of the same build at once (same
// `unit`/`areaIndex`/`route`/`upgrade`/order, differing only in `useSpecialDiscount`) whenever a
// special order's discount is still unused. Every matcher in `commandBridge.ts` is structural —
// none of them dedupe or choose between the two — so something downstream must.

/** The result of {@link selectConstructionPayment}: which candidate (if any) to submit, and the
 *  wire payment to submit alongside it. */
export interface ConstructionPaymentSelection<T> {
  /**
   * The one candidate to submit. `undefined` only when `candidates.length > 1` and the
   * multiplicity ISN'T explained by `useSpecialDiscount` alone — the caller should fall back to
   * its own chooser over the ORIGINAL, untouched candidate list in that case; this function
   * makes no attempt to resolve an ambiguity it isn't confident about.
   */
  chosen: T | undefined
  /** The wire payment to submit alongside `chosen` (meaningless when `chosen` is `undefined`). */
  composition: PaymentComposition
}

/**
 * (sc-boardgame/ui-browser#134) Collapse candidates that differ ONLY in their `payment`, keeping
 * the first of each.
 *
 * Any field other than `payment` still tells candidates apart (`useSpecialDiscount`, `destroys`,
 * the area,...), so a genuine ambiguity is never hidden.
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

const NOTHING: ResourceCost = { crystal: 0, gas: 0 }

function claimsSpecialDiscount(c: unknown): boolean {
  return (c as { useSpecialDiscount?: boolean }).useSpecialDiscount === true
}

/**
 * Choose which of 1–2 same-build candidates to submit, and compose the wire payment for it out
 * of the currently staged workers. `reserved` is what the staged resources must still pay for
 * afterwards without the discount: when they can't cover both, this build takes the discount.
 */
export function selectConstructionPayment<T extends Command>(
  offered: readonly T[],
  staged: Readonly<Record<string, number>>,
  cards: readonly ResourceCardState[],
  cost: ResourceCost,
  index: ProjectionIndex,
  reserved: ResourceCost = NOTHING,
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
  const coversReserved =
    stagedToPaymentWire(
      staged,
      cards,
      { crystal: cost.crystal + reserved.crystal, gas: cost.gas + reserved.gas },
      index,
    ).kind === 'ok'
  if (full.kind === 'ok' && (coversReserved || discounted.length === 0)) {
    // Prefer a non-discounted candidate when one exists (never spend the discount for nothing);
    // a lone discounted candidate paid in full is still submitted, not blocked.
    return { chosen: plain[0] ?? discounted[0], composition: full }
  }

  // Full price isn't affordable, alone or together with `reserved`. Only a discounted candidate can
  // ever accept less — if none is present (a lone non-discounted candidate), there is nothing
  // further to try.
  if (discounted.length === 1) {
    if (cost.crystal > 0) {
      const mineralDiscount = stagedToPaymentWire(
        staged,
        cards,
        { crystal: cost.crystal - 1, gas: cost.gas },
        index,
      )
      if (mineralDiscount.kind === 'ok')
        return { chosen: discounted[0], composition: mineralDiscount }
    }
    if (cost.gas > 0) {
      const gasDiscount = stagedToPaymentWire(
        staged,
        cards,
        { crystal: cost.crystal, gas: cost.gas - 1 },
        index,
      )
      if (gasDiscount.kind === 'ok') return { chosen: discounted[0], composition: gasDiscount }
    }
  }

  // Genuinely insufficient (no affordable full price, and either no discount candidate exists or
  // even the discount doesn't cover it). Report against the printed (full) cost, exactly as the
  // single-variant path always has; which candidate is nominally "chosen" here is inert
  // (submission never reaches an `insufficient` composition).
  return { chosen: plain[0] ?? discounted[0], composition: full }
}
