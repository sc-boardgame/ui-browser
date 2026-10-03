/**
 * Which staged items belong to which overlay page, and how the Build order's three steps are
 * labelled — the shared vocabulary behind three maintainer asks that all needed the same mapping:
 *
 *  - *"the staging area should no longer automatically be cleared eg. when advancing the build
 *    step"* — so the staging can now hold items from a step that has already ended, and the
 *    Requested readout and the Auto worker allocation (`buildResources.ts`'s
 *    `autoAllocateWorkers`) count only {@link itemsForPage}.
 *  - *"During a build command, show the build step we're in somewhere clearly visible at the
 *    top"* — {@link buildStepProgress}, rendered by `BuildStepIndicator.tsx`.
 *  - *"When attempting to click next … while still having things in the staging area belonging to
 *    the current build step, show a warning"* — `BuildingModal.tsx`'s Next-step button asks
 *    whenever {@link itemsForPage} is non-empty for the current page.
 *
 * The mapping is the printed sequence itself (`BLD-BG-020`): step 1 builds workers, transports and
 * units; step 2 buys one building and/or one module; step 3 builds one base. A Research order's
 * `TECHNOLOGY` step buys a technology. Pure, no store access.
 */
import type { OverlayPage } from '../../live/buildStepFlow'
import type { PlacedItem, PlacedItemKind } from './buildComposition'

/** The page a staged item of `kind` can be built (or bought) on. */
export function pageForItemKind(kind: PlacedItemKind): OverlayPage {
  switch (kind) {
    case 'worker':
    case 'transport':
    case 'unit':
      return 'UNITS'
    case 'building':
    case 'module':
      return 'UPGRADES'
    case 'base':
      return 'BASE'
    case 'technology':
      return 'TECHNOLOGY'
  }
}

/** The staged items that belong to `page`. `null` (no order driving the overlay: mock mode, plain
 *  browsing, or a card-funded purchase) keeps every item, which is how the staging read before
 *  steps were tracked at all. */
export function itemsForPage(items: readonly PlacedItem[], page: OverlayPage | null): PlacedItem[] {
  if (page === null) return [...items]
  return items.filter((item) => pageForItemKind(item.kind) === page)
}

/** The three Build steps in printed order. */
export const BUILD_STEPS = ['UNITS', 'UPGRADES', 'BASE'] as const
export type BuildStep = (typeof BUILD_STEPS)[number]

export const BUILD_STEP_LABEL: Readonly<Record<BuildStep, string>> = {
  UNITS: 'Units',
  UPGRADES: 'Buildings & modules',
  BASE: 'Base',
}

export interface BuildStepProgress {
  step: BuildStep
  /** 1-based position in {@link BUILD_STEPS}. */
  number: number
  total: number
  label: string
}

/** Where a Build order stands, or `null` when `page` is not one of its three steps (no order, a
 *  Research order, the Strategy payment). */
export function buildStepProgress(page: OverlayPage | null): BuildStepProgress | null {
  const index = BUILD_STEPS.findIndex((s) => s === page)
  if (index < 0) return null
  const step = BUILD_STEPS[index]!
  return { step, number: index + 1, total: BUILD_STEPS.length, label: BUILD_STEP_LABEL[step] }
}
