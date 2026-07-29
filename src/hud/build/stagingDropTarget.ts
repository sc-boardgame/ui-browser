/**
 * A tiny module singleton bridging the build modal's drag SOURCES (worker/transport tiles and the
 * building modal's 3D unit models) to the staging DROP area — two elements that live in
 * SEPARATE portalled modals, so they can't share a React ref through the tree.
 *
 * The building modal's drag hook needs the staging area's live screen rect at pointer-up to
 * hit-test the release (see `buildComposition.dropPositionInRect`). Rather than plumb a ref across
 * two portal boundaries, the staging modal registers its drop element here on mount, and the drag
 * controller reads its current rect on release. This mirrors `SnapRegistry`'s live-rect-at-resolve
 * approach (`common/dnd/snapRegistry.ts`), reduced to the single target this prototype needs — a
 * full registry would be over-engineering for one drop area (documented, not an oversight).
 */

let dropEl: HTMLElement | null = null

/** Register (or, with `null`, unregister on unmount) the staging drop element. */
export function setStagingDropElement(el: HTMLElement | null): void {
  dropEl = el
}

/** The staging drop area's current screen rect, read LIVE (so it stays correct as the modal lays
 *  out / the window resizes), or `null` when no staging modal is currently mounted. */
export function getStagingDropRect(): DOMRect | null {
  return dropEl?.getBoundingClientRect() ?? null
}

/** The raw registered element itself (not just its rect) — needed by `isSubmitRelease`'s DOM
 *  wrapper (`placementDrag.ts`) to find the staging modal's own `.hud-modal` ancestor and exclude
 *  it from the "released over another modal" scan (doc 09 §6). `getStagingDropRect` stays the
 *  simpler, pre-existing accessor for every caller that only needs the rect. */
export function getStagingDropElement(): HTMLElement | null {
  return dropEl
}
