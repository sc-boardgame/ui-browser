/**
 * Pure live-mode + build-overlay policy for the resource modal's worker drag-and-drop (hookup
 * Phase 3, M4, doc 04 §4.3; extended Iteration 4, doc .../iteration4/03 §4). Originally a boolean
 * (`resourceModalDndDisabled`): no standalone worker-placement command exists server-side, so the
 * modal's mock-only DnD prototype became read-only whenever live. That was correct when the map
 * had no payment surface — now it does (the build overlay's payment staging, doc 03), so the
 * modal gains a THIRD mode rather than staying a boolean. Kept as a pure module (the repo's "pure
 * module + test over a component test" convention) so the gating seam is unit-testable without
 * mounting `ResourceModal`.
 *
 * (sc-boardgame/ui-browser#9) Also home to `stagingForceMineHint` — the pure text-formatting half
 * of surfacing a staged card's force-mine consequence, split out from `classifyStaging`
 * (`live/paymentClassification.ts`, which does the actual classification and is the one place
 * allowed to touch `sc-console/core`) purely so this module's own convention — pure, unit-tested,
 * no `sc-console/core` import — holds for the formatting half too.
 */
import type { ForceMineOutcome } from '../../live/paymentClassification'

export type ResourceModalMode = 'mock' | 'staging' | 'readonly'

/** mock    — no live session: the Iteration-3 optimistic `gameStore` DnD, byte-identical to
 *            before (`isLive` false, regardless of `buildOpen`).
 *  staging — live AND the build overlay is open: drags mutate `buildStagingStore`, never
 *            `gameStore`.
 *  readonly — live, no build overlay open: no drag source, no snap registration (today's
 *            pre-Iteration-4 live behaviour, unchanged). */
export function resourceModalMode(isLive: boolean, buildOpen: boolean): ResourceModalMode {
  if (!isLive) return 'mock'
  return buildOpen ? 'staging' : 'readonly'
}

/** The one-line footer hint shown in place of DnD when live and the build overlay is closed
 *  (doc 04 §4.3's exact wording). */
export const RESOURCE_MODAL_LIVE_HINT =
  'workers are assigned when paying for builds — open the Build overlay to stage them'

/** The one-line footer hint shown in `'staging'` mode (doc 03 §4's exact wording). */
export const RESOURCE_MODAL_STAGING_HINT = 'drag workers onto resources to pay for this build'

/**
 * The terse per-card tail shown next to a staged card in `'staging'` mode ONLY (`undefined` in
 * every other mode, and for `'NORMAL'`/`undefined` outcomes — nothing special to say). Mirrors
 * `sc-console/core`'s own `optionLine`/`forceMineLabel` wording closely enough that a player
 * switching between this HUD and the console sees the same consequence described the same way,
 * without importing that (non-exported) formatter — this repo's own short-form instead.
 */
export function stagingForceMineHint(mode: ResourceModalMode, outcome: ForceMineOutcome | undefined): string | undefined {
  if (mode !== 'staging') return undefined
  switch (outcome) {
    case 'SINGLE_FORCE_MINE':
      return 'force mine — card will be partially depleted'
    case 'DOUBLE_FORCE_MINE_FULL_DEPLETE':
      return 'force mine — FULL DEPLETE (card destroyed)'
    case 'ILLEGAL':
      return 'illegal — will be rejected'
    default:
      return undefined // 'NORMAL', or undefined (capacity unknown) — nothing to show
  }
}

/** True for the two outcomes severe enough to warrant the "full depletion" red rather than the
 *  milder "single force mine" amber — destroying the card (`DOUBLE_FORCE_MINE_FULL_DEPLETE`) or
 *  an assignment the server will reject outright (`ILLEGAL`). `false` for `'SINGLE_FORCE_MINE'`
 *  and for `undefined`/`'NORMAL'` (nothing severe to flag either way). */
export function isSevereForceMineOutcome(outcome: ForceMineOutcome | undefined): boolean {
  return outcome === 'DOUBLE_FORCE_MINE_FULL_DEPLETE' || outcome === 'ILLEGAL'
}

/** How long a refused worker drop's message stays up in the resource modal's header. */
export const WORKER_DROP_ERROR_MS = 2500

/**
 * Why dropping one more pool worker on a resource card is refused, or `undefined` when the drop is
 * allowed. Only an outright illegal placement is refused: an empty pool, or a card the worker
 * can't legally go on (`ILLEGAL` — past a permanent resource's capacity, `RES-BG-060`, or past the
 * force-mine limit, `RES-BG-070`…`RES-BG-100`). A force mine is a legal choice and stays allowed;
 * its consequence is already shown on the card. `outcome` is what the card would classify as WITH
 * the extra worker; `permanent` picks the wording for a permanent resource field.
 */
export function workerDropRefusal(
  poolCount: number,
  outcome: ForceMineOutcome | undefined,
  permanent: boolean,
): string | undefined {
  if (poolCount <= 0) return 'No workers left in the pool.'
  if (outcome !== 'ILLEGAL') return undefined
  return permanent
    ? "This field is full. Permanent resources can't be force mined."
    : "No more workers fit on this card, it can't be force mined further."
}
