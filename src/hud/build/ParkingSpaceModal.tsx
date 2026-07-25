/**
 * Center-top parking-space modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`,
 * opened together with the building modal). Two parts, per the feature brief:
 *   - a FREE-DROP area (no snapping): the `<ParkingCanvas>` where worker/transport/unit models
 *     dragged from the building modal land at their exact drop position. The area's DOM element is
 *     registered as the drag drop target (`parkingDropTarget.ts`) so `BuildDragContext` can
 *     hit-test releases against it.
 *   - a cost strip BELOW it: the crystal/gas cost of the CURRENT composition, live-updating via
 *     `totalCost` as items are added/removed. The resource-cost marker art is shown alongside the
 *     numbers (a real, full-quality shared strip — `resourcemarkers.jpg` — not a placeholder; see
 *     `buildAssets.ts`'s header), and the totals are always shown as legible text too.
 *
 * Client-only prototype: the cost is computed locally from the catalog; nothing is sent anywhere.
 */
import { useEffect, useMemo, useRef } from 'react'
import type { BuildingTrack, RaceBuildCosts, Race } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { RESOURCE_COST_MARKERS_ART } from './buildAssets'
import { totalCost } from './buildCost'
import { placedItemsToBuildItems } from './buildComposition'
import { ParkingCanvas } from './ParkingCanvas'
import { useBuildStore } from './buildStore'
import { setParkingDropElement } from './parkingDropTarget'

export function ParkingSpaceModal({
  race,
  color,
  leaderSlug,
  tracks,
  raceCosts,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
  raceCosts: RaceBuildCosts
}) {
  const items = useBuildStore((s) => s.items)
  const clearItems = useBuildStore((s) => s.clearItems)
  const dropRef = useRef<HTMLDivElement | null>(null)

  // Register the free-drop area as the drag drop target for its mounted lifetime (see
  // parkingDropTarget.ts — the building modal's drag hook reads its live rect on release).
  useEffect(() => {
    setParkingDropElement(dropRef.current)
    return () => setParkingDropElement(null)
  }, [])

  const cost = useMemo(
    () => totalCost(placedItemsToBuildItems(items), tracks, raceCosts),
    [items, tracks, raceCosts],
  )

  return (
    <div className="parking-modal">
      <div className="parking-modal__header">
        <h2 className="parking-modal__title">Parking Space</h2>
        <button
          type="button"
          className="parking-modal__clear"
          onClick={clearItems}
          disabled={items.length === 0}
        >
          Clear
        </button>
      </div>

      <div ref={dropRef} className="parking-modal__drop" aria-label="Parking space free-drop area">
        <ParkingCanvas items={items} race={race} color={color} leaderSlug={leaderSlug} />
        {items.length === 0 && (
          <p className="parking-modal__hint">Drag workers, transports and units here</p>
        )}
      </div>

      <div className="parking-modal__cost">
        <img className="parking-modal__cost-art" src={RESOURCE_COST_MARKERS_ART} alt="" draggable={false} />
        <div className="parking-modal__cost-values">
          <span className="parking-modal__cost-item parking-modal__cost-item--crystal">
            Crystal <strong>{cost.crystal}</strong>
          </span>
          <span className="parking-modal__cost-item parking-modal__cost-item--gas">
            Gas <strong>{cost.gas}</strong>
          </span>
        </div>
      </div>
    </div>
  )
}
