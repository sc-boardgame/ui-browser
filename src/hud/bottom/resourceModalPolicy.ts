/**
 * Pure live-mode + build-overlay policy for the resource modal's worker drag-and-drop (hookup
 * Phase 3, M4, doc 04 §4.3; extended Iteration 4, doc .../iteration4/03 §4). Originally a boolean
 * (`resourceModalDndDisabled`): no standalone worker-placement command exists server-side, so the
 * modal's mock-only DnD prototype became read-only whenever live. That was correct when the map
 * had no payment surface — now it does (the build overlay's payment staging, doc 03), so the
 * modal gains a THIRD mode rather than staying a boolean. Kept as a pure module (the repo's "pure
 * module + test over a component test" convention) so the gating seam is unit-testable without
 * mounting `ResourceModal`.
 */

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
  "workers are assigned when paying for builds — see the console's payment step"

/** The one-line footer hint shown in `'staging'` mode (doc 03 §4's exact wording). */
export const RESOURCE_MODAL_STAGING_HINT = 'drag workers onto resources to pay for this build'
