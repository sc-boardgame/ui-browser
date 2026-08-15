/**
 * InventoryButton — the Inventory-overlay trigger (Iteration 14, M2, docs/agents/tasks/
 * iteration14/01-current-state.md §3.1, docs/agents/tasks/iteration14/06-milestones.md M2).
 *
 * Extracted out of the deleted `BuildableUnits.tsx` (its own `hud-buildable-units__open-build`
 * button, `BuildableUnits.tsx:122-143` on the pre-M2 tree). The tile grid and its per-tile drag
 * (`useUnitBuildDrag` → `handleBuildUnitDrop`) are deleted outright — the *ask* is "only keep the
 * inventory button" — but the button itself, its `title`, and the overlay it opens are carried
 * over BYTE-IDENTICAL (hazard H8, desktop identity; this milestone's done-when #1).
 *
 * The `<BuildOverlay />` mount moves here too: it was mounted unconditionally by `BuildableUnits`
 * (docs .../iteration6/12-inventory-overlay.md §6: "the existing bottom-bar Build button becomes
 * an Inventory button") and renders into the shared `<Modal>` portal, so its position in the DOM
 * tree is not load-bearing — it only needs a live mount point, and this is now the only place the
 * Inventory can be opened from.
 */
import { useBuildStore } from '../build/buildStore'
import { BuildOverlay } from '../build/BuildOverlay'
import './InventoryButton.css'

/** Byte-identical to `BuildableUnits.tsx`'s pre-M2 button copy — do not reword (done-when #1). */
const INVENTORY_BUTTON_LABEL = 'Open the Inventory — browse Units, Buildings & Modules, and Technology'

export function InventoryButton() {
  const openBuildOverlay = useBuildStore((s) => s.openOverlay)

  return (
    <>
      <button
        type="button"
        className="hud-inventory-button"
        onClick={openBuildOverlay}
        title={INVENTORY_BUTTON_LABEL}
        aria-label={INVENTORY_BUTTON_LABEL}
      >
        Inventory
      </button>
      <BuildOverlay />
    </>
  )
}
