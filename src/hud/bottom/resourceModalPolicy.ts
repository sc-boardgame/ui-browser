/**
 * Pure live-mode + build-overlay policy for the resource modal's worker drag-and-drop. That was
 * correct when the map had no payment surface — now it does, so the modal gains a THIRD mode
 * rather than staying a boolean.
 */
import type { ForceMineOutcome } from '../../live/paymentClassification'

export type ResourceModalMode = 'mock' | 'staging' | 'readonly'

/**
 * before (`isLive` false, regardless of `buildOpen`). staging — live AND the build overlay is
 * open: drags mutate `buildStagingStore`, never `gameStore`. readonly — live, no build overlay
 * open: no drag source, no snap registration.
 */
export function resourceModalMode(isLive: boolean, buildOpen: boolean): ResourceModalMode {
  if (!isLive) return 'mock'
  return buildOpen ? 'staging' : 'readonly'
}

/** The one-line footer hint shown in place of DnD when live and the build overlay is closed. */
export const RESOURCE_MODAL_LIVE_HINT = 'Workers go to your resources when you pay for something.'

/** The one-line footer hint shown in `'staging'` mode. */
export const RESOURCE_MODAL_STAGING_HINT = 'Drag workers onto your resources, or let the game pay.'

/**
 * The terse per-card tail shown next to a staged card in `'staging'` mode ONLY (`undefined` in
 * every other mode, and for `'NORMAL'`/`undefined` outcomes — nothing special to say).
 */
export function stagingForceMineHint(
  mode: ResourceModalMode,
  outcome: ForceMineOutcome | undefined,
): string | undefined {
  if (mode !== 'staging') return undefined
  switch (outcome) {
    case 'SINGLE_FORCE_MINE':
      return 'Force mining: partly depletes this card'
    case 'DOUBLE_FORCE_MINE_FULL_DEPLETE':
      return 'Force mining: uses up this card for good'
    case 'ILLEGAL':
      return 'Not allowed'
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
 * Why dropping one more pool worker on a resource card is refused, or `undefined` when the drop
 * is allowed. Only an outright illegal placement is refused: an empty pool, or a card the worker
 * can't legally go on (`ILLEGAL` — past a permanent resource's capacity, `RES-BG-060`, or past
 * the force-mine limit, `RES-BG-070`…`RES-BG-100`).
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
