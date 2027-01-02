import type { OverlayPage } from '../../live/buildStepFlow'
import { requestConfirm } from '../../state/confirmStore'
import { useBuildStore } from './buildStore'
import { BUILD_STEP_LABEL, buildStepProgress, itemsForPage } from './buildStepItems'

/**
 * The Next-step button's guard (maintainer: *"When attempting to click next to go to the next
 * build step while still having things in the staging area belonging to the current build step,
 * show a warning that explicitly needs to be confirmed to advance the build step"*).
 */
export async function confirmAdvanceWithStagedItems(page: OverlayPage | null): Promise<boolean> {
  if (page === null) return true
  const pending = itemsForPage(useBuildStore.getState().items, page)
  if (pending.length === 0) return true
  const one = pending.length === 1
  const count = one ? '1 item in the staging is' : `${pending.length} items in the staging are`
  const it = one ? 'it' : 'them'
  if (page === 'TECHNOLOGY') {
    return requestConfirm({
      title: 'Finish without buying the technology?',
      detail: `${count} not bought yet. To buy ${it}, stay and drag ${it} onto the map. Skipping ends this Research order.`,
      confirmLabel: 'Skip anyway',
      denyLabel: 'Stay',
    })
  }
  const progress = buildStepProgress(page)
  const stepName = progress ? `the ${BUILD_STEP_LABEL[progress.step]} step` : 'this step'
  return requestConfirm({
    title: 'Go on without building?',
    detail: `${count} not built yet. To build ${it}, stay and drag ${it} onto the map. This order can't come back to ${stepName}.`,
    confirmLabel: 'Go on without building',
    denyLabel: 'Stay',
  })
}
