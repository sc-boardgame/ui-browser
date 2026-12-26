/**
 * The resource detail modal's mount point — and nothing else.
 *
 * What they do NOT replace is the modal that panel also hosted.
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
  // Fade the modal back while a parked unit is being dragged onto the map, so the real model on
  // the board shows through. Discrete subscription: drag start/end only, never per-move.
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
      showClose={!buildOpen}
    >
      <ResourceModal />
    </Modal>
  )
}
