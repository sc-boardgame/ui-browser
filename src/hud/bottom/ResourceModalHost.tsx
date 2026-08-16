/**
 * [Iteration 16 follow-up] The resource detail modal's mount point — and nothing else.
 *
 * Extracted from `ResourceSummaryPanel.tsx`, which is deleted: the maintainer's ask was *"remove the
 * resource overview in the bottom hud (the new player cards replace it)"*, and the cards do replace
 * the READOUT — minerals, gas and workers are all on every card now, the viewer's own included.
 *
 * What they do NOT replace is the modal that panel also hosted. `ResourceModal` is not a detail view
 * of a readout; it is the **worker-placement surface**, and it is how a Build or Research order gets
 * PAID: `hud/build/**` opens it (`uiStore.openResourceModal`, `RESOURCE_BUILD_PLACEMENT`), the
 * player drags workers onto resource cards inside it, and `live/buildPayment.ts` composes the
 * submitted payment from what was staged there. Deleting the panel without rehoming the modal would
 * have removed the only way to pay for anything — a silent, total break of the build flow, from an
 * ask that was about a readout.
 *
 * So this file keeps exactly the modal half of the old panel, verbatim: the same `uiStore` open flag,
 * the same build-overlay-aware `placement`, the same never-dismiss-on-click-away/escape policy (the
 * overlay owns dismissal), and the same fade-while-dragging class. The panel's own trigger is gone
 * — nothing in the bottom HUD opens this by hand any more; `hud/build/**` is now its only opener.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { useBuildStore } from '../build/buildStore'
import { RESOURCE_BUILD_PLACEMENT } from '../build/buildLayout'
import { PLACEMENT_DRAG_MODAL_CLASS } from '../build/placementModalClass'
import { Modal } from '../common/Modal'
import { ResourceModal } from './ResourceModal'

export function ResourceModalHost() {
  const open = useUiStore((s) => s.resourceModalOpen)
  const closeResourceModal = useUiStore((s) => s.closeResourceModal)
  const buildOpen = useBuildStore((s) => s.open)
  // [Iteration 4, item 5 — doc .../iteration4/04 §4.2] Fade the modal back while a parked unit is
  // being dragged onto the map, so the real model on the board shows through. Discrete
  // subscription: drag start/end only, never per-move.
  const placementDragging = usePlacementStore((s) => s.drag !== null)
  // Nothing to render before the store is seeded — `ResourceModal` reads `localPlayer.resourceCards`
  // and an unseeded store has none. The old panel was implicitly guarded by never being clicked
  // that early; this one can be opened by `hud/build/**` at any time, so it says so explicitly.
  const ready = useGameStore((s) => s.ready)

  if (!ready) return null

  return (
    <Modal
      open={open}
      onClose={closeResourceModal}
      ariaLabel="Resources detail"
      placement={buildOpen ? RESOURCE_BUILD_PLACEMENT : undefined}
      dismissOnClickAway={false}
      dismissOnEscape={false}
      className={placementDragging ? PLACEMENT_DRAG_MODAL_CLASS : undefined}
    >
      <ResourceModal />
    </Modal>
  )
}
