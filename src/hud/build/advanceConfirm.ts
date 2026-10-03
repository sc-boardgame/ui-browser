import type { OverlayPage } from '../../live/buildStepFlow'
import { requestConfirm } from '../../state/confirmStore'
import { useBuildStore } from './buildStore'
import { BUILD_STEP_LABEL, buildStepProgress, itemsForPage } from './buildStepItems'

/**
 * The Next-step button's guard (maintainer: *"When attempting to click next to go to the next
 * build step while still having things in the staging area belonging to the current build step,
 * show a warning that explicitly needs to be confirmed to advance the build step"*). Resolves
 * `true` straight away when nothing staged belongs to `page`; otherwise asks through the shared
 * `<ConfirmModal>` and resolves the player's answer. Items from an earlier step never ask — they
 * can no longer be built anyway, and they stay in the staging either way (`buildStepItems.ts`).
 */
export async function confirmAdvanceWithStagedItems(page: OverlayPage | null): Promise<boolean> {
  if (page === null) return true
  const pending = itemsForPage(useBuildStore.getState().items, page)
  if (pending.length === 0) return true
  const count = pending.length === 1 ? '1 item' : `${pending.length} items`
  if (page === 'TECHNOLOGY') {
    return requestConfirm({
      title: 'Finish without buying the staged technology?',
      detail: `${count} in the staging can only be bought during this Research step. Skipping ends the order; the staging is kept.`,
      confirmLabel: 'Skip anyway',
      denyLabel: 'Stay',
    })
  }
  const progress = buildStepProgress(page)
  const stepName = progress ? BUILD_STEP_LABEL[progress.step] : 'this step'
  return requestConfirm({
    title: 'Advance with items still staged?',
    detail: `${count} in the staging can only be built in the ${stepName} step. Once you advance, this order can't come back to it; the staging is kept.`,
    confirmLabel: 'Advance anyway',
    denyLabel: 'Stay',
  })
}
