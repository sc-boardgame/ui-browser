/**
 * Pure live-mode policy for the resource modal's worker drag-and-drop (hookup Phase 3, M4, doc 04
 * §4.3). Per the load-bearing fact (README): no standalone worker-placement command exists, so the
 * modal's worker DnD — a mock-only prototype stand-in — becomes read-only in live mode: no drag
 * source, no snap registration, per-card `workersPlaced` still renders exactly as projected. Kept
 * as a pure module (the repo's "pure module + test over a component test" convention) so the
 * gating seam is unit-testable without mounting `ResourceModal`.
 */

/** Whether the modal's worker DnD (drag source + snap-target registration) should be disabled. */
export function resourceModalDndDisabled(isLive: boolean): boolean {
  return isLive
}

/** The one-line footer hint shown in place of DnD when live (doc 04 §4.3's exact wording). */
export const RESOURCE_MODAL_LIVE_HINT =
  "workers are assigned when paying for builds — see the console's payment step"
